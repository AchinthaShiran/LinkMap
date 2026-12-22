import { describe, expect, it } from 'vitest';
import { extractSource, REDACTED, redactSecrets } from '../src/index.js';

describe('redactSecrets', () => {
  it.each([
    ["const stripe = 'sk_live_abcdefghijklmnop1234';", "const stripe = '«redacted»';"],
    ['headers: { apiKey: "abc123def456" }', 'headers: { apiKey: "«redacted»" }'],
    ["const password = 'hunter22';", "const password = '«redacted»';"],
    [
      "fetch('https://admin:s3cret@internal.example.com/x')",
      "fetch('https://«redacted»@internal.example.com/x')",
    ],
    [
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      `Authorization: Bearer ${REDACTED}`,
    ],
    ['key AKIAIOSFODNN7EXAMPLE here', `key ${REDACTED} here`],
  ])('%s', (input, expected) => {
    expect(redactSecrets(input)).toBe(expected);
  });

  it('leaves ordinary code alone', () => {
    const code = "fetch(`/api/orders/${id}`, { method: 'POST', body: JSON.stringify(token) })";
    expect(redactSecrets(code)).toBe(code);
  });

  it('applies to snippets stored in facts', async () => {
    const facts = await extractSource({
      plugins: [
        {
          name: 't',
          version: '1',
          phase: 'reference',
          languages: ['tsx'],
          appliesTo: () => true,
          extract(ctx) {
            const call = ctx.file.tree.rootNode.descendantsOfType('call_expression')[0]!;
            ctx.facts.httpCall(call, 't', { url: '/x' });
          },
        },
      ],
      source: "fetch('/x', { headers: { 'x-api-key': 'sk_test_1234567890abcdef' } });",
    });
    expect(facts.references[0]?.snippet).not.toContain('sk_test');
  });
});
