import { describe, expect, it } from 'vitest';
import { reviewRequest } from '../src/review-request';

const mix = { likely: 0, unmatched: 0, outside: 0, hosts: [] as string[] };

describe('the copied review request', () => {
  it('asks to check likely links and find endpoints for unmatched calls', () => {
    const text = reviewRequest('AA', { ...mix, likely: 19, unmatched: 1 });
    expect(text).toContain('workspace "AA"');
    expect(text).toContain('check the 19 likely links');
    expect(text).toContain('find the endpoint for the 1 call with no match');
    expect(text).toContain('suggest_link');
    expect(text).not.toMatch(/Claude Code/);
  });

  it('for outside services only, asks whether any reach the user\u2019s repositories', () => {
    const text = reviewRequest('AA', { ...mix, outside: 5, hosts: ['www.googleapis.com'] });
    expect(text).toContain('5 calls to outside services (www.googleapis.com)');
    expect(text).not.toContain('suggest_link');
    expect(text).toContain('Do not change any files.');
  });
});
