# 浙江温州中考英语 · 轻量备考 Web 工具（MVP v1）

面向**浙江中考英语（全省统一命题，满分 120 分）**的纯静态轻量备考工具。零后端、零数据库、零月租，页面与数据彻底分离，支持直接托管到 Cloudflare Pages。

## 核心闭环
- **模块 A · 核心词快筛与词形变化本**（`public/data/vocab.json`）：内置 30 个浙江中考高频易变形核心词，支持「认识 / 模糊 / 不会」三键快筛与「词形变化专项抽测」。
- **模块 B · 语篇挖空精练器（一鱼三吃）**（`public/data/passages.json`）：同一篇短文支持「选词/完形」「词汇运用（中文/首字母提示切换）」「语法填空」三模式无缝切换，提交后高亮错题并展示考点标签与解析。
- **模块 C · 今日统计与错题回炉**：统计已掌握词数、待复习错词与各考点错误分布，支持「一键重练错题」及 `localStorage` JSON 导出/导入备份。

## 本地运行
```bash
npm install
npm run dev      # 本地开发预览
npm run build    # 构建纯静态产物到 dist/
```

## Cloudflare Pages 一键部署
1. 在 [Cloudflare Dashboard](https://dash.cloudflare.com/) 进入 **Workers & Pages → Create → Pages → Connect to Git**。
2. 选择本仓库，配置：
   - **Production branch**: `main`
   - **Framework preset**: `Vite`
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
3. 点击 **Save and Deploy** 即可上线。

## 扩充题库（无需修改代码）
将新的词汇或语篇 JSON 放入 `public/data/`，并在 `public/data/manifest.json` 中注册即可自动加载。跨设备接力开发说明见 [HANDOVER.md](./HANDOVER.md)。
