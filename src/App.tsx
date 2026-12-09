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
import { VocabProvider, useVocab } from './context/VocabContext';
import { DashboardPage } from './pages/DashboardPage';
import { FlashcardModePage } from './pages/FlashcardModePage';
import { ParagraphModePage } from './pages/ParagraphModePage';
import { SettingsPage } from './pages/SettingsPage';
import { StarredWordsPage } from './pages/StarredWordsPage';
import { WordbooksPage } from './pages/WordbooksPage';
import type { AppTab } from './types/vocab';

const NAV_ITEMS: { id: AppTab; label: string; shortLabel: string; icon: React.FC<{ className?: string }> }[] = [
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
    updateSettings,
    syncNow,
  } = useVocab();

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [flashcardInitialMode, setFlashcardInitialMode] = useState<'daily' | 'starred' | 'extra'>('daily');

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
        <div className="editorial-card p-6 max-w-md text-center space-y-2">
          <h1 className="font-editorial text-xl font-semibold text-[var(--accent-crimson)]">
            词库加载失败
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-10 h-10 rounded-xl bg-[var(--accent-oxford)] text-white flex items-center justify-center font-editorial font-bold text-xl">
          L
        </div>
        <p className="text-sm text-[var(--ink-secondary)]">正在装载双语考纲词库与词形还原引擎…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col pb-20 md:pb-10">
      {/* Top Editorial Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-paper)]/92 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => handleNavigate('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer text-left"
          >
            <span className="w-8 h-8 rounded-lg bg-[var(--accent-oxford)] text-[#FAF8F3] font-editorial font-bold text-lg flex items-center justify-center relative">
              L
              <span className="w-2 h-2 rounded-full bg-[#E39B4B] absolute top-1.5 right-1.5" />
            </span>
            <div>
              <div className="font-editorial font-semibold text-base leading-none text-[var(--ink-primary)]">
                LexiContext <span className="font-sans text-xs font-medium text-[var(--accent-oxford)]">词境</span>
              </div>
              <div className="text-[10px] text-[var(--ink-muted)] mt-0.5 hidden sm:block">
                语境段落 · 科学抗遗忘 · HKU 冲刺
              </div>
            </div>
          </button>

          {/* Desktop & iPad Horizontal Nav */}
          <nav className="hidden md:flex items-center gap-1" aria-label="主导航">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-oxford-soft)] text-[var(--accent-oxford)]'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.id === 'starred' && starredQueue.length > 0 && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[var(--accent-crimson-bg)] text-[var(--accent-crimson)] tabular-nums">
                      {starredQueue.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utilities: Sync + Theme Toggle */}
          <div className="flex items-center gap-1.5">
            {settings.gistToken ? (
              <button
                type="button"
                onClick={() => syncNow(false)}
                title="立即与 GitHub Gist 双向同步"
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--accent-oxford)] cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[var(--accent-oxford)] ${
                    syncStatus === 'syncing' ? 'animate-spin' : ''
                  }`}
                />
                <span className="hidden sm:inline">同步</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNavigate('settings')}
                title="配置手机/iPad 跨端同步"
                className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:text-[var(--accent-oxford)] cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">跨端同步</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
              }
              aria-label="切换日间/护眼暗夜模式"
              className="p-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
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

      {/* Mobile Bottom Fixed Navigation Bar (PWA friendly) */}
      <nav
        aria-label="移动端底部导航"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-6 px-1 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`flex flex-col items-center justify-center py-1 gap-0.5 text-[10px] cursor-pointer ${
                  isActive ? 'text-[var(--accent-oxford)] font-semibold' : 'text-[var(--ink-muted)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-[var(--ink-primary)] text-[var(--bg-paper)] text-xs font-medium shadow-md animate-fade-in">
          {toastMessage}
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
