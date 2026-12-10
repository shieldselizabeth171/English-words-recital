# LexiContext 词境 · 语境段落背单词

> **LexiContext** — *Master high-value vocabulary in real context.* An editorial-grade English vocabulary studio combining interactive passage reading, FSRS spaced-repetition flashcards, multi-syllabus intersection ranking, smart basic-word filtering, local dictionary support, and cross-device PWA sync.

面向所有希望高效扩充词汇量、通过**文本段落语境记忆 + 常规闪卡巩固**提升阅读与表达能力的学习者打造的开源英语词汇 Web 应用（PWA，支持 iPhone / iPad 添加到主屏幕离线使用，并支持通过 GitHub 私有 Gist 跨端同步）。

在线地址（Cloudflare Workers 全栈版，含免 Key AI 精读与网页抓取）：https://english-words-recital.shiwen-pages.workers.dev/  
GitHub Pages 静态镜像：https://shieldselizabeth171.github.io/English-words-recital/

## English Overview & Architecture

### Purpose
**LexiContext** is a Local-First contextual English vocabulary and passage-reading Progressive Web App (**React 19, TypeScript 5.8, Vite 6, Tailwind CSS v4**) built to move vocabulary study beyond isolated flashcards by unifying adaptive reading, cloze practice, and spaced repetition. Developed from everyday study workflows and used by classmates for daily review.

### Core Architecture & Code Map
- **Unified FSRS Spaced-Repetition Engine** ([`src/core/srsScheduler.ts`](src/core/srsScheduler.ts), [`src/context/VocabContext.tsx`](src/context/VocabContext.tsx)): Built on `ts-fsrs` so contextual passage reading, cloze drills, and flashcards update one shared memory schedule with adjustable daily review caps.
- **Multi-Syllabus Intersection & ROI Ranker** ([`src/core/wordbookRanker.ts`](src/core/wordbookRanker.ts), [`src/components/VocabFilterWorkbench.tsx`](src/components/VocabFilterWorkbench.tsx)): Ranks vocabulary across **8 exam syllabi** (Gaokao 3500, curated IELTS 3500, full IELTS, TOEFL, CET-4, CET-6, TEM-4, TEM-8) by cross-syllabus intersection and academic utility, combined with three-layer basic-word filtering and rapid screening.
- **Local-First Dictionary & Zero-Cost Cross-Device Sync** ([`src/core/dictionaryService.ts`](src/core/dictionaryService.ts), [`src/core/mdxImporter.ts`](src/core/mdxImporter.ts), [`src/storage/db.ts`](src/storage/db.ts), [`src/storage/gistSync.ts`](src/storage/gistSync.ts)): Includes a cleaned 19,600+ bilingual ECDICT lexicon, parses local `.mdx`/`.json`/`.tsv` dictionaries directly into browser **IndexedDB** with zero server upload, and synchronizes state across iOS, iPadOS, and desktop via bidirectional **GitHub Private Gist** sync at zero backend cost.
- **Dual Serverless AI & Reading API** ([`api-core/router.ts`](api-core/router.ts), [`api-core/generatePassage.ts`](api-core/generatePassage.ts), [`api-core/fetchUrl.ts`](api-core/fetchUrl.ts), [`api-core/urlSafety.ts`](api-core/urlSafety.ts), [`worker/src/index.ts`](worker/src/index.ts), [`api/`](api/)): Runtime-agnostic TypeScript API core deployed to both **Cloudflare Workers** and **Vercel**, supporting zero-key Cloudflare Workers AI fallback (`@cf/zai-org/glm-4.7-flash`), native Gemini REST API (`x-goog-api-key`), daily news feeds, and SSRF-safe Mozilla Readability extraction.

