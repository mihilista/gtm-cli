import { describe, it, expect } from 'vitest';
import {
  pick,
  remapTriggerIds,
  BUILT_IN_TRIGGER_IDS,
} from '../src/gtm/translate.js';

describe('pick', () => {
  it('keeps only present whitelisted keys', () => {
    const tag = { name: 'GA4', type: 'gaawe', accountId: '123', extra: null };
    expect(pick(tag, ['name', 'type', 'parameter'])).toEqual({
      name: 'GA4',
      type: 'gaawe',
    });
  });

  it('keeps falsy-but-defined values (0, "", false, null)', () => {
    const obj = { a: 0, b: '', c: false, d: null, e: undefined };
    expect(pick(obj, ['a', 'b', 'c', 'd', 'e'])).toEqual({
      a: 0,
      b: '',
      c: false,
      d: null,
    });
  });

  it('returns an empty object when nothing matches', () => {
    expect(pick({ x: 1 }, ['y', 'z'])).toEqual({});
  });
});

describe('remapTriggerIds', () => {
  const map = { '101': '500', '102': '501' };

  it('remaps placeholder ids to server-assigned ids', () => {
    expect(remapTriggerIds(['101', '102'], map)).toEqual(['500', '501']);
  });

  it('passes through built-in trigger ids unchanged', () => {
    const ids = [BUILT_IN_TRIGGER_IDS.ALL_PAGES, '101'];
    expect(remapTriggerIds(ids, map)).toEqual([
      BUILT_IN_TRIGGER_IDS.ALL_PAGES,
      '500',
    ]);
  });

  it('passes through unknown ids unchanged', () => {
    expect(remapTriggerIds(['999'], map)).toEqual(['999']);
  });

  it('returns an empty array for undefined input', () => {
    expect(remapTriggerIds(undefined, map)).toEqual([]);
  });
});
