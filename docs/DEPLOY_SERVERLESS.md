# 部署 LexiContext 云端语境服务（可选）

LexiContext 的核心背单词、词典点查、FSRS 曲线和 GitHub Pages 前端**无需服务器即可 100% 离线/纯静态运行**。  
如果你想让所有访客**免填自己的 API Key**就能直接体验「AI 每日千人千面精读」与「粘贴任意英文网页 URL 一键抓取正文」，推荐通过 **Cloudflare Workers 一体化部署**（直接关联本仓库，前端 + `/api/*` 同域托管，免费额度每天 10 万次请求），也兼容 **Vercel**。

---

## 需要配置的环境变量

| 变量名 | 必填 | 配置位置 | 示例值 / 说明 |
| :--- | :--- | :--- | :--- |
| `LLM_API_KEY` | **是**（启用公共 AI 时） | Secret（加密密钥） | 站长提供的 Google Gemini（`AQ.` / `AIza`）、DeepSeek 或 OpenAI API Key |
| `QUOTA_SECRET` | 推荐 | Secret（加密密钥） | 任意 32 位以上随机字符串，用于签发防篡改配额凭证（未填时回退用 `LLM_API_KEY`） |
| `LLM_BASE_URL` | 否 | 已写入配置文件 | 默认 `https://generativelanguage.googleapis.com/v1beta` |
| `LLM_MODEL` | 否 | 已写入配置文件 | 默认 `gemini-3.5-flash-lite` |
| `PUBLIC_DAILY_LIMIT` | 否 | 已写入配置文件 | 每个访客每天免费 AI 短文额度，默认 `5`（用户填入自己 Key 时无限制） |
| `ALLOWED_ORIGINS` | 否 | 已写入配置文件 | 允许跨域调用的额外前端域名，默认已包含 `https://shieldselizabeth171.github.io` |

---

## 方案 A：Cloudflare Workers 一体化部署（推荐 · 控制台直接关联 GitHub 仓库）

根目录 [wrangler.toml](../wrangler.toml) 已配置好 **Static Assets（前端 SPA） + `/api/*`（Worker 云函数）** 同域托管规则，推送代码或每日 GitHub Actions 自动刷新新闻快照都会自动同步上线。

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左侧进入 **Workers & Pages** → 点击 **Create** → 选择 **Import a repository**，授权并选中仓库 `shieldselizabeth171/English-words-recital`。
2. 确认构建参数如下：
   - **Project name**：`lexicontext`（必须与根目录 [wrangler.toml](../wrangler.toml) 中的 `name` 一致）
   - **Build command**：`npm run build`
   - **Deploy command**：`npx wrangler deploy`（保持默认）
   - **Root directory**：`/`（保持根目录默认，不要填 `/worker`）
3. 点击 **Save and Deploy** 完成首次发布。
4. **配置运行期密钥（关键，不要填在 Build Variables 里）**：进入刚创建好的 Worker → **Settings → Variables and Secrets → Add**：
   - 添加 `LLM_API_KEY`（Type 必须选 **Secret**），填入你的模型 Key；
   - 添加 `QUOTA_SECRET`（Type 必须选 **Secret**），填入任意 32 位随机字符；
   - 点击 **Deploy** 使密钥生效。
5. 验证部署：访问 `https://lexicontext.<你的子域>.workers.dev/api/health`，返回 `{"ok":true,"aiConfigured":true,...}` 即代表全站前后端均已就绪；直接打开根域名即可使用。
6. （可选）如果你还希望原 GitHub Pages 地址默认直连这个 Workers 后端，在 GitHub 仓库配置环境变量 `VITE_API_BASE_URL=https://lexicontext.<你的子域>.workers.dev` 重新构建，或在网页「设置同步 → 云端语境服务地址」填入该域名即可。

---

## 方案 B：Vercel 一体化部署（备选）

1. 登录 [Vercel](https://vercel.com/new)，导入当前 GitHub 仓库 `English-words-recital`。
2. Framework Preset 保持 `Vite`（根目录已配置好 [vercel.json](../vercel.json) 和 [api/](../api)）。
3. 在 **Environment Variables** 中填入 `LLM_API_KEY`、`QUOTA_SECRET`。
4. 点击 **Deploy** 即可获得一体化域名（如 `https://your-project.vercel.app`）。

---

## 方案 C：本地 CLI 仅部署 API Worker

如果仅想用命令行把 API 部署到 Cloudflare Workers（配合纯 GitHub Pages 前端），可在 [worker/](../worker) 目录执行：

```bash
cd worker
npx wrangler secret put LLM_API_KEY
npx wrangler secret put QUOTA_SECRET
npx wrangler deploy
```
