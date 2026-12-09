import React from 'react';
import { cn } from './cn';

export type CardVariant = 'default' | 'topped' | 'band' | 'subtle';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant;
  interactive?: boolean;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'editorial-card',
  topped: 'editorial-card editorial-card-topped',
  band: 'editorial-band',
  subtle: 'bg-[var(--bg-subtle)]/75 border border-[var(--border-hairline)] rounded-[8px]',
};

export const Card: React.FC<CardProps> = ({
  variant = 'default',
  interactive = false,
  className,
  children,
  ...props
}) => {
  return (
    <div
      className={cn(
        VARIANT_CLASSES[variant],
        interactive && 'editorial-card-interactive',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
};

export interface EditorialRuleProps {
  tone?: 'forest' | 'rose' | 'hairline';
  className?: string;
}

export const EditorialRule: React.FC<EditorialRuleProps> = ({
  tone = 'hairline',
  className,
}) => {
  const toneClass =
    tone === 'rose'
      ? 'h-[2px] bg-[var(--band-accent)]'
      : tone === 'forest'
        ? 'h-[2px] bg-[var(--accent-forest)]'
        : 'h-px bg-[var(--border-hairline)]';

  return <div className={cn('w-full', toneClass, className)} aria-hidden="true" />;
};
