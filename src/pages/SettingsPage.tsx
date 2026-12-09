import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Cloud,
  Download,
  Globe,
  RefreshCw,
  Sparkles,
  Target,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EditorialRule,
  Input,
  SegmentedTabs,
} from '../components/ui';
import { useVocab } from '../context/VocabContext';
import {
  callLlmText,
  fetchAvailableModels,
  probeCloudApiHealth,
} from '../core/aiPassageGenerator';
import { parseLocalDictionaryFile } from '../core/mdxImporter';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    dailyPlan,
    syncStatus,
    syncMessage,
    updateSettings,
    installCustomDictionary,
    removeCustomDictionary,
    syncNow,
    exportBackupJson,
    importBackupJson,
    showToast,
  } = useVocab();

  const dictFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  const [dictImporting, setDictImporting] = useState(false);
  const [dictStatusMsg, setDictStatusMsg] = useState('');
  const [dictError, setDictError] = useState<string | null>(null);
  const [llmTesting, setLlmTesting] = useState(false);
  const [llmTestResult, setLlmTestResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [cloudTesting, setCloudTesting] = useState(false);
  const [cloudTestResult, setCloudTestResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const LLM_PRESETS = [
    {
      label: 'Gemini 3.5 Flash-Lite（免费推荐）',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.5-flash-lite',
    },
    {
      label: 'Gemini 3.8 Flash（免费更强）',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      model: 'gemini-3.8-flash',
    },
    {
      label: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
    },
    {
      label: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o-mini',
    },
  ];

  const handleTestLlm = async () => {
    const apiKey = settings.llmApiKey.trim();
    const baseUrl = (settings.llmBaseUrl || '').trim();
    const model = (settings.llmModel || '').trim();
    if (!apiKey || !baseUrl || !model) {
      setLlmTestResult({ ok: false, msg: '请先选择预设并粘贴你的 API Key。' });
      return;
    }
    setLlmTesting(true);
    setLlmTestResult(null);
    try {
      await callLlmText({
        baseUrl,
        apiKey,
        model,
        userPrompt: 'Reply OK',
        maxTokens: 16,
      });
      setLlmTestResult({ ok: true, msg: '连接成功！现在可以去「段落语境」一键生成专属短文了。' });
    } catch (err) {
      setLlmTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '连接失败，请检查网络或 API Key。',
      });
    } finally {
      setLlmTesting(false);
    }
  };

  const handleFetchModels = async () => {
    const apiKey = settings.llmApiKey.trim();
    const baseUrl = (settings.llmBaseUrl || '').trim();
    if (!apiKey) {
      setLlmTestResult({ ok: false, msg: '请先填写 API Key 再拉取可用模型列表。' });
      return;
    }
    setFetchingModels(true);
    setLlmTestResult(null);
    try {
      const models = await fetchAvailableModels(baseUrl, apiKey);
      setAvailableModels(models);
      if (models.length === 0) {
        setLlmTestResult({ ok: false, msg: '未返回可用对话模型，请检查权限或手动输入模型名。' });
      } else {
        setLlmTestResult({ ok: true, msg: `已拉取 ${models.length} 个可用模型，点击下方标签即可填入。` });
      }
    } catch (err) {
      setLlmTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : '拉取模型列表失败。',
      });
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestCloudService = async () => {
    setCloudTesting(true);
    setCloudTestResult(null);
    try {
      const health = await probeCloudApiHealth(settings);
      if (!health || !health.ok) {
        setCloudTestResult({
          ok: false,
          msg: '无法连接到云端服务地址（请确认已按 Vercel / Cloudflare Workers 指引部署，或检查跨域域名配置）。',
        });
      } else if (!health.aiConfigured) {
        setCloudTestResult({
          ok: true,
          msg: '已连上网页抓取与实时外刊服务，但站长尚未设置公共 LLM_API_KEY（可填个人 Key 使用 AI）。',
        });
      } else {
        const rem = health.quota ? `${health.quota.remaining}/${health.quota.limit}` : `${health.dailyLimit}/${health.dailyLimit}`;
        setCloudTestResult({
          ok: true,
          msg: `云端服务就绪！公共 AI 今日剩余额度 ${rem}，且已支持任意网页抓取。`,
        });
      }
    } finally {
      setCloudTesting(false);
    }
  };

  const handleImportNewOxford = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDictError(null);
    setDictImporting(true);
    setDictStatusMsg('正在读取词典文件…');
    try {
      const { sourceName, entries } = await parseLocalDictionaryFile(file, (msg) =>
        setDictStatusMsg(msg)
      );
      setDictStatusMsg(`解析成功（${entries.length.toLocaleString()} 条），正在写入本机索引…`);
      await installCustomDictionary(sourceName, entries, (saved, total) => {
        setDictStatusMsg(`写入本地 IndexedDB：${saved.toLocaleString()} / ${total.toLocaleString()}`);
      });
      setDictStatusMsg('');
    } catch (err) {
      setDictError(err instanceof Error ? err.message : '导入词典失败');
    } finally {
      setDictImporting(false);
      if (dictFileRef.current) dictFileRef.current.value = '';
    }
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lexicontext-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出本地 JSON 学习备份');
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importBackupJson(text);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入备份失败');
    } finally {
      if (backupFileRef.current) backupFileRef.current.value = '';
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
      <Card variant="topped" className="p-5 sm:p-6 space-y-1.5">
        <div className="font-mono-label text-[10.5px] text-[var(--accent-forest)]">
          PREFERENCES &amp; SYNCHRONIZATION
        </div>
        <h1 className="font-editorial text-2xl sm:text-[28px] font-medium text-[var(--ink-primary)] tracking-tight">
          学习计划、新牛津词典与跨端同步设置
        </h1>
        <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
          所有学习记录与本地导入的词典均保存在你的设备中，支持通过 GitHub 私有 Gist 在手机与 iPad 间双向同步。
        </p>
      </Card>

      {/* 01. Study Plan & Learning Goal */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] flex items-center gap-2">
            <Target className="w-4 h-4 text-[var(--accent-forest)]" />
            每日背诵计划与学习目标
          </h2>
          <Badge variant="neutral" mono>
            01
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">
              每日新学单词个数（当前：{settings.dailyNewLimit} 词）
            </label>
            <Input
              type="number"
              min={5}
              max={150}
              value={settings.dailyNewLimit}
              onChange={(e) =>
                updateSettings({
                  dailyNewLimit: Math.max(1, Math.min(200, Number(e.target.value) || 20)),
                })
              }
              className="text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">
              每日复习词数上限（留空则由 FSRS 自动建议：{dailyPlan.suggestedReviewLimit} 词）
            </label>
            <div className="flex gap-2">
              <Input
                type="number"
                min={0}
                max={300}
                placeholder={`自动 (${dailyPlan.suggestedReviewLimit})`}
                value={settings.dailyReviewLimitOverride ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  updateSettings({
                    dailyReviewLimitOverride: val === '' ? null : Math.max(0, Number(val) || 0),
                  });
                }}
                className="flex-1 text-sm"
              />
              {settings.dailyReviewLimitOverride !== null && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => updateSettings({ dailyReviewLimitOverride: null })}
                >
                  恢复自动
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">学习目标名称</label>
            <Input
              type="text"
              value={settings.hkuGoalTitle}
              onChange={(e) => updateSettings({ hkuGoalTitle: e.target.value })}
              className="text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">目标日期</label>
            <Input
              type="date"
              value={settings.hkuTargetDate}
              onChange={(e) => updateSettings({ hkuTargetDate: e.target.value })}
              className="text-sm"
            />
          </div>
        </div>

        <EditorialRule />

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <span className="text-xs text-[var(--ink-secondary)]">
            默认发音口音偏好（支持英音 / 美音切换）
          </span>
          <SegmentedTabs
            variant="forest"
            value={settings.preferredAccent}
            onChange={(acc) => updateSettings({ preferredAccent: acc })}
            items={[
              { id: 'uk', label: '英式英语 (UK)' },
              { id: 'us', label: '美式英语 (US)' },
            ]}
          />
        </div>
      </Card>

      {/* 02. Phone & iPad Cross-device Sync (GitHub Private Gist) */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[var(--accent-forest)]" />
              手机与 iPad 跨端同步（GitHub 私有 Gist）
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
              无需服务器，永久免费：前往 GitHub → Settings → Developer settings → Personal access tokens (classic) 生成一个<strong>仅勾选 <code>gist</code> 权限</strong>的 Token，在手机和 iPad 上分别粘贴并点击「立即双向同步」即可自动关联同一份私有云存档。
            </p>
          </div>
          <Badge variant="neutral" mono>
            02
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-[var(--ink-secondary)] block">
              GitHub Token（仅需 gist 权限）
            </label>
            <Input
              type="password"
              value={settings.gistToken}
              onChange={(e) => updateSettings({ gistToken: e.target.value })}
              placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--ink-secondary)] block">
              Gist ID（留空将自动查找/创建）
            </label>
            <Input
              type="text"
              value={settings.gistId}
              onChange={(e) => updateSettings({ gistId: e.target.value })}
              placeholder="首次同步后自动填充"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoSync}
              onChange={(e) => updateSettings({ autoSync: e.target.checked })}
              className="accent-[var(--accent-forest)]"
            />
            打开网页时自动从 Gist 拉取并合并最新进度
          </label>

          <Button
            variant="primary"
            size="sm"
            disabled={syncStatus === 'syncing'}
            onClick={() => syncNow(false)}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            {syncStatus === 'syncing' ? '正在同步…' : '立即双向同步'}
          </Button>
        </div>

        {syncMessage && (
          <p
            className={`text-xs ${
              syncStatus === 'error' ? 'text-[var(--accent-rose-ink)]' : 'text-[var(--accent-forest)]'
            }`}
          >
            {syncMessage}
          </p>
        )}

        <EditorialRule />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[var(--ink-muted)]">本地文件备份（离线兜底）</span>
          <div className="flex items-center gap-2">
            <Button variant="subtle" size="xs" onClick={handleDownloadBackup}>
              <Download className="w-3.5 h-3.5" /> 导出 JSON 备份
            </Button>
            <input
              ref={backupFileRef}
              type="file"
              accept=".json"
              onChange={handleRestoreBackup}
              className="hidden"
            />
            <Button variant="secondary" size="xs" onClick={() => backupFileRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" /> 导入恢复
            </Button>
          </div>
        </div>
      </Card>

      {/* 03. Local New Oxford Dictionary Importer */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--accent-forest)]" />
              本地导入《新牛津英汉双解》词典
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              为遵守版权规范，网站默认内置 MIT 协议的开源双语考纲词典（19,600+ 词条）。如果你本机已有《新牛津英汉双解大词典》的 <code>.mdx</code>（未加密 zlib 版）或转换后的 <code>.json</code> / <code>.tsv</code> 词典文件，可在此直接导入浏览器本地 IndexedDB（绝不上传服务器），查词与闪卡将自动优先展示新牛津释义。
            </p>
          </div>
          <Badge variant="neutral" mono>
            03
          </Badge>
        </div>

        {settings.customDictCount > 0 ? (
          <div className="rounded-[6px] bg-[var(--accent-forest-soft)] border border-[var(--accent-forest)]/30 p-3.5 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-xs font-semibold text-[var(--accent-forest)]">
                已装载：{settings.customDictName}
              </div>
              <div className="font-mono text-[11px] text-[var(--ink-secondary)] tabular-nums mt-0.5">
                本地索引共 {settings.customDictCount.toLocaleString()} 条释义
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.preferCustomDict}
                  onChange={(e) => updateSettings({ preferCustomDict: e.target.checked })}
                  className="accent-[var(--accent-forest)]"
                />
                查词优先展示
              </label>
              <Button variant="rose" size="xs" onClick={removeCustomDictionary}>
                <Trash2 className="w-3.5 h-3.5" /> 清除
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex items-center gap-3 flex-wrap">
          <input
            ref={dictFileRef}
            type="file"
            accept=".mdx,.json,.tsv,.csv,.txt"
            onChange={handleImportNewOxford}
            className="hidden"
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={dictImporting}
            onClick={() => dictFileRef.current?.click()}
          >
            <Upload className="w-3.5 h-3.5" />
            {dictImporting ? '正在导入词典…' : '选择本地新牛津词典文件 (.mdx / .json / .tsv)'}
          </Button>
          {dictStatusMsg && <span className="text-xs text-[var(--accent-forest)]">{dictStatusMsg}</span>}
        </div>
        {dictError && <p className="text-xs text-[var(--accent-rose-ink)]">{dictError}</p>}
      </Card>

      {/* 04. Google Translate & Optional AI Passage Generator */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-editorial text-lg font-medium text-[var(--ink-primary)] flex items-center gap-2">
            <Globe className="w-4 h-4 text-[var(--accent-slate)]" />
            谷歌翻译与 AI 专属短文接口（可选）
          </h2>
          <Badge variant="neutral" mono>
            04
          </Badge>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[var(--ink-secondary)] block">
            谷歌翻译自定义代理/端点（留空默认启用免 Key 快捷查译 + 谷歌外链兜底）
          </label>
          <Input
            type="url"
            value={settings.translateEndpoint}
            onChange={(e) => updateSettings({ translateEndpoint: e.target.value })}
            placeholder="留空即可，或填自建翻译接口如 https://your-worker.dev/translate?q={text}"
          />
        </div>

        <EditorialRule />

        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
              大模型 API 配置（仅用于「段落模式 → AI 串词生成短文」，Key 仅存本机）
            </div>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-[var(--accent-forest)] underline"
            >
              免费领取 Gemini API Key →
            </a>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <span className="text-[11px] text-[var(--ink-muted)]">一键填入预设：</span>
            {LLM_PRESETS.map((preset) => {
              const active =
                settings.llmBaseUrl === preset.baseUrl && settings.llmModel === preset.model;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    updateSettings({ llmBaseUrl: preset.baseUrl, llmModel: preset.model });
                    setLlmTestResult(null);
                    showToast(`已填入 ${preset.label} 配置，请粘贴 API Key`);
                  }}
                  className={`btn-tactile text-xs px-2.5 py-1 rounded-[6px] border cursor-pointer ${
                    active
                      ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--accent-forest)] font-medium'
                      : 'bg-[var(--bg-subtle)]/75 border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--accent-forest)]'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--ink-muted)] block">API Base URL</label>
              <Input
                type="url"
                value={settings.llmBaseUrl}
                onChange={(e) => updateSettings({ llmBaseUrl: e.target.value })}
                placeholder="https://generativelanguage.googleapis.com/v1beta"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--ink-muted)] block">Model 名称</label>
              <Input
                type="text"
                value={settings.llmModel}
                onChange={(e) => updateSettings({ llmModel: e.target.value })}
                placeholder="gemini-3.5-flash-lite"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--ink-muted)] block">API Key</label>
              <Input
                type="password"
                value={settings.llmApiKey}
                onChange={(e) => updateSettings({ llmApiKey: e.target.value })}
                placeholder="AQ.... 或 sk-..."
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <Button variant="subtle" size="xs" disabled={llmTesting} onClick={handleTestLlm}>
              {llmTesting ? '正在测试连通性…' : '测试接口连通性'}
            </Button>
            <Button variant="secondary" size="xs" disabled={fetchingModels} onClick={handleFetchModels}>
              {fetchingModels ? '正在拉取模型…' : '拉取可用模型'}
            </Button>
            {llmTestResult && (
              <span
                className={`text-xs ${
                  llmTestResult.ok ? 'text-[var(--accent-forest)]' : 'text-[var(--accent-rose-ink)]'
                }`}
              >
                {llmTestResult.msg}
              </span>
            )}
          </div>

          {availableModels.length > 0 && (
            <div className="rounded-[6px] bg-[var(--bg-paper)]/70 border border-[var(--border-hairline)] p-3 space-y-2">
              <div className="text-[11px] text-[var(--ink-muted)]">点击以下任一模型即可自动填入：</div>
              <div className="flex flex-wrap gap-1.5">
                {availableModels.map((modelId) => {
                  const selected = settings.llmModel === modelId;
                  return (
                    <button
                      key={modelId}
                      type="button"
                      onClick={() => {
                        updateSettings({ llmModel: modelId });
                        setLlmTestResult(null);
                        showToast(`已切换模型为 ${modelId}`);
                      }}
                      className={`btn-tactile font-mono text-[11px] px-2.5 py-1 rounded-[4px] border cursor-pointer ${
                        selected
                          ? 'bg-[var(--band-bg)] border-[var(--accent-forest)] text-[var(--band-ink)] font-medium'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--accent-forest)]'
                      }`}
                    >
                      {modelId}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <EditorialRule />

          <div className="space-y-2.5">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                云端语境服务地址（可选 · Vercel / Cloudflare Workers）
              </div>
              <p className="text-[11px] text-[var(--ink-muted)] leading-relaxed">
                用于免配个人 Key 的「每日公共 AI 短文（限流）」与「任意英文网页 URL 正文抓取」。若网站部署在 Cloudflare Workers 或 Vercel 可留空自动走同域；若部署在 GitHub Pages，可填入你部署的 Workers 或 Vercel 域名。如上方已填写个人 API Key，将优先直连且不限次数。
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                type="url"
                value={settings.cloudApiBaseUrl}
                onChange={(e) => {
                  setCloudTestResult(null);
                  void updateSettings({ cloudApiBaseUrl: e.target.value });
                }}
                placeholder="例如 https://english-words-recital.your-name.workers.dev（同域托管留空即可）"
                className="flex-1"
              />
              <Button
                variant="secondary"
                size="sm"
                disabled={cloudTesting}
                onClick={handleTestCloudService}
              >
                {cloudTesting ? '检测中…' : '检测服务状态'}
              </Button>
            </div>

            {cloudTestResult && (
              <p
                className={`text-xs ${
                  cloudTestResult.ok ? 'text-[var(--accent-forest)]' : 'text-[var(--accent-rose-ink)]'
                }`}
              >
                {cloudTestResult.msg}
              </p>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
};
