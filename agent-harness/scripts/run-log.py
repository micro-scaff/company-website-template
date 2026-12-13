"""维护项目任务账本，并根据账本重建状态、工单、回执和验收记录。"""

import argparse
import fcntl
import json
import os
import re
import secrets
import subprocess
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Iterator, Optional


PROJECT = Path(__file__).resolve().parents[2]
RUNS = Path("log/runs")
EVENTS = ("phase", "work-order", "receipt", "change", "verification", "review", "design", "delivery", "note")
DOCUMENTS = {
    "change": ("implementation", "实施记录"),
    "verification": ("verification", "验收记录"),
    "review": ("review", "审查记录"),
    "design": ("design", "方案摘要"),
    "delivery": ("delivery", "交付记录"),
    "note": ("notes", "任务备注"),
}
IDENTIFIER = re.compile(r"[A-Za-z0-9][A-Za-z0-9_-]{0,79}\Z")
FINAL_PHASES = {"done", "cancelled"}


class LogError(Exception):
    """表示任务账本、事件数据或任务选择出现错误。"""


def project_path(relative: Path, directory: bool = False) -> Path:
    """核对任务路径类型及项目目录边界。

    @param relative 项目根相对路径。
    @param directory 目标是否为目录。
    @returns 安全的绝对路径，尚未创建时也返回目标路径。
    """
    candidate = PROJECT
    for index, part in enumerate(relative.parts):
        candidate /= part
        if candidate.is_symlink():
            raise LogError(f"任务路径包含符号链接：{candidate.relative_to(PROJECT)}")
        expects_directory = directory or index < len(relative.parts) - 1
        if candidate.exists():
            matches = candidate.is_dir() if expects_directory else candidate.is_file()
            if not matches:
                raise LogError(f"任务路径类型不匹配：{candidate.relative_to(PROJECT)}")
    return candidate


def identifier(value: object, field: str) -> str:
    """检查用于事件索引或路径的标识符。

    @param value 待验证的标识符。
    @param field 错误提示中显示的字段名。
    @returns 可安全用作路径片段的标识符。
    """
    if not isinstance(value, str) or not IDENTIFIER.fullmatch(value):
        raise LogError(f"{field} 必须为 1 到 80 位字母、数字、连字符或下划线，并以字母或数字开头。")
    return value


@contextmanager
def lock_directory(directory: Path, exclusive: bool) -> Iterator[None]:
    """在 Unix 本地文件系统中锁定任务目录。

    @param directory 所有相关读写操作共同锁定的目录。
    @param exclusive 为真时独占锁定，为假时共享锁定。
    @returns 在持有锁期间交还控制的上下文管理器。
    """
    descriptor = os.open(directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fcntl.flock(descriptor, fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH)
        yield
    finally:
        os.close(descriptor)


def atomic_write(destination: Path, text: str) -> None:
    """原子替换账本或派生文件，字节相同时保留原文件。

    @param destination 已校验的文件路径。
    @param text 文件的完整文本内容。
    @returns 无返回值。
    """
    payload = text.encode("utf-8")
    if destination.is_file() and destination.read_bytes() == payload:
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".run-log-", dir=destination.parent) as workspace:
        temporary = Path(workspace) / destination.name
        with temporary.open("wb") as handle:
            temporary.chmod(0o600)
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, destination)


def git_result(*arguments: str) -> Optional[str]:
    """读取当前项目的 Git 元数据。

    @param arguments Git 子命令及参数。
    @returns Git 标准输出，命令不可用或失败时返回空值。
    """
    try:
        result = subprocess.run(
            ["git", "--no-optional-locks", *arguments], cwd=PROJECT, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, encoding="utf-8", errors="replace", check=False,
        )
    except FileNotFoundError:
        return None
    return result.stdout if result.returncode == 0 else None


