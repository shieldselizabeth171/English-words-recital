import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  ExternalLink,
  Globe,
  Plus,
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
import type { ReviewGrade } from '../types/vocab';

interface WordInspectorProps {
  word: string | null;
  rawSurfaceForm?: string;
  contextSentence?: string;
  passageId?: string;
  onClose?: () => void;
  compact?: boolean;
}

export const WordInspector: React.FC<WordInspectorProps> = ({
  word,
  rawSurfaceForm,
  contextSentence,
  passageId,
  onClose,
}) => {
  const {
    dictCore,
    customBooks,
    settings,
    progressMap,
    rankedWordMap,
    reviewWord,
    toggleStarWord,
    toggleExtraQueueWord,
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

  useEffect(() => {
    setGoogleTrans(null);
    setSentenceTrans(null);
    setNoteSaved(false);
    if (!normalized) {
      setEntry(null);
      setNoteDraft('');
      return;
    }
    setNoteDraft(progressMap[normalized]?.note || '');
    let active = true;
    lookupWord(normalized, dictCore, customBooks, settings).then((res) => {
      if (active) setEntry(res);
    });
    return () => {
      active = false;
    };
  }, [normalized, dictCore, customBooks, settings, progressMap]);

  if (!normalized) {
    return (
      <div className="editorial-card p-6 text-center space-y-3">
        <div className="w-10 h-10 rounded-full bg-[var(--bg-subtle)] mx-auto flex items-center justify-center text-[var(--accent-oxford)]">
          <BookOpen className="w-5 h-5" />
        </div>
        <h3 className="font-semibold text-sm text-[var(--ink-primary)]">点击段落中任意单词查释义</h3>
        <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
          点击高亮词或任意生词，即可查看音标、英/美真人发音、新牛津/双语释义与谷歌翻译，并一键收藏至重点单词本或待背词列表。
        </p>
      </div>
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

  return (
    <div className="editorial-card p-5 space-y-4 animate-fade-in">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <h2 className="font-editorial text-2xl font-semibold text-[var(--ink-primary)] tracking-tight">
              {normalized}
            </h2>
            {showSurfaceHint && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
                文中形式：{rawSurfaceForm}
              </span>
            )}
          </div>
          {/* Phonetics & pronunciation */}
          <div className="flex items-center flex-wrap gap-2 mt-2">
            <button
              type="button"
              onClick={() => speakWord(normalized, 'uk')}
              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-oxford)]" />
              <span>英</span>
              {core?.ukPhone && <span className="text-[var(--ink-secondary)]">/{core.ukPhone}/</span>}
            </button>
            <button
              type="button"
              onClick={() => speakWord(normalized, 'us')}
              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
              <span>美</span>
              {core?.usPhone && <span className="text-[var(--ink-secondary)]">/{core.usPhone}/</span>}
            </button>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭释义面板"
            className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)] text-[var(--ink-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Syllabus overlap badges */}
      {ranked && ranked.matchedBookNames.length > 0 && (
        <div className="flex items-center flex-wrap gap-1.5">
          {ranked.overlapCount >= 2 && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[var(--accent-oxford)] text-white">
              高优交集 ×{ranked.overlapCount}
            </span>
          )}
          {ranked.matchedBookNames.map((bn) => (
            <span
              key={bn}
              className="text-[11px] px-2 py-0.5 rounded bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)] font-medium"
            >
              {bn}
            </span>
          ))}
          {core?.oxford === 1 && (
            <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)]">
              Oxford 3000
            </span>
          )}
        </div>
      )}

      {/* Quick actions: Star + Extra Queue */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => toggleStarWord(normalized, contextSentence, passageId)}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
            progress?.starred
              ? 'bg-[var(--accent-crimson-bg)] border-[var(--accent-crimson)] text-[var(--accent-crimson)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          <Star className={`w-3.5 h-3.5 ${progress?.starred ? 'fill-current' : ''}`} />
          {progress?.starred ? '已在重点单词本' : '加入重点单词本'}
        </button>

        <button
          type="button"
          onClick={() => toggleExtraQueueWord(normalized, contextSentence)}
          className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
            progress?.inExtraQueue
              ? 'bg-[var(--accent-amber-bg)] border-[var(--accent-amber)] text-[var(--accent-amber)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)]'
          }`}
        >
          {progress?.inExtraQueue ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {progress?.inExtraQueue ? '已在待背列表' : '加入待背词列表'}
        </button>
      </div>

      {/* Imported New Oxford Dictionary block (priority #1 if imported) */}
      {customDict && (
        <div className="rounded-xl border border-[var(--accent-oxford)]/30 bg-[var(--accent-oxford-soft)]/40 p-3.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-wide text-[var(--accent-oxford)] uppercase">
              {customDict.sourceName}（本地导入）
            </span>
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

      {/* Built-in Bilingual Dictionary (ECDICT / Custom Wordbook fallback) */}
      <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[var(--ink-muted)] tracking-wide">
            {customDict ? '简明双语参考' : '双语权威释义（支持在设置导入新牛津 MDX）'}
          </span>
        </div>

        {core?.zh || entry?.customBookEntry?.zh ? (
          <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--ink-primary)] font-medium">
            {core?.zh || entry?.customBookEntry?.zh}
          </p>
        ) : (
          <p className="text-xs text-[var(--ink-muted)]">
            本地核心词库未收录此词，请点击下方「谷歌翻译」即时查译。
          </p>
        )}

        {core?.en && (
          <p className="font-editorial text-[13.5px] leading-relaxed whitespace-pre-line text-[var(--ink-secondary)]">
            {core.en}
          </p>
        )}

        {forms.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {forms.slice(0, 5).map((f) => (
              <span
                key={`${f.label}-${f.form}`}
                className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--ink-secondary)]"
              >
                {f.label}：{f.form}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Google Translate integration */}
      <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleGoogleWord}
            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--ink-primary)] cursor-pointer transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-[var(--accent-slate)]" />
            谷歌查词
          </button>
          {contextSentence && (
            <button
              type="button"
              onClick={handleGoogleSentence}
              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <Globe className="w-3.5 h-3.5 text-[var(--accent-oxford)]" />
              谷歌翻译所在原句
            </button>
          )}
          <a
            href={`https://translate.google.com/?sl=en&tl=zh-CN&text=${encodeURIComponent(normalized)}&op=translate`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[var(--ink-muted)] hover:text-[var(--accent-oxford)] ml-auto"
          >
            外链 <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {googleTrans && (
          <div className="text-xs rounded-lg bg-[var(--bg-subtle)] p-2.5 text-[var(--ink-primary)]">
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
          <div className="text-xs rounded-lg bg-[var(--bg-subtle)] p-2.5 space-y-1">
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

      {/* Inline FSRS Memory Feedback */}
      <div className="border-t border-[var(--border-hairline)] pt-3 space-y-2">
        <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
          <span>在语境中直接打卡记忆（同步 FSRS 遗忘曲线）</span>
          {progress?.reviewCount ? (
            <span className="tabular-nums">已学 {progress.reviewCount} 次</span>
          ) : null}
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { grade: 'again', label: '不认识', cls: 'hover:border-[var(--accent-crimson)] hover:text-[var(--accent-crimson)]' },
              { grade: 'hard', label: '模糊', cls: 'hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)]' },
              { grade: 'good', label: '认识', cls: 'hover:border-[var(--accent-oxford)] hover:text-[var(--accent-oxford)]' },
              { grade: 'easy', label: '熟词', cls: 'hover:border-[var(--accent-slate)] hover:text-[var(--accent-slate)]' },
            ] as const
          ).map((btn) => (
            <button
              key={btn.grade}
              type="button"
              onClick={() => handleQuickGrade(btn.grade)}
              className={`py-1.5 rounded-lg text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)] cursor-pointer transition-colors ${btn.cls}`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Personal Note */}
      <div className="border-t border-[var(--border-hairline)] pt-3 space-y-1.5">
        <label className="text-[11px] font-medium text-[var(--ink-muted)] block">
          个人助记笔记（自动随跨端同步）
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={handleSaveNote}
            placeholder="记下港大面试例句、词根联想或搭配…"
            className="flex-1 text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)] focus:outline-none focus:border-[var(--accent-oxford)]"
          />
          <button
            type="button"
            onClick={handleSaveNote}
            className="text-xs px-3 py-1.5 rounded-lg bg-[var(--bg-subtle)] hover:bg-[var(--border-hairline)] text-[var(--ink-primary)] cursor-pointer"
          >
            {noteSaved ? '已存' : '保存'}
          </button>
        </div>
      </div>
    </div>
  );
};
