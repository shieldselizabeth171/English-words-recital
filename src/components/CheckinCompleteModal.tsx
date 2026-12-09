import React, { useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Home, Sparkles } from 'lucide-react';
import type { CheckinCelebrationData } from '../types/vocab';
import { Badge, Button, Card, EditorialRule } from './ui';

interface CheckinCompleteModalProps {
  data: CheckinCelebrationData;
  onGoHome: () => void;
  onStay: () => void;
}

const AUTO_REDIRECT_SECONDS = 4;

export const CheckinCompleteModal: React.FC<CheckinCompleteModalProps> = ({
  data,
  onGoHome,
  onStay,
}) => {
  const [secondsLeft, setSecondsLeft] = useState(AUTO_REDIRECT_SECONDS);
  const onGoHomeRef = useRef(onGoHome);
  const redirectedRef = useRef(false);

  onGoHomeRef.current = onGoHome;

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0 && !redirectedRef.current) {
      redirectedRef.current = true;
      onGoHomeRef.current();
    }
  }, [secondsLeft]);

  const handleManualGoHome = () => {
    if (redirectedRef.current) return;
    redirectedRef.current = true;
    onGoHomeRef.current();
  };

  const progressPct = Math.round(
    ((AUTO_REDIRECT_SECONDS - secondsLeft) / AUTO_REDIRECT_SECONDS) * 100
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-complete-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in"
    >
      <Card
        variant="topped"
        className="w-full max-w-md overflow-hidden shadow-xl border border-[var(--border-strong)] p-0"
      >
        {/* Top Editorial Forest Hero Band */}
        <div className="bg-[var(--band-bg)] text-[var(--band-ink)] px-6 py-6 space-y-3 text-center">
          <div className="w-12 h-12 rounded-full border border-[var(--band-accent)]/50 bg-white/10 text-[var(--band-accent)] mx-auto flex items-center justify-center">
            <Award className="w-6 h-6" />
          </div>

          <div className="font-mono-label text-[10.5px] text-[var(--band-accent)] flex items-center justify-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>DAILY CHECK-IN COMPLETE · DAY {Math.max(1, data.streakDays)}</span>
          </div>

          <h2
            id="checkin-complete-title"
            className="font-editorial text-2xl sm:text-[28px] font-medium text-[var(--band-ink)] leading-tight"
          >
            今日打卡已完成！
          </h2>

          <p className="font-mono text-[11px] text-[var(--band-muted)] tabular-nums">
            {data.date}
          </p>
        </div>

        {/* Body Metrics & Countdown */}
        <div className="bg-[var(--bg-surface)] px-6 py-5 space-y-4">
          <div className="grid grid-cols-3 gap-2.5 text-center">
            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-3">
              <div className="font-editorial text-2xl font-medium text-[var(--accent-forest)] tabular-nums">
                {data.newWordsCount}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">今日新学词</div>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-3">
              <div className="font-editorial text-2xl font-medium text-[var(--accent-amber)] tabular-nums">
                {data.reviewWordsCount}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">今日复习词</div>
            </div>

            <div className="rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-3">
              <div className="font-editorial text-2xl font-medium text-[var(--accent-rose-ink)] tabular-nums">
                {data.streakDays}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">连续打卡天</div>
            </div>
          </div>

          {data.passagesRead > 0 && (
            <div className="flex justify-center">
              <Badge variant="forest">
                <Sparkles className="w-3 h-3" />
                今日已完成 {data.passagesRead} 篇语境精读
              </Badge>
            </div>
          )}

          <EditorialRule />

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--ink-secondary)]">
              <span>将在 {secondsLeft} 秒后自动返回主页面（今日总览）…</span>
              <span className="font-mono text-[10.5px] text-[var(--ink-muted)] tabular-nums">
                {secondsLeft}s
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-forest)] transition-all duration-700 ease-linear"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <Button
              variant="primary"
              size="md"
              className="flex-1"
              onClick={handleManualGoHome}
            >
              <Home className="w-4 h-4" />
              立即返回主页
            </Button>
            <Button variant="secondary" size="md" onClick={onStay}>
              留在当前页
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
};
