import type {
  AccountOnboardingProfile,
  OccupationOption,
  PrimaryUseOption,
  UserCategoryOption,
} from '../types/storebet';

export const USER_CATEGORY_OPTIONS: readonly UserCategoryOption[] = [
  'Student',
  'Teacher / Educator',
  'Working Professional',
  'Software Developer / Engineer',
  'Freelancer',
  'Business Owner / Entrepreneur',
  'Researcher',
  'Other',
  'Prefer not to say',
];

export const OCCUPATION_OPTIONS: readonly OccupationOption[] = [
  'Software Engineering',
  'Web Development',
  'Mobile App Development',
  'Data Science / AI',
  'Cybersecurity',
  'Design / Creative Work',
  'Education / Teaching',
  'Research',
  'Business / Management',
  'Student / Learning',
  'Other',
  'Prefer not to say',
];

export const PRIMARY_USE_OPTIONS: readonly PrimaryUseOption[] = [
  'Personal file storage',
  'Study notes and learning materials',
  'Work documents',
  'Photos and media',
  'Project resources',
  'Sharing files',
  'Other',
];

export function getTodayLocalIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function validateFullName(
  raw: string
): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) {
    return { ok: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (trimmed.length > 100) {
    return { ok: false, error: 'Full name must be 100 characters or fewer.' };
  }
  return { ok: true, value: trimmed };
}

/**
 * Validates optional Date of Birth.
 * - Empty string / null / undefined => valid optional empty value (null).
 * - Must be a real YYYY-MM-DD calendar date.
 * - Rejects future dates.
 * - Does not impose an arbitrary minimum or maximum age.
 */
export function validateDateOfBirth(
  raw: string | null | undefined,
  todayIso: string = getTodayLocalIsoDate()
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (!raw || !raw.trim()) {
    return { ok: true, value: null };
  }

  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: 'Enter a valid date in YYYY-MM-DD format.' };
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { ok: false, error: 'Please enter a valid calendar date.' };
  }

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return { ok: false, error: 'That calendar date does not exist.' };
  }

  if (trimmed > todayIso) {
    return { ok: false, error: 'Date of birth cannot be in the future.' };
  }

  return { ok: true, value: trimmed };
}

export function validateUserCategory(
  raw: unknown
): { ok: true; value: UserCategoryOption } | { ok: false; error: string } {
  if (typeof raw === 'string' && (USER_CATEGORY_OPTIONS as readonly string[]).includes(raw)) {
    return { ok: true, value: raw as UserCategoryOption };
  }
  return {
    ok: false,
    error: 'Please select an option that best describes you (or choose "Prefer not to say").',
  };
}

export function validateOccupation(
  raw: unknown,
  customRaw?: string
): { ok: true; value: OccupationOption; custom: string } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !(OCCUPATION_OPTIONS as readonly string[]).includes(raw)) {
    return {
      ok: false,
      error: 'Please choose your primary occupation or area of work (or "Prefer not to say").',
    };
  }

  const value = raw as OccupationOption;
  const cleanCustom =
    value === 'Other' && typeof customRaw === 'string'
      ? customRaw.trim().slice(0, 120)
      : '';

  return { ok: true, value, custom: cleanCustom };
}

export function validatePrimaryUses(
  rawList: unknown,
  customRaw?: string
): { ok: true; values: PrimaryUseOption[]; custom: string } | { ok: false; error: string } {
  if (!Array.isArray(rawList)) {
    return { ok: false, error: 'Invalid selection format for StoreBet uses.' };
  }

  const deduped: PrimaryUseOption[] = [];
  for (const item of rawList) {
    if (typeof item !== 'string' || !(PRIMARY_USE_OPTIONS as readonly string[]).includes(item)) {
      return { ok: false, error: 'One or more selected StoreBet uses are not recognized.' };
    }
    const typed = item as PrimaryUseOption;
    if (!deduped.includes(typed)) {
      deduped.push(typed);
    }
  }

  const cleanCustom =
    deduped.includes('Other') && typeof customRaw === 'string'
      ? customRaw.trim().slice(0, 120)
      : '';

  return { ok: true, values: deduped, custom: cleanCustom };
}

export function formatDateOfBirthDisplay(dob: string | null | undefined): string {
  if (!dob) return 'Not provided';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!match) return dob;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (Number.isNaN(dt.getTime())) return dob;
  return dt.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function sanitizeLoadedAccountProfile(
  raw: unknown,
  uid: string
): AccountOnboardingProfile | null {
  if (!raw || typeof raw !== 'object' || !uid) return null;
  const candidate = raw as Partial<AccountOnboardingProfile>;
  if (candidate.ownerId !== uid) return null;

  const nameRes = validateFullName(typeof candidate.fullName === 'string' ? candidate.fullName : '');
  const dobRes = validateDateOfBirth(
    typeof candidate.dateOfBirth === 'string' ? candidate.dateOfBirth : null
  );
  const catRes = validateUserCategory(candidate.userCategory);
  const occRes = validateOccupation(
    candidate.occupation,
    typeof candidate.occupationCustom === 'string' ? candidate.occupationCustom : ''
  );
  const usesRes = validatePrimaryUses(
    Array.isArray(candidate.primaryUses) ? candidate.primaryUses : [],
    typeof candidate.primaryUseCustom === 'string' ? candidate.primaryUseCustom : ''
  );

  const isCompleted =
    candidate.onboardingCompleted === true &&
    nameRes.ok &&
    catRes.ok &&
    occRes.ok;

  const rawAvatarUrl =
    typeof candidate.customAvatarUrl === 'string' ? candidate.customAvatarUrl.trim() : '';
  const safeAvatarUrl =
    rawAvatarUrl.startsWith('https://') || rawAvatarUrl.startsWith('http://')
      ? rawAvatarUrl
      : undefined;
  const rawAvatarPath =
    typeof candidate.customAvatarStoragePath === 'string' ? candidate.customAvatarStoragePath : '';
  const safeAvatarPath =
    rawAvatarPath.startsWith(`user_uploads/${uid}/`) && !rawAvatarPath.includes('..')
      ? rawAvatarPath
      : undefined;

  return {
    ownerId: uid,
    onboardingCompleted: isCompleted,
    completedAt:
      isCompleted && typeof candidate.completedAt === 'string'
        ? candidate.completedAt
        : null,
    fullName: nameRes.ok ? nameRes.value : '',
    dateOfBirth: dobRes.ok ? dobRes.value : null,
    hasCustomAvatar: Boolean(candidate.hasCustomAvatar),
    ...(safeAvatarUrl ? { customAvatarUrl: safeAvatarUrl } : {}),
    ...(safeAvatarPath ? { customAvatarStoragePath: safeAvatarPath } : {}),
    userCategory: catRes.ok ? catRes.value : null,
    occupation: occRes.ok ? occRes.value : null,
    occupationCustom: occRes.ok ? occRes.custom : '',
    primaryUses: usesRes.ok ? usesRes.values : [],
    primaryUseCustom: usesRes.ok ? usesRes.custom : '',
    updatedAt:
      typeof candidate.updatedAt === 'string'
        ? candidate.updatedAt
        : new Date().toISOString(),
  };
}
