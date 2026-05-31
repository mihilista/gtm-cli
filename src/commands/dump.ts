import type { tagmanager_v2 } from 'googleapis';
import type { TagManager } from '../client.js';
import { apiErrorCode, fail } from '../errors.js';
import { resolveAccount } from './accounts.js';

export interface ContainerDump {
  name: string | null | undefined;
  publicId: string | null | undefined;
  containerId: string | null | undefined;
  usageContext: string[] | null | undefined;
  source: string | null;
  versionId?: string | null;
  tags: tagmanager_v2.Schema$Tag[];
  triggers: tagmanager_v2.Schema$Trigger[];
  variables: tagmanager_v2.Schema$Variable[];
  builtInVariables: tagmanager_v2.Schema$BuiltInVariable[];
}

export interface AccountDump {
  account: {
    accountId: string | null | undefined;
    name: string | null | undefined;
  };
  containers: ContainerDump[];
}

/**
 * Read-only dump of an account's live config for auditing. Pulls each
 * container's LIVE published version (tags/triggers/variables/builtInVariable).
 * Falls back to the Default Workspace if a container has never been published.
 */
export async function dumpAccount(
  tm: TagManager,
  accountNeedle: string,
): Promise<AccountDump> {
  const account = await resolveAccount(tm, accountNeedle);
  if (!account.path) fail('Resolved account has no path.');

  const contRes = await tm.accounts.containers.list({ parent: account.path });
  const containers = contRes.data.container ?? [];

  const out: AccountDump = {
    account: { accountId: account.accountId, name: account.name },
    containers: [],
  };

  for (const c of containers) {
    const entry: ContainerDump = {
      name: c.name,
      publicId: c.publicId,
      containerId: c.containerId,
      usageContext: c.usageContext,
      source: null,
      tags: [],
      triggers: [],
      variables: [],
      builtInVariables: [],
    };

    try {
      const live = await tm.accounts.containers.versions.live({
        parent: c.path ?? undefined,
      });
      const cv = live.data;
      entry.source = 'live-version';
      entry.versionId = cv.containerVersionId;
      entry.tags = cv.tag ?? [];
      entry.triggers = cv.trigger ?? [];
      entry.variables = cv.variable ?? [];
      entry.builtInVariables = cv.builtInVariable ?? [];
    } catch (err) {
      if (apiErrorCode(err) !== 404) throw err;
      // never published, read the default workspace instead
      const wsRes = await tm.accounts.containers.workspaces.list({
        parent: c.path ?? undefined,
      });
      const workspaces = wsRes.data.workspace ?? [];
      const ws =
        workspaces.find((w) => w.name === 'Default Workspace') ?? workspaces[0];
      if (ws?.path) {
        entry.source = 'default-workspace (unpublished)';
        entry.tags =
          (
            await tm.accounts.containers.workspaces.tags.list({
              parent: ws.path,
            })
          ).data.tag ?? [];
        entry.triggers =
          (
            await tm.accounts.containers.workspaces.triggers.list({
              parent: ws.path,
            })
          ).data.trigger ?? [];
        entry.variables =
          (
            await tm.accounts.containers.workspaces.variables.list({
              parent: ws.path,
            })
          ).data.variable ?? [];
      } else {
        entry.source = 'empty';
      }
    }

    out.containers.push(entry);
  }

  return out;
}
