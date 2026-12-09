import React from 'react';
import { cn } from './cn';

const FIELD_BASE =
  'w-full text-xs sm:text-[13px] px-3 py-2 rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--accent-forest)] transition-colors';

export const Input: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className,
  ...props
}) => <input className={cn(FIELD_BASE, className)} {...props} />;

export const Textarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className,
  ...props
}) => <textarea className={cn(FIELD_BASE, 'leading-relaxed', className)} {...props} />;

export const Select: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className,
  children,
  ...props
}) => (
  <select className={cn(FIELD_BASE, 'cursor-pointer', className)} {...props}>
    {children}
  </select>
);
