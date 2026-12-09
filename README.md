# LexiContext 词境 · 语境段落背单词

> **LexiContext** — *Master high-value vocabulary in real context.* An editorial-grade English vocabulary studio combining interactive passage reading, FSRS spaced-repetition flashcards, multi-syllabus intersection ranking, smart basic-word filtering, local dictionary support, and cross-device PWA sync.

面向所有希望高效扩充词汇量、通过**文本段落语境记忆 + 常规闪卡巩固**提升阅读与表达能力的学习者打造的开源英语词汇 Web 应用（PWA，支持 iPhone / iPad 添加到主屏幕离线使用，并支持通过 GitHub 私有 Gist 跨端同步）。

在线地址（Cloudflare Workers 全栈版，含免 Key AI 精读与网页抓取）：https://english-words-recital.shiwen-pages.workers.dev/  
GitHub Pages 静态镜像：https://shieldselizabeth171.github.io/English-words-recital/

## 核心特性

- **段落语境 + 常规闪卡双模式联动**
  - **段落模式（三合一内容源）**：内置 12 篇外刊思辨短文 + 粘贴任意英文段落自动词形还原并高亮考纲词 + 可选填入自带大模型 API Key，将今日待背词/重点词一键串写成流畅英文段落。
  - 段落内点击任意词即时查看音标、英/美真人与语音朗读、双语释义、谷歌查词/整句翻译，并一键加入「重点单词本」或「待背词列表」。
  - **常规闪卡模式**：支持「今日计划 / 重点单词本专练 / 待背词列表」三队列切换，与段落模式共享同一份 FSRS 记忆曲线。
- **多词书勾选、智能过滤简单词与交叉排序**
  - 内置 8 本考纲词书：**高考 3500、雅思核心 3500 精编、雅思完整大词库、托福、大学四级（CET-4）、大学六级（CET-6）、英语专四（TEM-4）、英语专八（TEM-8）**，并支持导入自定义 TXT / CSV / JSON 词书。
  - 同时勾选多本词书时，按「命中词书重合数 × 学术实用优先级」自动排程；内置四档基础词过滤、30 秒测档和批量「斩熟词」，不再被基础简单词浪费时间。
- **重点单词本独立专练**：自动保留遇到单词时的原句语境与个人助记笔记，支持独立词卡强化训练。
- **新牛津词典本地导入 + 谷歌翻译**：默认内置基于 MIT 协议 `ECDICT` 清洗的 19,600+ 双语考纲词典；支持在「设置」中本地导入自备《新牛津英汉双解》`.mdx` / `.json` / `.tsv` 文件（仅存本机 IndexedDB，绝不上传），查词优先展示新牛津释义。
- **FSRS 科学抗遗忘与可调每日计划**：基于 [`ts-fsrs`](https://github.com/open-spaced-repetition/ts-fsrs) 生成每日新词与复习计划，复习词数上限支持随时手动微调，避免高三学业忙日复习雪崩。
- **手机 & iPad 跨端同步**：Local-First IndexedDB + **GitHub 私有 Gist 双向同步**（仅需生成一个勾选 `gist` 权限的 Token，零服务器成本），同时支持 JSON 备份导入导出。

## 本地开发与构建

```bash
npm install
# （可选）重新拉取开源词库生成 public/data/
npm run build:data
# 启动开发服务器
npm run dev
# 运行单元测试、类型检查与生产构建
npm run typecheck && npm run test && npm run build
```

## 手机与 iPad 同步及安装指南

1. 在 iPhone / iPad 的 Safari 打开线上网址，点击底部分享按钮 → **「添加到主屏幕」**，即可像原生 App 一样全屏运行。
2. 前往 GitHub → `Settings` → `Developer settings` → `Personal access tokens (classic)`，生成一个**仅勾选 `gist` 权限**的 Token。
3. 在手机和 iPad 的「设置同步」页分别粘贴该 Token 并点击 **「立即双向同步」**，即可自动绑定同一个私有 Gist 存档。

## 开源协议

本项目基于 [GNU General Public License v3.0 (GPL-3.0)](./LICENSE) 协议开源；第三方开源组件与词库出处见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。