"""从项目角色 Markdown 发布 Codex TOML，并校验已生成的角色入口。"""

import argparse
import fcntl
import hashlib
import json
import os
import re
import stat
import sys
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory


PROJECT = Path(__file__).resolve().parents[2]
SOURCES = Path("agent-harness/agents")
DESTINATIONS = Path(".codex/agents")
COMPILE = Path("log/compile")
MARKER = "# 由 agent-harness/scripts/sync-codex.py 生成。\n".encode("utf-8")
ROLE_NAME = re.compile(r"[a-z][a-z0-9_-]*\Z")


class SyncError(Exception):
    """表示入口冲突或无法读取有效角色源。"""


def project_path(relative: Path, directory: bool = False) -> Path:
    """核对项目内的路径类型及符号链接边界。

    @param relative 项目根相对路径。
    @param directory 目标是否为目录。
    @returns 允许访问的绝对路径，尚未创建时也返回目标路径。
    """
    candidate = PROJECT
    for index, part in enumerate(relative.parts):
        candidate /= part
        if candidate.is_symlink():
            raise SyncError(f"入口路径包含符号链接：{candidate.relative_to(PROJECT)}")
        expects_directory = directory or index < len(relative.parts) - 1
        if candidate.exists():
            matches = candidate.is_dir() if expects_directory else candidate.is_file()
            if not matches:
                raise SyncError(f"入口路径类型不匹配：{candidate.relative_to(PROJECT)}")
    return candidate


