import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

/**
 * Config lives under XDG_CONFIG_HOME (or ~/.config). The tool was originally
 * shipped as a Claude skill that stored its token under `gtm-skill/`; we now
 * use `gtm-cli/` but transparently fall back to the old directory for reads so
 * an existing cached token keeps working with no migration step.
 */
const XDG_CONFIG_HOME =
  process.env.XDG_CONFIG_HOME && process.env.XDG_CONFIG_HOME.trim() !== ''
    ? process.env.XDG_CONFIG_HOME
    : path.join(os.homedir(), '.config');

export const CONFIG_DIR = path.join(XDG_CONFIG_HOME, 'gtm-cli');
const LEGACY_CONFIG_DIR = path.join(XDG_CONFIG_HOME, 'gtm-skill');

/** File name resolved for reading: new dir wins, legacy dir is a fallback. */
function resolveForRead(fileName: string): string {
  const preferred = path.join(CONFIG_DIR, fileName);
  if (fs.existsSync(preferred)) return preferred;
  const legacy = path.join(LEGACY_CONFIG_DIR, fileName);
  if (fs.existsSync(legacy)) return legacy;
  return preferred; // doesn't exist anywhere, return the canonical path
}

export const credPathForRead = (): string =>
  resolveForRead('oauth-client.json');
export const tokenPathForRead = (): string => resolveForRead('token.json');

/** Tokens are always written to the canonical (new) directory. */
export const TOKEN_PATH_WRITE = path.join(CONFIG_DIR, 'token.json');

/** All token files that currently exist (canonical first, then legacy). */
export function existingTokenPaths(): string[] {
  return [
    path.join(CONFIG_DIR, 'token.json'),
    path.join(LEGACY_CONFIG_DIR, 'token.json'),
  ].filter((p) => fs.existsSync(p));
}
