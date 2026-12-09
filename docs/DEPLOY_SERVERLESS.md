# 部署 LexiContext 云端语境服务（可选）

LexiContext 的核心背单词、词典点查、FSRS 曲线和 GitHub Pages 前端**无需服务器即可 100% 离线/纯静态运行**。  
如果你想让所有访客**免填自己的 API Key**就能直接体验「AI 每日千人千面精读」与「粘贴任意英文网页 URL 一键抓取正文」，推荐直接关联仓库部署到 **Cloudflare Workers** —— **已内置免费 Cloudflare Workers AI 兜底，不需要任何外部 API Key 即可开箱即用**。

---

## 工作原理与 AI 优先级

1. **访客填写个人 API Key**：在前端「设置同步」里填了自己 Key 的用户，浏览器直连对应大模型（无限制，不扣站长额度）。
2. **站长配置外部 `LLM_API_KEY`（可选）**：如果在服务端 Secrets 里配置了 `LLM_API_KEY`（如 Gemini、DeepSeek），公共请求优先使用该接口（每天按 Cookie/Token 限流默认 `5 篇/天`）。
3. **默认内置免费 Cloudflare Workers AI（零密钥开箱即用）**：当未填 `LLM_API_KEY` 时，自动调用根目录 [wrangler.toml](../wrangler.toml) 绑定的免费 `[ai]` 服务（`@cf/zai-org/glm-4.7-flash`，Cloudflare 免费套餐每天自带 10,000 Neurons 额度，可满足数百篇短文生成）。

---

## 方案 A：Cloudflare Workers 一体化部署（推荐 · 零密钥关联 GitHub 仓库）

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左侧进入 **Workers & Pages** → 点击 **Create** → 选择 **Import a repository**，授权并选中仓库 `shieldselizabeth171/English-words-recital`。
2. 确认构建参数如下：
   - **Project name**：`english-words-recital`（必须与根目录 [wrangler.toml](../wrangler.toml) 中的 `name` 一致）
   - **Build command**：`npm run build`
   - **Deploy command**：`npx wrangler deploy`（保持默认）
   - **Root directory**：`/`（保持默认根目录，不要填 `/worker`）
3. 点击 **Save and Deploy** 等待约 1 分钟构建完成，**无需填任何 API Key** 即直接上线！
4. 验证部署：访问 `https://english-words-recital.<你的子域>.workers.dev/api/health`（本仓库线上地址：`https://english-words-recital.shiwen-pages.workers.dev/api/health`），若返回 `{"ok":true,"aiConfigured":true,"aiProvider":"cloudflare-workers-ai",...}` 即代表前后端与免费 AI 均已就绪。
5. （可选进阶）：如果你后续想把公共模型切换为 Google Gemini / DeepSeek，或加固防刷凭证，进入 Worker → **Settings → Variables and Secrets → Add** 添加 `QUOTA_SECRET`（Type 选 **Secret**，32 位随机字符）和 `LLM_API_KEY`（Type 选 **Secret**）即可。
6. （可选）原 GitHub Pages 工作流 [.github/workflows/deploy.yml](../.github/workflows/deploy.yml) 已默认配置 `VITE_API_BASE_URL=https://english-words-recital.shiwen-pages.workers.dev`；如需改用其他后端地址，可在 GitHub 仓库配置变量 `VITE_API_BASE_URL` 覆盖后重新构建，或在网页「设置同步 → 云端语境服务地址」填入对应域名。

---

## 方案 B：Vercel 一体化部署（需配 `LLM_API_KEY`）

1. 登录 [Vercel](https://vercel.com/new)，导入当前 GitHub 仓库 `English-words-recital`。
2. Framework Preset 保持 `Vite`（根目录已配置好 [vercel.json](../vercel.json) 和 [api/](../api)）。
3. 在 **Environment Variables** 中填入 `LLM_API_KEY`、`QUOTA_SECRET`。
4. 点击 **Deploy** 即可获得一体化域名（如 `https://your-project.vercel.app`）。

---

## 方案 C：本地 CLI 仅部署 API Worker

如果仅想用命令行把 API 部署到 Cloudflare Workers（配合纯 GitHub Pages 前端），可在 [worker/](../worker) 目录执行：

```bash
cd worker
npx wrangler deploy
# 若后续需要自定义外部大模型或配额密钥（可选）：
# npx wrangler secret put LLM_API_KEY
# npx wrangler secret put QUOTA_SECRET
```
