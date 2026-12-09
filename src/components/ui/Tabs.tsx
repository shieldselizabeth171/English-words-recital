import { cn } from './cn';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface SegmentedTabsProps<T extends string> {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  variant?: 'forest' | 'ivory';
  className?: string;
}

export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  variant = 'forest',
  className,
}: SegmentedTabsProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        'inline-flex items-center rounded-[6px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 p-0.5 text-xs overflow-x-auto scrollbar-none max-w-full',
        className
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        const activeStyle =
          variant === 'forest'
            ? 'bg-[var(--band-bg)] text-[var(--band-ink)] font-medium'
            : 'bg-[var(--bg-elevated)] text-[var(--accent-forest)] font-semibold border border-[var(--border-hairline)]';
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'btn-tactile px-2.5 py-1 rounded-[4px] cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5',
              active
                ? activeStyle
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            )}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className={cn(
                  'font-mono text-[10px] tabular-nums',
                  active ? 'opacity-85' : 'text-[var(--ink-muted)]'
                )}
              >
                ({item.count})
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
