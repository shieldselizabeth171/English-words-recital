import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  CheckCheck,
  Compass,
  Layers,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { CheckinHeatmapChart, ForgettingCurveChart } from '../components/Charts';
import { VocabFilterWorkbench, type WorkbenchTab } from '../components/VocabFilterWorkbench';
import { Badge, Button, Card, EditorialRule } from '../components/ui';
import { useVocab } from '../context/VocabContext';
import { unpackDictEntry } from '../core/dictionaryService';
import { computeForgettingCurveSeries, getTodayDateStr } from '../core/srsScheduler';
import { VOCAB_FILTER_LEVELS } from '../core/wordbookRanker';
import type { AppTab } from '../types/vocab';

interface DashboardPageProps {
  onNavigate: (tab: AppTab, opts?: { flashcardMode?: 'daily' | 'starred' | 'extra' }) => void;
}

const ENCOURAGEMENTS = [
  '每次在真实段落里多见一个词，英文阅读与表达就多一份从容。',
  '学习时间珍贵，先把「多考纲交集高频词」装进大脑，投入产出比最高。',
  '复习量可以随时按作业忙闲微调，坚持不断档比一天突击 200 词更有效。',
  '试着把今天遇到的 3 个核心词用英文造一个观点句，表达会自然流畅得多。',
];

