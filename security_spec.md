# StoreBet Firestore Security Specification (Phase 0)

## 1. Data Invariants

1. **Tenant Isolation & Verified Ownership**: Every document in `/users/{userId}` and its subcollections (`files`, `folders`, `notes`, `documents`, `activityLogs`) belongs strictly to `userId == request.auth.uid`. All mutations require `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation**: `/users/{userId}` denies all collection `list` queries (`allow list: if false`) and restricts `get` strictly to the authenticated owner (`request.auth.uid == userId`).
3. **Path Variable & Payload Integrity**: All document IDs (`userId`, `fileId`, `folderId`, `noteId`, `documentId`, `logId`) must match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and subcollection documents carrying `id` and `ownerId` must match the path variables verbatim.
4. **Storage Ownership & Quota Bounds**: `CloudFile` metadata under `/users/{userId}/files/{fileId}` must reference `storagePath` starting with `user_uploads/<userId>/` without `..`, an `https://` `downloadURL`, and an integer `size` between `0` and `104857600` (100 MB).
5. **Relational Referential Integrity**: Creating a `CloudFile`, `Folder`, `Note`, or `RichDocument` with a non-null `folderId` / `parentId` verifies that the referenced parent folder exists under `/users/{userId}/folders/{folderId}`.
6. **Immutable Identity & Creation Fields**: `ownerId`, `id`, `createdAt` (and `storagePath`, `downloadURL`, `size`, `type` on `CloudFile`) are immutable on update. `activityLogs` entries are append-only (`allow update: if false`).
7. **Strict Keys & No Shadow Fields**: Every `create` checks both `hasAll(...)` and `hasOnly(...)`. Every `update` invokes its `isValid*` helper and partitions allowed field changes via `incoming().diff(existing()).affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Target Collection | Attack Vector | Expected Result |
|---|-------------------|---------------|-----------------|
| 1 | `/users/victimUid` | Cross-tenant profile read/write by `attackerUid` | `PERMISSION_DENIED` |
| 2 | `/users` | Collection-wide `list` scrape of all user profiles | `PERMISSION_DENIED` |
| 3 | `/users/attackerUid` | Unverified email (`email_verified: false`) writing profile | `PERMISSION_DENIED` |
| 4 | `/users/attackerUid` | Shadow field injection (`isAdmin: true`, `quotaBytes: 999999999999`) | `PERMISSION_DENIED` |
| 5 | `/users/attackerUid/files/f1` | Spoofed `storagePath` pointing to `user_uploads/victimUid/secret.pdf` | `PERMISSION_DENIED` |
| 6 | `/users/attackerUid/files/f1` | Path traversal `storagePath`: `user_uploads/attackerUid/../../victimUid/x.pdf` | `PERMISSION_DENIED` |
| 7 | `/users/attackerUid/files/f1` | Oversized file metadata (`size: 500000000`) or non-HTTPS `downloadURL` (`javascript:alert(1)`) | `PERMISSION_DENIED` |
| 8 | `/users/attackerUid/files/f1` | Client-forged `createdAt` timestamp not equal to `request.time` | `PERMISSION_DENIED` |
| 9 | `/users/attackerUid/files/f1` | Update attempting to mutate immutable `size` or `storagePath` | `PERMISSION_DENIED` |
| 10 | `/users/attackerUid/folders/..%2Fbad` | ID poisoning / oversized 1KB document ID | `PERMISSION_DENIED` |
| 11 | `/users/attackerUid/documents/d1` | Value poisoning: empty `blocks` array or > 240 char `title` or wrong `ownerId` | `PERMISSION_DENIED` |
| 12 | `/users/attackerUid/activityLogs/a1` | Tampering/updating an existing audit log entry | `PERMISSION_DENIED` |

## 3. Test Runner

The complete test suite is maintained in [`firestore.rules.test.ts`](./firestore.rules.test.ts), verifying all 12 Dirty Dozen adversarial payloads against the StoreBet security rule contract.
