import React, { useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Cloud,
  LayoutDashboard,
  Layers,
  Moon,
  RefreshCw,
  Settings,
  Star,
  Sun,
} from 'lucide-react';
import { CheckinCompleteModal } from './components/CheckinCompleteModal';
import { Button, Card } from './components/ui';
import { VocabProvider, useVocab } from './context/VocabContext';
import { DashboardPage } from './pages/DashboardPage';
import { FlashcardModePage } from './pages/FlashcardModePage';
import { ParagraphModePage } from './pages/ParagraphModePage';
import { SettingsPage } from './pages/SettingsPage';
import { StarredWordsPage } from './pages/StarredWordsPage';
import { WordbooksPage } from './pages/WordbooksPage';
import type { AppTab } from './types/vocab';

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: '今日总览', shortLabel: '今日', icon: LayoutDashboard },
  { id: 'paragraph', label: '段落语境', shortLabel: '段落', icon: BookOpen },
  { id: 'flashcard', label: '闪卡背词', shortLabel: '闪卡', icon: Layers },
  { id: 'starred', label: '重点词本', shortLabel: '重点', icon: Star },
  { id: 'wordbooks', label: '词书中心', shortLabel: '词书', icon: BookMarked },
  { id: 'settings', label: '设置同步', shortLabel: '设置', icon: Settings },
];

const AppShell: React.FC = () => {
  const {
    ready,
    loadError,
    settings,
    starredQueue,
    syncStatus,
    toastMessage,
    toastAction,
    clearToast,
    checkinCelebration,
    dismissCheckinCelebration,
    updateSettings,
    syncNow,
  } = useVocab();

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [flashcardInitialMode, setFlashcardInitialMode] = useState<'daily' | 'starred' | 'extra'>(
    'daily'
  );

  const handleNavigate = (
    tab: AppTab,
    opts?: { flashcardMode?: 'daily' | 'starred' | 'extra' }
  ) => {
    if (opts?.flashcardMode) {
      setFlashcardInitialMode(opts.flashcardMode);
    }
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card variant="topped" className="p-6 max-w-md text-center space-y-2">
          <h1 className="font-editorial text-xl font-semibold text-[var(--accent-rose-ink)]">
            词库加载失败
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">{loadError}</p>
        </Card>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3.5 p-6">
        <div className="w-11 h-11 rounded-full border-[1.5px] border-[var(--accent-rose)] bg-[var(--accent-rose-bg)] text-[var(--accent-rose-ink)] flex items-center justify-center font-editorial font-semibold text-base tracking-wide">
          LC
        </div>
        <p className="text-sm text-[var(--ink-secondary)]">正在装载双语考纲词库与词形还原引擎…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pb-24 lg:pb-12 overflow-x-clip">
      {/* Sticky Editorial Masthead */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]/92 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand Monogram & Masthead Title */}
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer text-left shrink-0 btn-tactile"
          >
            <span className="w-9 h-9 rounded-full border-[1.5px] border-[var(--accent-rose)] bg-[var(--accent-rose-bg)] text-[var(--accent-rose-ink)] font-editorial font-semibold text-sm flex items-center justify-center shrink-0">
              LC
            </span>
            <div>
              <div className="font-editorial font-medium text-[17px] leading-none text-[var(--ink-primary)] tracking-tight">
                LexiContext{' '}
                <span className="font-sans text-xs font-semibold text-[var(--accent-forest)]">
                  词境
                </span>
              </div>
              <div className="font-mono-label text-[9.5px] text-[var(--ink-muted)] mt-1 hidden xl:block">
                SCHOLARLY VOCABULARY ENGINE
              </div>
            </div>
          </button>

          {/* Desktop & Landscape Tablet Editorial Underline Navigation */}
          <nav className="hidden lg:flex items-center gap-1 xl:gap-2 min-w-0" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`relative inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-2 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-[var(--accent-forest)] font-semibold'
                      : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === 'starred' && starredQueue.length > 0 && (
                    <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-[var(--accent-rose-bg)] text-[var(--accent-rose-ink)] border border-[var(--accent-rose)]/35 tabular-nums">
                      {starredQueue.length}
                    </span>
                  )}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-2 -bottom-[11px] h-[2px] bg-[var(--accent-forest)] flex justify-center"
                    >
                      <span className="w-1 h-1 rounded-full bg-[var(--accent-forest)] -translate-y-[1px]" />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utilities: Sync + Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {settings.gistToken ? (
              <Button
                variant="secondary"
                size="xs"
                onClick={() => syncNow(false)}
                title="立即与 GitHub Gist 双向同步"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[var(--accent-forest)] ${
                    syncStatus === 'syncing' ? 'animate-spin' : ''
                  }`}
                />
                <span className="hidden sm:inline">同步</span>
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="xs"
                onClick={() => handleNavigate('settings')}
                title="配置手机/iPad 跨端同步"
                className="text-[var(--ink-secondary)]"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">跨端同步</span>
              </Button>
            )}

            <button
              type="button"
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              aria-label="切换日间/护眼暗夜模式"
              className="btn-tactile w-8 h-8 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)] hover:border-[var(--accent-forest)] hover:text-[var(--ink-primary)] flex items-center justify-center cursor-pointer"
            >
              {settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-[var(--accent-amber)]" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7">
        {activeTab === 'dashboard' && <DashboardPage onNavigate={handleNavigate} />}
        {activeTab === 'paragraph' && <ParagraphModePage />}
        {activeTab === 'flashcard' && (
          <FlashcardModePage
            initialMode={flashcardInitialMode}
            onGoToParagraph={() => handleNavigate('paragraph')}
            onGoToDashboard={() => handleNavigate('dashboard')}
          />
        )}
        {activeTab === 'starred' && (
          <StarredWordsPage
            onStartStarredDrill={() => handleNavigate('flashcard', { flashcardMode: 'starred' })}
          />
        )}
        {activeTab === 'wordbooks' && <WordbooksPage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>

      {/* Mobile & Portrait Tablet Bottom Fixed Navigation Bar (PWA friendly) */}
      <nav
        aria-label="移动端底部导航"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/96 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-6 px-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`relative flex flex-col items-center justify-center py-2 gap-0.5 text-[10px] cursor-pointer transition-colors ${
                  isActive
                    ? 'text-[var(--accent-forest)] font-semibold'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-3 h-[2px] bg-[var(--accent-forest)] rounded-b-full"
                  />
                )}
                <Icon className="w-4 h-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Daily Check-in Celebration Page & Auto-Redirect */}
      {checkinCelebration && (
        <CheckinCompleteModal
          data={checkinCelebration}
          onGoHome={() => {
            dismissCheckinCelebration();
            handleNavigate('dashboard');
          }}
          onStay={dismissCheckinCelebration}
        />
      )}

      {/* Archival Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 pl-4 pr-2.5 py-2 rounded-full bg-[var(--band-bg)] text-[var(--band-ink)] border border-[var(--band-accent)]/50 text-xs font-medium shadow-md animate-fade-in flex items-center gap-2.5 max-w-[92vw]">
          <span className="truncate">{toastMessage}</span>
          {toastAction && (
            <button
              type="button"
              onClick={() => {
                toastAction.onClick();
                clearToast();
              }}
              className="btn-tactile shrink-0 px-2.5 py-0.5 rounded-full bg-[var(--band-accent)] text-[#1A1A17] text-[11px] font-semibold cursor-pointer hover:opacity-90"
            >
              {toastAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <VocabProvider>
      <AppShell />
    </VocabProvider>
  );
}

export default App;
