import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  children,
  className,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="lg:hidden fixed inset-0 z-50 flex items-end bg-[#141713]/45 backdrop-blur-[1.5px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={cn(
          'w-full max-h-[82vh] overflow-y-auto rounded-t-[14px] bg-[var(--bg-surface)] border-t-2 border-x border-[var(--accent-forest)]/80 px-4 pt-2.5 pb-safe animate-fade-in',
          className
        )}
      >
        <div
          className="w-10 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-3"
          aria-hidden="true"
        />
        {children}
      </div>
    </div>,
    document.body
  );
};
