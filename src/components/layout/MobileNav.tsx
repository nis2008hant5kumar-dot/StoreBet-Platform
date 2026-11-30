import React from 'react';
import {
  LayoutDashboard,
  FolderOpen,
  FileText,
  Image as ImageIcon,
  Settings,
} from 'lucide-react';
import type { NavView } from '../../types/storebet';

interface MobileNavProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
}

const MOBILE_TABS: Array<{
  id: NavView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'photos', label: 'Photos', icon: ImageIcon },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const MobileNav: React.FC<MobileNavProps> = ({ activeView, onSelectView }) => {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed bottom-0 left-0 right-0 z-30 flex h-14 items-center justify-around border-t border-slate-200 bg-white/95 px-2 backdrop-blur-sm md:hidden dark:border-slate-800 dark:bg-slate-900/95"
    >
      {MOBILE_TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeView === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectView(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            className={`flex min-h-11 min-w-12 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-[11px] font-medium transition-colors ${
              isActive
                ? 'text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