export const DashboardPage: React.FC<DashboardPageProps> = ({ onNavigate }) => {
  const {
    settings,
    dailyPlan,
    progressMap,
    checkins,
    streakDays,
    starredQueue,
    selectedBooks,
    rankedWords,
    filteredBasicCount,
    dictCore,
    updateSettings,
    showToast,
  } = useVocab();

  const [showPlanAdjuster, setShowPlanAdjuster] = useState(false);
  const [workbenchOpen, setWorkbenchOpen] = useState(false);
  const [workbenchTab, setWorkbenchTab] = useState<WorkbenchTab>('batch');

  const openWorkbench = (tab: WorkbenchTab) => {
    setWorkbenchTab(tab);
    setWorkbenchOpen(true);
  };

  const activeLevelMeta =
    VOCAB_FILTER_LEVELS.find((l) => l.id === settings.vocabFilterLevel) ||
    VOCAB_FILTER_LEVELS[2];

  const todayStr = getTodayDateStr();
  const todayRec = checkins[todayStr];

  const daysUntilHku = useMemo(() => {
    const target = new Date(settings.hkuTargetDate + 'T00:00:00');
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const diff = Math.ceil((target.getTime() - now.getTime()) / 86400000);
    return Number.isNaN(diff) ? 180 : Math.max(0, diff);
  }, [settings.hkuTargetDate]);

  const learnedTotal = useMemo(
    () => Object.values(progressMap).filter((p) => p.reviewCount > 0 || p.mastered).length,
    [progressMap]
  );

  const masteredTotal = useMemo(
    () => Object.values(progressMap).filter((p) => p.mastered).length,
    [progressMap]
  );

  const totalPassagesRead = useMemo(
    () => Object.values(checkins).reduce((sum, r) => sum + (r.passagesRead || 0), 0),
    [checkins]
  );

  const curveSeries = useMemo(() => computeForgettingCurveSeries(progressMap), [progressMap]);

  const totalTargetToday = settings.dailyNewLimit + dailyPlan.effectiveReviewLimit;
  const completedToday = dailyPlan.completedNewToday + dailyPlan.completedReviewToday;
  const actualTargetToday = completedToday + dailyPlan.todayAllTargets.length || totalTargetToday;
  const pctToday =
    actualTargetToday > 0 ? Math.min(100, Math.round((completedToday / actualTargetToday) * 100)) : 0;

  const dailyQuote = ENCOURAGEMENTS[new Date().getDate() % ENCOURAGEMENTS.length];

  const topTargetPreviews = useMemo(
    () =>
      dailyPlan.todayAllTargets.slice(0, 9).map((w) => {
        const core = unpackDictEntry(w, dictCore);
        const firstLine = (core?.zh || '').split('\n')[0]?.trim() || '点击进入语境或闪卡查看';
        return { word: w, zh: firstLine };
      }),
    [dailyPlan.todayAllTargets, dictCore]
  );

  const badges = [
    {
      id: 'start',
      ord: '01',
      title: '破冰启程',
      desc: '累计学习 20 词',
      unlocked: learnedTotal >= 20,
      progress: `${Math.min(learnedTotal, 20)}/20`,
    },
    {
      id: 'streak7',
      ord: '02',
      title: '七日连击',
      desc: '连续打卡 7 天',
      unlocked: streakDays >= 7,
      progress: `${Math.min(streakDays, 7)}/7`,
    },
    {
      id: 'reader',
      ord: '03',
      title: '语境精读家',
      desc: '完成 5 篇段落精读',
      unlocked: totalPassagesRead >= 5,
      progress: `${Math.min(totalPassagesRead, 5)}/5`,
    },
    {
      id: 'hku500',
      ord: '04',
      title: '高阶突破 500',
      desc: '累计攻克 500 词',
      unlocked: learnedTotal >= 500,
      progress: `${Math.min(learnedTotal, 500)}/500`,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Deep Forest Green Editorial Hero Band */}
      <Card variant="band" className="p-5 sm:p-8 space-y-5">
        <div className="space-y-2.5">
          <div className="font-mono-label text-[10.5px] sm:text-[11px] text-[var(--band-accent)] flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>ISSUE 01</span>
            <span aria-hidden="true">·</span>
            <span>{settings.hkuGoalTitle || 'VOCABULARY STUDIO'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{daysUntilHku} DAYS LEFT</span>
          </div>

          <h1 className="font-editorial text-2xl sm:text-[34px] font-medium text-[var(--band-ink)] leading-tight tracking-tight">
            在真实段落里，记住最有价值的词。
          </h1>

          <p className="text-xs sm:text-sm text-[var(--band-muted)] max-w-2xl leading-relaxed">
            {dailyQuote}
          </p>
        </div>

        <EditorialRule tone="rose" />

        {/* 3-Column Typographic KPI Strip */}
        <div className="grid grid-cols-3 gap-3 sm:gap-8">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-editorial text-3xl sm:text-5xl font-medium tabular-nums leading-none text-[var(--band-ink)]">
                {streakDays}
              </span>
              <div className="text-[11px] sm:text-xs leading-tight">
                <div className="text-[var(--band-ink)] font-medium">连续打卡</div>
                <div className="font-mono-label text-[9.5px] text-[var(--band-muted)]">DAYS</div>
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-editorial text-3xl sm:text-5xl font-medium tabular-nums leading-none text-[var(--band-ink)]">
                {learnedTotal}
              </span>
              <div className="text-[11px] sm:text-xs leading-tight">
                <div className="text-[var(--band-ink)] font-medium">累计已学</div>
                <div className="font-mono-label text-[9.5px] text-[var(--band-muted)]">WORDS</div>
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <span className="font-editorial text-3xl sm:text-5xl font-medium tabular-nums leading-none text-[var(--band-ink)]">
                {pctToday}%
              </span>
              <div className="text-[11px] sm:text-xs leading-tight">
                <div className="text-[var(--band-ink)] font-medium">今日完成</div>
                <div className="font-mono-label text-[9.5px] text-[var(--band-muted)]">
                  PROGRESS
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Main Action Grid: Left 7 cols Study Plan + Right 5 cols Starred & Priority Words */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 cols: Today's Plan & Flexible Controls */}
        <Card className="lg:col-span-7 p-5 sm:p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-editorial text-xl font-medium text-[var(--ink-primary)]">
                    今日科学背诵计划
                  </h2>
                  <Badge variant="rose-solid" mono>
                    DAY {Math.max(1, streakDays)}
                  </Badge>
                </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                  已启用 {selectedBooks.map((b) => b.shortName).join(' + ') || '未选择词书'} · 有效高优队列{' '}
                  <span className="font-mono tabular-nums text-[var(--ink-secondary)]">
                    {rankedWords.length.toLocaleString()}
                  </span>{' '}
                  词
                  {filteredBasicCount > 0 && (
                    <span className="text-[var(--accent-forest)]">
                      （已跳过 {filteredBasicCount.toLocaleString()} 基础词）
                    </span>
                  )}
                </p>
              </div>

              <Button
                variant="subtle"
                size="xs"
                onClick={() => setShowPlanAdjuster((v) => !v)}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                调整今日词数
              </Button>
            </div>

            {/* Inline Plan Adjuster */}
            {showPlanAdjuster && (
              <div className="rounded-[6px] bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] p-4 space-y-3.5 animate-fade-in">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--ink-primary)]">每日新学词数</span>
                    <span className="font-mono tabular-nums font-semibold text-[var(--accent-forest)]">
                      {settings.dailyNewLimit} 词 / 天
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={80}
                    step={5}
                    value={settings.dailyNewLimit}
                    onChange={(e) => updateSettings({ dailyNewLimit: Number(e.target.value) })}
                    className="w-full accent-[var(--accent-forest)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                    <span className="font-medium text-[var(--ink-primary)]">
                      每日复习上限（系统建议 {dailyPlan.suggestedReviewLimit} 词，到期 {dailyPlan.totalDueCount} 词）
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-[var(--accent-amber)]">
                      {settings.dailyReviewLimitOverride !== null
                        ? `自定义 ${settings.dailyReviewLimitOverride} 词`
                        : `自动 ${dailyPlan.effectiveReviewLimit} 词`}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={150}
                      step={5}
                      value={settings.dailyReviewLimitOverride ?? dailyPlan.effectiveReviewLimit}
                      onChange={(e) =>
                        updateSettings({ dailyReviewLimitOverride: Number(e.target.value) })
                      }
                      className="flex-1 accent-[var(--accent-amber)]"
                    />
                    {settings.dailyReviewLimitOverride !== null && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          updateSettings({ dailyReviewLimitOverride: null });
                          showToast('已恢复 FSRS 自动复习词数');
                        }}
                      >
                        恢复自动
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Progress Bar + 3 Metric Cells */}
            <div className="space-y-3">
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-[var(--ink-secondary)]">
                  今日进度{' '}
                  <span className="font-mono font-semibold text-[var(--accent-forest)]">
                    {pctToday}%
                  </span>
                </span>
                <span className="font-mono text-xs tabular-nums text-[var(--ink-secondary)]">
                  已完成 {completedToday} / {totalTargetToday} 词
                </span>
              </div>

              <div className="h-2 w-full rounded-[2px] bg-[var(--bg-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-[2px] transition-all duration-500"
                  style={{ width: `${pctToday}%`, backgroundColor: 'var(--accent-forest)' }}
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 pt-1">
                <div className="rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[11px] text-[var(--ink-muted)]">待学新词</div>
                  <div className="font-editorial text-2xl font-medium tabular-nums text-[var(--accent-amber)] mt-1">
                    {dailyPlan.newWords.length}
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    已学 {dailyPlan.completedNewToday}/{settings.dailyNewLimit}
                  </div>
                </div>

                <div className="rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[11px] text-[var(--ink-muted)]">今日复习</div>
                  <div className="font-editorial text-2xl font-medium tabular-nums text-[var(--ink-primary)] mt-1">
                    {dailyPlan.cappedReviewWords.length}
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    已复习 {dailyPlan.completedReviewToday}/{dailyPlan.effectiveReviewLimit}
                  </div>
                </div>

                <div className="rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3">
                  <div className="text-[11px] text-[var(--ink-muted)]">今日精读</div>
                  <div className="font-editorial text-2xl font-medium tabular-nums text-[var(--accent-forest)] mt-1">
                    {todayRec?.passagesRead || 0}{' '}
                    <span className="font-sans text-xs font-normal text-[var(--ink-muted)]">篇</span>
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                    熟词 {masteredTotal}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Dual-Mode CTA buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('paragraph')}
              className="btn-tactile flex items-center justify-between p-4 rounded-[6px] bg-[var(--band-bg)] text-[var(--band-ink)] border border-[var(--accent-forest)]/40 hover:bg-[var(--accent-forest-deep)] cursor-pointer text-left group"
            >
              <div>
                <div className="font-mono-label text-[10px] text-[var(--band-accent)] flex items-center gap-1">
                  <Sparkles className="w-3 h-3" /> RECOMMENDED MODE
                </div>
                <div className="text-[15px] font-semibold mt-1">进入段落语境背诵</div>
                <div className="text-xs text-[var(--band-muted)] mt-0.5">
                  点词查义 · 原句发音 · 精选外刊
                </div>
              </div>
              <BookOpen className="w-5 h-5 text-[var(--band-accent)] shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('flashcard', { flashcardMode: 'daily' })}
              className="btn-tactile flex items-center justify-between p-4 rounded-[6px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-forest)] cursor-pointer text-left group"
            >
              <div>
                <div className="font-mono-label text-[10px] text-[var(--ink-muted)]">
                  FLASHCARD DRILL
                </div>
                <div className="text-[15px] font-semibold text-[var(--ink-primary)] mt-1">
                  常规闪卡背诵模式
                </div>
                <div className="text-xs text-[var(--ink-secondary)] mt-0.5 tabular-nums">
                  剩余 {dailyPlan.todayAllTargets.length} 词 · 共享 FSRS 曲线
                </div>
              </div>
              <Layers className="w-5 h-5 text-[var(--accent-amber)] shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </Card>

        {/* Right 5 cols: Starred Words Shortcut + Today's Top Intersection Preview */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <Card className="p-5 flex items-center justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                  重点单词本专练
                </h3>
                <Badge variant="rose-solid" mono>
                  STARRED
                </Badge>
              </div>
              <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                当前收藏 <strong className="text-[var(--accent-rose-ink)]">{starredQueue.length}</strong> 个重点高频难词
              </p>
            </div>

            <Button
              variant="rose"
              size="sm"
              onClick={() =>
                starredQueue.length > 0
                  ? onNavigate('flashcard', { flashcardMode: 'starred' })
                  : onNavigate('starred')
              }
              className="shrink-0"
            >
              {starredQueue.length > 0 ? '立即专项巩固' : '去查看'}
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </Card>

          <Card className="p-5 flex-1 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                    今日高优交集词
                  </h3>
                  <Badge variant="forest" mono className="text-[10px]">
                    {activeLevelMeta.shortLabel} · 过滤 {filteredBasicCount.toLocaleString()} 词
                  </Badge>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  学术实用优先推送 · 多词书高优核心词
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('wordbooks')}
                className="text-xs text-[var(--accent-forest)] hover:underline cursor-pointer shrink-0 font-medium"
              >
                切换词书
              </button>
            </div>

            {topTargetPreviews.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {topTargetPreviews.map((item) => (
                  <button
                    key={item.word}
                    type="button"
                    onClick={() => onNavigate('flashcard', { flashcardMode: 'daily' })}
                    className="btn-tactile text-left p-2.5 rounded-[6px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--accent-forest)] cursor-pointer min-w-0"
                  >
                    <div className="font-editorial font-medium text-[14px] text-[var(--ink-primary)] truncate">
                      {item.word}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">
                      {item.zh}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="rounded-[6px] bg-[var(--accent-forest-soft)]/50 border border-[var(--accent-forest)]/20 p-3.5 text-xs text-[var(--accent-forest)] leading-relaxed">
                太棒了！今日计划的单词已全部打卡完成，可以去阅读一篇精选英文短文巩固语感。
              </div>
            )}

            <div className="flex items-center gap-2 pt-1 flex-wrap">
              <Button
                variant="subtle"
                size="xs"
                onClick={() => openWorkbench('batch')}
                className="flex-1"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[var(--accent-forest)]" />
                批量速筛熟词
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => openWorkbench('quiz')}
                className="flex-1"
              >
                <Compass className="w-3.5 h-3.5 text-[var(--accent-amber)]" />
                30 秒测档
              </Button>
            </div>
          </Card>
        </div>
      </section>

      {/* Bottom Visualization Row: Heatmap + FSRS Curve */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)] flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[var(--accent-forest)]" />
                近 12 周打卡热力图
              </h3>
              <p className="font-mono-label text-[10px] text-[var(--ink-muted)] mt-0.5">
                12-WEEK CHECK-IN HEATMAP
              </p>
            </div>
            <span className="text-xs text-[var(--ink-muted)]">每天一点，复利惊人</span>
          </div>
          <CheckinHeatmapChart checkins={checkins} />
        </Card>

        <Card className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between flex-wrap gap-2">
            <div>
              <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
                FSRS 记忆衰退与复习曲线
              </h3>
              <p className="font-mono-label text-[10px] text-[var(--ink-muted)] mt-0.5">
                FSRS FORGETTING CURVE
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-[2px] bg-[var(--accent-forest)] inline-block" />
                FSRS 留存率
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-[2px] border-t-2 border-dashed border-[var(--accent-amber)] inline-block" />
                自然遗忘
              </span>
            </div>
          </div>
          <ForgettingCurveChart series={curveSeries} />
        </Card>
      </section>

      {/* Motivation Milestones */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-[var(--accent-amber)]" />
            <h3 className="font-editorial text-lg font-medium text-[var(--ink-primary)]">
              备考里程碑徽章
            </h3>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--ink-muted)]">
            {badges.filter((b) => b.unlocked).length} / {badges.length} UNLOCKED
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {badges.map((b) => (
            <div
              key={b.id}
              className={`rounded-[6px] p-3.5 border transition-colors ${
                b.unlocked
                  ? 'bg-[var(--accent-forest-soft)] border-[var(--accent-forest)]/40'
                  : 'bg-[var(--bg-elevated)] border-[var(--border-hairline)] opacity-85'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">{b.ord}</span>
                <Badge variant={b.unlocked ? 'forest-solid' : 'neutral'} mono>
                  {b.unlocked ? 'DONE' : b.progress}
                </Badge>
              </div>
              <div className="text-xs sm:text-[13px] font-semibold text-[var(--ink-primary)] mt-2">
                {b.title}
              </div>
              <p className="text-[11px] text-[var(--ink-secondary)] mt-0.5">{b.desc}</p>
            </div>
          ))}
        </div>
      </Card>

      <VocabFilterWorkbench
        open={workbenchOpen}
        initialTab={workbenchTab}
        onClose={() => setWorkbenchOpen(false)}
      />
    </div>
  );
};
