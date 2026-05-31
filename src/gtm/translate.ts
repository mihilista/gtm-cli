/**
 * Pure, side-effect-free helpers for translating a GTM export JSON into the
 * per-entity create-call payloads the Tag Manager API expects. Kept separate
 * from any network code so the tricky bits (field whitelisting, trigger-id
 * remapping) can be unit-tested in isolation.
 */

/** Built-in trigger ids that are NOT present in the export `trigger[]` array. */
export const BUILT_IN_TRIGGER_IDS = {
  INITIALIZATION: '2147479553',
  ALL_PAGES: '2147479573',
} as const;

/** Whitelisted fields for each entity type; drops server-managed ids etc. */
export const VARIABLE_FIELDS = [
  'name',
  'type',
  'parameter',
  'formatValue',
  'notes',
  'disablingTriggerId',
  'enablingTriggerId',
] as const;

export const TRIGGER_FIELDS = [
  'name',
  'type',
  'filter',
  'customEventFilter',
  'autoEventFilter',
  'waitForTags',
  'waitForTagsTimeout',
  'checkValidation',
  'notes',
] as const;

export const TAG_FIELDS = [
  'name',
  'type',
  'parameter',
  'tagFiringOption',
  'consentSettings',
  'monitoringMetadata',
  'priority',
  'notes',
] as const;

/** Keep only the listed keys that are actually present on `obj`. */
export function pick<T extends object>(
  obj: T,
  keys: readonly string[],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    const v = (obj as Record<string, unknown>)[k];
    if (v !== undefined) out[k] = v;
  }
  return out;
}

/**
 * Remap a tag's trigger-id references through the placeholder→real map built
 * while creating triggers. Ids not in the map (e.g. built-in trigger ids) pass
 * through unchanged.
 */
export function remapTriggerIds(
  ids: string[] | undefined,
  map: Record<string, string>,
): string[] {
  return (ids ?? []).map((id) => map[id] ?? id);
}
