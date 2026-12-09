import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Eye,
  Globe,
  MessageSquareQuote,
  PanelRightClose,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { WordInspector } from '../components/WordInspector';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  EditorialRule,
  Input,
  SegmentedTabs,
  Select,
  Textarea,
} from '../components/ui';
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
  '城市规划与可持续发展',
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

  const activePassageIndex = useMemo(() => {
    const idx = allPassages.findIndex((p) => p.id === selectedPassageId);
    return idx >= 0 ? idx : 0;
  }, [allPassages, selectedPassageId]);

  const activePassage: PassageItem | undefined =
    allPassages[activePassageIndex] || allPassages[0];

  const todayTargetSet = useMemo(
    () => new Set(dailyPlan.todayAllTargets),
    [dailyPlan.todayAllTargets]
  );

  const tokenized = useMemo(() => {
    if (!activePassage) {
      return {
        paragraphs: [],
        sentences: [],
        matchedTodayWords: [],
        matchedStarredWords: [],
        matchedBookWords: [],
      };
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

  const handleCloseInspector = useCallback(() => {
    setSelectedWordInfo(null);
  }, []);

  useEffect(() => {
    if (!selectedWordInfo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedWordInfo(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedWordInfo]);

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
      {/* Slim Editorial Issue Strip + Import / AI Generator */}
      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono-label text-[10.5px] text-[var(--accent-forest)]">
              READING STUDIO · {allPassages.length} ISSUES
            </span>
            <span className="text-xs text-[var(--ink-muted)] hidden sm:inline">
              · 点击文中任意词即查释义与发音
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setShowPastePanel((v) => !v);
                setShowAiPanel(false);
              }}
            >
              <ClipboardPaste className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
              粘贴段落
            </Button>
            <Button
              variant="primary"
              size="xs"
              onClick={() => {
                setShowAiPanel((v) => !v);
                setShowPastePanel(false);
              }}
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--band-accent)]" />
              AI 串词生成
            </Button>
          </div>
        </div>

        {/* Scrollbar-free Numbered Editorial Issue Chips */}
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-0.5">
          {allPassages.map((p, idx) => {
            const active = p.id === activePassage?.id;
            const num = String(idx + 1).padStart(2, '0');
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPassage(p.id)}
                className={`btn-tactile relative shrink-0 text-left px-3 py-2 rounded-[6px] border text-xs cursor-pointer max-w-[240px] ${
                  active
                    ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--ink-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-[10px] text-[var(--ink-muted)]">
                  <span className="font-mono font-semibold text-[var(--accent-forest)]">{num}</span>
                  <span>·</span>
                  <span className="truncate">
                    {p.source === 'ai' ? 'AI 定制' : p.source === 'pasted' ? '自选粘贴' : p.topic}
                  </span>
                </div>
                <div className="font-editorial font-medium text-[13px] truncate mt-0.5 text-[var(--ink-primary)]">
                  {p.title}
                </div>
              </button>
            );
          })}
        </div>

        {/* Paste custom article form */}
        {showPastePanel && (
          <div className="rounded-[6px] bg-[var(--bg-paper)] border border-[var(--border-strong)] p-4 space-y-3 animate-fade-in">
            <div className="text-xs font-semibold text-[var(--ink-primary)]">
              粘贴外刊 / 学术文献 / 英语真题段落（自动识别词形并高亮你词书里的单词）
            </div>
            <Input
              type="text"
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              placeholder="标题（可选，如 The Economist · AI & Work）"
            />
            <Textarea
              rows={5}
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              placeholder="在此粘贴英文文章或段落..."
              className="font-editorial text-sm"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="xs" onClick={() => setShowPastePanel(false)}>
                取消
              </Button>
              <Button variant="primary" size="xs" onClick={handleSavePasted}>
                导入并开始精读
              </Button>
            </div>
          </div>
        )}

        {/* AI passage generator form */}
        {showAiPanel && (
          <div className="rounded-[6px] bg-[var(--bg-paper)] border border-[var(--border-strong)] p-4 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs font-semibold text-[var(--ink-primary)]">
                将你的待背词一键编织成外刊思辨风格英文短文（使用你自己的 API Key）
              </span>
              {!settings.llmApiKey && (
                <span className="text-[11px] text-[var(--accent-amber)]">
                  尚未配置 API Key，请先在「设置」中填写（兼容 Gemini / DeepSeek / OpenAI）
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--ink-muted)] block">选词来源</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAiSource('today')}
                    className={`btn-tactile flex-1 text-xs py-1.5 rounded-[6px] border cursor-pointer ${
                      aiSource === 'today'
                        ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)] text-[var(--accent-forest)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    今日待背词（取前 12 词）
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSource('starred')}
                    className={`btn-tactile flex-1 text-xs py-1.5 rounded-[6px] border cursor-pointer ${
                      aiSource === 'starred'
                        ? 'bg-[var(--accent-rose-bg)] border-[var(--accent-rose)] text-[var(--accent-rose-ink)] font-medium'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    重点单词本（{starredQueue.length} 词）
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-[var(--ink-muted)] block">短文话题方向</label>
                <Select value={aiTopic} onChange={(e) => setAiTopic(e.target.value)}>
                  {AI_TOPICS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
            {aiError && <p className="text-xs text-[var(--accent-rose-ink)]">{aiError}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="xs" onClick={() => setShowAiPanel(false)}>
                收起
              </Button>
              <Button
                variant="primary"
                size="xs"
                disabled={aiGenerating}
                onClick={handleGenerateAiPassage}
              >
                {aiGenerating ? '正在编织专属短文…' : '立即生成短文'}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Main Workspace: Full-width Focused Reading, or Split with Dismissible Dictionary Panel */}
      {activePassage && (
        <div
          className={
            selectedWordInfo
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'
              : 'max-w-4xl mx-auto w-full'
          }
        >
          {/* Article Column */}
          <Card
            variant="topped"
            className={`${selectedWordInfo ? 'lg:col-span-7 xl:col-span-8' : 'w-full'} p-5 sm:p-8 space-y-5`}
          >
            {/* Article Masthead */}
            <header className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="forest" mono>
                    ISSUE {String(activePassageIndex + 1).padStart(2, '0')}
                  </Badge>
                  <Badge variant="neutral">{activePassage.topic}</Badge>
                  <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                    {tokenized.matchedBookWords.length} SYLLABUS · {tokenized.matchedTodayWords.length} TARGETS
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="font-mono-label text-[10px] text-[var(--ink-muted)] hidden sm:inline">
                    READING TIME: {activePassage.readingMinutes || 3} MIN
                  </span>
                  {activePassage.source !== 'curated' && (
                    <button
                      type="button"
                      onClick={() => removeCustomPassage(activePassage.id)}
                      className="btn-tactile inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-rose-ink)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> 删除
                    </button>
                  )}
                </div>
              </div>

              <h1 className="font-editorial text-2xl sm:text-[34px] font-medium text-[var(--ink-primary)] leading-[1.2] tracking-tight">
                {activePassage.title}
              </h1>

              {/* Reading Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <SegmentedTabs
                  variant="forest"
                  value={settings.highlightMode}
                  onChange={(mode) => updateSettings({ highlightMode: mode })}
                  items={[
                    { id: 'all-books', label: '高亮考纲词' },
                    { id: 'today', label: '仅今日/重点' },
                    { id: 'clean', label: '纯净阅读' },
                  ]}
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant={isReadingAloud ? 'primary' : 'subtle'}
                    size="xs"
                    onClick={handleToggleReadAloud}
                  >
                    {isReadingAloud ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                    )}
                    {isReadingAloud ? '停止朗读' : '朗读全段'}
                  </Button>

                  <select
                    aria-label="朗读语速"
                    value={readSpeed}
                    onChange={(e) => setReadSpeed(Number(e.target.value))}
                    className="text-xs px-2.5 py-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] shrink-0 cursor-pointer focus:outline-none focus:border-[var(--accent-forest)]"
                  >
                    <option value={0.8}>0.8x 慢速</option>
                    <option value={0.95}>1.0x 标准</option>
                    <option value={1.15}>1.15x 快速</option>
                  </select>

                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={handleTranslatePassage}
                    disabled={translatingFull}
                  >
                    <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
                    {translatingFull ? '翻译中…' : fullTranslation ? '隐藏译文' : '全段翻译'}
                  </Button>

                  {selectedWordInfo && (
                    <Button
                      variant="subtle"
                      size="xs"
                      onClick={handleCloseInspector}
                      className="hidden lg:inline-flex"
                    >
                      <PanelRightClose className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                      隐藏解析
                    </Button>
                  )}
                </div>
              </div>
            </header>

            <EditorialRule />

            {/* Color Legend + Helpful Guidance when today-only mode has 0 hits */}
            {settings.highlightMode !== 'clean' && (
              <div className="space-y-2">
                <div className="flex items-center gap-4 flex-wrap text-[11px] text-[var(--ink-muted)]">
                  {settings.highlightMode === 'all-books' && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] bg-[var(--accent-forest)]/12 border-b-[1.5px] border-[var(--accent-forest)]/55" />
                      已选词书考纲词 ({tokenized.matchedBookWords.length})
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-[2px] bg-[var(--accent-amber-bg)] border-b-2 border-[var(--accent-amber)]" />
                    今日待背/复习词 ({tokenized.matchedTodayWords.length})
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-[2px] bg-[var(--accent-rose-bg)] border-b-2 border-[var(--accent-rose)]" />
                    重点单词本 ({tokenized.matchedStarredWords.length})
                  </span>
                </div>

                {settings.highlightMode === 'today' &&
                  tokenized.matchedTodayWords.length === 0 &&
                  tokenized.matchedStarredWords.length === 0 &&
                  tokenized.matchedBookWords.length > 0 && (
                    <div className="flex items-center justify-between gap-2 flex-wrap rounded-[6px] bg-[var(--bg-subtle)]/65 border border-[var(--border-hairline)] px-3 py-2 text-xs text-[var(--ink-secondary)]">
                      <span>
                        本篇未命中今日待背队列，但包含{' '}
                        <strong className="font-mono text-[var(--accent-forest)] tabular-nums">
                          {tokenized.matchedBookWords.length}
                        </strong>{' '}
                        个已选词书核心考纲词
                      </span>
                      <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => updateSettings({ highlightMode: 'all-books' })}
                      >
                        高亮全部考纲词
                      </Button>
                    </div>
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

                    const handleActivateWord = () => {
                      if (selectedWordInfo?.lemma === tok.lemma && selectedWordInfo?.raw === tok.raw) {
                        setSelectedWordInfo(null);
                        return;
                      }
                      const sentence = tokenized.sentences[tok.sentenceIndex] || '';
                      setSelectedWordInfo({ lemma: tok.lemma, raw: tok.raw, sentence });
                      speakWord(tok.lemma, settings.preferredAccent);
                    };

                    return (
                      <span
                        key={tIdx}
                        role="button"
                        tabIndex={0}
                        onClick={handleActivateWord}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleActivateWord();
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
              <div className="rounded-[6px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] p-4 space-y-1.5 animate-fade-in">
                <div className="font-mono-label text-[10px] text-[var(--accent-slate)] flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" /> GOOGLE TRANSLATE REFERENCE
                </div>
                <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--ink-secondary)]">
                  {fullTranslation}
                </p>
              </div>
            )}

            {/* Discussion Prompt (Pull-Quote Style) */}
            {activePassage.prompt && (
              <div className="rounded-r-[6px] bg-[var(--accent-forest-soft)]/50 border-l-2 border-[var(--accent-forest)] px-4 py-3.5 space-y-1.5">
                <div className="text-xs font-semibold text-[var(--accent-forest)] flex items-center gap-1.5">
                  <MessageSquareQuote className="w-4 h-4" />
                  延展思辨思考（试着用本段 2–3 个新词口头或书面作答）
                </div>
                <p className="font-editorial text-[15px] text-[var(--ink-primary)] leading-relaxed">
                  {activePassage.prompt}
                </p>
              </div>
            )}

            <EditorialRule />

            {/* End-of-passage Vocabulary Check-in Footer */}
            <footer className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs text-[var(--ink-secondary)] flex items-center gap-1.5">
                <Eye className="w-4 h-4 text-[var(--accent-forest)] shrink-0" />
                <span>
                  读完本段后可一键打卡，或将本段命中的 {tokenized.matchedTodayWords.length} 个今日目标词批量验收
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {tokenized.matchedTodayWords.length > 0 && (
                  <Button variant="primary" size="sm" onClick={handleQuickPassWords}>
                    <CheckCircle2 className="w-4 h-4" />
                    验收本段 {tokenized.matchedTodayWords.length} 个目标词并打卡
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={handleCompletePassageCheckin}>
                  仅记录本篇精读打卡
                </Button>
              </div>
            </footer>
          </Card>

          {/* Desktop / iPad Landscape Dismissible & Independently Scrollable Dictionary Inspector */}
          {selectedWordInfo && (
            <aside className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto overscroll-contain pr-0.5">
              <WordInspector
                word={selectedWordInfo.lemma}
                rawSurfaceForm={selectedWordInfo.raw}
                contextSentence={selectedWordInfo.sentence}
                passageId={activePassage.id}
                onClose={handleCloseInspector}
              />
            </aside>
          )}
        </div>
      )}

      {/* Mobile / Portrait iPad Bottom Drawer when a word is tapped on screens < 1024px */}
      <BottomSheet
        open={Boolean(selectedWordInfo && activePassage)}
        onClose={handleCloseInspector}
      >
        {selectedWordInfo && activePassage && (
          <WordInspector
            inSheet
            word={selectedWordInfo.lemma}
            rawSurfaceForm={selectedWordInfo.raw}
            contextSentence={selectedWordInfo.sentence}
            passageId={activePassage.id}
            onClose={handleCloseInspector}
          />
        )}
      </BottomSheet>
    </div>
  );
};
