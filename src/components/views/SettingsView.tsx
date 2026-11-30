import React from 'react';
import { CheckCircle2, Clock, LogOut, Shield, Smartphone, Sun, Moon, Monitor } from 'lucide-react';
import type { ThemePreference, UserProfile } from '../../types/storebet';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface SettingsViewProps {
  user: UserProfile;
  themePreference: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  onLogout: () => void;
}

const PHASES = [
  {
    phase: 'Phase 1',
    title: 'Application shell, responsive dashboard & PWA foundation',
    status: 'Completed',
  },
  {
    phase: 'Phase 2',
    title: 'Firebase Authentication (email/password sign-in, sign-up & logout)',
    status: 'Completed',
  },
  {
    phase: 'Phase 3',
    title: 'Firestore collections, Security Rules & Cloud Storage bucket',
    status: 'Planned',
  },
  {
    phase: 'Phase 4',
    title: 'Server-validated file uploads, downloads & Recycle Bin sync',
    status: 'Planned',
  },
  {
    phase: 'Phase 5',
    title: 'Persistent Markdown notes & private photo URL authorization',
    status: 'Planned',
  },
  {
    phase: 'Phase 6',
    title: 'Global search indexing & expiring password-protected sharing',
    status: 'Planned',
  },
  {
    phase: 'Phase 7',
    title: 'Web Crypto AES-GCM client-side encryption & key recovery',
    status: 'Planned',
  },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  themePreference,
  onChangeTheme,
  onLogout,
}) => {
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Authenticated Account */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Authenticated Account
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Signed in with Firebase Authentication. User profile storage in Firestore is intentionally disabled for now.
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Log Out</span>
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="h-14 w-14 shrink-0 rounded-xl object-cover bg-slate-200 dark:bg-slate-800"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-display text-xl font-bold text-white">
              {(user.displayName || user.email || 'S').charAt(0).toUpperCase()}
            </div>
          )}
          <dl className="grid flex-1 grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Full Name
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                {user.displayName || 'StoreBet User'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Email Address
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                <span className="break-all">{user.email || 'No email on record'}</span>
                <span
                  className={`mt-1 flex items-center gap-1 text-xs font-medium ${
                    user.emailVerified
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {user.emailVerified ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>{user.emailVerified ? 'Verified email' : 'Verification pending'}</span>
                </span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Sign-In Provider
              </dt>
              <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                {user.providerLabel || 'Email & Password'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Account Created
              </dt>
              <dd className="mt-1 text-slate-700 tabular-nums dark:text-slate-300">
                {user.createdAt
                  ? new Date(user.createdAt).toLocaleDateString(undefined, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })
                  : 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Last Sign-In
              </dt>
              <dd className="mt-1 text-slate-700 tabular-nums dark:text-slate-300">
                {user.lastSignInAt
                  ? new Date(user.lastSignInAt).toLocaleString(undefined, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'Current session'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Firebase UID
              </dt>
              <dd className="mt-1 truncate font-mono text-xs text-slate-700 dark:text-slate-300">
                {user.uid}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Appearance */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Appearance
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Choose how StoreBet renders across desktop and installed PWA sessions.
        </p>

        <div
          role="group"
          aria-label="Theme preference"
          className="mt-4 inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
        >
          {(
            [
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'dark', label: 'Dark', icon: Moon },
              { id: 'system', label: 'System', icon: Monitor },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = themePreference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTheme(opt.id)}
                aria-pressed={active}
                className={`inline-flex min-h-9 items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* PWA & Cache Policy */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              <Smartphone className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Progressive Web App &amp; Cache Policy</span>
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {isInstalled
                ? 'StoreBet is currently running as an installed standalone application.'
                : isInstallable || isIOS
                  ? 'Install StoreBet to your home screen or desktop dock for standalone launch.'
                  : 'Manifest and service worker are active. Use your browser menu or supported device to install.'}
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="mt-4 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <p>
            <strong className="font-semibold text-slate-900 dark:text-slate-200">
              Strict Privacy Caching Boundary:
            </strong>{' '}
            The service worker caches only public application shell assets (HTML, JS, CSS, icons, and web fonts). Private user files, decrypted notes, authentication tokens, and API responses are explicitly excluded from shared caches.
          </p>
        </div>
      </section>

      {/* Security & Build Roadmap */}
      <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <h2 className="flex items-center gap-2 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Implementation Roadmap &amp; Security Status</span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Backend authentication, Firestore Security Rules, Cloud Storage authorization, and client-side Web Crypto encryption are scheduled in upcoming phases and are not simulated.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {PHASES.map((item) => (
            <div
              key={item.phase}
              className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 text-sm"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {item.phase}
                </span>
                <span className="text-slate-800 dark:text-slate-200">{item.title}</span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  item.status === 'Completed'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.status === 'Completed' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{item.status}</span>
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
