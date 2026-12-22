// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useTrail } from '../src/trail';

/** Real browser back: jsdom fires a trusted popstate after the history moves. */
const goBack = () =>
  new Promise<void>((done) => {
    window.addEventListener('popstate', () => setTimeout(done), { once: true });
    history.back();
  });

describe('back navigation', () => {
  it('remembers places, skips repeats, and restores on back', async () => {
    let here = 'map';
    const restored: string[] = [];
    const { result, rerender } = renderHook(() =>
      useTrail({ here, keyOf: (p) => p, restore: (p) => restored.push(p) }),
    );
    expect(result.current.previous).toBeUndefined();

    act(() => result.current.remember());
    here = 'orders';
    rerender();
    act(() => result.current.remember());
    act(() => result.current.remember()); // same place again: not added twice
    here = 'review';
    rerender();
    expect(result.current.previous).toBe('orders');

    await act(goBack);
    expect(restored).toEqual(['orders']);
    expect(result.current.previous).toBe('map');

    await act(goBack);
    expect(restored).toEqual(['orders', 'map']);
    expect(result.current.previous).toBeUndefined();
  });

  it('ignores the router\u2019s own page-change events', () => {
    const restored: string[] = [];
    const { result } = renderHook(() =>
      useTrail({ here: 'a', keyOf: (p) => p, restore: (p) => restored.push(p) }),
    );
    act(() => result.current.remember());
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(restored).toEqual([]);
    expect(result.current.previous).toBe('a');
  });
});
