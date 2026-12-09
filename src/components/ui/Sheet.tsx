import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';

const DESKTOP_MEDIA_QUERY = '(min-width: 1024px)';

function useIsDesktopViewport(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const update = () => setIsDesktop(mq.matches);
    update();

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  return isDesktop;
}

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
  const isDesktop = useIsDesktopViewport();
  const shouldRender = open && !isDesktop;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!shouldRender) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [shouldRender]);

  if (!shouldRender || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="lg:hidden fixed inset-0 z-50 flex items-end bg-[#141713]/45 backdrop-blur-[1.5px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={cn(
          'w-full max-h-[82vh] overflow-y-auto overscroll-contain rounded-t-[14px] bg-[var(--bg-surface)] border-t-2 border-x border-[var(--accent-forest)]/80 px-4 pt-2.5 pb-safe animate-fade-in',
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
