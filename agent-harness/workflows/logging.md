# 任务记录与恢复

已授权的实施在首批改动前建立或恢复任务。编排者统一管理任务 ID、Git 基线、阶段、工单、回执及交付。根会话代编排时使用同一任务。任务 ID 创建后保持稳定，每个任务的运行资料位于 `log/runs/<任务 ID>/`。

## 开立、查询与恢复

从仓库根执行以下命令。需要任务 ID 的步骤使用 `project_run_id`，先将它设为实际任务 ID。参数详情见脚本的 `--help`。

```sh
python3 agent-harness/scripts/run-log.py open "检查官网语言切换" --mode short
python3 agent-harness/scripts/run-log.py list --active
python3 agent-harness/scripts/run-log.py show "$project_run_id"
python3 agent-harness/scripts/run-log.py record "$project_run_id" phase --data '{"phase":"implemented"}'
python3 agent-harness/scripts/run-log.py resume "$project_run_id"
```

- 开立时核对项目根、当前提交、初始工作区与任务目标。一次使用同一任务 ID 关联方案、实施、验证及审查回执。
- 并行角色按工单回报，编排者追加事件。先用 `work-order` 登记工单，再用 `receipt` 回报，两类事件均填写 `work_order_id`。多行证据可用 `--data-file` 从 JSON 文件读入。任务账本使用 JSONL，状态、工单、回执及文档从账本派生。使用脚本记录和恢复，由账本重建缺失的派生文件。
- 跨会话继续时使用已给出的任务 ID。只有一个可继续任务时可以使用无参数的 `resume`。多个候选时先由根会话请用户选择。恢复后核对原基线、当前差异、未完成工单和验收状态，再运行受影响的检查。

## 记录内容和证据

| 内容 | 记录字段或位置 |
| --- | --- |
| 阶段与基线 | 任务模式、目标、提交、工作区状态、阶段变化及阻塞。 |
| 技术方案 | 保存到[方案归档](../../docs/design/README.md)，账本记录摘要与项目相对链接。 |
| 工单 | 派生至 `work-orders/`。记录任务和工单 ID、必读资料、可写路径、依赖、验收条件。 |
| 实施回执 | 记录工单 ID、批次、改动路径、实际检查、已知风险和后续事项。 |
| 验收证据 | 汇总至 `docs/verification.md`。记录验收项、运行目录、命令或浏览器操作、前置条件、实际结果和证据。 |
| 审查与交付 | 记录问题的位置、触发条件、影响、修复和复验。交付摘要包含最终差异、验收状态和未完成事项。 |

Short 至少记录简要方案、验证和交付摘要。Standard 保存定稿需求与方案链接、用例设计、工单、独立验收和审查回执。验收条件写入定稿需求或工单，执行证据按实际结果追加。

任务运行资料留在本地。`log/compile/` 保存按 UTC 日期生成的同步与校验记录，启用生命周期记录时由 `log/codex/` 保存对应事件摘要。日志使用项目相对路径和脱敏摘要，凭据、环境变量值、原始命令输出及完整会话留在各自来源。可以随项目维护的结论汇总在[维护记录索引](../../log/reference/README.md)。
