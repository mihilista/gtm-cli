import fs from 'node:fs/promises';
import type { TagManager } from '../client.js';
import { apiErrorCode, fail } from '../errors.js';
import type { GtmExport } from '../types.js';
import {
  pick,
  remapTriggerIds,
  TAG_FIELDS,
  TRIGGER_FIELDS,
  VARIABLE_FIELDS,
} from '../gtm/translate.js';

export interface PushOptions {
  file: string;
  account: string;
  containerName?: string;
  versionName?: string;
}

export interface PushSummary {
  ok: true;
  published: false;
  account: { accountId: string | null | undefined; name: string };
  container: {
    name: string | null | undefined;
    publicId: string | null | undefined;
    containerId: string | null | undefined;
    tagManagerUrl: string | null | undefined;
  };
  workspace: string | null | undefined;
  version: { containerVersionId: string | null | undefined; name: string };
  created: {
    builtInVariables: number;
    variables: number;
    triggers: number;
    tags: number;
  };
}

/**
 * Create a new container under an existing account, populate its Default
 * Workspace from a GTM export JSON (built-in vars → custom vars → triggers →
 * tags, with trigger ids remapped), then cut a NAMED, UNPUBLISHED version.
 */
export async function pushContainer(
  tm: TagManager,
  opts: PushOptions,
): Promise<PushSummary> {
  const raw = await fs
    .readFile(opts.file, 'utf8')
    .catch(() => fail(`Cannot read ${opts.file}`));
  const json = JSON.parse(raw) as GtmExport;
  const cv = json.containerVersion;
  if (!cv) {
    fail('Input does not look like a GTM export (no containerVersion key).');
  }

  const containerName = opts.containerName ?? cv.container?.name;
  if (!containerName) {
    fail('No container name in JSON and no --container-name given.');
  }
  const usageContext = (cv.container?.usageContext ?? ['WEB']).map((s) =>
    s.toLowerCase(),
  );

  // 1. container ------------------------------------------------------------
  console.error(
    `Creating container "${containerName}" under accounts/${opts.account} ...`,
  );
  const containerRes = await tm.accounts.containers.create({
    parent: `accounts/${opts.account}`,
    requestBody: { name: containerName, usageContext },
  });
  const container = containerRes.data;
  const containerPath = container.path;
  if (!containerPath) fail('Created container has no path.');

  // 2. default workspace ----------------------------------------------------
  const wsRes = await tm.accounts.containers.workspaces.list({
    parent: containerPath,
  });
  const workspaces = wsRes.data.workspace ?? [];
  const workspace =
    workspaces.find((w) => w.name === 'Default Workspace') ?? workspaces[0];
  if (!workspace?.path) fail('Container has no workspace to write into.');
  const wsPath = workspace.path;

  // 3. built-in variables ---------------------------------------------------
  let builtInCount = 0;
  for (const b of cv.builtInVariable ?? []) {
    try {
      // path uses {+parent}; `type` is a query-param array, NOT a request body.
      await tm.accounts.containers.workspaces.built_in_variables.create({
        parent: wsPath,
        type: [b.type],
      });
      builtInCount++;
    } catch (err) {
      // Some built-ins are enabled by default and 409 on re-create, ignore.
      if (apiErrorCode(err) !== 409) throw err;
    }
  }

  // 4. custom variables (referenced by name, so no id remap needed) ---------
  for (const v of cv.variable ?? []) {
    await tm.accounts.containers.workspaces.variables.create({
      parent: wsPath,
      requestBody: pick(v, VARIABLE_FIELDS),
    });
  }

  // 5. triggers (capture server-assigned ids) -------------------------------
  const triggerIdMap: Record<string, string> = {};
  for (const t of cv.trigger ?? []) {
    const res = await tm.accounts.containers.workspaces.triggers.create({
      parent: wsPath,
      requestBody: pick(t, TRIGGER_FIELDS),
    });
    if (t.triggerId && res.data.triggerId) {
      triggerIdMap[t.triggerId] = res.data.triggerId;
    }
  }

  // 6. tags (remap firing/blocking trigger ids) -----------------------------
  for (const tag of cv.tag ?? []) {
    const body = pick(tag, TAG_FIELDS);
    if (tag.firingTriggerId) {
      body.firingTriggerId = remapTriggerIds(tag.firingTriggerId, triggerIdMap);
    }
    if (tag.blockingTriggerId) {
      body.blockingTriggerId = remapTriggerIds(
        tag.blockingTriggerId,
        triggerIdMap,
      );
    }
    await tm.accounts.containers.workspaces.tags.create({
      parent: wsPath,
      requestBody: body,
    });
  }

  // 7. version (NOT published) ----------------------------------------------
  // create_version requires `path` (NOT `parent`): {+path}:create_version.
  const versionName = opts.versionName ?? `Initial setup: ${containerName}`;
  const verRes = await tm.accounts.containers.workspaces.create_version({
    path: wsPath,
    requestBody: {
      name: versionName,
      notes: 'Created by @mihilista/gtm-cli via Tag Manager API v2.',
    },
  });
  if (verRes.data.compilerError) {
    fail(
      'Container version compiled with errors. Review the workspace in the GTM UI.',
    );
  }
  const version = verRes.data.containerVersion;

  return {
    ok: true,
    published: false,
    account: { accountId: container.accountId, name: opts.account },
    container: {
      name: container.name,
      publicId: container.publicId,
      containerId: container.containerId,
      tagManagerUrl: container.tagManagerUrl,
    },
    workspace: workspace.name,
    version: {
      containerVersionId: version?.containerVersionId,
      name: versionName,
    },
    created: {
      builtInVariables: builtInCount,
      variables: (cv.variable ?? []).length,
      triggers: (cv.trigger ?? []).length,
      tags: (cv.tag ?? []).length,
    },
  };
}
