import React from 'react';
import { cn } from './cn';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'rose'
  | 'rose-solid'
  | 'subtle'
  | 'ghost';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--band-bg)] text-[var(--band-ink)] border border-[var(--accent-forest)]/40 hover:bg-[var(--accent-forest-deep)]',
  secondary:
    'bg-[var(--bg-elevated)] text-[var(--ink-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-forest)] hover:bg-[var(--bg-surface)]',
  rose:
    'bg-[var(--accent-rose-bg)] text-[var(--accent-rose-ink)] border border-[var(--accent-rose)]/65 hover:border-[var(--accent-rose-ink)]',
  'rose-solid':
    'bg-[#9E4360] text-[#FAF6EC] border border-[#9E4360] hover:bg-[#873550]',
  subtle:
    'bg-[var(--bg-subtle)] text-[var(--ink-primary)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)]',
  ghost:
    'bg-transparent text-[var(--ink-secondary)] border border-transparent hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: 'text-xs px-2.5 py-1.5 gap-1.5',
  sm: 'text-xs px-3 py-1.5 gap-1.5',
  md: 'text-xs sm:text-[13px] px-4 py-2 gap-2',
  lg: 'text-sm px-6 py-2.5 gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'secondary',
  size = 'sm',
  className,
  type = 'button',
  children,
  ...props
}) => {
  return (
    <button
      type={type}
      className={cn(
        'btn-tactile inline-flex items-center justify-center font-medium rounded-[6px] cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
};
