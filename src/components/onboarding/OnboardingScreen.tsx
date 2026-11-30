import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  Moon,
  Pencil,
  Sun,
  Trash2,
} from 'lucide-react';
import type {
  OccupationOption,
  PrimaryUseOption,
  UserCategoryOption,
} from '../../types/storebet';
import { validateAvatarImageFile } from '../../utils/mediaStore';
import {
  OCCUPATION_OPTIONS,
  PRIMARY_USE_OPTIONS,
  USER_CATEGORY_OPTIONS,
  formatDateOfBirthDisplay,
  getTodayLocalIsoDate,
  validateDateOfBirth,
  validateFullName,
  validateOccupation,
  validatePrimaryUses,
  validateUserCategory,
} from '../../utils/onboardingValidation';

export interface OnboardingSubmissionPayload {
  fullName: string;
  dateOfBirth: string | null;
  userCategory: UserCategoryOption;
  occupation: OccupationOption;
  occupationCustom: string;
  primaryUses: PrimaryUseOption[];
  primaryUseCustom: string;
  avatarFile: File | null;
  removeCustomAvatar: boolean;
}

interface OnboardingScreenProps {
  initialDisplayName: string;
  email: string;
  googlePhotoUrl: string;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout: () => void;
  onCompleteOnboarding: (
    payload: OnboardingSubmissionPayload
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
}

const STEP_LABELS = ['Welcome', 'Personal Info', 'About You', 'Work & Uses', 'Review'] as const;

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({
  initialDisplayName,
  email,
  googlePhotoUrl,
  resolvedTheme,
  onToggleTheme,
  onLogout,
  onCompleteOnboarding,
}) => {
  const [step, setStep] = useState<number>(1);
  const [fullName, setFullName] = useState<string>(initialDisplayName);
  const [dateOfBirth, setDateOfBirth] = useState<string>('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [removeCustomAvatar, setRemoveCustomAvatar] = useState<boolean>(false);

  const [userCategory, setUserCategory] = useState<UserCategoryOption | null>(null);
  const [occupation, setOccupation] = useState<OccupationOption | null>(null);
  const [occupationCustom, setOccupationCustom] = useState<string>('');
  const [primaryUses, setPrimaryUses] = useState<PrimaryUseOption[]>([]);
  const [primaryUseCustom, setPrimaryUseCustom] = useState<string>('');

  const [stepError, setStepError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const submittingRef = useRef(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const todayIso = getTodayLocalIsoDate();

  useEffect(() => {
    if (!fullName && initialDisplayName) {
      setFullName(initialDisplayName);
    }
  }, [initialDisplayName, fullName]);

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreviewUrl);
      }
    };
  }, [avatarPreviewUrl]);

  const displayedAvatarUrl = avatarPreviewUrl || (!removeCustomAvatar ? googlePhotoUrl : '');

  const handleAvatarSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateAvatarImageFile(file);
    if (!validation.ok) {
      setStepError(validation.error);
      return;
    }

    if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }

    setStepError(null);
    setAvatarFile(file);
    setRemoveCustomAvatar(false);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearAvatar = () => {
    if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setAvatarFile(null);
    setAvatarPreviewUrl(null);
    setRemoveCustomAvatar(true);
  };

  const handleTogglePrimaryUse = (item: PrimaryUseOption) => {
    setStepError(null);
    setPrimaryUses((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleNext = () => {
    setStepError(null);
    setSubmitError(null);

    if (step === 1) {
      setStep(2);
      return;
    }

    if (step === 2) {
      const nameCheck = validateFullName(fullName);
      if (!nameCheck.ok) {
        setStepError(nameCheck.error);
        return;
      }
      const dobCheck = validateDateOfBirth(dateOfBirth, todayIso);
      if (!dobCheck.ok) {
        setStepError(dobCheck.error);
        return;
      }
      setFullName(nameCheck.value);
      setStep(3);
      return;
    }

    if (step === 3) {
      const catCheck = validateUserCategory(userCategory);
      if (!catCheck.ok) {
        setStepError(catCheck.error);
        return;
      }
      setStep(4);
      return;
    }

    if (step === 4) {
      const occCheck = validateOccupation(occupation, occupationCustom);
      if (!occCheck.ok) {
        setStepError(occCheck.error);
        return;
      }
      const usesCheck = validatePrimaryUses(primaryUses, primaryUseCustom);
      if (!usesCheck.ok) {
        setStepError(usesCheck.error);
        return;
      }
      setStep(5);
    }
  };

  const handleBack = () => {
    setStepError(null);
    setSubmitError(null);
    setStep((prev) => Math.max(1, prev - 1));
  };

  const handleFinish = async () => {
    if (submittingRef.current || isSubmitting) return;

    const nameCheck = validateFullName(fullName);
    if (!nameCheck.ok) {
      setSubmitError(nameCheck.error);
      return;
    }
    const dobCheck = validateDateOfBirth(dateOfBirth, todayIso);
    if (!dobCheck.ok) {
      setSubmitError(dobCheck.error);
      return;
    }
    const catCheck = validateUserCategory(userCategory);
    if (!catCheck.ok) {
      setSubmitError(catCheck.error);
      return;
    }
    const occCheck = validateOccupation(occupation, occupationCustom);
    if (!occCheck.ok) {
      setSubmitError(occCheck.error);
      return;
    }
    const usesCheck = validatePrimaryUses(primaryUses, primaryUseCustom);
    if (!usesCheck.ok) {
      setSubmitError(usesCheck.error);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const res = await onCompleteOnboarding({
        fullName: nameCheck.value,
        dateOfBirth: dobCheck.value,
        userCategory: catCheck.value,
        occupation: occCheck.value,
        occupationCustom: occCheck.custom,
        primaryUses: usesCheck.values,
        primaryUseCustom: usesCheck.custom,
        avatarFile,
        removeCustomAvatar,
      });

      if (!res.ok) {
        setSubmitError(res.error);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Unable to save your setup right now. Please try again.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const progressPct = (step / 5) * 100;

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-6 text-slate-900 dark:bg-slate-950 dark:text-slate-100 sm:px-6">
      {/* Header */}
      <header className="mx-auto flex w-full max-w-4xl items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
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
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            StoreBet
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {email && (
            <span className="hidden max-w-48 truncate text-xs text-slate-500 sm:inline dark:text-slate-400">
              {email}
            </span>
          )}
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
          <button
            type="button"
            onClick={onLogout}
            disabled={isSubmitting}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-red-950/40 dark:hover:text-red-400 whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </header>

      {/* Main Onboarding Card */}
      <main className="mx-auto my-8 w-full max-w-2xl">
        {/* Progress Indicator */}
        <div className="mb-5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              {STEP_LABELS[step - 1]}
            </span>
            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
              Step {step} of 5
            </span>
          </div>
          <div
            className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            role="progressbar"
            aria-valuenow={step}
            aria-valuemin={1}
            aria-valuemax={5}
            aria-label={`Onboarding progress: step ${step} of 5`}
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <ol className="hidden grid-cols-5 gap-2 pt-1 text-[11px] sm:grid">
            {STEP_LABELS.map((label, index) => {
              const stepNum = index + 1;
              const isDone = step > stepNum;
              const isCurrent = step === stepNum;
              return (
                <li
                  key={label}
                  className={`flex items-center gap-1.5 ${
                    isCurrent
                      ? 'font-semibold text-blue-600 dark:text-blue-400'
                      : isDone
                        ? 'font-medium text-slate-700 dark:text-slate-300'
                        : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  <span className="font-mono tabular-nums">0{stepNum}.</span>
                  <span className="truncate">{label}</span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-slate-900">
          {stepError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{stepError}</span>
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {/* STEP 1 — WELCOME */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                <svg
                  className="h-6 w-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="4" y="11" width="16" height="10" rx="2" />
                  <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                </svg>
              </div>

              <div className="space-y-2">
                <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 text-balance sm:text-3xl dark:text-slate-100">
                  Let&apos;s personalize your StoreBet experience
                </h1>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  Welcome to your private cloud workspace. Share a few quick details about yourself and how you plan to use StoreBet so we can tailor your profile and workspace setup.
                </p>
              </div>

              <div className="divide-y divide-slate-100 border-t border-b border-slate-100 text-sm dark:divide-slate-800 dark:border-slate-800">
                <div className="flex items-baseline gap-3 py-3">
                  <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                    01
                  </span>
                  <p className="text-slate-700 dark:text-slate-300">
                    Confirm your display name and optional personal details.
                  </p>
                </div>
                <div className="flex items-baseline gap-3 py-3">
                  <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                    02
                  </span>
                  <p className="text-slate-700 dark:text-slate-300">
                    Select your role, primary work area, and what you store most.
                  </p>
                </div>
                <div className="flex items-baseline gap-3 py-3">
                  <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                    03
                  </span>
                  <p className="text-slate-700 dark:text-slate-300">
                    Review your summary and launch your StoreBet dashboard.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2 — PERSONAL INFORMATION */}
          {step === 2 && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Personal information
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Confirm how your name appears inside StoreBet. Optional details stay private to your account.
                </p>
              </div>

              {/* Optional Profile Picture */}
              <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 pb-5 dark:border-slate-800">
                {displayedAvatarUrl ? (
                  <img
                    src={displayedAvatarUrl}
                    alt={fullName || 'Profile preview'}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 shrink-0 rounded-xl bg-slate-100 object-cover dark:bg-slate-800"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-display text-xl font-bold text-white">
                    {(fullName || email || 'S').trim().charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Profile picture (Optional)
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      PNG, JPG, WebP, or GIF up to 5 MB. Stored locally on this device.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleAvatarSelected}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{displayedAvatarUrl ? 'Change Photo' : 'Upload Photo'}</span>
                    </button>
                    {displayedAvatarUrl && (
                      <button
                        type="button"
                        onClick={handleClearAvatar}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="onboarding-full-name"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Full name
                  </label>
                  <input
                    id="onboarding-full-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      setStepError(null);
                    }}
                    placeholder="Enter your full name"
                    maxLength={100}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder-slate-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor="onboarding-dob"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Date of birth <span className="font-normal text-slate-400">(Optional)</span>
                  </label>
                  <input
                    id="onboarding-dob"
                    type="date"
                    max={todayIso}
                    value={dateOfBirth}
                    onChange={(e) => {
                      setDateOfBirth(e.target.value);
                      setStepError(null);
                    }}
                    className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>
                      Private to your account and hidden by default on your profile. Future dates are not allowed.
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 — WHO ARE YOU? */}
          {step === 3 && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Which option best describes you?
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Choose the role that fits you best, or select &ldquo;Prefer not to say&rdquo;.
                </p>
              </div>

              <div
                role="radiogroup"
                aria-label="Which option best describes you?"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
              >
                {USER_CATEGORY_OPTIONS.map((option) => {
                  const selected = userCategory === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => {
                        setUserCategory(option);
                        setStepError(null);
                      }}
                      className={`flex min-h-12 items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                        selected
                          ? 'border-blue-600 bg-blue-50/80 text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-100'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <span className="leading-snug">{option}</span>
                      {selected && (
                        <Check
                          className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4 — WORK AND INTERESTS */}
          {step === 4 && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Work and interests
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Tell us about your primary occupation and optionally how you plan to use StoreBet.
                </p>
              </div>

              {/* Primary Occupation */}
              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Primary occupation or work area
                </label>
                <div
                  role="radiogroup"
                  aria-label="Primary occupation or work area"
                  className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
                >
                  {OCCUPATION_OPTIONS.map((option) => {
                    const selected = occupation === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setOccupation(option);
                          setStepError(null);
                        }}
                        className={`flex min-h-11 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors sm:text-sm ${
                          selected
                            ? 'border-blue-600 bg-blue-50/80 text-blue-900 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <span className="leading-snug">{option}</span>
                        {selected && (
                          <Check
                            className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                {occupation === 'Other' && (
                  <div className="pt-1">
                    <label
                      htmlFor="onboarding-occupation-custom"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Describe your occupation (Optional)
                    </label>
                    <input
                      id="onboarding-occupation-custom"
                      type="text"
                      value={occupationCustom}
                      onChange={(e) => setOccupationCustom(e.target.value)}
                      placeholder="e.g. Architecture, Healthcare Operations, Legal"
                      maxLength={120}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              {/* Optional Main Uses */}
              <div className="space-y-2.5 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div>
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    What will you mainly use StoreBet for?{' '}
                    <span className="font-normal text-slate-400">(Optional)</span>
                  </span>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Select any that apply, or leave blank to skip.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PRIMARY_USE_OPTIONS.map((useOption) => {
                    const checked = primaryUses.includes(useOption);
                    return (
                      <label
                        key={useOption}
                        className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
                          checked
                            ? 'border-blue-600 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-100'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/80'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleTogglePrimaryUse(useOption)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950"
                        />
                        <span>{useOption}</span>
                      </label>
                    );
                  })}
                </div>

                {primaryUses.includes('Other') && (
                  <div className="pt-1">
                    <label
                      htmlFor="onboarding-use-custom"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Other StoreBet use (Optional)
                    </label>
                    <input
                      id="onboarding-use-custom"
                      type="text"
                      value={primaryUseCustom}
                      onChange={(e) => setPrimaryUseCustom(e.target.value)}
                      placeholder="Describe how you plan to use StoreBet"
                      maxLength={120}
                      className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
                >
                  <span>Continue</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 5 — REVIEW AND FINISH */}
          {step === 5 && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Review and finish setup
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Verify your details before opening your StoreBet workspace.
                </p>
              </div>

              <dl className="divide-y divide-slate-100 border-t border-b border-slate-100 text-sm dark:divide-slate-800 dark:border-slate-800">
                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Full Name
                    </dt>
                    <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {fullName}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>

                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Date of Birth (Private)
                    </dt>
                    <dd className="mt-1 text-slate-800 tabular-nums dark:text-slate-200">
                      {dateOfBirth ? formatDateOfBirthDisplay(dateOfBirth) : 'Not provided'}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>

                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Role / Category
                    </dt>
                    <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                      {userCategory || 'Not selected'}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>

                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Primary Occupation
                    </dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">
                      {occupation === 'Other' && occupationCustom.trim()
                        ? `${occupation} (${occupationCustom.trim()})`
                        : occupation || 'Not selected'}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>

                <div className="flex items-start justify-between gap-4 py-3.5">
                  <div>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Main StoreBet Uses
                    </dt>
                    <dd className="mt-1 text-slate-800 dark:text-slate-200">
                      {primaryUses.length > 0
                        ? primaryUses
                            .map((item) =>
                              item === 'Other' && primaryUseCustom.trim()
                                ? `Other (${primaryUseCustom.trim()})`
                                : item
                            )
                            .join(' · ')
                        : 'Not specified'}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(4)}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 disabled:opacity-50 dark:text-blue-400"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                </div>
              </dl>

              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Your full name is updated on your Firebase Authentication account. Additional onboarding preferences remain private to your signed-in account in this browser&apos;s StoreBet storage until Firestore user profiles are enabled.
              </p>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleBack}
                  disabled={isSubmitting}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleFinish()}
                  disabled={isSubmitting}
                  className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{isSubmitting ? 'Saving Setup...' : 'Finish Setup'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="mx-auto w-full max-w-4xl text-center text-xs text-slate-400 dark:text-slate-500">
        StoreBet · Private Cloud Storage &amp; Authentication
      </footer>
    </div>
  );
};
