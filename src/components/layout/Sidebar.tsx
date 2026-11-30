import React from 'react';
import {
  LayoutDashboard,
  FolderOpen,
  FileText,
  Image as ImageIcon,
  Star,
  Share2,
  Trash2,
  Settings,
  Upload,
  X,
  HardDrive,
  LogOut,
} from 'lucide-react';
import type { NavView } from '../../types/storebet';
import { formatBytes } from '../../utils/formatters';

interface SidebarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  onTriggerUpload: () => void;
  onLogout: () => void;
  totalUsedBytes: number;
  quotaBytes: number;
  trashCount: number;
  favoritesCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'files', label: 'My Files', icon: FolderOpen },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'photos', label: 'Photos', icon: ImageIcon },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'shared', label: 'Shared', icon: Share2 },
  { id: 'trash', label: 'Recycle Bin', icon: Trash2 },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  onSelectView,
  onTriggerUpload,
  onLogout,
  totalUsedBytes,
  quotaBytes,
  trashCount,
  favoritesCount,
  mobileOpen,
  onCloseMobile,
}) => {
  const usagePercent =
    totalUsedBytes > 0 && quotaBytes > 0
      ? Math.min(100, (totalUsedBytes / quotaBytes) * 100)
      : 0;
  const barWidthPercent = totalUsedBytes > 0 ? Math.max(usagePercent, 1) : 0;

  const renderContent = () => (
    <div className="flex h-full flex-col justify-between bg-white px-4 py-5 dark:bg-slate-900">
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2">
          <button
            type="button"
            onClick={() => {
              onSelectView('dashboard');
              onCloseMobile();
            }}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 rounded-lg py-1"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              StoreBet
            </span>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation drawer"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Primary Upload Action */}
        <div className="mt-5">
          <button
            type="button"
            onClick={() => {
              onTriggerUpload();
              onCloseMobile();
            }}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Upload File</span>
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="mt-6 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            const count =
              item.id === 'trash'
                ? trashCount
                : item.id === 'favorites'
                  ? favoritesCount
                  : undefined;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectView(item.id);
                  onCloseMobile();
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`flex min-h-10 w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive
                        ? 'text-blue-600 dark:text-blue-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {typeof count === 'number' && count > 0 && (
                  <span className="text-xs font-medium text-slate-400 tabular-nums dark:text-slate-500">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Storage & Settings */}
      <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-slate-800">
        <button
          type="button"
          onClick={() => {
            onSelectView('settings');
            onCloseMobile();
          }}
          aria-current={activeView === 'settings' ? 'page' : undefined}
          className={`flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
            activeView === 'settings'
              ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
          }`}
        >
          <Settings
            className={`h-4 w-4 shrink-0 ${
              activeView === 'settings'
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
            aria-hidden="true"
          />
          <span>Settings &amp; Security</span>
        </button>

        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
            <span className="flex items-center gap-1.5">
              <HardDrive className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>Storage</span>
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {usagePercent.toFixed(1)}%
            </span>
          </div>
          <div
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            role="progressbar"
            aria-valuenow={Math.round(usagePercent)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Storage quota used"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-all dark:bg-blue-500"
              style={{ width: `${barWidthPercent}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {formatBytes(totalUsedBytes)} of {formatBytes(quotaBytes)} used
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onLogout();
          }}
          className="flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap shrink-0"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Log Out</span>
        </button>

        <p className="px-2 text-[11px] text-slate-400 dark:text-slate-500">
          Firebase Auth Active · Private Vault
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 lg:block dark:border-slate-800">
        <div className="sticky top-0 h-screen overflow-y-auto">{renderContent()}</div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] border-r border-slate-200 shadow-xl dark:border-slate-800">
            {renderContent()}
          </aside>
        </div>
      )}
    </>
  );
};
