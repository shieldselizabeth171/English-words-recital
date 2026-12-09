import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCheck,
  ExternalLink,
  Globe,
  Plus,
  RotateCcw,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import { useVocab } from '../context/VocabContext';
import {
  formatWordForms,
  lookupWord,
  speakWord,
  translateWithGoogle,
  type ResolvedDictionaryResult,
} from '../core/dictionaryService';
import { previewReviewIntervals } from '../core/srsScheduler';
import { isFilteredBasicWord } from '../core/wordbookRanker';
import type { ReviewGrade } from '../types/vocab';
import { Badge, Button, Card, EditorialRule, Input } from './ui';

interface WordInspectorProps {
  word: string | null;
  rawSurfaceForm?: string;
  contextSentence?: string;
  passageId?: string;
  onClose?: () => void;
  compact?: boolean;
  inSheet?: boolean;
}

export const WordInspector: React.FC<WordInspectorProps> = ({
  word,
  rawSurfaceForm,
  contextSentence,
  passageId,
  onClose,
  inSheet = false,
}) => {
  const {
    dictCore,
    zkSet,
    customBooks,
    settings,
    progressMap,
    rankedWordMap,
    reviewWord,
    toggleStarWord,
    toggleExtraQueueWord,
    markWordMastered,
    updateWordNote,
  } = useVocab();

  const [entry, setEntry] = useState<ResolvedDictionaryResult | null>(null);
  const [googleTrans, setGoogleTrans] = useState<{
    text: string;
    url: string;
    loading: boolean;
    fallbackOnly: boolean;
  } | null>(null);
  const [sentenceTrans, setSentenceTrans] = useState<{
    text: string;
    url: string;
    loading: boolean;
  } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  const normalized = word?.trim().toLowerCase() || '';
  const progress = normalized ? progressMap[normalized] : undefined;
  const ranked = normalized ? rankedWordMap.get(normalized) : undefined;
  const intervals = previewReviewIntervals(progress?.card);
  const isBaselineBasic = normalized
    ? isFilteredBasicWord(normalized, dictCore, settings.vocabFilterLevel, zkSet)
    : false;

  const savedNote = progress?.note || '';

  useEffect(() => {
    setNoteDraft(savedNote);
    setNoteSaved(false);
  }, [normalized, savedNote]);

  useEffect(() => {
    setGoogleTrans(null);
    setSentenceTrans(null);
    if (!normalized) {
      setEntry(null);
      return;
    }
    let active = true;
    lookupWord(normalized, dictCore, customBooks, settings).then((res) => {
      if (active) setEntry(res);
    });
    return () => {
      active = false;
    };
  }, [normalized, dictCore, customBooks, settings]);

  if (!normalized) {
    return (
      <Card variant="topped" className="p-6 text-center space-y-3 relative">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭释义面板"
            className="btn-tactile absolute top-3.5 right-3.5 inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>收起</span>
          </button>
        )}
        <div className="w-10 h-10 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] mx-auto flex items-center justify-center text-[var(--accent-forest)]">
          <BookOpen className="w-5 h-5" />
        </div>
        <div className="font-mono-label text-[10px] text-[var(--ink-muted)]">
          LEXICON INSPECTOR
        </div>
        <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
          点击段落中任意单词查释义
        </h3>
        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
          点击高亮词或任意生词，即可查看音标、英/美真人发音、新牛津/双语释义与谷歌翻译，并一键收藏至重点单词本或待背词列表。
        </p>
      </Card>
    );
  }

  const core = entry?.core;
  const customDict = settings.preferCustomDict ? entry?.customDict : undefined;
  const forms = core?.exchange ? formatWordForms(core.exchange) : [];
  const showSurfaceHint =
    rawSurfaceForm && rawSurfaceForm.toLowerCase() !== normalized;

  const handleGoogleWord = async () => {
    setGoogleTrans({ text: '', url: '', loading: true, fallbackOnly: false });
    const res = await translateWithGoogle(normalized, settings.translateEndpoint);
    setGoogleTrans({
      text: res.translatedText,
      url: res.fallbackUrl,
      loading: false,
      fallbackOnly: res.isFallbackOnly,
    });
  };

  const handleGoogleSentence = async () => {
    if (!contextSentence) return;
    setSentenceTrans({ text: '', url: '', loading: true });
    const res = await translateWithGoogle(contextSentence, settings.translateEndpoint);
    setSentenceTrans({
      text: res.translatedText,
      url: res.fallbackUrl,
      loading: false,
    });
  };

  const handleQuickGrade = async (grade: ReviewGrade) => {
    await reviewWord(normalized, grade, contextSentence);
  };

  const handleSaveNote = async () => {
    await updateWordNote(normalized, noteDraft);
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 1600);
  };

  const innerContent = (
    <div className="space-y-4">
      {/* Header Row: Headword + Phonetics */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <h2 className="font-editorial text-[30px] leading-tight font-medium text-[var(--ink-primary)] tracking-tight break-words">
              {normalized}
            </h2>
            {showSurfaceHint && (
              <Badge variant="neutral" className="text-[11px]">
                文中：{rawSurfaceForm}
              </Badge>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-2 mt-2">
            <button
              type="button"
              onClick={() => speakWord(normalized, 'uk')}
              className="btn-tactile inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 hover:border-[var(--accent-forest)] text-[var(--ink-primary)] cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
              <span>英</span>
              {core?.ukPhone && (
                <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                  /{core.ukPhone}/
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => speakWord(normalized, 'us')}
              className="btn-tactile inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/70 hover:border-[var(--accent-amber)] text-[var(--ink-primary)] cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
              <span>美</span>
              {core?.usPhone && (
                <span className="font-mono text-[11px] text-[var(--ink-secondary)]">
                  /{core.usPhone}/
                </span>
              )}
            </button>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭释义面板"
            className="btn-tactile inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>收起</span>
          </button>
        )}
      </div>

      {/* Syllabus Overlap Badges */}
      {ranked && ranked.matchedBookNames.length > 0 && (
        <div className="flex items-center flex-wrap gap-1.5">
          {ranked.overlapCount >= 2 && (
            <Badge variant="forest-solid" mono>
              OVERLAP ×{ranked.overlapCount}
            </Badge>
          )}
          {ranked.matchedBookNames.map((bn) => (
            <Badge key={bn} variant="forest">
              {bn}
            </Badge>
          ))}
          {core?.oxford === 1 && (
            <Badge variant="neutral" mono>
              OXFORD 3000
            </Badge>
          )}
        </div>
      )}

      {/* Quick Actions: Star + Extra Queue + Slash Known */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={progress?.starred ? 'rose' : 'secondary'}
            size="sm"
            onClick={() => toggleStarWord(normalized, contextSentence, passageId)}
            className="w-full"
          >
            <Star className={`w-3.5 h-3.5 ${progress?.starred ? 'fill-current' : ''}`} />
            {progress?.starred ? '已在重点词本' : '加入重点词本'}
          </Button>

          <Button
            variant={progress?.inExtraQueue ? 'subtle' : 'secondary'}
            size="sm"
            onClick={() => toggleExtraQueueWord(normalized, contextSentence)}
            className={
              progress?.inExtraQueue
                ? 'w-full border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                : 'w-full'
            }
          >
            {progress?.inExtraQueue ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            {progress?.inExtraQueue ? '已在待背列表' : '加入待背列表'}
          </Button>
        </div>

        <Button
          variant="subtle"
          size="xs"
          onClick={() => void markWordMastered(normalized, !progress?.mastered)}
          className={
            progress?.mastered
              ? 'w-full border-[var(--accent-forest)]/40 bg-[var(--accent-forest-soft)]/60 text-[var(--accent-forest)]'
              : 'w-full'
          }
        >
          {progress?.mastered ? (
            <>
              <RotateCcw className="w-3.5 h-3.5" />
              已斩熟词（不再推送）· 点击移回待背
            </>
          ) : (
            <>
              <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
              太简单 / 斩为熟词（不再推送）
            </>
          )}
        </Button>

        {isBaselineBasic && !progress?.starred && !progress?.inExtraQueue && !progress?.mastered && (
          <div className="text-[11px] rounded-[6px] bg-[var(--bg-paper)]/80 border border-[var(--border-hairline)] px-3 py-1.5 text-[var(--ink-secondary)] leading-relaxed">
            当前起步档位已跳过此基础词 · 若遇熟词僻义可点上方「加入重点词本 / 待背列表」
          </div>
        )}
      </div>

      {/* Imported New Oxford Dictionary Block */}
      {customDict && (
        <div className="rounded-[6px] border border-[var(--accent-forest)]/30 bg-[var(--accent-forest-soft)]/50 p-3.5 space-y-1.5">
          <div className="font-mono-label text-[10px] text-[var(--accent-forest)]">
            {customDict.sourceName} · LOCAL MDX
          </div>
          {customDict.html ? (
            <div
              className="oxford-mdx-body max-h-56 overflow-y-auto pr-1"
              dangerouslySetInnerHTML={{ __html: customDict.html }}
            />
          ) : (
            <p className="text-sm whitespace-pre-line text-[var(--ink-primary)] leading-relaxed">
              {customDict.text}
            </p>
          )}
        </div>
      )}

      <EditorialRule />

      {/* Built-in Bilingual Dictionary */}
      <div className="space-y-2.5">
        <div className="font-mono-label text-[10px] text-[var(--ink-muted)]">
          {customDict ? 'ECDICT 简明参考' : 'NEW OXFORD / ECDICT 双语释义'}
        </div>

        {core?.zh || entry?.customBookEntry?.zh ? (
          <p className="text-[14px] leading-relaxed whitespace-pre-line text-[var(--ink-primary)] font-medium">
            {core?.zh || entry?.customBookEntry?.zh}
          </p>
        ) : (
          <p className="text-xs text-[var(--ink-muted)]">
            本地核心词库未收录此词，请点击下方「谷歌翻译」即时查译。
          </p>
        )}

        {core?.en && (
          <p className="font-editorial text-[14px] leading-relaxed whitespace-pre-line text-[var(--ink-secondary)]">
            {core.en}
          </p>
        )}

        {forms.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {forms.slice(0, 5).map((f) => (
              <span
                key={`${f.label}-${f.form}`}
                className="text-[11px] px-2 py-0.5 rounded-[4px] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
              >
                {f.label}：{f.form}
              </span>
            ))}
          </div>
        )}
      </div>

      <EditorialRule />

      {/* Google Translate Integration */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="subtle" size="xs" onClick={handleGoogleWord}>
            <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
            谷歌查词
          </Button>
          {contextSentence && (
            <Button variant="subtle" size="xs" onClick={handleGoogleSentence}>
              <Globe className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
              翻译所在原句
            </Button>
          )}
          <a
            href={`https://translate.google.com/?sl=en&tl=zh-CN&text=${encodeURIComponent(normalized)}&op=translate`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-forest)] ml-auto"
          >
            外链 <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {googleTrans && (
          <div className="text-xs rounded-[6px] bg-[var(--bg-subtle)] p-2.5 text-[var(--ink-primary)] border border-[var(--border-hairline)]">
            {googleTrans.loading ? (
              <span className="text-[var(--ink-muted)]">正在请求谷歌翻译…</span>
            ) : googleTrans.text ? (
              <span>
                <strong className="text-[var(--accent-slate)] mr-1">Google 翻译：</strong>
                {googleTrans.text}
              </span>
            ) : (
              <a
                href={googleTrans.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[var(--accent-slate)]"
              >
                当前网络限制直连，点击前往 Google Translate 查看释义 →
              </a>
            )}
          </div>
        )}

        {sentenceTrans && (
          <div className="text-xs rounded-[6px] bg-[var(--bg-subtle)] p-2.5 space-y-1 border border-[var(--border-hairline)]">
            {sentenceTrans.loading ? (
              <span className="text-[var(--ink-muted)]">正在翻译所在原句…</span>
            ) : sentenceTrans.text ? (
              <>
                <div className="text-[var(--ink-muted)]">原句译文（Google Translate）：</div>
                <div className="text-[var(--ink-primary)] leading-relaxed">{sentenceTrans.text}</div>
              </>
            ) : (
              <a
                href={sentenceTrans.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[var(--accent-slate)]"
              >
                当前网络无法直连翻译接口，点击跳转 Google Translate 译句 →
              </a>
            )}
          </div>
        )}
      </div>

      <EditorialRule />

      {/* Inline FSRS Memory Rating with Next-Review Intervals */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
          <span className="font-mono-label text-[10px]">FSRS MEMORY RATING</span>
          {progress?.reviewCount ? (
            <span className="font-mono tabular-nums">已学 {progress.reviewCount} 次</span>
          ) : (
            <span>在语境中直接打卡</span>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              {
                grade: 'again',
                label: '不认识',
                color: 'var(--accent-rose-ink)',
                hoverCls: 'hover:border-[var(--accent-rose-ink)]',
              },
              {
                grade: 'hard',
                label: '模糊',
                color: 'var(--accent-amber)',
                hoverCls: 'hover:border-[var(--accent-amber)]',
              },
              {
                grade: 'good',
                label: '认识',
                color: 'var(--accent-forest)',
                hoverCls: 'hover:border-[var(--accent-forest)]',
              },
              {
                grade: 'easy',
                label: '熟词',
                color: 'var(--accent-slate)',
                hoverCls: 'hover:border-[var(--accent-slate)]',
              },
            ] as const
          ).map((btn) => (
            <button
              key={btn.grade}
              type="button"
              onClick={() => handleQuickGrade(btn.grade)}
              className={`btn-tactile flex flex-col items-center py-2 px-1.5 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] cursor-pointer ${btn.hoverCls}`}
            >
              <span className="text-xs font-semibold" style={{ color: btn.color }}>
                {btn.label}
              </span>
              <span className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5 tabular-nums">
                {intervals[btn.grade]}
              </span>
            </button>
          ))}
        </div>
      </div>

      <EditorialRule />

      {/* Personal Note */}
      <div className="space-y-1.5">
        <label className="font-mono-label text-[10px] text-[var(--ink-muted)] block">
          PERSONAL NOTE · 自动同步
        </label>
        <div className="flex gap-2">
          <Input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={handleSaveNote}
            placeholder="记下外刊例句、词根联想或固定搭配…"
            className="flex-1"
          />
          <Button variant="subtle" size="sm" onClick={handleSaveNote}>
            {noteSaved ? '已存' : '保存'}
          </Button>
        </div>
      </div>
    </div>
  );

  if (inSheet) {
    return <div className="pb-2">{innerContent}</div>;
  }

  return (
    <Card variant="topped" className="p-5 animate-fade-in">
      {innerContent}
    </Card>
  );
};
