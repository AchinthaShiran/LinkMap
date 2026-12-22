import { extractSource } from '@linkmap/plugin-sdk';
import { describe, expect, it } from 'vitest';
import { kotlinPlugin } from '../src/index.js';

describe('KDoc', () => {
  it('keeps the KDoc above a function, without comment markers', async () => {
    const facts = await extractSource({
      source: [
        'package app',
        '',
        '/**',
        ' * Loads the signed-in user.',
        ' * @param id the user id',
        ' */',
        'fun loadUser(id: String) {}',
      ].join('\n'),
      path: 'app/src/main/java/app/Users.kt',
      plugins: [kotlinPlugin],
    });
    expect(facts.nodes.find((n) => n.name === 'loadUser')?.props.doc).toBe(
      'Loads the signed-in user.\n@param id the user id',
    );
  });
});