### Tech Stack & Verification
- **Development Workflow:** Built through a specification-driven AI-agent-assisted workflow (Antigravity), combining upfront schema/edge-case specification with automated Vitest suites and manual cross-device QA on iOS/iPadOS and desktop.
- **Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa`, `ts-fsrs`, IndexedDB (`idb`), Cloudflare Workers, Vercel.
- **Automated Checks:** **25 Vitest tests** across [`src/core/__tests__/`](src/core/__tests__/) and [`api-core/__tests__/`](api-core/__tests__/), paired with manual cross-device QA on iOS/iPadOS and desktop:

```bash
npm run typecheck && npm run typecheck:server && npm run test && npm run build
```

## 核心特性

- **段落语境 + 常规闪卡双模式联动**
  - **段落模式（三轨内容引擎）**：**今日专属精读**（支持免 Key Cloudflare Workers AI 公共兜底及个人 Gemini/OpenAI Key，将今日待背词按 8–10 词/篇分块编织为短文）+ **每日真实外刊 & URL 网页正文抓取** + **离线精选 12 篇与自选文本粘贴**。
  - **专注阅读交互**：支持「全部考纲词 / 仅今日所背词 / 纯净阅读」三档词形还原高亮（当日已学词亦保持高亮）、分句全段朗读（英/美音切换、0.8x/1.0x/1.15x 实时调速与本地语音自动回退）、点词查词、全段翻译、原段挖空自测与 FSRS 批量打卡。
  - **常规闪卡模式**：支持「今日计划 / 重点单词本专练 / 待背词列表」三队列切换；新单词出现时自动读出单词（支持 `R` 键重听、`Space` 翻面、`1–4` 评分、`S` 收藏、`K` 斩熟词），与段落模式共享同一份 FSRS 记忆曲线。
- **多词书勾选、智能过滤简单词与交叉排序**
  - 内置 8 本考纲词书：**高考 3500、雅思核心 3500 精编、雅思完整大词库、托福、大学四级（CET-4）、大学六级（CET-6）、英语专四（TEM-4）、英语专八（TEM-8）**，并支持导入自定义 TXT / CSV / JSON 词书。
  - 同时勾选多本词书时，按「命中词书重合数 × 学术实用优先级」自动排程；内置四档基础词过滤、30 秒测档和批量「斩熟词」，不再被基础简单词浪费时间。
- **重点单词本独立专练**：自动保留遇到单词时的原句语境与个人助记笔记，支持独立词卡强化训练。
- **新牛津词典本地导入 + 谷歌翻译**：默认内置基于 MIT 协议 `ECDICT` 清洗的 19,600+ 双语考纲词典；支持在「设置」中本地导入自备《新牛津英汉双解》`.mdx` / `.json` / `.tsv` 文件（仅存本机 IndexedDB，绝不上传），查词优先展示新牛津释义。
- **FSRS 科学抗遗忘、可调每日计划与打卡闭环**：基于 [`ts-fsrs`](https://github.com/open-spaced-repetition/ts-fsrs) 生成每日新词与复习计划，复习上限支持随时手动微调，避免学业忙日复习雪崩；当日新词与应复习词全部清零后自动弹出「今日打卡完成」结算页并倒计时跳回主页。
- **手机 & iPad 跨端同步**：Local-First IndexedDB + **GitHub 私有 Gist 双向同步**（仅需生成一个勾选 `gist` 权限的 Token，零服务器成本），同时支持 JSON 备份导入导出。

## 本地开发与构建

```bash
npm install
# （可选）重新拉取开源词库生成 public/data/
npm run build:data
# 启动开发服务器
npm run dev
# 运行类型检查、服务端检查、单元测试与生产构建
npm run typecheck && npm run typecheck:server && npm run test && npm run build
```

## 云端部署（可选 · Cloudflare Workers / Vercel）

核心背单词、词典点查与 FSRS 调度可纯静态运行；如需开启免 Key 公共 AI 每日短文与网页 URL 正文抓取，推荐使用 **Cloudflare Workers 一体化部署**（内置 `@cf/zai-org/glm-4.7-flash` 免费 Workers AI 兜底），也支持部署到 Vercel。详细步骤见 [docs/DEPLOY_SERVERLESS.md](./docs/DEPLOY_SERVERLESS.md)。

## 手机与 iPad 同步及安装指南

1. 在 iPhone / iPad 的 Safari 打开线上网址，点击底部分享按钮 → **「添加到主屏幕」**，即可像原生 App 一样全屏运行。
2. 前往 GitHub → `Settings` → `Developer settings` → `Personal access tokens (classic)`，生成一个**仅勾选 `gist` 权限**的 Token。
3. 在手机和 iPad 的「设置同步」页分别粘贴该 Token 并点击 **「立即双向同步」**，即可自动绑定同一个私有 Gist 存档。

## 开源协议

本项目基于 [GNU General Public License v3.0 (GPL-3.0)](./LICENSE) 协议开源；第三方开源组件与词库出处见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。