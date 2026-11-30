import React, { useEffect, useMemo, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailCheck,
  Moon,
  Sun,
} from 'lucide-react';
import { auth, googleProvider } from '../../lib/firebase';
import type { AuthRoute } from '../../utils/routing';

export interface VerificationState {
  email: string;
  sent: boolean;
  error: string | null;
  reason: 'registered' | 'unverified-login' | 'direct';
}

interface AuthScreenProps {
  route: AuthRoute;
  onNavigateAuth: (nextRoute: AuthRoute) => void;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSetAuthFlowBusy: (busy: boolean) => void;
  verificationState: VerificationState;
  onUpdateVerificationState: (state: VerificationState) => void;
}

function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
  hint: string;
} {
  if (!password) {
    return { score: 0, label: 'Enter a password', hint: 'Use at least 8 characters with letters and numbers.' };
  }
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  if (password.length < 6) {
    return { score: 1, label: 'Too short', hint: 'Minimum 6 characters required (8+ recommended).' };
  }
  if (score <= 1) {
    return { score: 1, label: 'Weak', hint: 'Add uppercase letters, numbers, or symbols.' };
  }
  if (score === 2) {
    return { score: 2, label: 'Fair', hint: 'Add numbers or symbols to strengthen your password.' };
  }
  if (score === 3) {
    return { score: 3, label: 'Good', hint: 'Strong structure. Adding symbols improves security.' };
  }
  return { score: 4, label: 'Strong', hint: 'Meets all StoreBet password strength guidelines.' };
}

function mapLoginError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    code === 'auth/invalid-email'
  ) {
    return 'Email or password is incorrect';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Contact support if you believe this is an error.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many failed attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/password sign-in is not enabled in the Firebase Console yet.';
  }
  return 'Unable to sign in right now. Please try again.';
}

function mapRegisterError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/email-already-in-use') {
    return 'User already exists. Please sign in';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please choose at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Please check your internet connection and try again.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email/password registration is not enabled in the Firebase Console yet.';
  }
  return 'Unable to create your account right now. Please try again.';
}

function mapGoogleError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code) {
    console.error('[StoreBet Auth] Google sign-in error:', code);
  } else {
    console.error('[StoreBet Auth] Google sign-in failed with unexpected error');
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in was canceled before completion.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Pop-up was blocked by your browser. Allow pop-ups for this site and try again.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using email and password. Sign in with your password instead.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during Google sign-in. Check your connection and try again.';
  }
  if (code === 'auth/user-disabled') {
    return 'This Google account has been disabled.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Google sign-in is not enabled in Firebase Console (Authentication → Sign-in method).';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not in Firebase Authorized Domains. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/web-storage-unsupported') {
    return 'Browser storage is blocked or partitioned. Enable cookies/storage for this site or open StoreBet in its own tab.';
  }
  if (code === 'auth/bad-request' || code === 'auth/invalid-api-key') {
    return 'Firebase rejected the OAuth request. Verify Authorized Domains and API key restrictions for project storebet-9b198.';
  }
  return 'Google sign-in failed. Please try again.';
}

