import type { tagmanager_v2 } from 'googleapis';
import type { TagManager } from '../client.js';
import { fail } from '../errors.js';
import { resolveAccount } from './accounts.js';

export interface ContainerSummary {
  name: string | null | undefined;
  publicId: string | null | undefined;
  containerId: string | null | undefined;
  usageContext: string[] | null | undefined;
  path: string | null | undefined;
}

/** List the containers under an account. */
export async function listContainers(
  tm: TagManager,
  accountNeedle: string,
): Promise<{
  account: {
    accountId: string | null | undefined;
    name: string | null | undefined;
  };
  containers: ContainerSummary[];
}> {
  const account = await resolveAccount(tm, accountNeedle);
  if (!account.path) fail('Resolved account has no path.');
  const res = await tm.accounts.containers.list({ parent: account.path });
  const containers = (res.data.container ?? []).map((c) => ({
    name: c.name,
    publicId: c.publicId,
    containerId: c.containerId,
    usageContext: c.usageContext,
    path: c.path,
  }));
  return {
    account: { accountId: account.accountId, name: account.name },
    containers,
  };
}

/**
 * Resolve a container under an account by public id (GTM-XXXXXX, any case),
 * numeric container id, exact name, or name-substring.
 */
export async function resolveContainer(
  tm: TagManager,
  accountPath: string,
  needle: string,
): Promise<tagmanager_v2.Schema$Container> {
  const res = await tm.accounts.containers.list({ parent: accountPath });
  const containers = res.data.container ?? [];
  const n = needle.toLowerCase();
  const match =
    containers.find((c) => (c.publicId ?? '').toLowerCase() === n) ??
    containers.find((c) => c.containerId === needle) ??
    containers.find((c) => (c.name ?? '').toLowerCase() === n) ??
    containers.find((c) => (c.name ?? '').toLowerCase().includes(n));
  if (!match) {
    fail(
      `No container matching "${needle}". Available: ${containers
        .map((c) => `${c.name} (${c.publicId})`)
        .join(', ')}`,
    );
  }
  return match;
}
