import React from 'react';
import { getTodayDateStr } from '../core/srsScheduler';
import type { CheckinRecord } from '../types/vocab';

/**
 * Flat, shadow-free editorial SVG Check-in Heatmap (last 12 weeks).
 * Inspired by editorial diagram-design principles: crisp grid, high legibility, tabular legend.
 */
export const CheckinHeatmapChart: React.FC<{
  checkins: Record<string, CheckinRecord>;
}> = ({ checkins }) => {
  const weeks = 12;
  const totalDays = weeks * 7;
  const today = new Date();
  const cells: { date: string; count: number; weekIdx: number; dayIdx: number }[] = [];

  for (let i = totalDays - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = getTodayDateStr(d);
    const rec = checkins[key];
    const count = rec ? rec.newWordsCount + rec.reviewWordsCount + rec.passagesRead * 5 : 0;
    const pos = totalDays - 1 - i;
    cells.push({
      date: key,
      count,
      weekIdx: Math.floor(pos / 7),
      dayIdx: pos % 7,
    });
  }

  const getFill = (count: number) => {
    if (count === 0) return 'var(--bg-subtle)';
    if (count < 10) return '#B8D4C9';
    if (count < 25) return '#6FA894';
    if (count < 45) return '#327A63';
    return 'var(--accent-oxford)';
  };

  const cellSize = 14;
  const gap = 4;
  const width = weeks * (cellSize + gap) + 8;
  const height = 7 * (cellSize + gap) + 18;

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full max-w-[340px] h-auto block"
        role="img"
        aria-label="近 12 周背单词打卡热力图"
      >
        {cells.map((c) => (
          <rect
            key={c.date}
            x={c.weekIdx * (cellSize + gap) + 2}
            y={c.dayIdx * (cellSize + gap) + 2}
            width={cellSize}
            height={cellSize}
            rx={3}
            fill={getFill(c.count)}
            stroke="var(--border-hairline)"
            strokeWidth={c.count === 0 ? 0.8 : 0}
          >
            <title>{`${c.date}：学习量 ${c.count}`}</title>
          </rect>
        ))}
        <text x={2} y={height - 2} fontSize="9.5" fill="var(--ink-muted)">
          12 周前
        </text>
        <text x={width - 28} y={height - 2} fontSize="9.5" fill="var(--ink-muted)">
          今天
        </text>
      </svg>
    </div>
  );
};

/**
 * Editorial SVG Forgetting Curve comparing FSRS-scheduled retention vs unreviewed Ebbinghaus decay.
 */
export const ForgettingCurveChart: React.FC<{
  series: { day: number; label: string; withReview: number; withoutReview: number }[];
}> = ({ series }) => {
  const width = 360;
  const height = 152;
  const padL = 32;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (idx: number) => padL + (idx / Math.max(1, series.length - 1)) * plotW;
  const toY = (pct: number) => padT + ((100 - pct) / 100) * plotH;

  const buildPath = (key: 'withReview' | 'withoutReview') =>
    series
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(pt[key]).toFixed(1)}`)
      .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block"
      role="img"
      aria-label="FSRS 艾宾浩斯遗忘曲线预测图"
    >
      {/* Subtle horizontal guides */}
      {[100, 75, 50, 25].map((pct) => (
        <g key={pct}>
          <line
            x1={padL}
            y1={toY(pct)}
            x2={width - padR}
            y2={toY(pct)}
            stroke="var(--border-hairline)"
            strokeWidth={1}
            strokeDasharray={pct === 100 ? undefined : '3 3'}
          />
          <text
            x={padL - 6}
            y={toY(pct) + 3}
            textAnchor="end"
            fontSize="9"
            fill="var(--ink-muted)"
          >
            {pct}%
          </text>
        </g>
      ))}

      {/* Unreviewed decay curve */}
      <path
        d={buildPath('withoutReview')}
        fill="none"
        stroke="var(--accent-amber)"
        strokeWidth={1.8}
        strokeDasharray="4 3"
      />

      {/* FSRS reviewed retention curve */}
      <path
        d={buildPath('withReview')}
        fill="none"
        stroke="var(--accent-oxford)"
        strokeWidth={2.4}
      />

      {/* Data nodes & X labels */}
      {series.map((pt, i) => (
        <g key={pt.day}>
          <circle
            cx={toX(i)}
            cy={toY(pt.withReview)}
            r={3.2}
            fill="var(--bg-surface)"
            stroke="var(--accent-oxford)"
            strokeWidth={2}
          />
          <circle
            cx={toX(i)}
            cy={toY(pt.withoutReview)}
            r={2.5}
            fill="var(--accent-amber)"
          />
          <text
            x={toX(i)}
            y={height - 6}
            textAnchor="middle"
            fontSize="9.5"
            fill="var(--ink-muted)"
          >
            {pt.label}
          </text>
        </g>
      ))}
    </svg>
  );
};

/**
 * Horizontal editorial bar chart visualizing multi-wordbook intersection priority buckets.
 */
export const WordbookOverlapChart: React.FC<{
  totalUnique: number;
  buckets: { overlap: number; count: number; label: string }[];
}> = ({ totalUnique, buckets }) => {
  if (totalUnique === 0 || buckets.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {buckets.map((b) => {
        const pct = Math.max(2, Math.round((b.count / totalUnique) * 100));
        const isHighPriority = b.overlap >= 2;
        return (
          <div key={b.overlap} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--ink-primary)]">{b.label}</span>
              <span className="tabular-nums text-[var(--ink-secondary)]">
                {b.count.toLocaleString()} 词（{pct}%）
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  backgroundColor: isHighPriority ? 'var(--accent-oxford)' : 'var(--accent-amber)',
                  opacity: isHighPriority ? Math.min(1, 0.68 + b.overlap * 0.1) : 0.72,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
