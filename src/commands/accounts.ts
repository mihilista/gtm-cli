import type { tagmanager_v2 } from 'googleapis';
import type { TagManager } from '../client.js';
import { fail } from '../errors.js';

export interface AccountSummary {
  accountId: string | null | undefined;
  name: string | null | undefined;
  path: string | null | undefined;
}

/** List the GTM accounts the authenticated user can access. */
export async function listAccounts(tm: TagManager): Promise<AccountSummary[]> {
  const res = await tm.accounts.list();
  return (res.data.account ?? []).map((a) => ({
    accountId: a.accountId,
    name: a.name,
    path: a.path,
  }));
}

/**
 * Resolve an account by id, exact (case-insensitive) name, or name-substring.
 * Exits via {@link fail} when nothing matches.
 */
export async function resolveAccount(
  tm: TagManager,
  needle: string,
): Promise<tagmanager_v2.Schema$Account> {
  const res = await tm.accounts.list();
  const accounts = res.data.account ?? [];
  const n = needle.toLowerCase();
  const match =
    accounts.find((a) => a.accountId === needle) ??
    accounts.find((a) => (a.name ?? '').toLowerCase() === n) ??
    accounts.find((a) => (a.name ?? '').toLowerCase().includes(n));
  if (!match) {
    fail(
      `No account matching "${needle}". Available: ${accounts
        .map((a) => a.name)
        .join(', ')}`,
    );
  }
  return match;
}