function mapResetError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many reset requests. Please wait a moment before trying again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error. Check your internet connection and try again.';
  }
  return 'Unable to send password reset email right now. Please try again.';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  route,
  onNavigateAuth,
  resolvedTheme,
  onToggleTheme,
  onSetAuthFlowBusy,
  verificationState,
  onUpdateVerificationState,
}) => {
  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register state
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Forgot password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  // Verify email resend state
  const [showResendForm, setShowResendForm] = useState(false);
  const [resendEmail, setResendEmail] = useState(verificationState.email);
  const [resendPassword, setResendPassword] = useState('');
  const [resendStatus, setResendStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(regPassword), [regPassword]);

  // Keep Firebase persistence synced ahead of click events so signInWithPopup preserves user activation
  useEffect(() => {
    const targetPersistence =
      route === '/login' && !rememberMe ? browserSessionPersistence : browserLocalPersistence;
    void setPersistence(auth, targetPersistence).catch((err) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      console.error('[StoreBet Auth] Persistence sync error:', code || 'unknown');
    });
  }, [rememberMe, route]);

  const switchRoute = (next: AuthRoute) => {
    setErrorMessage(null);
    setResetSuccess(null);
    setResendStatus(null);
    onNavigateAuth(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isGoogleSubmitting) return;

    const trimmedEmail = loginEmail.trim();
    if (!trimmedEmail || !loginPassword) {
      setErrorMessage('Email or password is incorrect');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    onSetAuthFlowBusy(true);

    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithEmailAndPassword(auth, trimmedEmail, loginPassword);
      await reload(cred.user);

      if (!cred.user.emailVerified) {
        const unverifiedEmail = cred.user.email || trimmedEmail;
        await signOut(auth);
        onUpdateVerificationState({
          email: unverifiedEmail,
          sent: false,
          error: null,
          reason: 'unverified-login',
        });
        setResendEmail(unverifiedEmail);
        onNavigateAuth('/verify-email');
        return;
      }
      // Verified user stays signed in; App.tsx redirects to returnTo or /dashboard
    } catch (err) {
      setErrorMessage(mapLoginError(err));
    } finally {
      onSetAuthFlowBusy(false);
      setIsSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || isGoogleSubmitting) return;

    const trimmedName = fullName.trim();
    const trimmedEmail = regEmail.trim();

    if (trimmedName.length < 2) {
      setErrorMessage('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (regPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }
    if (!acceptedTerms) {
      setErrorMessage('Please accept the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);
    onSetAuthFlowBusy(true);

    try {
      const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, regPassword);
      await updateProfile(cred.user, { displayName: trimmedName });

      let sent = false;
      let sendError: string | null = null;
      try {
        await sendEmailVerification(cred.user);
        sent = true;
      } catch {
        sendError =
          'Your account was created, but we could not send the verification email right now. Use Resend Verification Email below.';
      }

      await signOut(auth);

      onUpdateVerificationState({
        email: trimmedEmail,
        sent,
        error: sendError,
        reason: 'registered',
      });
      setResendEmail(trimmedEmail);
      setRegPassword('');
      setRegConfirmPassword('');
      onNavigateAuth('/verify-email');
    } catch (err) {
      setErrorMessage(mapRegisterError(err));
    } finally {
      onSetAuthFlowBusy(false);
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isSubmitting || isGoogleSubmitting) return;
    setErrorMessage(null);
    setIsGoogleSubmitting(true);
    onSetAuthFlowBusy(true);

    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await reload(cred.user);

      if (!cred.user.emailVerified) {
        const targetEmail = cred.user.email || '';
        await signOut(auth);
        onUpdateVerificationState({
          email: targetEmail,
          sent: false,
          error: null,
          reason: 'unverified-login',
        });
        setResendEmail(targetEmail);
        onNavigateAuth('/verify-email');
        return;
      }
      // Verified Google user stays signed in; App.tsx handles returnTo redirect
    } catch (err) {
      setErrorMessage(mapGoogleError(err));
    } finally {
      onSetAuthFlowBusy(false);
      setIsGoogleSubmitting(false);
    }
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = resetEmail.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setErrorMessage(null);
    setResetSuccess(null);
    setIsSubmitting(true);

    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setResetSuccess(
        `If an account exists for ${trimmedEmail}, a password reset link has been sent. Check your inbox and spam folder.`
      );
    } catch (err) {
      setErrorMessage(mapResetError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const targetEmail = (resendEmail || verificationState.email).trim();
    if (!targetEmail || !resendPassword) {
      setResendStatus({
        type: 'error',
        message: 'Enter your email address and password to resend the verification email.',
      });
      return;
    }

    setResendStatus(null);
    setIsSubmitting(true);
    onSetAuthFlowBusy(true);

    try {
      const cred = await signInWithEmailAndPassword(auth, targetEmail, resendPassword);
      await reload(cred.user);

      if (cred.user.emailVerified) {
        await signOut(auth);
        setResendPassword('');
        setShowResendForm(false);
        setResendStatus({
          type: 'success',
          message: 'Your email address is already verified. Click Go to Login to sign in.',
        });
        return;
      }

      await sendEmailVerification(cred.user);
      await signOut(auth);

      onUpdateVerificationState({
        email: targetEmail,
        sent: true,
        error: null,
        reason: 'registered',
      });
      setResendPassword('');
      setShowResendForm(false);
      setResendStatus({
        type: 'success',
        message: `We have sent you a verification email to ${targetEmail}. Please verify it and log in.`,
      });
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setResendStatus({
          type: 'error',
          message: 'Email or password is incorrect.',
        });
      } else if (code === 'auth/too-many-requests') {
        setResendStatus({
          type: 'error',
          message: 'Too many verification requests. Please wait a few minutes before retrying.',
        });
      } else {
        setResendStatus({
          type: 'error',
          message: 'Unable to resend verification email right now. Please try again.',
        });
      }
    } finally {
      onSetAuthFlowBusy(false);
      setIsSubmitting(false);
    }
  };

  const anyBusy = isSubmitting || isGoogleSubmitting;

  const renderGoogleButton = (label: string) => (
    <button
      type="button"
      onClick={handleGoogleSignIn}
      disabled={anyBusy}
      className="flex min-h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      {isGoogleSubmitting ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.14H1.03v3.14C3.04 21.14 7.19 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.03 14.03c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.17H1.03C.37 7.48 0 8.95 0 10.5c0 1.55.37 3.02 1.03 4.33l4-3.8Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.04 2.86 1.03 7.01l4 3.14c.98-2.95 3.73-5.4 6.97-5.4Z"
          />
        </svg>
      )}
      <span>{isGoogleSubmitting ? 'Connecting to Google...' : label}</span>
    </button>
  );

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100 sm:px-6">
      {/* Top Bar */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <button
          type="button"
          onClick={() => switchRoute('/login')}
          className="flex items-center gap-2.5 text-left"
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
          onClick={onToggleTheme}
          aria-label={
            resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
          }
          className="flex min-h-10 min-w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          {resolvedTheme === 'dark' ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Full-screen Authentication Viewport */}
      <main className="mx-auto my-8 w-full max-w-md">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          {/* LOGIN PAGE */}
          {route === '/login' && (
            <>
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Sign in to StoreBet
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Sign in with your verified account to access your private cloud storage.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="Enter your email"
                    disabled={anyBusy}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchRoute('/forgot-password')}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative mt-1.5">
                    <input
                      id="login-password"
                      type={showLoginPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Enter your password"
                      disabled={anyBusy}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-10 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    disabled={anyBusy}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <span>Remember me on this device</span>
                </label>

                <button
                  type="submit"
                  disabled={anyBusy}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{isSubmitting ? 'Signing in...' : 'Sign In'}</span>
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400 dark:text-slate-500">or</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              {renderGoogleButton('Continue with Google')}

              <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchRoute('/register')}
                  className="font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  Create Account
                </button>
              </p>
            </>
          )}

          {/* REGISTER PAGE */}
          {route === '/register' && (
            <>
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Create your StoreBet account
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Register and verify your email address to access your personal vault.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="reg-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    disabled={anyBusy}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="Enter your email"
                    disabled={anyBusy}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="reg-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="reg-password"
                      type={showRegPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create a password"
                      disabled={anyBusy}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-10 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword((v) => !v)}
                      aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showRegPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* Password Strength Meter */}
                  <div className="mt-2 space-y-1">
                    <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
                      {[1, 2, 3, 4].map((level) => {
                        const active = passwordStrength.score >= level;
                        const color =
                          passwordStrength.score <= 1
                            ? 'bg-red-500'
                            : passwordStrength.score === 2
                              ? 'bg-amber-500'
                              : passwordStrength.score === 3
                                ? 'bg-blue-500'
                                : 'bg-emerald-500';
                        return (
                          <div
                            key={level}
                            className={`h-1.5 rounded-full transition-colors ${
                              active ? color : 'bg-slate-200 dark:bg-slate-800'
                            }`}
                          />
                        );
                      })}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {passwordStrength.label}
                      </span>{' '}
                      · {passwordStrength.hint}
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reg-confirm-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Confirm password
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="reg-confirm-password"
                      type={showRegConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter your password"
                      disabled={anyBusy}
                      className="h-10 w-full rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-10 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegConfirm((v) => !v)}
                      aria-label={showRegConfirm ? 'Hide confirm password' : 'Show confirm password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      {showRegConfirm ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <label className="flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    disabled={anyBusy}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <span>
                    I accept the StoreBet Terms of Service and Privacy Policy for personal cloud storage.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={anyBusy}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{isSubmitting ? 'Creating Account...' : 'Create Account'}</span>
                </button>
              </form>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-400 dark:text-slate-500">or</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              {renderGoogleButton('Continue with Google')}

              <p className="mt-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchRoute('/login')}
                  className="font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  Sign In
                </button>
              </p>
            </>
          )}

          {/* FORGOT PASSWORD PAGE */}
          {route === '/forgot-password' && (
            <>
              <button
                type="button"
                onClick={() => switchRoute('/login')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Back to Login</span>
              </button>

              <div className="mt-4 space-y-1.5">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Reset your password
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Enter your account email and we will send a password reset link through Firebase Authentication.
                </p>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {resetSuccess && (
                <div
                  role="status"
                  className="mt-5 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{resetSuccess}</span>
                </div>
              )}

              <form onSubmit={handleForgotPasswordSubmit} className="mt-6 space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="reset-email"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Email address
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={resetEmail}
                    onChange={(e) => setResetEmail(e.target.value)}
                    placeholder="Enter your email"
                    disabled={isSubmitting}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 transition-colors focus:border-blue-500 focus:bg-white focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{isSubmitting ? 'Sending Reset Email...' : 'Send Reset Email'}</span>
                </button>
              </form>
            </>
          )}

          {/* EMAIL VERIFICATION PAGE */}
          {route === '/verify-email' && (
            <div className="space-y-5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
                <MailCheck className="h-6 w-6" aria-hidden="true" />
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Verify your email address
                </h1>

                {verificationState.sent && verificationState.email ? (
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    We have sent you a verification email to{' '}
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {verificationState.email}
                    </span>
                    . Please verify it and log in.
                  </p>
                ) : verificationState.error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-300"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{verificationState.error}</span>
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {verificationState.email
                      ? `Your account (${verificationState.email}) requires email verification before accessing StoreBet. Check your inbox or resend the verification email below.`
                      : 'Your email address must be verified before signing in to StoreBet. Check your inbox or resend the verification email below.'}
                  </p>
                )}
              </div>

              {resendStatus && (
                <div
                  role={resendStatus.type === 'error' ? 'alert' : 'status'}
                  className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-sm ${
                    resendStatus.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300'
                  }`}
                >
                  {resendStatus.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{resendStatus.message}</span>
                </div>
              )}

              <div className="space-y-3 pt-1">
                <button
                  type="button"
                  onClick={() => switchRoute('/login')}
                  className="flex min-h-10 w-full items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
                >
                  Login
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setResendEmail(verificationState.email || resendEmail);
                    setShowResendForm((prev) => !prev);
                    setResendStatus(null);
                  }}
                  className="flex min-h-10 w-full items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  Resend Verification Email
                </button>
              </div>

              {showResendForm && (
                <form
                  onSubmit={handleResendVerificationSubmit}
                  className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800"
                  noValidate
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Confirm your credentials to securely trigger a fresh verification email from Firebase.
                  </p>
                  <div>
                    <label
                      htmlFor="resend-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Email address
                    </label>
                    <input
                      id="resend-email"
                      type="email"
                      value={resendEmail}
                      onChange={(e) => setResendEmail(e.target.value)}
                      placeholder="Enter your email"
                      disabled={isSubmitting}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="resend-password"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Password
                    </label>
                    <input
                      id="resend-password"
                      type="password"
                      value={resendPassword}
                      onChange={(e) => setResendPassword(e.target.value)}
                      placeholder="Enter your password"
                      disabled={isSubmitting}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-60 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    <span>{isSubmitting ? 'Sending...' : 'Send Verification Email'}</span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="mx-auto w-full max-w-5xl text-center text-xs text-slate-400 dark:text-slate-500">
        StoreBet · Secured with Firebase Authentication
      </footer>
    </div>
  );
};
