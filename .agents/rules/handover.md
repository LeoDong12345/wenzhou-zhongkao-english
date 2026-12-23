# 跨设备接力开发规范（Handover Rule）

本仓库用于在多台电脑之间通过 Git 接力开发「浙江温州中考英语轻量备考 Web 工具」。

## 会话开始时必须执行
1. 首先阅读根目录的 `HANDOVER.md`，了解当前项目状态、已完成里程碑、技术约束与待办事项。
2. 如需修改数据文件，严格遵循 `public/data/manifest.json`、`public/data/vocab.json` 与 `public/data/passages.json` 的 Schema 约定，保持「页面与数据彻底分离」。

## 会话结束前必须执行
1. 运行 `npm run build` 确保纯静态构建产物（`dist/`）无报错。
2. 更新根目录 `HANDOVER.md`：
   - 记录本次新增或修改的功能与文件；
   - 更新「下一步待办」与已知问题；
   - 保持记录简明、可操作，方便另一台设备无缝继续。
3. 切勿将 `node_modules/`、`dist/` 或 `.env` 提交到 Git。
