import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  Flame,
  Layers,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
} from 'lucide-react';
import { CheckinHeatmapChart, ForgettingCurveChart } from '../components/Charts';
import { useVocab } from '../context/VocabContext';
import { computeForgettingCurveSeries, getTodayDateStr } from '../core/srsScheduler';
import type { AppTab } from '../types/vocab';

interface DashboardPageProps {
  onNavigate: (tab: AppTab, opts?: { flashcardMode?: 'daily' | 'starred' | 'extra' }) => void;
}

const ENCOURAGEMENTS = [
  '每次在真实段落里多见一个词，港大面试就多一份从容。',
  '高中时间珍贵，先把「多考纲交集高频词」装进大脑，投入产出比最高。',
  '复习量可以随时按作业忙闲微调，坚持不断档比一天突击 200 词更有效。',
  '试着把今天遇到的 3 个核心词用英文口述一句观点，面试表达自然流畅。',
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
    updateSettings,
    showToast,
  } = useVocab();

  const [showPlanAdjuster, setShowPlanAdjuster] = useState(false);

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
  const pctToday =
    totalTargetToday > 0 ? Math.min(100, Math.round((completedToday / totalTargetToday) * 100)) : 0;

  const dailyQuote = ENCOURAGEMENTS[new Date().getDate() % ENCOURAGEMENTS.length];

  const badges = [
    {
      id: 'start',
      title: '破冰启程',
      desc: '累计学习 20 词',
      unlocked: learnedTotal >= 20,
      progress: `${Math.min(learnedTotal, 20)}/20`,
    },
    {
      id: 'streak7',
      title: '七日连击',
      desc: '连续打卡 7 天',
      unlocked: streakDays >= 7,
      progress: `${Math.min(streakDays, 7)}/7`,
    },
    {
      id: 'reader',
      title: '语境精读家',
      desc: '完成 5 篇段落精读',
      unlocked: totalPassagesRead >= 5,
      progress: `${Math.min(totalPassagesRead, 5)}/5`,
    },
    {
      id: 'hku500',
      title: '港大高频 500',
      desc: '累计攻克 500 词',
      unlocked: learnedTotal >= 500,
      progress: `${Math.min(learnedTotal, 500)}/500`,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Editorial Banner: HKU Countdown & Streak */}
      <section className="editorial-card p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-oxford)]">
              <Target className="w-3.5 h-3.5" />
              <span>{settings.hkuGoalTitle || '香港大学面试降分冲刺'}</span>
              <span className="text-[var(--ink-muted)]">·</span>
              <span className="tabular-nums text-[var(--accent-amber)] font-semibold">
                距目标还有 {daysUntilHku} 天
              </span>
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)] tracking-tight">
              在真实段落里，记住最有价值的词。
            </h1>
            <p className="text-sm text-[var(--ink-secondary)] max-w-2xl leading-relaxed">
              {dailyQuote}
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-center shrink-0">
            <div className="px-4 py-3 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-center min-w-[92px]">
              <div className="flex items-center justify-center gap-1 text-[var(--accent-amber)] font-bold text-xl tabular-nums">
                <Flame className="w-5 h-5" />
                {streakDays}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">连续打卡天数</div>
            </div>
            <div className="px-4 py-3 rounded-xl bg-[var(--accent-oxford-soft)] border border-[var(--accent-oxford)]/20 text-center min-w-[92px]">
              <div className="text-[var(--accent-oxford)] font-bold text-xl tabular-nums">
                {learnedTotal}
              </div>
              <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5">累计已学词汇</div>
            </div>
          </div>
        </div>
      </section>

      {/* Main Action Grid: Today's Study Plan + Dual Modes */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 cols: Today's Plan & Flexible Controls */}
        <div className="lg:col-span-7 editorial-card p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--ink-primary)]">今日科学背诵计划</h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                已启用 {selectedBooks.map((b) => b.shortName).join(' + ') || '未选择词书'} · 交集高优队列共{' '}
                <span className="tabular-nums">{rankedWords.length.toLocaleString()}</span> 词
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPlanAdjuster((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)] hover:border-[var(--accent-oxford)] text-[var(--ink-primary)] cursor-pointer transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              调整今日词数
            </button>
          </div>

          {/* Inline Plan Adjuster (user can modify BOTH daily new limit AND daily review limit) */}
          {showPlanAdjuster && (
            <div className="rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-hairline)] p-4 space-y-3.5 animate-fade-in">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ink-primary)]">每日新学词数</span>
                  <span className="tabular-nums font-semibold text-[var(--accent-oxford)]">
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
                  className="w-full accent-[var(--accent-oxford)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--ink-primary)]">
                    每日复习词数上限（系统建议 {dailyPlan.suggestedReviewLimit} 词，当前到期 {dailyPlan.totalDueCount} 词）
                  </span>
                  <span className="tabular-nums font-semibold text-[var(--accent-amber)]">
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
                    <button
                      type="button"
                      onClick={() => {
                        updateSettings({ dailyReviewLimitOverride: null });
                        showToast('已恢复 FSRS 自动复习词数');
                      }}
                      className="text-xs px-2.5 py-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] cursor-pointer"
                    >
                      恢复自动
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Progress bar + Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-[var(--ink-secondary)]">今日完成度</span>
              <span className="text-sm font-semibold tabular-nums text-[var(--accent-oxford)]">
                {completedToday} / {totalTargetToday} 词（{pctToday}%）
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pctToday}%`, backgroundColor: 'var(--accent-oxford)' }}
              />
            </div>

            <div className="grid grid-cols-3 gap-3 pt-2">
              <div className="rounded-xl bg-[var(--bg-paper)] border border-[var(--border-hairline)] p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">待学新词</div>
                <div className="text-xl font-bold tabular-nums text-[var(--ink-primary)] mt-1">
                  {dailyPlan.newWords.length}
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
                  已学 {dailyPlan.completedNewToday}/{settings.dailyNewLimit}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bg-paper)] border border-[var(--border-hairline)] p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">今日复习</div>
                <div className="text-xl font-bold tabular-nums text-[var(--accent-amber)] mt-1">
                  {dailyPlan.cappedReviewWords.length}
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
                  已复习 {dailyPlan.completedReviewToday}/{dailyPlan.effectiveReviewLimit}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--bg-paper)] border border-[var(--border-hairline)] p-3">
                <div className="text-[11px] text-[var(--ink-muted)]">今日精读</div>
                <div className="text-xl font-bold tabular-nums text-[var(--accent-oxford)] mt-1">
                  {todayRec?.passagesRead || 0} 篇
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)] mt-0.5">
                  累计熟词 {masteredTotal}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Dual-Mode CTA buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('paragraph')}
              className="flex items-center justify-between p-4 rounded-xl bg-[var(--accent-oxford)] text-white hover:opacity-95 cursor-pointer transition-all text-left group"
            >
              <div>
                <div className="text-xs text-white/80 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" /> 推荐主模式
                </div>
                <div className="text-base font-semibold mt-0.5">进入段落语境背诵</div>
                <div className="text-xs text-white/75 mt-0.5">点词查义 · 原句发音 · 港大话题</div>
              </div>
              <BookOpen className="w-6 h-6 text-white/85 shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('flashcard', { flashcardMode: 'daily' })}
              className="flex items-center justify-between p-4 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent-oxford)] cursor-pointer transition-all text-left group"
            >
              <div>
                <div className="text-xs text-[var(--ink-muted)]">碎片时间极速刷词</div>
                <div className="text-base font-semibold text-[var(--ink-primary)] mt-0.5">
                  常规闪卡背诵模式
                </div>
                <div className="text-xs text-[var(--ink-secondary)] mt-0.5">
                  剩余 {dailyPlan.todayAllTargets.length} 词 · 共享 FSRS 曲线
                </div>
              </div>
              <Layers className="w-6 h-6 text-[var(--accent-amber)] shrink-0 group-hover:translate-x-0.5 transition-transform" />
            </button>
          </div>
        </div>

        {/* Right 5 cols: Starred Words Shortcut + Today's Top Intersection Preview */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="editorial-card p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--accent-crimson)]">
                <Star className="w-3.5 h-3.5 fill-current" />
                重点单词本专练
              </div>
              <div className="text-lg font-semibold text-[var(--ink-primary)] tabular-nums">
                已收藏 {starredQueue.length} 个重点难词
              </div>
              <p className="text-xs text-[var(--ink-secondary)]">
                支持独立词卡强化训练与重点词上下文原句回顾
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                starredQueue.length > 0
                  ? onNavigate('flashcard', { flashcardMode: 'starred' })
                  : onNavigate('starred')
              }
              className="shrink-0 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-crimson-bg)] text-[var(--accent-crimson)] border border-[var(--accent-crimson)]/30 hover:border-[var(--accent-crimson)] cursor-pointer transition-colors"
            >
              {starredQueue.length > 0 ? '开启专练' : '去查看'}
            </button>
          </div>

          <div className="editorial-card p-5 flex-1 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                今日优先推送（多词书高频交集）
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('wordbooks')}
                className="text-xs text-[var(--accent-oxford)] hover:underline cursor-pointer"
              >
                切换词书
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {dailyPlan.todayAllTargets.slice(0, 12).map((w) => (
                <span
                  key={w}
                  className="text-xs px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] border border-[var(--border-hairline)] text-[var(--ink-primary)] font-editorial"
                >
                  {w}
                </span>
              ))}
              {dailyPlan.todayAllTargets.length === 0 && (
                <p className="text-xs text-[var(--accent-oxford)]">
                  太棒了！今日计划的单词已全部打卡完成，可以去阅读一篇港大面试短文巩固语感。
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Visualization Row: Heatmap + FSRS Curve + Milestones */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 editorial-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[var(--accent-oxford)]" />
              近 12 周打卡热力图
            </h3>
            <span className="text-xs text-[var(--ink-muted)]">每天一点，复利惊人</span>
          </div>
          <CheckinHeatmapChart checkins={checkins} />
        </div>

        <div className="lg:col-span-7 editorial-card p-5 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
              FSRS 科学抗遗忘曲线预测
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-0.5 bg-[var(--accent-oxford)] inline-block" />
                按 FSRS 复习留存率
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-0.5 bg-[var(--accent-amber)] inline-block" />
                不复习自然遗忘
              </span>
            </div>
          </div>
          <ForgettingCurveChart series={curveSeries} />
        </div>
      </section>

      {/* Motivation Milestones */}
      <section className="editorial-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--ink-primary)] flex items-center gap-1.5">
            <Award className="w-4 h-4 text-[var(--accent-amber)]" />
            备考里程碑徽章
          </h3>
          <span className="text-xs text-[var(--ink-muted)]">
            已解锁 {badges.filter((b) => b.unlocked).length} / {badges.length}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {badges.map((b) => (
            <div
              key={b.id}
              className={`rounded-xl p-3.5 border transition-colors ${
                b.unlocked
                  ? 'bg-[var(--accent-oxford-soft)] border-[var(--accent-oxford)]/35'
                  : 'bg-[var(--bg-paper)] border-[var(--border-hairline)] opacity-80'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--ink-primary)]">{b.title}</span>
                <span
                  className={`text-[10px] font-medium tabular-nums px-1.5 py-0.5 rounded ${
                    b.unlocked
                      ? 'bg-[var(--accent-oxford)] text-white'
                      : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                  }`}
                >
                  {b.unlocked ? '已达成' : b.progress}
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-secondary)] mt-1">{b.desc}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
