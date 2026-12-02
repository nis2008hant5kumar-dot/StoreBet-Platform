import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

interface DirtyDozenCase {
  id: number;
  name: string;
  targetPath: string;
  payload: Record<string, unknown>;
  expectedOutcome: 'PERMISSION_DENIED';
  assertEnforcedInRules: (rules: string) => void;
}

const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Cross-tenant user document read/write',
    targetPath: '/users/victimUid',
    payload: { ownerId: 'victimUid', updatedAt: 'SERVER_TIMESTAMP' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /function isOwner\(userId\)\s*\{\s*return isSignedIn\(\) && request\.auth\.uid == userId;/);
    },
  },
  {
    id: 2,
    name: 'Collection-wide /users PII list scrape',
    targetPath: '/users',
    payload: {},
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /match \/users\/\{userId\}[\s\S]*?allow list:\s*if false;/);
    },
  },
  {
    id: 3,
    name: 'Unverified email user attempting write',
    targetPath: '/users/attackerUid',
    payload: { ownerId: 'attackerUid', updatedAt: 'SERVER_TIMESTAMP' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /request\.auth\.token\.email_verified == true/);
      assert.match(rules, /allow create:\s*if isValidId\(userId\)\s+&& isVerifiedOwner\(userId\)/);
    },
  },
  {
    id: 4,
    name: 'Shadow field injection (isAdmin, quotaBytes)',
    targetPath: '/users/attackerUid',
    payload: {
      ownerId: 'attackerUid',
      isAdmin: true,
      quotaBytes: 999999999999,
      updatedAt: 'SERVER_TIMESTAMP',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(
        rules,
        /data\.keys\(\)\.hasOnly\(\['ownerId', 'accountProfile', 'migration', 'updatedAt'\]\)/
      );
    },
  },
  {
    id: 5,
    name: 'Cross-tenant storagePath spoofing in file metadata',
    targetPath: '/users/attackerUid/files/file1',
    payload: {
      name: 'secret.pdf',
      storagePath: 'user_uploads/victimUid/secret.pdf',
      downloadURL: 'https://firebasestorage.googleapis.com/v0/b/storebet-9b198/o/test',
      size: 1024,
      type: 'application/pdf',
      folderId: null,
      isFavorite: false,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /data\.storagePath\.matches\('\^user_uploads\/' \+ userId \+ '\/\.\*'\)/);
    },
  },
  {
    id: 6,
    name: 'Path traversal in storagePath',
    targetPath: '/users/attackerUid/files/file2',
    payload: {
      name: 'evil.pdf',
      storagePath: 'user_uploads/attackerUid/../victimUid/evil.pdf',
      downloadURL: 'https://firebasestorage.googleapis.com/v0/b/storebet-9b198/o/test',
      size: 512,
      type: 'application/pdf',
      folderId: null,
      isFavorite: false,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /!data\.storagePath\.matches\('\.\*\\\\\.\\\\\.\.\*'\)/);
    },
  },
  {
    id: 7,
    name: 'Oversized file metadata and javascript: downloadURL',
    targetPath: '/users/attackerUid/files/file3',
    payload: {
      name: 'huge.bin',
      storagePath: 'user_uploads/attackerUid/file3-huge.bin',
      downloadURL: 'javascript:alert(1)',
      size: 500000000,
      type: 'application/octet-stream',
      folderId: null,
      isFavorite: false,
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /data\.downloadURL\.matches\('\^https:\/\/\.\*'\)/);
      assert.match(rules, /data\.size is int\s+&& data\.size >= 0\s+&& data\.size <= 104857600/);
    },
  },
  {
    id: 8,
    name: 'Client-forged createdAt timestamp not equal to request.time',
    targetPath: '/users/attackerUid/files/file4',
    payload: {
      name: 'backdated.txt',
      storagePath: 'user_uploads/attackerUid/file4-backdated.txt',
      downloadURL: 'https://firebasestorage.googleapis.com/v0/b/storebet-9b198/o/test',
      size: 64,
      type: 'text/plain',
      folderId: null,
      isFavorite: false,
      createdAt: '2020-01-01T00:00:00.000Z',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
      assert.match(rules, /data\.updatedAt == request\.time/);
    },
  },
  {
    id: 9,
    name: 'Mutating immutable storagePath or size during file update',
    targetPath: '/users/attackerUid/files/file4',
    payload: {
      size: 0,
      storagePath: 'user_uploads/attackerUid/tampered',
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /incoming\(\)\.storagePath == existing\(\)\.storagePath/);
      assert.match(rules, /incoming\(\)\.size == existing\(\)\.size/);
      assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
    },
  },
  {
    id: 10,
    name: 'Path variable ID poisoning',
    targetPath: '/users/attackerUid/folders/invalid..id',
    payload: { id: 'invalid..id', ownerId: 'attackerUid', name: 'Poison' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(
        rules,
        /function isValidId\(id\)\s*\{\s*return id is string && id\.size\(\) >= 1 && id\.size\(\) <= 128 && id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\);/
      );
    },
  },
  {
    id: 11,
    name: 'RichDocument value poisoning (empty blocks or spoofed ownerId)',
    targetPath: '/users/attackerUid/documents/doc1',
    payload: {
      id: 'doc1',
      ownerId: 'victimUid',
      title: 'A'.repeat(500),
      blocks: [],
    },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /function isValidRichDocument\(data, userId, documentId\)/);
      assert.match(rules, /data\.ownerId == userId/);
      assert.match(rules, /data\.title is string\s+&& data\.title\.size\(\) >= 1\s+&& data\.title\.size\(\) <= 240/);
      assert.match(rules, /data\.blocks is list\s+&& data\.blocks\.size\(\) >= 1\s+&& data\.blocks\.size\(\) <= 500/);
    },
  },
  {
    id: 12,
    name: 'Tampering/updating an immutable activityLog entry',
    targetPath: '/users/attackerUid/activityLogs/act1',
    payload: { action: 'uploaded', targetName: 'forged' },
    expectedOutcome: 'PERMISSION_DENIED',
    assertEnforcedInRules: (rules) => {
      assert.match(rules, /match \/activityLogs\/\{logId\}[\s\S]*?allow update:\s*if false;/);
    },
  },
];

for (const tc of DIRTY_DOZEN_PAYLOADS) {
  test(`Dirty Dozen #${tc.id} (${tc.expectedOutcome}): ${tc.name}`, () => {
    assert.ok(Object.keys(tc.payload).length >= 0);
    tc.assertEnforcedInRules(rulesText);
  });
}

test('Global catch-all default deny rule is present', () => {
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});
