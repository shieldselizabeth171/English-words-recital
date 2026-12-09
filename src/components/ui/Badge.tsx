import React from 'react';
import { cn } from './cn';

export type BadgeVariant =
  | 'forest'
  | 'forest-solid'
  | 'rose'
  | 'rose-solid'
  | 'amber'
  | 'neutral';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  mono?: boolean;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  forest:
    'bg-[var(--accent-forest-soft)] text-[var(--accent-forest)] border border-[var(--accent-forest)]/20',
  'forest-solid':
    'bg-[var(--band-bg)] text-[var(--band-ink)] border border-[var(--accent-forest)]/30',
  rose:
    'bg-[var(--accent-rose-bg)] text-[var(--accent-rose-ink)] border border-[var(--accent-rose)]/45',
  'rose-solid':
    'bg-[var(--accent-rose)] text-[#1A1A17] border border-[var(--accent-rose)]',
  amber:
    'bg-[var(--accent-amber-bg)] text-[var(--accent-amber)] border border-[var(--accent-amber-border)]/60',
  neutral:
    'bg-[var(--bg-subtle)] text-[var(--ink-secondary)] border border-[var(--border-hairline)]',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  mono = false,
  className,
  children,
  ...props
}) => {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] text-[11px] font-medium whitespace-nowrap',
        mono && 'font-mono-label text-[10px]',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};
