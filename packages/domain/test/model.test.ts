import { describe, expect, it } from 'vitest';
import { stableId, strongerConfidence, weakerConfidence } from '../src/index.js';

describe('confidence ordering', () => {
  it('prefers the stronger classification', () => {
    expect(strongerConfidence('inferred', 'detected')).toBe('detected');
    expect(strongerConfidence('confirmed', 'observed')).toBe('confirmed');
  });

  it('weakest link decides a path', () => {
    expect(weakerConfidence('confirmed', 'inferred')).toBe('inferred');
  });
});

describe('stableId', () => {
  it('is deterministic and separates parts', () => {
    expect(stableId('a', 'bc')).toBe(stableId('a', 'bc'));
    expect(stableId('a', 'bc')).not.toBe(stableId('ab', 'c'));
  });
});