def git_baseline() -> Optional[dict]:
    """记录此项目 Git 基线及相对改动路径。

    @returns 本仓的提交、分支和路径摘要，非 Git 项目返回空值。
    """
    root = git_result("rev-parse", "--show-toplevel")
    if not root or Path(root.rstrip("\n")).resolve() != PROJECT:
        return None
    head = git_result("rev-parse", "--verify", "HEAD")
    branch = git_result("symbolic-ref", "--short", "-q", "HEAD")
    porcelain = git_result("status", "--porcelain=v1", "-z", "--untracked-files=all")
    changed = None
    if porcelain is not None:
        changed = []
        entries = iter(porcelain.rstrip("\0").split("\0")) if porcelain else iter(())
        for entry in entries:
            status = entry[:2]
            change = {"status": status, "path": entry[3:]}
            if "R" in status or "C" in status:
                change["previous_path"] = next(entries, "")
            changed.append(change)
    return {"head": head.strip() if head else None, "branch": branch.strip() if branch else None, "changes": changed}


def task_directory(task_id: str) -> Path:
    """核对并返回已有任务目录。

    @param task_id 任务 ID。
    @returns 已存在的任务目录绝对路径。
    """
    directory = project_path(RUNS / identifier(task_id, "任务 ID"), directory=True)
    if not directory.is_dir():
        raise LogError(f"任务不存在：{task_id}")
    return directory


def make_event(sequence: int, event: str, data: dict) -> dict:
    """构造一个可以写入 JSONL 任务账本的事件。

    @param sequence 此事件在任务账本中的序号，从 1 开始。
    @param event 事件类别。
    @param data 经调用方筛选后的事件数据。
    @returns 带序号和 UTC 时间的事件字典。
    """
    return {"seq": sequence, "timestamp": datetime.now(timezone.utc).isoformat(), "event": event, "data": data}


def read_ledger(directory: Path) -> list[dict]:
    """读取并检查任务 JSONL 账本的基本结构。

    @param directory 已锁定的任务目录。
    @returns 按原序排列的事件。
    """
    ledger = project_path(directory.relative_to(PROJECT) / "events.jsonl")
    if not ledger.is_file():
        raise LogError(f"任务账本不存在：{directory.name}")
    payload = ledger.read_text(encoding="utf-8")
    if not payload.endswith("\n"):
        raise LogError(f"任务 {directory.name} 账本结尾缺少换行，请保留账本并检查原始记录。")
    events = []
    for number, line in enumerate(payload[:-1].split("\n"), start=1):
        try:
            event = json.loads(line)
            valid = (
                isinstance(event, dict) and event.get("seq") == number
                and isinstance(event.get("data"), dict) and isinstance(event.get("timestamp"), str)
                and event.get("event") in (("opened",) if number == 1 else EVENTS)
            )
        except json.JSONDecodeError:
            valid = False
        if not valid:
            raise LogError(f"任务 {directory.name} 账本第 {number} 行无效，请保留账本并检查原始记录。")
        events.append(event)
    if not events or events[0]["data"].get("id") != directory.name:
        raise LogError(f"任务账本缺少匹配的开立事件：{directory.name}")
    return events


def summarize(events: list[dict]) -> tuple[dict, dict, dict]:
    """按顺序重放事件并计算任务状态、工单和回执。

    @param events 已校验的完整任务事件序列。
    @returns 任务状态、按 ID 索引的工单、按 ID 汇总的回执。
    """
    initial = events[0]
    state = {**initial["data"], "created_at": initial["timestamp"], "phase": "opened"}
    orders = {}
    receipts = {}
    pending = {}
    for entry in events[1:]:
        event = entry["event"]
        data = entry["data"]
        if event == "phase":
            state["phase"] = identifier(data.get("phase"), "阶段")
        elif event == "work-order":
            order_id = identifier(data.get("work_order_id"), "工单 ID")
            orders.setdefault(order_id, []).append(entry)
            pending[order_id] = "open"
        elif event == "receipt":
            order_id = identifier(data.get("work_order_id"), "工单 ID")
            if order_id not in orders:
                raise LogError(f"请先登记工单再写入回执：{order_id}")
            receipts.setdefault(order_id, []).append(entry)
            pending[order_id] = identifier(data.get("status", "done"), "回执状态")
    state["updated_at"] = events[-1]["timestamp"]
    state["event_count"] = len(events)
    state["pending_work_orders"] = [order_id for order_id, status in pending.items() if status not in FINAL_PHASES]
    return state, orders, receipts


