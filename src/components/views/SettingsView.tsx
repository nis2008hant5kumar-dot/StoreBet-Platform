import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  OccupationOption,
  PrimaryUseOption,
  ThemePreference,
  UserCategoryOption,
  UserProfile,
} from '../../types/storebet';
import { usePWAInstall } from '../../hooks/usePWAInstall';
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
import { PWAInstallButton } from '../pwa/PWAInstallButton';

export interface ProfileUpdatePayload {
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

interface SettingsViewProps {
  user: UserProfile;
  themePreference: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  onUpdateProfile: (
    payload: ProfileUpdatePayload
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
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
  onUpdateProfile,
  onLogout,
}) => {
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const profile = user.onboardingProfile;

  const [showDob, setShowDob] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [fullNameInput, setFullNameInput] = useState(user.displayName);
  const [dobInput, setDobInput] = useState(profile?.dateOfBirth ?? '');
  const [categoryInput, setCategoryInput] = useState<UserCategoryOption>(
    profile?.userCategory ?? 'Prefer not to say'
  );
  const [occupationInput, setOccupationInput] = useState<OccupationOption>(
    profile?.occupation ?? 'Prefer not to say'
  );
  const [occupationCustomInput, setOccupationCustomInput] = useState(
    profile?.occupationCustom ?? ''
  );
  const [primaryUsesInput, setPrimaryUsesInput] = useState<PrimaryUseOption[]>(
    profile?.primaryUses ?? []
  );
  const [primaryUseCustomInput, setPrimaryUseCustomInput] = useState(
    profile?.primaryUseCustom ?? ''
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [removeCustomAvatar, setRemoveCustomAvatar] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const todayIso = getTodayLocalIsoDate();

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreviewUrl);
      }
    };
  }, [avatarPreviewUrl]);

  const startEditing = () => {
    setEditError(null);
    setFullNameInput(profile?.fullName || user.displayName);
    setDobInput(profile?.dateOfBirth ?? '');
    setCategoryInput(profile?.userCategory ?? 'Prefer not to say');
    setOccupationInput(profile?.occupation ?? 'Prefer not to say');
    setOccupationCustomInput(profile?.occupationCustom ?? '');
    setPrimaryUsesInput(profile?.primaryUses ?? []);
    setPrimaryUseCustomInput(profile?.primaryUseCustom ?? '');
    setAvatarFile(null);
    if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setAvatarPreviewUrl(null);
    setRemoveCustomAvatar(false);
    setIsEditing(true);
  };

  const cancelEditing = () => {
    if (isSaving) return;
    setEditError(null);
    if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setAvatarPreviewUrl(null);
    setAvatarFile(null);
    setIsEditing(false);
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation = validateAvatarImageFile(file);
    if (!validation.ok) {
      setEditError(validation.error);
      return;
    }

    if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(avatarPreviewUrl);
    }
    setEditError(null);
    setAvatarFile(file);
    setRemoveCustomAvatar(false);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleToggleUse = (option: PrimaryUseOption) => {
    setPrimaryUsesInput((prev) =>
      prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const nameRes = validateFullName(fullNameInput);
    if (!nameRes.ok) {
      setEditError(nameRes.error);
      return;
    }

    const dobRes = validateDateOfBirth(dobInput, todayIso);
    if (!dobRes.ok) {
      setEditError(dobRes.error);
      return;
    }

    const catRes = validateUserCategory(categoryInput);
    if (!catRes.ok) {
      setEditError(catRes.error);
      return;
    }

    const occRes = validateOccupation(occupationInput, occupationCustomInput);
    if (!occRes.ok) {
      setEditError(occRes.error);
      return;
    }

    const usesRes = validatePrimaryUses(primaryUsesInput, primaryUseCustomInput);
    if (!usesRes.ok) {
      setEditError(usesRes.error);
      return;
    }

    setEditError(null);
    setIsSaving(true);

    try {
      const result = await onUpdateProfile({
        fullName: nameRes.value,
        dateOfBirth: dobRes.value,
        userCategory: catRes.value,
        occupation: occRes.value,
        occupationCustom: occRes.custom,
        primaryUses: usesRes.values,
        primaryUseCustom: usesRes.custom,
        avatarFile,
        removeCustomAvatar,
      });

      if (!result.ok) {
        setEditError(result.error);
        return;
      }

      setIsEditing(false);
    } catch (err) {
      setEditError(
        err instanceof Error ? err.message : 'Unable to save profile changes right now.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const displayedEditAvatar = avatarPreviewUrl || (!removeCustomAvatar ? user.avatarUrl : '');

  const formattedOccupation = profile?.occupation
    ? profile.occupation === 'Other' && profile.occupationCustom
      ? `${profile.occupation} (${profile.occupationCustom})`
      : profile.occupation
    : 'Not specified';

  const formattedUses =
    profile && profile.primaryUses.length > 0
      ? profile.primaryUses
          .map((item) =>
            item === 'Other' && profile.primaryUseCustom
              ? `Other (${profile.primaryUseCustom})`
              : item
          )
          .join(' · ')
      : 'Not specified';

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Authenticated Account & Profile */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Authenticated Account &amp; Profile
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Your display name is managed with Firebase Authentication. Additional profile preferences stay private to your account on this device while Firestore profile storage is disabled.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isEditing && (
              <button
                type="button"
                onClick={startEditing}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Pencil className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Edit Profile</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-slate-700 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Log Out</span>
            </button>
          </div>
        </div>

        {!isEditing ? (
          <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="h-14 w-14 shrink-0 rounded-xl bg-slate-200 object-cover dark:bg-slate-800"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-display text-xl font-bold text-white">
                {(user.displayName || user.email || 'S').charAt(0).toUpperCase()}
              </div>
            )}

            <dl className="grid flex-1 grid-cols-1 gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Full Name
                </dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {profile?.fullName || user.displayName || 'StoreBet User'}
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
                <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                  <span>Date of Birth</span>
                </dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2 text-slate-700 tabular-nums dark:text-slate-300">
                  {profile?.dateOfBirth ? (
                    <>
                      <span>
                        {showDob
                          ? formatDateOfBirthDisplay(profile.dateOfBirth)
                          : 'Private · Hidden'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowDob((v) => !v)}
                        aria-pressed={showDob}
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
                      >
                        {showDob ? (
                          <>
                            <EyeOff className="h-3 w-3" aria-hidden="true" />
                            <span>Hide</span>
                          </>
                        ) : (
                          <>
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            <span>Show</span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">Not provided</span>
                  )}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  User Category
                </dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {profile?.userCategory || 'Not specified'}
                </dd>
              </div>

              <div>
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Occupation / Work Area
                </dt>
                <dd className="mt-1 text-slate-700 dark:text-slate-300">{formattedOccupation}</dd>
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Main StoreBet Uses
                </dt>
                <dd className="mt-1 text-slate-700 dark:text-slate-300">{formattedUses}</dd>
              </div>
            </dl>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSaveProfile(e)} className="mt-5 space-y-5 border-t border-slate-100 pt-5 dark:border-slate-800" noValidate>
            {editError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{editError}</span>
              </div>
            )}

            {/* Avatar Editor */}
            <div className="flex flex-wrap items-center gap-4">
              {displayedEditAvatar ? (
                <img
                  src={displayedEditAvatar}
                  alt={fullNameInput || 'Profile picture'}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 shrink-0 rounded-xl bg-slate-200 object-cover dark:bg-slate-800"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-blue-600 font-display text-xl font-bold text-white">
                  {(fullNameInput || user.email || 'S').trim().charAt(0).toUpperCase()}
                </div>
              )}

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Profile Picture (Optional)
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleAvatarChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    disabled={isSaving}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{displayedEditAvatar ? 'Change Photo' : 'Upload Photo'}</span>
                  </button>
                  {displayedEditAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
                          URL.revokeObjectURL(avatarPreviewUrl);
                        }
                        setAvatarFile(null);
                        setAvatarPreviewUrl(null);
                        setRemoveCustomAvatar(true);
                      }}
                      disabled={isSaving}
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-full-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Full Name
                </label>
                <input
                  id="settings-full-name"
                  type="text"
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  maxLength={100}
                  disabled={isSaving}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-dob"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Date of Birth <span className="font-normal text-slate-400">(Optional, private)</span>
                </label>
                <input
                  id="settings-dob"
                  type="date"
                  max={todayIso}
                  value={dobInput}
                  onChange={(e) => setDobInput(e.target.value)}
                  disabled={isSaving}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 tabular-nums focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-category"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  User Category
                </label>
                <select
                  id="settings-category"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value as UserCategoryOption)}
                  disabled={isSaving}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {USER_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="settings-occupation"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Occupation / Work Area
                </label>
                <select
                  id="settings-occupation"
                  value={occupationInput}
                  onChange={(e) => setOccupationInput(e.target.value as OccupationOption)}
                  disabled={isSaving}
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {OCCUPATION_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {occupationInput === 'Other' && (
              <div>
                <label
                  htmlFor="settings-occupation-custom"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Custom Occupation Description (Optional)
                </label>
                <input
                  id="settings-occupation-custom"
                  type="text"
                  value={occupationCustomInput}
                  onChange={(e) => setOccupationCustomInput(e.target.value)}
                  maxLength={120}
                  disabled={isSaving}
                  placeholder="Describe your occupation"
                  className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Main StoreBet Uses (Optional)
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {PRIMARY_USE_OPTIONS.map((opt) => {
                  const checked = primaryUsesInput.includes(opt);
                  return (
                    <label
                      key={opt}
                      className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-blue-600 bg-blue-50/70 text-blue-900 dark:border-blue-500 dark:bg-blue-950/40 dark:text-blue-100'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleUse(opt)}
                        disabled={isSaving}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}
              </div>
              {primaryUsesInput.includes('Other') && (
                <input
                  type="text"
                  value={primaryUseCustomInput}
                  onChange={(e) => setPrimaryUseCustomInput(e.target.value)}
                  maxLength={120}
                  disabled={isSaving}
                  placeholder="Describe other StoreBet use (optional)"
                  aria-label="Other StoreBet use description"
                  className="mt-2 h-10 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={cancelEditing}
                disabled={isSaving}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
                <span>Cancel</span>
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>{isSaving ? 'Saving Profile...' : 'Save Changes'}</span>
              </button>
            </div>
          </form>
        )}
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
