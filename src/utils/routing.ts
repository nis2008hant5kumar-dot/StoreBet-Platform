import type { NavView } from '../types/storebet';

export type AuthRoute = '/login' | '/register' | '/forgot-password' | '/verify-email';

export const AUTH_ROUTES: AuthRoute[] = [
  '/login',
  '/register',
  '/forgot-password',
  '/verify-email',
];

export const VIEW_TO_PATH: Record<NavView, string> = {
  dashboard: '/dashboard',
  files: '/files',
  notes: '/notes',
  photos: '/photos',
  favorites: '/favorites',
  shared: '/shared',
  trash: '/trash',
  settings: '/settings',
};

export const ONBOARDING_ROUTE = '/onboarding';

export function isAuthRoute(pathname: string): pathname is AuthRoute {
  return AUTH_ROUTES.includes(pathname as AuthRoute);
}

export function isOnboardingRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return clean === ONBOARDING_ROUTE;
}

export function pathToNavView(pathname: string): NavView | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/dashboard') return 'dashboard';
  if (clean === '/files' || clean.startsWith('/files/')) return 'files';
  if (clean === '/notes') return 'notes';
  if (clean === '/photos') return 'photos';
  if (clean === '/favorites') return 'favorites';
  if (clean === '/shared') return 'shared';
  if (clean === '/trash') return 'trash';
  if (clean === '/settings') return 'settings';
  return null;
}

/**
 * Ensures returnTo is a safe same-origin private application path and never loops back to an auth or onboarding screen.
 */
export function sanitizeReturnTo(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '/dashboard';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return '/dashboard';
  const pathOnly = trimmed.split('?')[0].split('#')[0];
  if (isAuthRoute(pathOnly) || isOnboardingRoute(pathOnly)) return '/dashboard';
  if (pathToNavView(pathOnly) === null) return '/dashboard';
  return trimmed;
}

export function getReturnToFromLocation(): string {
  if (typeof window === 'undefined') return '/dashboard';
  const params = new URLSearchParams(window.location.search);
  return sanitizeReturnTo(params.get('returnTo'));
}
