/**
 * Pure structural diff between two container snapshots. Entities are matched by
 * name within each type; "changed" means a same-named entity whose meaningful
 * payload differs once server-managed ids and fingerprints are stripped.
 *
 * Tag trigger references are compared by the *names* of the triggers they point
 * at, not by their numeric ids, because ids are reassigned per version and would
 * otherwise report spurious changes.
 */

import { BUILT_IN_TRIGGER_IDS } from './translate.js';

export interface NamedLike {
  name?: string | null;
  [key: string]: unknown;
}

export interface TriggerLike extends NamedLike {
  triggerId?: string | null;
}

export interface TagLike extends NamedLike {
  firingTriggerId?: string[] | null;
  blockingTriggerId?: string[] | null;
}

export interface BuiltInLike {
  name?: string | null;
  type?: string | null;
  [key: string]: unknown;
}

export interface TypeDiff {
  added: string[];
  removed: string[];
  changed: string[];
}

export interface ContainerDiff {
  tags: TypeDiff;
  triggers: TypeDiff;
  variables: TypeDiff;
  builtInVariables: TypeDiff;
  hasChanges: boolean;
}

export interface SnapshotLike {
  tags: TagLike[];
  triggers: TriggerLike[];
  variables: NamedLike[];
  builtInVariables: BuiltInLike[];
}

const VOLATILE_KEYS = new Set([
  'accountId',
  'containerId',
  'workspaceId',
  'fingerprint',
  'path',
  'tagManagerUrl',
  'tagId',
  'triggerId',
  'variableId',
  'folderId',
  'parentFolderId',
]);

/** Deep-strip server-managed/volatile keys so two versions compare cleanly. */
function stripVolatile(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (VOLATILE_KEYS.has(k)) continue;
      out[k] = stripVolatile(v);
    }
    return out;
  }
  return value;
}

const BUILT_IN_TRIGGER_NAMES: Record<string, string> = {
  [BUILT_IN_TRIGGER_IDS.INITIALIZATION]: '(Initialization)',
  [BUILT_IN_TRIGGER_IDS.ALL_PAGES]: '(All Pages)',
};

function triggerIdToName(triggers: TriggerLike[]): Record<string, string> {
  const map: Record<string, string> = { ...BUILT_IN_TRIGGER_NAMES };
  for (const t of triggers) {
    if (t.triggerId) map[t.triggerId] = t.name ?? `#${t.triggerId}`;
  }
  return map;
}

/** Stable stringify with sorted keys, so key order never causes a false diff. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : a > b ? 1 : 0,
        ),
      );
    }
    return v;
  });
}

function normalizeTag(tag: TagLike, idToName: Record<string, string>): string {
  const stripped = stripVolatile(tag) as Record<string, unknown>;
  const mapNames = (ids?: string[] | null): string[] =>
    (ids ?? []).map((id) => idToName[id] ?? `#${id}`).sort();
  if (tag.firingTriggerId)
    stripped.firingTriggerId = mapNames(tag.firingTriggerId);
  if (tag.blockingTriggerId)
    stripped.blockingTriggerId = mapNames(tag.blockingTriggerId);
  return stable(stripped);
}

function diffKeyed<T>(
  from: T[],
  to: T[],
  keyOf: (item: T) => string,
  normOf: (item: T) => string,
): TypeDiff {
  const fromMap = new Map(from.map((i) => [keyOf(i), i]));
  const toMap = new Map(to.map((i) => [keyOf(i), i]));
  const added: string[] = [];
  const removed: string[] = [];
  const changed: string[] = [];
  for (const key of toMap.keys()) if (!fromMap.has(key)) added.push(key);
  for (const key of fromMap.keys()) if (!toMap.has(key)) removed.push(key);
  for (const [key, toItem] of toMap) {
    const fromItem = fromMap.get(key);
    if (fromItem && normOf(fromItem) !== normOf(toItem)) changed.push(key);
  }
  const sort = (a: string[]): string[] => a.sort();
  return { added: sort(added), removed: sort(removed), changed: sort(changed) };
}

const nameOf = (e: NamedLike): string => e.name ?? '(unnamed)';
const norm = (e: unknown): string => stable(stripVolatile(e));

const isEmpty = (d: TypeDiff): boolean =>
  d.added.length === 0 && d.removed.length === 0 && d.changed.length === 0;

export function diffContainers(
  from: SnapshotLike,
  to: SnapshotLike,
): ContainerDiff {
  const fromNames = triggerIdToName(from.triggers);
  const toNames = triggerIdToName(to.triggers);

  // diffKeyed compares fromItem vs toItem, so each tag carries its own
  // snapshot's trigger-name map to normalize trigger references by name.
  const tags = diffKeyed(
    from.tags.map((t) => ({ t, names: fromNames })),
    to.tags.map((t) => ({ t, names: toNames })),
    (x) => nameOf(x.t),
    (x) => normalizeTag(x.t, x.names),
  );

  const triggers = diffKeyed(from.triggers, to.triggers, nameOf, norm);
  const variables = diffKeyed(from.variables, to.variables, nameOf, norm);
  const builtInVariables = diffKeyed(
    from.builtInVariables,
    to.builtInVariables,
    (b) => b.name ?? b.type ?? '(unknown)',
    norm,
  );

  return {
    tags,
    triggers,
    variables,
    builtInVariables,
    hasChanges: ![tags, triggers, variables, builtInVariables].every(isEmpty),
  };
}
