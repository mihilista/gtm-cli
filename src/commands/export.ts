import type { TagManager } from '../client.js';
import { fail } from '../errors.js';
import { resolveAccount } from './accounts.js';
import { resolveContainer } from './containers.js';
import { getSnapshot, parseRef } from './snapshot.js';

export interface ExportOptions {
  account: string;
  container: string;
  /** Ref to export: live (default), workspace, or a version id. */
  ref?: string;
}

/**
 * Reconstruct a GTM-export-shaped JSON for a container at a given ref. The Tag
 * Manager API has no export endpoint, so we assemble the same structure GTM's
 * UI export produces from the version/workspace entities.
 */
export async function exportContainer(
  tm: TagManager,
  opts: ExportOptions,
  now: string,
): Promise<Record<string, unknown>> {
  const account = await resolveAccount(tm, opts.account);
  if (!account.path) fail('Resolved account has no path.');
  const container = await resolveContainer(tm, account.path, opts.container);
  if (!container.path) fail('Resolved container has no path.');

  const ref = parseRef(opts.ref ?? 'live');
  const snap = await getSnapshot(tm, container.path, ref);

  return {
    exportFormatVersion: 2,
    exportTime: now,
    containerVersion: {
      container: snap.container ?? {
        name: container.name,
        publicId: container.publicId,
        usageContext: container.usageContext,
      },
      tag: snap.tags,
      trigger: snap.triggers,
      variable: snap.variables,
      builtInVariable: snap.builtInVariables,
    },
    // Provenance, not part of GTM's own format but handy for backups.
    _gtmCli: {
      source: snap.source,
      versionId: snap.versionId ?? null,
      accountId: account.accountId,
      containerPublicId: container.publicId,
    },
  };
}
