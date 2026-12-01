export type NavView =
  | 'dashboard'
  | 'files'
  | 'notes'
  | 'photos'
  | 'favorites'
  | 'shared'
  | 'trash'
  | 'settings';

export type FileCategory = 'document' | 'image' | 'video' | 'audio' | 'archive' | 'code';

export type SortField = 'name' | 'updatedAt' | 'sizeBytes' | 'category';
export type SortDirection = 'asc' | 'desc';
export type ViewMode = 'list' | 'grid';
export type ThemePreference = 'light' | 'dark' | 'system';

export type UserCategoryOption =
  | 'Student'
  | 'Teacher / Educator'
  | 'Working Professional'
  | 'Software Developer / Engineer'
  | 'Freelancer'
  | 'Business Owner / Entrepreneur'
  | 'Researcher'
  | 'Other'
  | 'Prefer not to say';

export type OccupationOption =
  | 'Software Engineering'
  | 'Web Development'
  | 'Mobile App Development'
  | 'Data Science / AI'
  | 'Cybersecurity'
  | 'Design / Creative Work'
  | 'Education / Teaching'
  | 'Research'
  | 'Business / Management'
  | 'Student / Learning'
  | 'Other'
  | 'Prefer not to say';

export type PrimaryUseOption =
  | 'Personal file storage'
  | 'Study notes and learning materials'
  | 'Work documents'
  | 'Photos and media'
  | 'Project resources'
  | 'Sharing files'
  | 'Other';

export interface AccountOnboardingProfile {
  ownerId: string;
  onboardingCompleted: boolean;
  completedAt: string | null;
  fullName: string;
  dateOfBirth: string | null;
  hasCustomAvatar: boolean;
  customAvatarUrl?: string;
  customAvatarStoragePath?: string;
  userCategory: UserCategoryOption | null;
  occupation: OccupationOption | null;
  occupationCustom: string;
  primaryUses: PrimaryUseOption[];
  primaryUseCustom: string;
  updatedAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
  avatarUrl: string;
  planLabel: string;
  quotaBytes: number;
  createdAt?: string;
  lastSignInAt?: string;
  providerLabel?: string;
  onboardingProfile?: AccountOnboardingProfile | null;
}

export interface FolderItem {
  id: string;
  ownerId: string;
  parentId: string | null;
  name: string;
  colorTone: 'blue' | 'slate' | 'emerald' | 'amber';
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FileItem {
  id: string;
  ownerId: string;
  folderId: string | null;
  name: string;
  extension: string;
  mimeType: string;
  category: FileCategory;
  kind?: 'uploaded' | 'document';
  documentId?: string;
  mediaAssetId?: string;
  sizeBytes: number;
  storagePath: string;
  downloadURL?: string;
  thumbnailUrl?: string;
  width?: number;
  height?: number;
  album?: string;
  isFavorite: boolean;
  isShared: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentLinkItem {
  id: string;
  title: string;
  url: string;
  description: string;
  category: string;
}

export interface DocumentChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export type DocumentBlock =
  | {
      id: string;
      type: 'rich-text';
      html: string;
    }
  | {
      id: string;
      type: 'checklist';
      items: DocumentChecklistItem[];
    }
  | {
      id: string;
      type: 'divider';
    }
  | {
      id: string;
      type: 'image';
      assetId: string;
      fileName: string;
      downloadURL?: string;
      storagePath?: string;
      caption: string;
      alt: string;
      widthPercent: number;
      align: 'left' | 'center' | 'right';
    }
  | {
      id: string;
      type: 'links';
      heading: string;
      items: DocumentLinkItem[];
    };

export interface DocumentRecord {
  id: string;
  ownerId: string;
  folderId: string | null;
  title: string;
  subtitle: string;
  blocks: DocumentBlock[];
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MediaAssetRecord {
  id: string;
  ownerId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  createdAt: string;
}

export interface NoteItem {
  id: string;
  ownerId: string;
  folderId: string | null;
  title: string;
  content: string;
  tags: string[];
  isFavorite: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShareRecord {
  id: string;
  ownerId: string;
  resourceId: string;
  resourceName: string;
  resourceType: 'file' | 'folder' | 'note' | 'document';
  permission: 'read' | 'edit';
  passwordProtected: boolean;
  expiresAt: string | null;
  revoked: boolean;
  createdAt: string;
  recipientLabel: string;
}

export interface ActivityLog {
  id: string;
  actorName: string;
  action:
    | 'uploaded'
    | 'created_folder'
    | 'created_document'
    | 'edited_document'
    | 'edited_note'
    | 'shared'
    | 'favorited'
    | 'moved'
    | 'moved_to_bin'
    | 'restored'
    | 'deleted_permanently';
  targetName: string;
  targetType: 'file' | 'folder' | 'note' | 'document' | 'share';
  timestamp: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}
