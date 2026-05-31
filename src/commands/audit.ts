import type { TagManager } from '../client.js';
import { apiErrorCode, fail } from '../errors.js';
import {
  auditContainer,
  summarize,
  type Finding,
  type Severity,
} from '../gtm/audit.js';
import { resolveAccount } from './accounts.js';
import { getSnapshot } from './snapshot.js';

export interface AuditOptions {
  account: string;
  /** Treat warnings (not just errors) as failures for the exit code. */
  strict?: boolean;
}

export interface ContainerAudit {
  name: string | null | undefined;
  publicId: string | null | undefined;
  source: string;
  findings: Finding[];
  summary: Record<Severity, number>;
}

export interface AuditResult {
  account: {
    accountId: string | null | undefined;
    name: string | null | undefined;
  };
  containers: ContainerAudit[];
  summary: Record<Severity, number>;
  /** True when nothing breached the configured threshold. */
  ok: boolean;
}

/**
 * Audit every container in an account against the best-practice checks. Reads
 * the live published version, falling back to the Default Workspace when a
 * container has never been published.
 */
export async function auditAccount(
  tm: TagManager,
  opts: AuditOptions,
): Promise<AuditResult> {
  const account = await resolveAccount(tm, opts.account);
  if (!account.path) fail('Resolved account has no path.');

  const contRes = await tm.accounts.containers.list({ parent: account.path });
  const containers = contRes.data.container ?? [];

  const results: ContainerAudit[] = [];
  for (const c of containers) {
    if (!c.path) continue;
    let snap;
    try {
      snap = await getSnapshot(tm, c.path, { kind: 'live' });
    } catch (err) {
      if (apiErrorCode(err) !== 404) throw err;
      snap = await getSnapshot(tm, c.path, { kind: 'workspace' });
    }
    const findings = auditContainer({
      tags: snap.tags as Array<Record<string, unknown>>,
      triggers: snap.triggers as Array<Record<string, unknown>>,
      variables: snap.variables as Array<Record<string, unknown>>,
      builtInVariables: snap.builtInVariables as Array<Record<string, unknown>>,
    });
    results.push({
      name: c.name,
      publicId: c.publicId,
      source: snap.source,
      findings,
      summary: summarize(findings),
    });
  }

  const all = results.flatMap((r) => r.findings);
  const summary = summarize(all);
  const ok = opts.strict
    ? summary.error === 0 && summary.warning === 0
    : summary.error === 0;

  return {
    account: { accountId: account.accountId, name: account.name },
    containers: results,
    summary,
    ok,
  };
}
