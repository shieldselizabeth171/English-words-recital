# 部署 LexiContext 云端语境服务（可选）

LexiContext 的核心背单词、词典点查、FSRS 曲线和 GitHub Pages 前端**无需服务器即可 100% 离线/纯静态运行**。  
如果你想让所有访客**免填自己的 API Key**就能直接体验「AI 每日千人千面精读」与「粘贴任意英文网页 URL 一键抓取正文」，可以任选 **Vercel**（最省心，前后端一体）或 **Cloudflare Workers**（仅托管 API，免费额度 10 万次/天）部署。

---

## 需要配置的环境变量

两个平台共用同一套环境变量名称：

| 变量名 | 必填 | 示例值 / 说明 |
| :--- | :--- | :--- |
| `LLM_API_KEY` | **是**（启用公共 AI 时） | 站长提供的 Google Gemini（`AQ.` / `AIza`）、DeepSeek 或 OpenAI API Key |
| `LLM_BASE_URL` | 否 | 默认 `https://generativelanguage.googleapis.com/v1beta` |
| `LLM_MODEL` | 否 | 默认 `gemini-3.5-flash-lite` |
| `PUBLIC_DAILY_LIMIT` | 否 | 每个访客每天免费 AI 短文额度，默认 `5`（防刷限流；用户填入自己 Key 时无限制） |
| `QUOTA_SECRET` | 推荐 | 任意 32 位以上随机字符串，用于签发防篡改配额凭证（未填时回退用 `LLM_API_KEY`） |
| `ALLOWED_ORIGINS` | 推荐 | 逗号分隔的允许跨域前端域名，例如 `https://shieldselizabeth171.github.io` |

---

## 方案 A：Vercel 一体化部署（推荐，3 分钟）

1. 登录 [Vercel](https://vercel.com/new)，导入当前 GitHub 仓库 `English-words-recital`。
2. Framework Preset 保持 `Vite`（根目录已配置好 `vercel.json` 和 `api/*.ts`，系统会自动识别前端 + `/api/*` 云函数）。
3. 在 **Environment Variables** 中填入上表的 `LLM_API_KEY`、`QUOTA_SECRET`、`ALLOWED_ORIGINS`。
4. 点击 **Deploy**。部署成功后你直接获得一个独立域名（例如 `https://your-project.vercel.app`），打开即内置全部云端 AI 与网页抓取功能。
5. （可选）如果你仍然想用原来的 GitHub Pages 地址访问，只需在前端「设置同步 → 云端语境服务地址」填入这个 Vercel 域名即可复用同一个后端。

---

## 方案 B：Cloudflare Workers 仅部署 API（配合 GitHub Pages）

1. 确保已安装并登录 Wrangler：`npm i -g wrangler && wrangler login`（或直接在 Cloudflare 控制台关联仓库 `worker/` 目录）。
2. 检查 [worker/wrangler.toml](../worker/wrangler.toml) 中的 `ALLOWED_ORIGINS` 是否包含你的 GitHub Pages 域名（默认已填 `https://shieldselizabeth171.github.io`）。
3. 在 `worker/` 目录下设置敏感密钥并发布：
   ```bash
   cd worker
   npx wrangler secret put LLM_API_KEY
   npx wrangler secret put QUOTA_SECRET
   npx wrangler deploy
   ```
4. 复制部署后获得的 `https://lexicontext-api.<你的子域>.workers.dev`，填入前端 **「设置同步 → 云端语境服务地址」**，或写入仓库 Secrets / GitHub Actions 变量 `VITE_API_BASE_URL` 后重新构建即可让全站访客默认直连。
