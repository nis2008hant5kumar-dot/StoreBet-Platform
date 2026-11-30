import React from 'react';
import { Lock, Share2, ShieldAlert, Ban } from 'lucide-react';
import type { ShareRecord } from '../../types/storebet';
import { formatShortDate } from '../../utils/formatters';

interface SharedViewProps {
  shares: ShareRecord[];
  searchQuery: string;
  onRevokeShare: (shareId: string) => void;
}

export const SharedView: React.FC<SharedViewProps> = ({
  shares,
  searchQuery,
  onRevokeShare,
}) => {
  const query = searchQuery.trim().toLowerCase();
  const activeShares = shares.filter(
    (s) =>
      !s.revoked &&
      (!query ||
        s.resourceName.toLowerCase().includes(query) ||
        s.recipientLabel.toLowerCase().includes(query))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Shared Links &amp; Permissions
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Preview of explicit read/edit share records, expirations, and revocation controls.
          </p>
        </div>
        <p className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <span>Server-validated share tokens activate in Phase 6</span>
        </p>
      </div>

      {activeShares.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center dark:border-slate-800 dark:bg-slate-900">
          <Share2 className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" aria-hidden="true" />
          <h3 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No active shares
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            All files and notes are currently private to your account.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="px-6 py-3">Resource</th>
                <th className="px-4 py-3">Label</th>
                <th className="px-4 py-3">Access</th>
                <th className="px-4 py-3">Protection</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-6 py-3 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {activeShares.map((share) => (
                <tr
                  key={share.id}
                  className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/50"
                >
                  <td className="px-6 py-3.5">
                    <p className="font-medium text-slate-900 dark:text-slate-100">
                      {share.resourceName}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-slate-400 dark:text-slate-500">
                      ID: {share.id}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                    {share.recipientLabel}
                  </td>
                  <td className="px-4 py-3.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    {share.permission === 'edit' ? 'Can edit' : 'Read-only'}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-300">
                    {share.passwordProtected ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        <span>Password required</span>
                      </span>
                    ) : (
                      <span>Token link only</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    {share.expiresAt ? formatShortDate(share.expiresAt) : 'No expiry'}
                  </td>
                  <td className="px-6 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => onRevokeShare(share.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 dark:border-slate-700 dark:text-red-400 dark:hover:bg-red-950/40"
                    >
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Revoke</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
