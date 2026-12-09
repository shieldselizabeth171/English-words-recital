import React from 'react';
import { getTodayDateStr } from '../core/srsScheduler';
import type { CheckinRecord } from '../types/vocab';
import { Badge } from './ui';

const DAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Flat, shadow-free Editorial Forest SVG Check-in Heatmap (last 12 calendar weeks).
 * Aligns weeks strictly to Monday–Sunday with JetBrains Mono row/column ticks.
 */
export const CheckinHeatmapChart: React.FC<{
  checkins: Record<string, CheckinRecord>;
}> = ({ checkins }) => {
  const weeks = 12;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Monday = 0 ... Sunday = 6
  const todayDayIdx = (today.getDay() + 6) % 7;
  const startOfCurrentWeek = new Date(today);
  startOfCurrentWeek.setDate(today.getDate() - todayDayIdx);

  const startDate = new Date(startOfCurrentWeek);
  startDate.setDate(startOfCurrentWeek.getDate() - (weeks - 1) * 7);

  const cells: {
    date: string;
    count: number;
    weekIdx: number;
    dayIdx: number;
    isFuture: boolean;
  }[] = [];

  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(startDate);
      cellDate.setDate(startDate.getDate() + w * 7 + d);
      const isFuture = cellDate.getTime() > today.getTime();
      const key = getTodayDateStr(cellDate);
      const rec = checkins[key];
      const count = rec
        ? rec.newWordsCount + rec.reviewWordsCount + rec.passagesRead * 5
        : 0;
      cells.push({
        date: key,
        count,
        weekIdx: w,
        dayIdx: d,
        isFuture,
      });
    }
  }

  const getFill = (count: number, isFuture: boolean) => {
    if (isFuture) return 'transparent';
    if (count === 0) return 'var(--heat-0)';
    if (count < 10) return 'var(--heat-1)';
    if (count < 25) return 'var(--heat-2)';
    if (count < 45) return 'var(--heat-3)';
    return 'var(--heat-4)';
  };

  const cellSize = 16;
  const gap = 5;
  const step = cellSize + gap;
  const padL = 30;
  const padT = 18;
  const padR = 4;
  const padB = 4;
  const width = padL + weeks * step - gap + padR;
  const height = padT + 7 * step - gap + padB;

  return (
    <div className="space-y-2.5">
      <div className="w-full overflow-x-auto scrollbar-none">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full max-w-[360px] h-auto block"
          role="img"
          aria-label="近 12 周背单词打卡热力图"
        >
          {/* Week column headers (JetBrains Mono) */}
          {Array.from({ length: weeks }, (_, w) => (
            <text
              key={w}
              x={padL + w * step + cellSize / 2}
              y={11}
              textAnchor="middle"
              fontSize="7.5"
              fontFamily="var(--font-mono)"
              fill="var(--ink-muted)"
            >
              {`W${String(w + 1).padStart(2, '0')}`}
            </text>
          ))}

          {/* Weekday row labels */}
          {DAY_LABELS.map((label, d) => (
            <text
              key={label}
              x={padL - 6}
              y={padT + d * step + cellSize / 2 + 2.8}
              textAnchor="end"
              fontSize="7.5"
              fontFamily="var(--font-mono)"
              fill="var(--ink-muted)"
            >
              {d % 2 === 0 || d === 6 ? label : ''}
            </text>
          ))}

          {/* Heatmap squares (2px editorial radius, flat color, no shadow) */}
          {cells.map((c) => (
            <rect
              key={c.date}
              x={padL + c.weekIdx * step}
              y={padT + c.dayIdx * step}
              width={cellSize}
              height={cellSize}
              rx={2}
              fill={getFill(c.count, c.isFuture)}
              stroke={
                c.isFuture
                  ? 'var(--border-hairline)'
                  : c.count === 0
                    ? 'var(--border-hairline)'
                    : 'none'
              }
              strokeWidth={c.isFuture || c.count === 0 ? 0.75 : 0}
              strokeDasharray={c.isFuture ? '2 2' : undefined}
              opacity={c.isFuture ? 0.45 : 1}
            >
              <title>
                {c.isFuture ? `${c.date}` : `${c.date}：学习量 ${c.count}`}
              </title>
            </rect>
          ))}
        </svg>
      </div>

      {/* Crisp 2px square swatch legend */}
      <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
        <span className="font-mono-label text-[10px]">12-WEEK CADENCE</span>
        <div className="flex items-center gap-1.5">
          <span>少</span>
          {(['var(--heat-0)', 'var(--heat-1)', 'var(--heat-2)', 'var(--heat-3)', 'var(--heat-4)'] as const).map(
            (token, idx) => (
              <span
                key={idx}
                className="inline-block w-2.5 h-2.5 rounded-[2px] border border-[var(--border-hairline)]"
                style={{ backgroundColor: token }}
              />
            )
          )}
          <span>多</span>
        </div>
      </div>
    </div>
  );
};

