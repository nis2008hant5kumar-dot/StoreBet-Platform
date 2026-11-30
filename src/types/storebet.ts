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
  sizeBytes: number;
  storagePath: string;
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
  resourceType: 'file' | 'folder' | 'note';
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
  action: 'uploaded' | 'created_folder' | 'edited_note' | 'shared' | 'favorited' | 'moved_to_bin' | 'restored';
  targetName: string;
  targetType: 'file' | 'folder' | 'note' | 'share';
  timestamp: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}
