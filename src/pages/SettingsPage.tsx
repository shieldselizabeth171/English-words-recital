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
import { useVocab } from '../context/VocabContext';
import { callLlmText, fetchAvailableModels } from '../core/aiPassageGenerator';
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
      <div className="space-y-1">
        <h1 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)]">
          学习计划、新牛津词典与跨端同步设置
        </h1>
        <p className="text-xs text-[var(--ink-secondary)]">
          所有学习记录与本地导入的词典均保存在你的设备中，支持通过 GitHub 私有 Gist 在手机与 iPad 间双向同步。
        </p>
      </div>

      {/* 1. Study Plan & HKU Target */}
      <section className="editorial-card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
          <Target className="w-4 h-4 text-[var(--accent-oxford)]" />
          每日背诵计划与港大目标
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">
              每日新学单词个数（当前：{settings.dailyNewLimit} 词）
            </label>
            <input
              type="number"
              min={5}
              max={150}
              value={settings.dailyNewLimit}
              onChange={(e) =>
                updateSettings({ dailyNewLimit: Math.max(1, Math.min(200, Number(e.target.value) || 20)) })
              }
              className="w-full text-sm px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">
              每日复习词数上限（留空则由 FSRS 自动建议：{dailyPlan.suggestedReviewLimit} 词）
            </label>
            <div className="flex gap-2">
              <input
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
                className="flex-1 text-sm px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
              />
              {settings.dailyReviewLimitOverride !== null && (
                <button
                  type="button"
                  onClick={() => updateSettings({ dailyReviewLimitOverride: null })}
                  className="text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] cursor-pointer"
                >
                  恢复自动
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">冲刺目标名称</label>
            <input
              type="text"
              value={settings.hkuGoalTitle}
              onChange={(e) => updateSettings({ hkuGoalTitle: e.target.value })}
              className="w-full text-sm px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs text-[var(--ink-secondary)] block">目标面试日期</label>
            <input
              type="date"
              value={settings.hkuTargetDate}
              onChange={(e) => updateSettings({ hkuTargetDate: e.target.value })}
              className="w-full text-sm px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[var(--border-hairline)]">
          <span className="text-xs text-[var(--ink-secondary)]">默认发音口音偏好（港大面试推荐英音）</span>
          <div className="inline-flex rounded-lg bg-[var(--bg-subtle)] p-0.5 text-xs">
            {(['uk', 'us'] as const).map((acc) => (
              <button
                key={acc}
                type="button"
                onClick={() => updateSettings({ preferredAccent: acc })}
                className={`px-3 py-1 rounded-md cursor-pointer ${
                  settings.preferredAccent === acc
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-oxford)] font-semibold'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                {acc === 'uk' ? '英式英语 (UK)' : '美式英语 (US)'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Phone & iPad Cross-device Sync (GitHub Private Gist) */}
      <section className="editorial-card p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
              <Cloud className="w-4 h-4 text-[var(--accent-oxford)]" />
              手机与 iPad 跨端同步（GitHub 私有 Gist）
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] mt-1 leading-relaxed">
              无需服务器，永久免费：前往 GitHub → Settings → Developer settings → Personal access tokens (classic) 生成一个<strong>仅勾选 <code>gist</code> 权限</strong>的 Token，在手机和 iPad 上分别粘贴并点击「立即双向同步」即可自动关联同一份私有云存档。
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-[var(--ink-secondary)] block">GitHub Token（仅需 gist 权限）</label>
            <input
              type="password"
              value={settings.gistToken}
              onChange={(e) => updateSettings({ gistToken: e.target.value })}
              placeholder="ghp_xxxxxxxxxxxxxxxxxxxx"
              className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--ink-secondary)] block">Gist ID（留空将自动查找/创建）</label>
            <input
              type="text"
              value={settings.gistId}
              onChange={(e) => updateSettings({ gistId: e.target.value })}
              placeholder="首次同步后自动填充"
              className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--ink-primary)] cursor-pointer">
            <input
              type="checkbox"
              checked={settings.autoSync}
              onChange={(e) => updateSettings({ autoSync: e.target.checked })}
              className="accent-[var(--accent-oxford)]"
            />
            打开网页时自动从 Gist 拉取并合并最新进度
          </label>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={syncStatus === 'syncing'}
              onClick={() => syncNow(false)}
              className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg bg-[var(--accent-oxford)] text-white disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
              {syncStatus === 'syncing' ? '正在同步…' : '立即双向同步'}
            </button>
          </div>
        </div>

        {syncMessage && (
          <p
            className={`text-xs ${
              syncStatus === 'error' ? 'text-[var(--accent-crimson)]' : 'text-[var(--accent-oxford)]'
            }`}
          >
            {syncMessage}
          </p>
        )}

        <div className="border-t border-[var(--border-hairline)] pt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[var(--ink-muted)]">本地文件备份（离线兜底）</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> 导出 JSON 备份
            </button>
            <input
              ref={backupFileRef}
              type="file"
              accept=".json"
              onChange={handleRestoreBackup}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => backupFileRef.current?.click()}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> 导入恢复
            </button>
          </div>
        </div>
      </section>

      {/* 3. Local New Oxford Dictionary Importer */}
      <section className="editorial-card p-5 space-y-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[var(--accent-oxford)]" />
            本地导入《新牛津英汉双解》词典
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
            为遵守版权规范，网站默认内置 MIT 协议的开源双语考纲词典（19,600+ 词条）。如果你本机已有《新牛津英汉双解大词典》的 <code>.mdx</code>（未加密 zlib 版）或转换后的 <code>.json</code> / <code>.tsv</code> 词典文件，可在此直接导入浏览器本地 IndexedDB（绝不上传服务器），查词与闪卡将自动优先展示新牛津释义。
          </p>
        </div>

        {settings.customDictCount > 0 ? (
          <div className="rounded-xl bg-[var(--accent-oxford-soft)] border border-[var(--accent-oxford)]/25 p-3.5 flex items-center justify-between gap-3 flex-wrap">
            <div>
              <div className="text-xs font-semibold text-[var(--accent-oxford)]">
                已装载：{settings.customDictName}
              </div>
              <div className="text-[11px] text-[var(--ink-secondary)] tabular-nums mt-0.5">
                本地索引共 {settings.customDictCount.toLocaleString()} 条释义
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.preferCustomDict}
                  onChange={(e) => updateSettings({ preferCustomDict: e.target.checked })}
                  className="accent-[var(--accent-oxford)]"
                />
                查词优先展示
              </label>
              <button
                type="button"
                onClick={removeCustomDictionary}
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-surface)] text-[var(--accent-crimson)] border border-[var(--border-hairline)] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> 清除
              </button>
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
          <button
            type="button"
            disabled={dictImporting}
            onClick={() => dictFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] cursor-pointer disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            {dictImporting ? '正在导入词典…' : '选择本地新牛津词典文件 (.mdx / .json / .tsv)'}
          </button>
          {dictStatusMsg && <span className="text-xs text-[var(--accent-oxford)]">{dictStatusMsg}</span>}
        </div>
        {dictError && <p className="text-xs text-[var(--accent-crimson)]">{dictError}</p>}
      </section>

      {/* 4. Google Translate & Optional AI Passage Generator */}
      <section className="editorial-card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-2">
          <Globe className="w-4 h-4 text-[var(--accent-slate)]" />
          谷歌翻译与 AI 专属短文接口（可选）
        </h2>

        <div className="space-y-1.5">
          <label className="text-xs text-[var(--ink-secondary)] block">
            谷歌翻译自定义代理/端点（留空默认启用免 Key 快捷查译 + 谷歌外链兜底）
          </label>
          <input
            type="url"
            value={settings.translateEndpoint}
            onChange={(e) => updateSettings({ translateEndpoint: e.target.value })}
            placeholder="留空即可，或填自建翻译接口如 https://your-worker.dev/translate?q={text}"
            className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
          />
        </div>

        <div className="border-t border-[var(--border-hairline)] pt-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
              大模型 API 配置（仅用于「段落模式 → AI 串词生成短文」，Key 仅存本机）
            </div>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-[var(--accent-oxford)] underline"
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
                  className={`text-xs px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--accent-oxford-soft)] border-[var(--accent-oxford)] text-[var(--accent-oxford)] font-medium'
                      : 'bg-[var(--bg-subtle)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--accent-oxford)]'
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
              <input
                type="url"
                value={settings.llmBaseUrl}
                onChange={(e) => updateSettings({ llmBaseUrl: e.target.value })}
                placeholder="https://generativelanguage.googleapis.com/v1beta"
                className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--ink-muted)] block">Model 名称</label>
              <input
                type="text"
                value={settings.llmModel}
                onChange={(e) => updateSettings({ llmModel: e.target.value })}
                placeholder="gemini-3.5-flash-lite"
                className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-[var(--ink-muted)] block">API Key</label>
              <input
                type="password"
                value={settings.llmApiKey}
                onChange={(e) => updateSettings({ llmApiKey: e.target.value })}
                placeholder="AQ.... 或 sk-..."
                className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              disabled={llmTesting}
              onClick={handleTestLlm}
              className="text-xs px-3.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] disabled:opacity-50 cursor-pointer"
            >
              {llmTesting ? '正在测试连通性…' : '测试接口连通性'}
            </button>
            <button
              type="button"
              disabled={fetchingModels}
              onClick={handleFetchModels}
              className="text-xs px-3.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] hover:border-[var(--accent-oxford)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-50 cursor-pointer"
            >
              {fetchingModels ? '正在拉取模型…' : '拉取可用模型'}
            </button>
            {llmTestResult && (
              <span
                className={`text-xs ${
                  llmTestResult.ok ? 'text-[var(--accent-oxford)]' : 'text-[var(--accent-crimson)]'
                }`}
              >
                {llmTestResult.msg}
              </span>
            )}
          </div>

          {availableModels.length > 0 && (
            <div className="rounded-lg bg-[var(--bg-paper)] border border-[var(--border-hairline)] p-3 space-y-2">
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
                      className={`text-[11px] px-2.5 py-1 rounded-md border cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[var(--accent-oxford)] border-[var(--accent-oxford)] text-white font-medium'
                          : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--accent-oxford)]'
                      }`}
                    >
                      {modelId}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