def markdown(title: str, events: list[dict]) -> str:
    """将同类的事件呈现为便于回看的本地 Markdown。

    @param title 文档标题。
    @param events 本文档引用的账本事件。
    @returns Markdown 文本。
    """
    lines = [f"# {title}", "", "此文件由任务账本生成。请使用 `run-log.py record` 更新记录。"]
    for entry in events:
        lines.extend(["", f"## 第 {entry['seq']} 条 · {entry['timestamp']}", ""])
        for key, value in entry["data"].items():
            rendered = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
            rendered = rendered.replace("\n", "\n  ")
            lines.append(f"- **{key}** {rendered}")
    return "\n".join(lines) + "\n"


def materialize(directory: Path, events: list[dict], state: dict, orders: dict, receipts: dict) -> None:
    """从已写入的账本刷新任务派生文件。

    @param directory 已锁定的任务目录。
    @param events 任务事件序列。
    @param state 任务状态。
    @param orders 工单事件按 ID 的聚合结果。
    @param receipts 回执事件按 ID 的聚合结果。
    @returns 无返回值。
    """
    relative = directory.relative_to(PROJECT)
    for folder, title, groups in (("work-orders", "工单", orders), ("receipts", "回执", receipts)):
        for item_id, entries in groups.items():
            path = project_path(relative / folder / f"{item_id}.md")
            atomic_write(path, markdown(f"{title} {item_id}", entries))
    for event, (filename, title) in DOCUMENTS.items():
        entries = [entry for entry in events if entry["event"] == event]
        if entries:
            path = project_path(relative / "docs" / f"{filename}.md")
            atomic_write(path, markdown(title, entries))
    path = project_path(relative / "state.json")
    atomic_write(path, json.dumps(state, ensure_ascii=False, indent=2) + "\n")


def append_event(directory: Path, event: dict) -> None:
    """原子追加一条 JSONL 事件，保留所有既有记录的字节。

    @param directory 已锁定的任务目录。
    @param event 待追加的事件。
    @returns 无返回值。
    """
    ledger = project_path(directory.relative_to(PROJECT) / "events.jsonl")
    previous = ledger.read_bytes().decode("utf-8") if ledger.is_file() else ""
    row = json.dumps(event, ensure_ascii=False, allow_nan=False) + "\n"
    atomic_write(ledger, previous + row)


def open_task(title: str, mode: str, task_id: Optional[str]) -> dict:
    """为新任务记录版本基线并初始化账本。

    @param title 任务标题。
    @param mode Short 或 Standard 流程。
    @param task_id 可选的自定义任务 ID。
    @returns 新任务状态。
    """
    if not title.strip():
        raise LogError("任务标题不能为空。")
    if task_id is None:
        prefix = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        task_id = f"{prefix}-{secrets.token_hex(3)}"
    task_id = identifier(task_id, "任务 ID")
    directory = project_path(RUNS / task_id, directory=True)
    directory.parent.mkdir(parents=True, exist_ok=True)
    data = {"id": task_id, "title": title.strip(), "mode": mode, "baseline": git_baseline()}
    events = [make_event(1, "opened", data)]
    state, orders, receipts = summarize(events)
    with lock_directory(directory.parent, exclusive=True):
        if directory.exists() or directory.is_symlink():
            raise LogError(f"任务已存在，请用 resume 恢复：{task_id}")
        with TemporaryDirectory(prefix=".run-open-", dir=directory.parent) as workspace:
            staged = Path(workspace) / task_id
            staged.mkdir(mode=0o700)
            append_event(staged, events[0])
            materialize(staged, events, state, orders, receipts)
            os.replace(staged, directory)
    return state


def read_task(task_id: str, rebuild: bool = False) -> dict:
    """从任务账本读取状态，并按需重建派生文件。

    @param task_id 已有任务 ID。
    @param rebuild 为真时同步刷新派生文件。
    @returns 按当前账本计算的任务状态。
    """
    directory = task_directory(task_id)
    with lock_directory(directory, exclusive=rebuild):
        events = read_ledger(directory)
        state, orders, receipts = summarize(events)
        if rebuild:
            materialize(directory, events, state, orders, receipts)
        return state


