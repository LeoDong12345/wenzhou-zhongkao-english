# HANDOVER — 浙江温州中考英语轻量备考 Web 工具

## 项目概览
- **定位**：面向浙江中考英语（全省统一命题，满分 120 分）的纯静态轻量备考工具，零后端、零月租，可直接部署到 Cloudflare Pages。
- **核心架构**：Vite + Tailwind CSS v4 + 原生 ES Modules（无重型前端框架），页面与数据彻底分离（`public/data/*.json` 运行时动态加载），学习记录全部保存在 `localStorage` 并支持 JSON 导出/导入备份。

## 当前状态（MVP v1.2 已完成：新增新概念 2 语法语块 3D 词云球）
- **状态**：已通过生产构建并推送至 GitHub `main`。
- **核心模块**：
  - [x] 基础入门模块（`#learn`）：词汇微闯关（5 词一关：先听先认 → 看英选汉四选一 → 通关徽章）+ 6 节浙江中考保底语法微课（`public/data/grammar_basics.json`）
  - [x] 语法语块 3D 词云球（`#chunks`）：`public/data/nce2_chunks.json`（示范 3 课共 18 句），按主/谓/宾/状/连拆成语块，每句独立渲染 3D 可旋转词云球，支持「语法漫游」「点球拼句」与自定义新概念 2 JSON 导入
  - [x] 模块 A：核心词三键快筛（认识 / 模糊 / 不会）+ 词形变化专项抽测（`public/data/vocab.json` 30 词）
  - [x] 模块 B：语篇挖空精练器「一鱼三吃」（选词/完形、词汇运用、语法填空，新增「🛟 新手扶手」开关支持作答前看中文大意与分步考点提示）
  - [x] 模块 C：今日统计、考点错误分布、一键重练今日错题、JSON 备份导出/导入恢复
  - [x] 护眼浅色/深色主题切换 + 移动优先四栏底部导航 + Web Speech API 朗读预留接口

## 本地开发与部署命令
```bash
npm install
npm run dev      # 启动本地开发预览
npm run build    # 生成 Cloudflare Pages 纯静态产物至 dist/
npm run preview  # 预览生产构建产物
```
- **Cloudflare Pages 构建配置**：Framework preset 选 `Vite`，Build command 为 `npm run build`，Build output directory 为 `dist`。

## 关键约定
- **数据命名空间**：`localStorage` 键名为 `zk_prep_v1::<subject>`（默认 `zk_prep_v1::english`），方便未来扩展语文/数学/科学。
- **新增题包方式**：将新 JSON 放入 `public/data/` 并在 `public/data/manifest.json` 注册即可，无需修改前端代码。

## 下一步待办
- 接入更多浙江中考历年真题与温州一模/二模 JSON 题包。
- 扩展阅读同义替换卡片模块（`synonym_cards`）与真人/AI 音频文件托管。
- 视需要扩展语文古诗文默写、科学化学方程式等其他中考科目。
