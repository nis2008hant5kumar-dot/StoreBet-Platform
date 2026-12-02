import { auth } from './firebase';
import { mapFirebaseFileError } from '../services/cloudFileHelpers';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  throw new Error(serialized);
}

export function parseFirestoreErrorInfo(error: unknown): FirestoreErrorInfo | null {
  if (!(error instanceof Error)) return null;
  const raw = error.message.trim();
  if (!raw.startsWith('{') || !raw.endsWith('}')) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (
      parsed &&
      typeof parsed.error === 'string' &&
      typeof parsed.operationType === 'string' &&
      'authInfo' in parsed
    ) {
      return parsed as FirestoreErrorInfo;
    }
    return null;
  } catch {
    return null;
  }
}

export function formatFirestoreUiError(
  error: unknown,
  fallbackMessage: string,
  context: 'upload' | 'metadata' | 'download' | 'delete' | 'listen' | 'sync' = 'sync'
): string {
  const parsed = parseFirestoreErrorInfo(error);
  if (parsed) {
    const lower = parsed.error.toLowerCase();
    if (lower.includes('permission') || lower.includes('insufficient')) {
      return 'Cloud Firestore permission denied. Please verify your email is verified and security rules allow this operation.';
    }
    if (lower.includes('unauthenticated')) {
      return 'Your session expired. Please sign in again to access your private cloud workspace.';
    }
    if (lower.includes('quota')) {
      return 'Cloud Firestore daily free-tier quota exceeded. Please try again tomorrow or upgrade your plan.';
    }
    return mapFirebaseFileError(new Error(parsed.error), context);
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return fallbackMessage;
}
