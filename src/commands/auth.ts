import fs from 'node:fs/promises';
import { forceConsent } from '../auth.js';
import { getTagManager } from '../client.js';
import { existingTokenPaths, tokenPathForRead } from '../config.js';
import { fail } from '../errors.js';

interface TokenFile {
  client_id?: string;
  type?: string;
}

/** Run a fresh consent flow and cache the token. */
export async function login(): Promise<{ ok: true; message: string }> {
  await forceConsent();
  // Confirm the new token actually works.
  const tm = await getTagManager();
  const res = await tm.accounts.list();
  const count = (res.data.account ?? []).length;
  return {
    ok: true,
    message: `Logged in. ${count} GTM account(s) accessible.`,
  };
}

/** Delete cached token(s) so the next command re-runs consent. */
export async function logout(): Promise<{ ok: true; removed: string[] }> {
  const paths = existingTokenPaths();
  for (const p of paths) await fs.rm(p, { force: true });
  return { ok: true, removed: paths };
}

export interface WhoamiResult {
  tokenPath: string;
  clientId: string | null;
  accountsAccessible: number;
  accounts: Array<{
    accountId: string | null | undefined;
    name: string | null | undefined;
  }>;
}

/** Report which cached token is in use and what it can reach. */
export async function whoami(): Promise<WhoamiResult> {
  const tokenPath = tokenPathForRead();
  let token: TokenFile;
  try {
    token = JSON.parse(await fs.readFile(tokenPath, 'utf8')) as TokenFile;
  } catch {
    fail('Not logged in (no cached token). Run `gtm-cli login`.');
  }

  const tm = await getTagManager();
  const res = await tm.accounts.list();
  const accounts = (res.data.account ?? []).map((a) => ({
    accountId: a.accountId,
    name: a.name,
  }));

  return {
    tokenPath,
    clientId: token.client_id ?? null,
    accountsAccessible: accounts.length,
    accounts,
  };
}
