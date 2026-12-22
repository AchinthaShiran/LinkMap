import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { javaPlugin } from '../src/index.js';

describe('Javadoc', () => {
  it('keeps the Javadoc above an annotated method', async () => {
    const facts = await extractSource({
      source: [
        'class Orders {',
        '  /** Cancels an order that has not shipped. */',
        '  @Override',
        '  public void cancel(String id) {}',
        '}',
      ].join('\n'),
      path: 'src/main/java/Orders.java',
      plugins: [javaPlugin],
    });
    expect(facts.nodes.find((n) => n.name === 'cancel')?.props.doc).toBe(
      'Cancels an order that has not shipped.',
    );
  });
});