def list_tasks(active: bool) -> list[dict]:
    """按任务 ID 列出账本中的任务摘要。

    @param active 为真时只列出未进入终态的任务。
    @returns 按任务 ID 排序的状态列表。
    """
    directory = project_path(RUNS, directory=True)
    if not directory.is_dir():
        return []
    with lock_directory(directory, exclusive=False):
        ids = [item.name for item in sorted(directory.iterdir()) if IDENTIFIER.fullmatch(item.name) and item.is_dir()]
    states = [read_task(task_id) for task_id in ids]
    return [state for state in states if state["phase"] not in FINAL_PHASES] if active else states


def resume_task(task_id: Optional[str]) -> dict:
    """恢复显式指定或唯一未结束的任务。

    @param task_id 可选的已有任务 ID。
    @returns 恢复后的任务状态。
    """
    if task_id is None:
        active = list_tasks(active=True)
        if not active:
            raise LogError("没有可自动恢复的未结束任务。")
        if len(active) != 1:
            candidates = ", ".join(state["id"] for state in active)
            raise LogError(f"有多个未结束任务，请指定任务 ID：{candidates}")
        task_id = active[0]["id"]
    return read_task(task_id, rebuild=True)


def record_event(task_id: str, event: str, data: dict) -> dict:
    """按任务锁定、追加事件并刷新派生记录。

    @param task_id 已有任务 ID。
    @param event 待登记的事件类别。
    @param data 经调用方筛选的 JSON 对象。
    @returns 追加事件后的任务状态。
    """
    directory = task_directory(task_id)
    with lock_directory(directory, exclusive=True):
        events = read_ledger(directory)
        events.append(make_event(len(events) + 1, event, data))
        state, orders, receipts = summarize(events)
        if event == "phase" and state["phase"] == "done" and state["pending_work_orders"]:
            pending = ", ".join(state["pending_work_orders"])
            raise LogError(f"仍有未结工单，请先登记回执：{pending}")
        append_event(directory, events[-1])
        try:
            materialize(directory, events, state, orders, receipts)
        except (LogError, OSError) as error:
            raise LogError(f"第 {len(events)} 条事件已入账。修正文件问题后请运行 resume {task_id}：{error}") from error
    return state


def parse_data(inline: Optional[str], file: Optional[Path]) -> dict:
    """解码 record 命令明确提供的事件数据。

    @param inline 可选的 JSON 对象字符串。
    @param file 可选的 UTF-8 JSON 文件路径。
    @returns 事件数据字典，省略两项时为空字典。
    """
    text = file.read_text(encoding="utf-8") if file is not None else inline
    if text is None:
        return {}
    try:
        data = json.loads(text)
        if isinstance(data, dict):
            json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8")
            return data
    except ValueError:
        pass
    raise LogError("事件数据必须是有效的 JSON 对象。")


def main() -> int:
    """解析任务记录命令并输出 JSON 状态。

    @returns 成功时返回 0，命令执行遇到记录或文件错误时返回 1。
    """
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("open", help="开立任务并保存 Git 基线")
    create.add_argument("title", help="任务标题")
    create.add_argument("--mode", choices=("short", "standard"), default="short")
    create.add_argument("--id", dest="task_id", help="自定义任务 ID")
    listing = commands.add_parser("list", help="列出任务")
    listing.add_argument("--active", action="store_true", help="只列出未结束任务")
    show = commands.add_parser("show", help="从账本读取任务状态")
    show.add_argument("task_id", help="任务 ID")
    append = commands.add_parser("record", help="追加任务事件并刷新派生记录")
    append.add_argument("task_id", help="任务 ID")
    append.add_argument("event", choices=EVENTS)
    content = append.add_mutually_exclusive_group()
    content.add_argument("--data", help="事件的 JSON 对象")
    content.add_argument("--data-file", type=Path, help="事件的 UTF-8 JSON 文件")
    resume = commands.add_parser("resume", help="恢复任务并重建派生记录")
    resume.add_argument("task_id", nargs="?", help="任务 ID，省略时恢复唯一未结束任务")
    args = parser.parse_args()
    try:
        if args.command == "open":
            result = open_task(args.title, args.mode, args.task_id)
        elif args.command == "list":
            result = list_tasks(args.active)
        elif args.command == "show":
            result = read_task(args.task_id)
        elif args.command == "record":
            result = record_event(args.task_id, args.event, parse_data(args.data, args.data_file))
        else:
            result = resume_task(args.task_id)
    except (LogError, OSError, UnicodeError) as error:
        print(f"任务记录失败：{error}", file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