def atomic_write(destination: Path, payload: bytes) -> None:
    """在目标目录中暂存并原子替换文件。

    @param destination 已校验的文件路径。
    @param payload 完整文件字节。
    @returns 无返回值。
    """
    with TemporaryDirectory(prefix=".agent-sync-", dir=destination.parent) as workspace:
        temporary = Path(workspace) / destination.name
        with temporary.open("wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        if destination.is_file():
            temporary.chmod(stat.S_IMODE(destination.stat().st_mode))
        os.replace(temporary, destination)


def toml_quote(value: str) -> str:
    """将文本编码为 TOML 基本字符串的内容。

    @param value 原始文本。
    @returns 转义后的内容，不含两侧引号。
    """
    return json.dumps(value, ensure_ascii=False)[1:-1].replace("\x7f", "\\u007f")


def generate_role(source: Path) -> bytes:
    """根据标题、单行调度说明和正文生成一个角色入口。

    @param source 已校验的角色 Markdown 路径。
    @returns UTF-8 编码的 Codex TOML 字节。
    """
    if not ROLE_NAME.fullmatch(source.stem):
        raise SyncError(f"角色文件名无效：{source.relative_to(PROJECT)}")
    lines = source.read_text(encoding="utf-8").strip().split("\n")
    nonempty = [index for index, line in enumerate(lines) if line.strip()]
    if len(nonempty) < 3 or not lines[0].startswith("# "):
        raise SyncError(f"角色缺少一级标题、单行调度说明或正文：{source.relative_to(PROJECT)}")
    description_index = nonempty[1]
    description = lines[description_index].strip().removeprefix("调度描述：").strip()
    if not description or nonempty[2] == description_index + 1:
        raise SyncError(f"请在调度说明和角色正文之间留出空行：{source.relative_to(PROJECT)}")
    body = "\n".join(lines[description_index + 1:]).strip()
    instructions = "\n".join(toml_quote(line) for line in body.split("\n"))
    fields = (
        f'name = "{source.stem}"\n'
        f'description = "{toml_quote(description)}"\n'
        f'developer_instructions = """\n{instructions}\n"""\n'
    )
    return MARKER + fields.encode("utf-8")


def build_roles() -> dict[Path, tuple[Path, bytes]]:
    """读取项目角色源并确定预期入口。

    @returns 入口相对路径到源路径和目标字节的映射。
    """
    roles = {}
    source_dir = project_path(SOURCES, directory=True)
    if not source_dir.is_dir():
        raise SyncError(f"缺少角色源目录：{SOURCES}")
    for file in sorted(source_dir.glob("*.md")):
        if file.name.lower() == "readme.md":
            continue
        source = file.relative_to(PROJECT)
        destination = DESTINATIONS / f"{file.stem}.toml"
        roles[destination] = (source, generate_role(project_path(source)))
    return roles


def entry_changes(roles: dict[Path, tuple[Path, bytes]]) -> tuple[dict[Path, bytes], list[Path]]:
    """预检手工占位并列出应更新和应清理的入口。

    @param roles 由当前角色源生成的预期入口。
    @returns 待写入的入口字节和已经没有对应角色源的受管入口。
    """
    writes = {}
    obsolete = []
    directory = project_path(DESTINATIONS, directory=True)
    entries = {path.name: path for path in directory.iterdir()} if directory.exists() else {}
    folded_names = {name.casefold(): name for name in entries}
    for relative, (_, payload) in roles.items():
        spelling = folded_names.get(relative.name.casefold(), relative.name)
        if relative.name not in entries and spelling != relative.name:
            raise SyncError(f"入口大小写与角色文件名冲突：{relative.with_name(spelling)}")
        destination = project_path(relative)
        current = destination.read_bytes() if destination.is_file() else None
        if current is not None and not current.startswith(MARKER):
            raise SyncError(f"同名手工入口已存在：{relative}")
        if current != payload:
            writes[relative] = payload
    for filename, entry in sorted(entries.items()):
        relative = DESTINATIONS / filename
        if relative in roles or entry.suffix != ".toml" or entry.is_symlink() or not entry.is_file():
            continue
        with entry.open("rb") as handle:
            if handle.read(len(MARKER)) == MARKER:
                obsolete.append(relative)
    return writes, obsolete


def write_manifest(roles: dict[Path, tuple[Path, bytes]]) -> None:
    """记录已经核对的角色入口和内容摘要。

    @param roles 已发布并核对一致的入口。
    @returns 无返回值。
    """
    entries = {
        destination.as_posix(): {"source": source.as_posix(), "sha256": hashlib.sha256(payload).hexdigest()}
        for destination, (source, payload) in roles.items()
    }
    document = {"schemaVersion": 1, "entries": entries}
    payload = (json.dumps(document, ensure_ascii=False, indent=2, sort_keys=True) + "\n").encode("utf-8")
    destination = project_path(COMPILE / "generated-manifest.json")
    if not destination.is_file() or destination.read_bytes() != payload:
        atomic_write(destination, payload)


def sync(check_only: bool) -> None:
    """核对并按需同步项目入口，记录本次运行结果。

    @param check_only 为真时只校验已存在的角色入口。
    @returns 无返回值。
    """
    compile_directory = project_path(COMPILE, directory=True)
    compile_directory.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(compile_directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    now = datetime.now(timezone.utc)
    status = "failed"
    try:
        fcntl.flock(descriptor, fcntl.LOCK_EX)
        status_log = project_path(COMPILE / f"{now.date().isoformat()}.jsonl")
        try:
            roles = build_roles()
            writes, obsolete = entry_changes(roles)
            if check_only and (writes or obsolete):
                paths = ", ".join(str(path) for path in [*writes, *obsolete])
                raise SyncError(f"角色入口与源文件不一致：{paths}")
            if not check_only:
                for relative, payload in writes.items():
                    destination = project_path(relative)
                    destination.parent.mkdir(parents=True, exist_ok=True)
                    atomic_write(destination, payload)
                for relative in obsolete:
                    project_path(relative).unlink()
                if any(entry_changes(roles)):
                    raise SyncError("角色入口在同步期间发生变化，请重新同步。")
                write_manifest(roles)
            status = "passed"
        finally:
            event = {"timestamp": now.isoformat(), "operation": "check" if check_only else "sync", "status": status}
            with status_log.open("a", encoding="utf-8") as handle:
                handle.write(json.dumps(event, ensure_ascii=False) + "\n")
    finally:
        os.close(descriptor)
    print(f"Codex 角色入口{'校验' if check_only else '同步'}通过")


def main() -> int:
    """解析命令并返回同步或校验的退出状态。

    @returns 成功时返回 0，冲突、差异或文件错误时返回 1。
    """
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="校验角色入口，不修改入口和生成清单")
    args = parser.parse_args()
    try:
        sync(args.check)
    except (OSError, SyncError, UnicodeError) as error:
        print(f"Codex 角色入口处理失败：{error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
