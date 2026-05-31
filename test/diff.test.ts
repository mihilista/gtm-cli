import { describe, it, expect } from 'vitest';
import { diffContainers, type SnapshotLike } from '../src/gtm/diff.js';

const empty: SnapshotLike = {
  tags: [],
  triggers: [],
  variables: [],
  builtInVariables: [],
};

describe('diffContainers', () => {
  it('reports no changes for identical snapshots', () => {
    const snap: SnapshotLike = {
      ...empty,
      tags: [{ name: 'GA4', type: 'googtag', fingerprint: '1' }],
    };
    const other: SnapshotLike = {
      ...empty,
      // same tag, different volatile fingerprint -> still equal
      tags: [{ name: 'GA4', type: 'googtag', fingerprint: '999' }],
    };
    const d = diffContainers(snap, other);
    expect(d.hasChanges).toBe(false);
  });

  it('detects added and removed entities by name', () => {
    const from: SnapshotLike = { ...empty, variables: [{ name: 'A' }] };
    const to: SnapshotLike = { ...empty, variables: [{ name: 'B' }] };
    const d = diffContainers(from, to);
    expect(d.variables.added).toEqual(['B']);
    expect(d.variables.removed).toEqual(['A']);
    expect(d.hasChanges).toBe(true);
  });

  it('detects a changed entity (payload differs)', () => {
    const from: SnapshotLike = {
      ...empty,
      variables: [{ name: 'V', type: 'c', value: '1' }],
    };
    const to: SnapshotLike = {
      ...empty,
      variables: [{ name: 'V', type: 'c', value: '2' }],
    };
    const d = diffContainers(from, to);
    expect(d.variables.changed).toEqual(['V']);
  });

  it('compares tag trigger refs by name, ignoring reassigned ids', () => {
    const from: SnapshotLike = {
      ...empty,
      triggers: [{ triggerId: '10', name: 'All Pages' }],
      tags: [{ name: 'T', type: 'html', firingTriggerId: ['10'] }],
    };
    const to: SnapshotLike = {
      ...empty,
      // same trigger name, different server id; tag points at the new id
      triggers: [{ triggerId: '77', name: 'All Pages' }],
      tags: [{ name: 'T', type: 'html', firingTriggerId: ['77'] }],
    };
    const d = diffContainers(from, to);
    expect(d.tags.changed).toEqual([]);
    expect(d.hasChanges).toBe(false);
  });

  it('flags a tag whose firing trigger genuinely changed', () => {
    const from: SnapshotLike = {
      ...empty,
      triggers: [{ triggerId: '10', name: 'All Pages' }],
      tags: [{ name: 'T', type: 'html', firingTriggerId: ['10'] }],
    };
    const to: SnapshotLike = {
      ...empty,
      triggers: [{ triggerId: '11', name: 'Click - CTA' }],
      tags: [{ name: 'T', type: 'html', firingTriggerId: ['11'] }],
    };
    const d = diffContainers(from, to);
    expect(d.tags.changed).toEqual(['T']);
  });
});
