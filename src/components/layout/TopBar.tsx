import React, { useEffect, useRef } from 'react';
import { LogOut, Menu, Moon, Search, Sun, X } from 'lucide-react';
import type { NavView, UserProfile } from '../../types/storebet';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface TopBarProps {
  activeView: NavView;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  user: UserProfile;
  onOpenMobileMenu: () => void;
  onSelectView: (view: NavView) => void;
  onLogout: () => void;
}

const VIEW_LABELS: Record<NavView, string> = {
  dashboard: 'Dashboard',
  files: 'My Files',
  notes: 'Notes',
  photos: 'Photos',
  favorites: 'Favorites',
  shared: 'Shared Items',
  trash: 'Recycle Bin',
  settings: 'Settings & Security',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  searchQuery,
  onSearchChange,
  resolvedTheme,
  onToggleTheme,
  user,
  onOpenMobileMenu,
  onSelectView,
  onLogout,
}) => {
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-sm sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
      <div className="flex items-center justify-between gap-4">
        {/* Left: Mobile Drawer Trigger + Section Heading */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="hidden text-slate-400 sm:inline dark:text-slate-500">StoreBet</span>
            <span className="hidden text-slate-300 sm:inline dark:text-slate-700" aria-hidden="true">
              /
            </span>
            <h1 className="font-display truncate text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">
              {VIEW_LABELS[activeView]}
            </h1>
          </div>
        </div>

        {/* Center/Right: Global Search + Theme + PWA Install + Profile */}
        <div className="flex flex-1 items-center justify-end gap-2.5 sm:gap-3">
          <div className="relative hidden w-full max-w-md md:block">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={searchRef}
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search files, folders, notes... (⌘K)"
              aria-label="Global search"
              className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500 dark:focus:border-blue-500 dark:focus:bg-slate-900"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <PWAInstallButton compact />

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
            }
            title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectView('settings')}
            aria-label="Account profile and settings"
            title={user.email}
            className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-2.5 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800 shrink-0"
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded-md object-cover bg-slate-200 dark:bg-slate-800"
              />
            ) : (
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-xs font-semibold text-white">
                {(user.displayName || user.email || 'S').charAt(0).toUpperCase()}
              </span>
            )}
            <span className="hidden max-w-36 truncate text-xs font-medium text-slate-700 sm:inline dark:text-slate-200">
              {user.email || user.displayName}
            </span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label="Log out"
            title="Log out"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-red-50 hover:text-red-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </div>

      {/* Mobile Search Row */}
      <div className="mt-2.5 md:hidden">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search files, folders, notes..."
            aria-label="Search workspace"
            className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear mobile search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
