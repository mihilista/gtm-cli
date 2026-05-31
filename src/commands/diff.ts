import type { TagManager } from '../client.js';
import { fail } from '../errors.js';
import {
  diffContainers,
  type ContainerDiff,
  type SnapshotLike,
} from '../gtm/diff.js';
import { resolveAccount } from './accounts.js';
import { resolveContainer } from './containers.js';
import { getSnapshot, parseRef } from './snapshot.js';

export interface DiffOptions {
  account: string;
  container: string;
  /** Default: live. */
  from?: string;
  /** Default: workspace. */
  to?: string;
}

export interface DiffResult {
  account: string | null | undefined;
  container: string | null | undefined;
  from: string;
  to: string;
  diff: ContainerDiff;
}

/**
 * Diff a container between two refs (live, workspace, a version id, or a file).
 * Defaults to live -> workspace: "what would change if I published the
 * Default Workspace right now".
 */
export async function diffContainer(
  tm: TagManager,
  opts: DiffOptions,
): Promise<DiffResult> {
  const account = await resolveAccount(tm, opts.account);
  if (!account.path) fail('Resolved account has no path.');
  const container = await resolveContainer(tm, account.path, opts.container);
  if (!container.path) fail('Resolved container has no path.');

  const fromRef = parseRef(opts.from ?? 'live');
  const toRef = parseRef(opts.to ?? 'workspace');
  const [from, to] = await Promise.all([
    getSnapshot(tm, container.path, fromRef),
    getSnapshot(tm, container.path, toRef),
  ]);

  return {
    account: account.name,
    container: container.publicId,
    from: from.source,
    to: to.source,
    // The snapshots carry the same fields the diff reads; the googleapis types
    // just lack an index signature, so assert through unknown.
    diff: diffContainers(
      from as unknown as SnapshotLike,
      to as unknown as SnapshotLike,
    ),
  };
}
