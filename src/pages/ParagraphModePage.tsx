import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Eye,
  Globe,
  MessageSquareQuote,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WordInspector } from '../components/WordInspector';
import { useVocab } from '../context/VocabContext';
import { generateContextPassage } from '../core/aiPassageGenerator';
import {
  speakText,
  speakWord,
  stopSpeaking,
  translateWithGoogle,
} from '../core/dictionaryService';
import { tokenizePassage } from '../core/textTokenizer';
import type { PassageItem } from '../types/vocab';

const AI_TOPICS = [
  '人工智能与学术伦理',
  '城市可持续与香港公共政策',
  '教育公平与批判性思维',
  '生物科技与社会伦理',
  '全球气候治理与经济转型',
];

export const ParagraphModePage: React.FC = () => {
  const {
    allPassages,
    dictCore,
    lemmaMap,
    activeBookWordSet,
    dailyPlan,
    starredQueue,
    progressMap,
    settings,
    updateSettings,
    reviewWord,
    recordPassageCompleted,
    addCustomPassage,
    removeCustomPassage,
    showToast,
  } = useVocab();

  const [selectedPassageId, setSelectedPassageId] = useState<string>(
    allPassages[0]?.id || 'hku-01-ai-education'
  );
  const [selectedWordInfo, setSelectedWordInfo] = useState<{
    lemma: string;
    raw: string;
    sentence: string;
  } | null>(null);

  // Reading helpers
  const [isReadingAloud, setIsReadingAloud] = useState(false);
  const [readSpeed, setReadSpeed] = useState<number>(0.95);
  const [fullTranslation, setFullTranslation] = useState<string | null>(null);
  const [translatingFull, setTranslatingFull] = useState(false);

  // Paste custom article modal state
  const [showPastePanel, setShowPastePanel] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteContent, setPasteContent] = useState('');

  // AI generation panel state
  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiTopic, setAiTopic] = useState(AI_TOPICS[0]);
  const [aiSource, setAiSource] = useState<'today' | 'starred'>('today');
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const activePassage: PassageItem | undefined =
    allPassages.find((p) => p.id === selectedPassageId) || allPassages[0];

  const todayTargetSet = useMemo(
    () => new Set(dailyPlan.todayAllTargets),
    [dailyPlan.todayAllTargets]
  );

  const tokenized = useMemo(() => {
    if (!activePassage) {
      return { paragraphs: [], sentences: [], matchedTodayWords: [], matchedBookWords: [] };
    }
    return tokenizePassage(activePassage.content, {
      lemmaMap,
      dictCore,
      todayTargetSet,
      bookWordSet: activeBookWordSet,
      progressMap,
      highlightMode: settings.highlightMode,
    });
  }, [
    activePassage,
    lemmaMap,
    dictCore,
    todayTargetSet,
    activeBookWordSet,
    progressMap,
    settings.highlightMode,
  ]);

  const handleSelectPassage = (id: string) => {
    stopSpeaking();
    setIsReadingAloud(false);
    setFullTranslation(null);
    setSelectedWordInfo(null);
    setSelectedPassageId(id);
  };

  const handleToggleReadAloud = () => {
    if (!activePassage) return;
    if (isReadingAloud) {
      stopSpeaking();
      setIsReadingAloud(false);
    } else {
      setIsReadingAloud(true);
      speakText(activePassage.content, settings.preferredAccent, readSpeed, () => {
        setIsReadingAloud(false);
      });
    }
  };

  const handleTranslatePassage = async () => {
    if (!activePassage) return;
    if (fullTranslation) {
      setFullTranslation(null);
      return;
    }
    setTranslatingFull(true);
    const res = await translateWithGoogle(activePassage.content, settings.translateEndpoint);
    setTranslatingFull(false);
    if (res.translatedText) {
      setFullTranslation(res.translatedText);
    } else {
      window.open(res.fallbackUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleSavePasted = async () => {
    const content = pasteContent.trim();
    if (content.length < 20) {
      showToast('请粘贴至少一句完整英文段落');
      return;
    }
    const newPassage: PassageItem = {
      id: `pasted-${Date.now()}`,
      title: pasteTitle.trim() || `自选外刊精读 · ${new Date().toLocaleDateString('zh-CN')}`,
      topic: '自选外刊/真题',
      difficulty: '自定义语境',
      readingMinutes: Math.max(1, Math.round(content.split(/\s+/).length / 130)),
      content,
      source: 'pasted',
      createdAt: new Date().toISOString(),
    };
    await addCustomPassage(newPassage);
    setPasteTitle('');
    setPasteContent('');
    setShowPastePanel(false);
    handleSelectPassage(newPassage.id);
  };

  const handleGenerateAiPassage = async () => {
    setAiError(null);
    const words =
      aiSource === 'starred'
        ? starredQueue.slice(0, 12)
        : dailyPlan.todayAllTargets.slice(0, 12);

    setAiGenerating(true);
    try {
      const created = await generateContextPassage({
        targetWords: words,
        topic: aiTopic,
        settings,
      });
      await addCustomPassage(created);
      setShowAiPanel(false);
      handleSelectPassage(created.id);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : '生成失败');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleCompletePassageCheckin = async () => {
    if (!activePassage) return;
    // Mark matched target words that aren't starred/again as reviewed 'good' if desired, or simply log passage completion
    await recordPassageCompleted(activePassage.id, activePassage.readingMinutes || 2);
  };

  const handleQuickPassWords = async () => {
    const wordsToPass = tokenized.matchedTodayWords.slice(0, 15);
    for (const w of wordsToPass) {
      await reviewWord(w, 'good');
    }
    if (activePassage) {
      await recordPassageCompleted(activePassage.id, activePassage.readingMinutes || 2);
    }
    showToast(`已将本段 ${wordsToPass.length} 个目标词记为“语境掌握”并完成打卡！`);
  };

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Top Toolbar: Passage Selector + Paste + AI Generate */}
      <div className="editorial-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--accent-oxford)] uppercase tracking-wider">
              段落语境工作台
            </span>
            <span className="text-xs text-[var(--ink-muted)]">
              · 共 {allPassages.length} 篇（点击文中任意词即查释义与发音）
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setShowPastePanel((v) => !v);
                setShowAiPanel(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent-oxford)]" />
              粘贴英文段落
            </button>
            <button
              type="button"
              onClick={() => {
                setShowAiPanel((v) => !v);
                setShowPastePanel(false);
              }}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-[var(--accent-oxford)] text-white hover:opacity-95 cursor-pointer transition-opacity"
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI 串词生成短文
            </button>
          </div>
        </div>

        {/* Horizontal scrollable passage pills */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {allPassages.map((p) => {
            const active = p.id === activePassage?.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPassage(p.id)}
                className={`shrink-0 text-left px-3 py-2 rounded-xl border text-xs transition-all cursor-pointer max-w-[230px] ${
                  active
                    ? 'bg-[var(--accent-oxford-soft)] border-[var(--accent-oxford)] text-[var(--ink-primary)]'
                    : 'bg-[var(--bg-paper)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10px] text-[var(--ink-muted)]">
                  <span>{p.source === 'ai' ? 'AI 定制' : p.source === 'pasted' ? '自选粘贴' : p.topic}</span>
                </div>
                <div className="font-medium truncate mt-0.5 text-[var(--ink-primary)]">{p.title}</div>
              </button>
            );
          })}
        </div>

        {/* Paste custom article form */}
        {showPastePanel && (
          <div className="rounded-xl bg-[var(--bg-paper)] border border-[var(--border-strong)] p-4 space-y-3 animate-fade-in">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">
              粘贴外刊 / 港大面试材料 / 英语真题段落（自动识别词形并高亮你词书里的单词）
            </div>
            <input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="标题（可选，如 The Economist · AI & Work）"
              className="w-full text-xs px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-oxford)]"
            />
            <textarea
              rows={5}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              placeholder="在此粘贴英文文章或段落..."
              className="w-full text-sm font-editorial px-3 py-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-oxford)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPastePanel(false)}
                className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleSavePasted}
                className="text-xs px-4 py-1.5 rounded-lg bg-[var(--accent-oxford)] text-white cursor-pointer"
              >
                导入并开始精读
              </button>
            </div>
          </div>
        )}

        {/* AI passage generator form */}
        {showAiPanel && (
          <div className="rounded-xl bg-[var(--bg-paper)] border border-[var(--border-strong)] p-4 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                将你的待背词一键编织成港大面试风格英文短文（使用你自己的 API Key）
              </span>
              {!settings.llmApiKey && (
                <span className="text-[11px] text-[var(--accent-amber)]">
                  尚未配置 API Key，请先在「设置」中填写（兼容 OpenAI / DeepSeek / Gemini）
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--ink-muted)]">选词来源</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAiSource('today')}
                    className={`flex-1 text-xs py-1.5 rounded-lg border cursor-pointer ${
                      aiSource === 'today'
                        ? 'bg-[var(--accent-oxford-soft)] border-[var(--accent-oxford)] text-[var(--accent-oxford)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    今日待背词（取前 12 词）
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSource('starred')}
                    className={`flex-1 text-xs py-1.5 rounded-lg border cursor-pointer ${
                      aiSource === 'starred'
                        ? 'bg-[var(--accent-crimson-bg)] border-[var(--accent-crimson)] text-[var(--accent-crimson)] font-medium'
                        : 'border-[var(--border-hairline)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    重点单词本（{starredQueue.length} 词）
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-[var(--ink-muted)]">短文话题方向</label>
                <select
                  value={aiTopic}
                  onChange={(e) => setAiTopic(e.target.value)}
                  className="w-full text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]"
                >
                  {AI_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {aiError && <p className="text-xs text-[var(--accent-crimson)]">{aiError}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAiPanel(false)}
                className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] text-[var(--ink-secondary)] cursor-pointer"
              >
                收起
              </button>
              <button
                type="button"
                disabled={aiGenerating}
                onClick={handleGenerateAiPassage}
                className="text-xs px-4 py-1.5 rounded-lg bg-[var(--accent-oxford)] text-white disabled:opacity-50 cursor-pointer"
              >
                {aiGenerating ? '正在编织专属短文…' : '立即生成短文'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Split Workspace: Left Reading Article (7-8 cols) + Right Persistent Dictionary Panel (4-5 cols on iPad/Desktop) */}
      {activePassage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Article Column */}
          <article className="lg:col-span-7 xl:col-span-8 editorial-card p-5 sm:p-8 space-y-6">
            {/* Article Header */}
            <header className="space-y-3 border-b border-[var(--border-hairline)] pb-5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)]">
                    {activePassage.topic}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                    {activePassage.difficulty}
                  </span>
                  <span className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                    命中考纲词 {tokenized.matchedBookWords.length} 个 · 今日目标词 {tokenized.matchedTodayWords.length} 个
                  </span>
                </div>

                {activePassage.source !== 'curated' && (
                  <button
                    type="button"
                    onClick={() => removeCustomPassage(activePassage.id)}
                    className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-crimson)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> 删除
                  </button>
                )}
              </div>

              <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] leading-snug">
                {activePassage.title}
              </h1>

              {/* Reading Controls: Highlight Mode + Audio Read-Aloud + Google Translate Full Passage */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
                <div className="inline-flex items-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] p-0.5 text-xs overflow-x-auto max-w-full">
                  {(
                    [
                      { id: 'today', label: '高亮今日/重点' },
                      { id: 'all-books', label: '全部考纲词' },
                      { id: 'clean', label: '纯净阅读' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => updateSettings({ highlightMode: mode.id })}
                      className={`px-2.5 py-1 rounded-md cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                        settings.highlightMode === mode.id
                          ? 'bg-[var(--bg-surface)] text-[var(--accent-oxford)] font-medium shadow-xs'
                          : 'text-[var(--ink-secondary)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={handleToggleReadAloud}
                    className={`inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                      isReadingAloud
                        ? 'bg-[var(--accent-oxford)] border-[var(--accent-oxford)] text-white'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-[var(--accent-oxford)]'
                    }`}
                  >
                    {isReadingAloud ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                    {isReadingAloud ? '停止朗读' : '朗读全段'}
                  </button>

                  <select
                    aria-label="朗读语速"
                    value={readSpeed}
                    onChange={(e) => setReadSpeed(Number(e.target.value))}
                    className="text-xs px-2 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-secondary)] shrink-0"
                  >
                    <option value={0.8}>0.8x 慢速</option>
                    <option value={0.95}>1.0x 标准</option>
                    <option value={1.15}>1.15x 面试</option>
                  </select>

                  <button
                    type="button"
                    onClick={handleTranslatePassage}
                    disabled={translatingFull}
                    className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] hover:border-[var(--accent-slate)] text-[var(--ink-primary)] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
                    {translatingFull ? '翻译中…' : fullTranslation ? '隐藏译文' : '全段翻译'}
                  </button>
                </div>
              </div>
            </header>

            {/* Color Legend */}
            {settings.highlightMode !== 'clean' && (
              <div className="flex items-center gap-4 flex-wrap text-[11px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-[var(--accent-amber-bg)] border-b-2 border-[var(--accent-amber)]" />
                  今日待背/复习词
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-xs bg-[var(--accent-crimson-bg)] border-b-2 border-[var(--accent-crimson)]" />
                  重点单词本
                </span>
                {settings.highlightMode === 'all-books' && (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 border-b-2 border-dotted border-[var(--accent-oxford)]" />
                    已选词书考纲词
                  </span>
                )}
              </div>
            )}

            {/* Editorial English Body Text */}
            <div className="font-editorial text-[18.5px] sm:text-[19.5px] leading-[1.9] text-[var(--ink-primary)] space-y-5 max-w-[68ch]">
              {tokenized.paragraphs.map((tokens, pIdx) => (
                <p key={pIdx} className="m-0">
                  {tokens.map((tok, tIdx) => {
                    if (!tok.isWord) return <React.Fragment key={tIdx}>{tok.raw}</React.Fragment>;
                    const isSelected = selectedWordInfo?.lemma === tok.lemma;
                    const highlightCls =
                      tok.highlight === 'today-target'
                        ? 'vocab-token-today'
                        : tok.highlight === 'starred'
                          ? 'vocab-token-starred'
                          : tok.highlight === 'in-books'
                            ? 'vocab-token-inbooks'
                            : '';

                    return (
                      <span
                        key={tIdx}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          const sentence = tokenized.sentences[tok.sentenceIndex] || '';
                          setSelectedWordInfo({ lemma: tok.lemma, raw: tok.raw, sentence });
                          speakWord(tok.lemma, settings.preferredAccent);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            const sentence = tokenized.sentences[tok.sentenceIndex] || '';
                            setSelectedWordInfo({ lemma: tok.lemma, raw: tok.raw, sentence });
                          }
                        }}
                        className={`vocab-token ${highlightCls} ${isSelected ? 'vocab-token-selected' : ''}`}
                      >
                        {tok.raw}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>

            {/* Optional Full Google Translation */}
            {fullTranslation && (
              <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-1.5 animate-fade-in">
                <div className="text-[11px] font-semibold text-[var(--accent-slate)] flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" /> Google Translate 参考译文
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--ink-secondary)]">
                  {fullTranslation}
                </p>
              </div>
            )}

            {/* HKU Interview Discussion Prompt */}
            {activePassage.prompt && (
              <div className="rounded-xl bg-[var(--accent-oxford-soft)]/55 border border-[var(--accent-oxford)]/25 p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--accent-oxford)] flex items-center gap-1.5">
                  <MessageSquareQuote className="w-4 h-4" />
                  港大面试延展思考（试着用本段 2–3 个新词口头作答）
                </div>
                <p className="font-editorial text-[15px] text-[var(--ink-primary)] leading-relaxed">
                  {activePassage.prompt}
                </p>
              </div>
            )}

            {/* End-of-passage Vocabulary Check-in Footer */}
            <footer className="border-t border-[var(--border-hairline)] pt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-[var(--ink-secondary)] flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[var(--accent-oxford)]" />
                <span>
                  读完本段后可一键打卡，或将本段命中的 {tokenized.matchedTodayWords.length} 个今日目标词批量验收
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {tokenized.matchedTodayWords.length > 0 && (
                  <button
                    type="button"
                    onClick={handleQuickPassWords}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg bg-[var(--accent-oxford)] text-white hover:opacity-95 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    验收本段 {tokenized.matchedTodayWords.length} 个目标词并打卡
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCompletePassageCheckin}
                  className="inline-flex items-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--accent-oxford)] cursor-pointer"
                >
                  仅记录本篇精读打卡
                </button>
              </div>
            </footer>
          </article>

          {/* Desktop / iPad Sticky Dictionary Inspector */}
          <aside className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-20">
            <WordInspector
              word={selectedWordInfo?.lemma || null}
              rawSurfaceForm={selectedWordInfo?.raw}
              contextSentence={selectedWordInfo?.sentence}
              passageId={activePassage.id}
            />
          </aside>
        </div>
      )}

      {/* Mobile Bottom Drawer when a word is tapped on small screens */}
      {selectedWordInfo && activePassage && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/35 backdrop-blur-[1px]">
          <div className="w-full max-h-[82vh] overflow-y-auto rounded-t-2xl bg-[var(--bg-paper)] p-3 pb-safe animate-fade-in">
            <WordInspector
              word={selectedWordInfo.lemma}
              rawSurfaceForm={selectedWordInfo.raw}
              contextSentence={selectedWordInfo.sentence}
              passageId={activePassage.id}
              onClose={() => setSelectedWordInfo(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
