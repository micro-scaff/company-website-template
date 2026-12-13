# 项目 Agent

从仓库根的 [AGENTS.md](../AGENTS.md) 进入。项目实际边界与开发命令见[项目规则](rules/project.md)和[测试指南](../docs/testing/README.md)。

| 角色 | 适用任务 |
| --- | --- |
| [`main`](agents/main.md) | 需求和设计整理、工作分流、工单、验收与交付复核 |
| [`ui-designer`](agents/ui-designer.md) | 官网及管理端的页面布局、视觉与交互设计，交付实现规格和可验证的验收条件 |
| [`frontend`](agents/frontend.md) | Next.js 官网及 React/Vite 管理端的实现 |
| [`tester`](agents/tester.md) | 分层用例设计与独立验收 |
| [`reviewer`](agents/reviewer.md) | 对差异、调用方和验证证据做只读审查 |

## 发布和校验

角色源保存在 `agents/*.md`。每份文件用一级标题、单行调度描述和角色指令正文，文件名是 Codex 调度名。修改角色后从仓库根运行下列命令，生成 `.codex/agents/` 中同名的项目入口并检查差异。现有项目技能从 `.agents/skills/` 使用。

```sh
python3 -B agent-harness/scripts/sync-codex.py
python3 -B agent-harness/scripts/sync-codex.py --check
python3 -B -m unittest discover -s agent-harness/tests -v
```

维护脚本使用 Python 3.9+ 标准库，在 macOS 或其他支持文件锁的 Unix 环境运行。同步清单和 UTC 日期校验日志保存在本地 `log/compile/`。角色源、生成的 TOML 和 `template-lock.json` 随项目维护。可用的 Codex 角色入口由客户端在读取该项目配置的会话中加载。 [Codex 自定义子 Agent](https://learn.chatgpt.com/docs/agent-configuration/subagents?surface=app)

## 开发和恢复

按[开发流程](workflows/development.md)分流 Short 和 Standard，并按[任务记录与恢复](workflows/logging.md)维护账本。执行项参考[测试指南](../docs/testing/README.md)。

```sh
python3 -B agent-harness/scripts/run-log.py --help
python3 -B agent-harness/scripts/run-log.py list
```

从列表取得任务 ID 后，将其作为 `resume` 的参数。任务运行记录保存在本地 `log/runs/`。可共享的维护经验写入[项目参考索引](../log/reference/README.md)。

## 更新模板

从当前 Codex 配置目录打开 `project-agent-generator` 技能，按技能的 `preview`、`apply`、实际验证和 `record` 顺序同步。发布脚本的 `--check` 校验当前角色入口，模板 `record` 同时运行目录结构校验并更新 `template-lock.json`。
