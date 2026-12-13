"""在隔离项目中核对角色发布、任务并发记录和账本恢复。"""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


class MaintenanceTest(unittest.TestCase):
    """通过正常命令入口验证项目维护工具。"""

    def setUp(self) -> None:
        """准备与实际项目结构相同的隔离目录。

        @returns 无返回值。
        """
        workspace = tempfile.TemporaryDirectory(prefix="company-agent-test-")
        self.addCleanup(workspace.cleanup)
        self.project = Path(workspace.name)
        shutil.copytree(SCRIPTS, self.project / "agent-harness" / "scripts")
        self.sources = self.project / "agent-harness" / "agents"
        self.sources.mkdir()
        self.entries = self.project / ".codex" / "agents"

    def cli(self, script: str, *args: str, code: int = 0) -> subprocess.CompletedProcess:
        """运行脚本并断言预期退出码。

        @param script 维护脚本文件名，不含扩展名。
        @param args 脚本命令行参数。
        @param code 预期退出码。
        @returns 包含标准输出和错误输出的进程结果。
        """
        result = subprocess.run(
            [sys.executable, "-B", str(self.project / "agent-harness" / "scripts" / f"{script}.py"), *args],
            cwd=self.project, text=True, capture_output=True, timeout=20, check=False,
        )
        self.assertEqual(result.returncode, code, result.stderr)
        return result

    def write_role(self, role: str) -> None:
        """创建包含需要转义的文本的代表性角色源。

        @param role 测试角色调度名。
        @returns 无返回值。
        """
        source = self.sources / f"{role}.md"
        source.write_text('# 测试角色\n\n调度描述：执行「验收」。\n\n保留 """ 与 `a\\b`。\n\n核对结果。\n', encoding="utf-8")

    def test_role_publish_checks_drift_and_keeps_unmanaged_files(self) -> None:
        """验证发布幂等、源和入口漂移检测，以及手工入口保留。

        @returns 无返回值。
        """
        self.write_role("tester")
        self.write_role("reviewer")
        self.entries.mkdir(parents=True)
        manual = self.entries / "custom.toml"
        manual.write_text('name = "custom"\n', encoding="utf-8")
        self.cli("sync-codex")
        tester = self.entries / "tester.toml"
        expected = tester.read_bytes()
        self.assertIn(b'name = "tester"', expected)
        self.assertIn(b'\\"\\"\\"', expected)
        self.assertIn(b"`a\\\\b`", expected)
        manifest = self.project / "log" / "compile" / "generated-manifest.json"
        manifest_before = manifest.read_bytes()
        timestamps = (tester.stat().st_mtime_ns, manifest.stat().st_mtime_ns)
        self.cli("sync-codex", "--check")
        self.cli("sync-codex")
        self.assertEqual((tester.stat().st_mtime_ns, manifest.stat().st_mtime_ns), timestamps)

        tester.write_bytes(expected + b"# drift\n")
        (self.sources / "reviewer.md").unlink()
        result = self.cli("sync-codex", "--check", code=1)
        self.assertIn("tester.toml", result.stderr)
        self.assertIn("reviewer.toml", result.stderr)
        self.assertEqual(manifest.read_bytes(), manifest_before)
        self.assertEqual(tester.read_bytes(), expected + b"# drift\n")
        self.cli("sync-codex")
        self.assertEqual(tester.read_bytes(), expected)
        self.assertFalse((self.entries / "reviewer.toml").exists())
        self.assertEqual(manual.read_text(encoding="utf-8"), 'name = "custom"\n')

    def test_role_publish_reports_a_conflict_before_writing(self) -> None:
        """验证同名手工入口占位时没有发布其他角色。

        @returns 无返回值。
        """
        self.write_role("reviewer")
        self.write_role("tester")
        self.entries.mkdir(parents=True)
        occupied = self.entries / "tester.toml"
        occupied.write_text('name = "custom-tester"\n', encoding="utf-8")
        result = self.cli("sync-codex", code=1)
        self.assertIn("同名手工入口", result.stderr)
        self.assertEqual(occupied.read_text(encoding="utf-8"), 'name = "custom-tester"\n')
        self.assertFalse((self.entries / "reviewer.toml").exists())

    def test_concurrent_receipts_and_resume_from_ledger(self) -> None:
        """验证并行回执都进入账本，恢复不依赖派生文件。

        @returns 无返回值。
        """
        self.cli("run-log", "open", "并发验收", "--mode", "standard", "--id", "parallel")
        orders = [f"work-{index}" for index in range(8)]
        for order in orders:
            self.cli("run-log", "record", "parallel", "work-order", "--data", json.dumps({"work_order_id": order}))
        self.cli("run-log", "record", "parallel", "phase", "--data", '{"phase":"done"}', code=1)

        def receipt(order: str) -> None:
            """为单张工单附加独立回执。

            @param order 并发执行中唯一的工单 ID。
            @returns 无返回值。
            """
            data = {"work_order_id": order, "status": "done", "summary": "已验证\u2028第二段"}
            self.cli("run-log", "record", "parallel", "receipt", "--data", json.dumps(data))

        with ThreadPoolExecutor(max_workers=8) as executor:
            list(executor.map(receipt, orders))
        self.cli("run-log", "record", "parallel", "verification", "--data", '{"status":"passed","summary":"实际运行"}')
        run = self.project / "log" / "runs" / "parallel"
        ledger = run / "events.jsonl"
        before_resume = ledger.read_bytes()
        events = [json.loads(line) for line in before_resume.splitlines()]
        self.assertEqual([event["seq"] for event in events], list(range(1, 19)))
        self.assertCountEqual([event["data"]["work_order_id"] for event in events if event["event"] == "receipt"], orders)
        (run / "state.json").unlink()
        shutil.rmtree(run / "work-orders")
        shutil.rmtree(run / "docs")
        shutil.rmtree(run / "receipts")

        state = json.loads(self.cli("run-log", "resume").stdout)
        self.assertEqual(state["event_count"], 18)
        self.assertEqual(state["pending_work_orders"], [])
        self.assertEqual(ledger.read_bytes(), before_resume)
        self.assertEqual(json.loads((run / "state.json").read_text(encoding="utf-8")), state)
        self.assertIn("实际运行", (run / "docs" / "verification.md").read_text(encoding="utf-8"))
        self.assertEqual(len(list((run / "work-orders").glob("*.md"))), len(orders))
        self.assertEqual(len(list((run / "receipts").glob("*.md"))), len(orders))
        self.cli("run-log", "record", "parallel", "phase", "--data", '{"phase":"done"}')
        self.assertEqual(json.loads(self.cli("run-log", "list", "--active").stdout), [])

    def test_interrupted_materialization_keeps_the_event(self) -> None:
        """验证派生输出发生错误后，可由已入账事件重建。

        @returns 无返回值。
        """
        self.cli("run-log", "open", "恢复验收", "--id", "recover")
        run = self.project / "log" / "runs" / "recover"
        blocked = run / "docs"
        blocked.touch()
        result = self.cli("run-log", "record", "recover", "verification", "--data", '{"status":"passed"}', code=1)
        self.assertIn("第 2 条事件已入账", result.stderr)
        self.assertEqual(json.loads(self.cli("run-log", "show", "recover").stdout)["event_count"], 2)
        blocked.unlink()
        self.cli("run-log", "resume", "recover")
        self.assertIn("passed", (blocked / "verification.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
