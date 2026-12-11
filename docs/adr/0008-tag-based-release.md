# ADR-0008: Tag 触发发布 + 环境审批

- 状态: Accepted
- 日期: 2026-12-09
- 决策者: 8bitkevin

## 背景

此前 release workflow 在每次 push master 时触发并直接发布，缺少测试门禁与人工确认。

## 决策

- 发布 workflow 只由 `v*` tag 或手动 `workflow_dispatch` 触发。
- Windows/Mac/Linux 发布 job 绑定 GitHub `release` environment。
- 环境要求 `8bitkevin` 人工审批后才能继续。
- 工作流声明 `permissions: contents: write`，仅发布任务需要写权限。

## 后果

- 普通 push 不会产生 Release。
- 发布需要显式打 tag + 审批，降低误发布风险。
- 需要维护 tag 命名与版本号一致。

## 备选

- 继续 push master 发布：容易误发布。
- 纯手动本地发布：缺少 CI 可追溯性。