/**
 * Editorial SVG Forgetting Curve comparing FSRS-scheduled retention vs unreviewed Ebbinghaus decay.
 * Follows diagram-design rules: crisp 2px L-shaped inner axes, horizontal reference rules, mono ticks.
 */
export const ForgettingCurveChart: React.FC<{
  series: { day: number; label: string; withReview: number; withoutReview: number }[];
}> = ({ series }) => {
  const width = 380;
  const height = 166;
  const padL = 36;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const toX = (idx: number) => padL + (idx / Math.max(1, series.length - 1)) * plotW;
  const toY = (pct: number) => padT + ((100 - pct) / 100) * plotH;

  const buildPath = (key: 'withReview' | 'withoutReview') =>
    series
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(pt[key]).toFixed(1)}`)
      .join(' ');

  const buildAreaPath = () => {
    if (series.length === 0) return '';
    const line = buildPath('withReview');
    const lastX = toX(series.length - 1).toFixed(1);
    const firstX = toX(0).toFixed(1);
    const baseY = toY(0).toFixed(1);
    return `${line} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  };

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block"
      role="img"
      aria-label="FSRS 艾宾浩斯遗忘曲线预测图"
    >
      {/* Horizontal percentage guides */}
      {[100, 75, 50, 25, 0].map((pct) => (
        <g key={pct}>
          {pct > 0 && (
            <line
              x1={padL}
              y1={toY(pct)}
              x2={width - padR}
              y2={toY(pct)}
              stroke="var(--border-hairline)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
          )}
          <text
            x={padL - 7}
            y={toY(pct) + 3}
            textAnchor="end"
            fontSize="8.5"
            fontFamily="var(--font-mono)"
            fill="var(--ink-muted)"
          >
            {pct}%
          </text>
        </g>
      ))}

      {/* Subtle forest tint under FSRS retention curve */}
      <path d={buildAreaPath()} fill="var(--accent-forest)" fillOpacity={0.07} />

      {/* 2px L-shaped inner axis rules (no enclosing box) */}
      <line
        x1={padL}
        y1={padT}
        x2={padL}
        y2={padT + plotH}
        stroke="var(--border-strong)"
        strokeWidth={1.6}
      />
      <line
        x1={padL}
        y1={padT + plotH}
        x2={width - padR}
        y2={padT + plotH}
        stroke="var(--border-strong)"
        strokeWidth={1.6}
      />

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
        stroke="var(--accent-forest)"
        strokeWidth={2.4}
      />

      {/* Data nodes & X-axis labels */}
      {series.map((pt, i) => (
        <g key={pt.day}>
          <circle
            cx={toX(i)}
            cy={toY(pt.withReview)}
            r={3.3}
            fill="var(--bg-surface)"
            stroke="var(--accent-forest)"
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
            y={height - 7}
            textAnchor="middle"
            fontSize="8.5"
            fontFamily="var(--font-mono)"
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
    <div className="space-y-3">
      {buckets.map((b) => {
        const pct = Math.max(2, Math.round((b.count / totalUnique) * 100));
        const isHighPriority = b.overlap >= 2;
        return (
          <div key={b.overlap} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Badge variant={isHighPriority ? 'forest' : 'amber'} mono>
                  {isHighPriority ? `OVERLAP ×${b.overlap}` : 'SINGLE'}
                </Badge>
                <span className="font-medium text-[var(--ink-primary)] truncate">
                  {b.label}
                </span>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)] shrink-0">
                {b.count.toLocaleString()} · {pct}%
              </span>
            </div>
            <div className="h-[5px] w-full rounded-[2px] bg-[var(--bg-subtle)] overflow-hidden">
              <div
                className="h-full rounded-[2px] transition-all duration-300"
                style={{
                  width: `${pct}%`,
                  backgroundColor: isHighPriority ? 'var(--accent-forest)' : 'var(--accent-amber)',
                  opacity: isHighPriority ? Math.min(1, 0.72 + b.overlap * 0.08) : 0.85,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
