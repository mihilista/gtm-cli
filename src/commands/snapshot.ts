import fs from 'node:fs/promises';
import type { tagmanager_v2 } from 'googleapis';
import type { TagManager } from '../client.js';
import { fail } from '../errors.js';
import type { GtmExport } from '../types.js';

/** A point-in-time view of a container's entities, from any of several sources. */
export interface ContainerSnapshot {
  source: string;
  versionId?: string | null;
  container?: tagmanager_v2.Schema$Container;
  tags: tagmanager_v2.Schema$Tag[];
  triggers: tagmanager_v2.Schema$Trigger[];
  variables: tagmanager_v2.Schema$Variable[];
  builtInVariables: tagmanager_v2.Schema$BuiltInVariable[];
}

export type Ref =
  | { kind: 'live' }
  | { kind: 'workspace' }
  | { kind: 'version'; id: string }
  | { kind: 'file'; path: string };

/**
 * Parse a snapshot reference: `live`, `workspace`, a bare/`v`-prefixed version
 * id, or `file:<path>` (also a plain path ending in `.json`).
 */
export function parseRef(input: string): Ref {
  const s = input.trim();
  if (s === 'live') return { kind: 'live' };
  if (s === 'workspace' || s === 'ws') return { kind: 'workspace' };
  if (s.startsWith('file:'))
    return { kind: 'file', path: s.slice('file:'.length) };
  if (s.toLowerCase().endsWith('.json')) return { kind: 'file', path: s };
  const id = s.startsWith('v') ? s.slice(1) : s;
  if (/^\d+$/.test(id)) return { kind: 'version', id };
  fail(
    `Cannot parse ref "${input}". Use: live | workspace | <versionId> | file:<path>.`,
  );
}

function fromContainerVersion(
  cv: tagmanager_v2.Schema$ContainerVersion,
  source: string,
): ContainerSnapshot {
  return {
    source,
    versionId: cv.containerVersionId,
    container: cv.container ?? undefined,
    tags: cv.tag ?? [],
    triggers: cv.trigger ?? [],
    variables: cv.variable ?? [],
    builtInVariables: cv.builtInVariable ?? [],
  };
}

/** Resolve a snapshot for a container at the given ref. */
export async function getSnapshot(
  tm: TagManager,
  containerPath: string,
  ref: Ref,
): Promise<ContainerSnapshot> {
  switch (ref.kind) {
    case 'file': {
      const raw = await fs
        .readFile(ref.path, 'utf8')
        .catch(() => fail(`Cannot read ${ref.path}`));
      const json = JSON.parse(raw) as GtmExport;
      if (!json.containerVersion) {
        fail(`${ref.path} is not a GTM export (no containerVersion key).`);
      }
      return fromContainerVersion(
        json.containerVersion as tagmanager_v2.Schema$ContainerVersion,
        `file:${ref.path}`,
      );
    }
    case 'live': {
      const res = await tm.accounts.containers.versions.live({
        parent: containerPath,
      });
      return fromContainerVersion(res.data, 'live-version');
    }
    case 'version': {
      const res = await tm.accounts.containers.versions.get({
        path: `${containerPath}/versions/${ref.id}`,
      });
      return fromContainerVersion(res.data, `version:${ref.id}`);
    }
    case 'workspace': {
      const wsRes = await tm.accounts.containers.workspaces.list({
        parent: containerPath,
      });
      const workspaces = wsRes.data.workspace ?? [];
      const ws =
        workspaces.find((w) => w.name === 'Default Workspace') ?? workspaces[0];
      if (!ws?.path) fail('Container has no workspace.');
      const [tags, triggers, variables, builtIns] = await Promise.all([
        tm.accounts.containers.workspaces.tags.list({ parent: ws.path }),
        tm.accounts.containers.workspaces.triggers.list({ parent: ws.path }),
        tm.accounts.containers.workspaces.variables.list({ parent: ws.path }),
        tm.accounts.containers.workspaces.built_in_variables.list({
          parent: ws.path,
        }),
      ]);
      return {
        source: `workspace:${ws.name ?? ws.workspaceId}`,
        tags: tags.data.tag ?? [],
        triggers: triggers.data.trigger ?? [],
        variables: variables.data.variable ?? [],
        builtInVariables: builtIns.data.builtInVariable ?? [],
      };
    }
  }
}
