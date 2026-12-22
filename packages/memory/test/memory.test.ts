import { describe, expect, it } from 'vitest';
import {
  cosine,
  HashEmbedder,
  InvalidNote,
  NoteSearch,
  redactSecrets,
  SqliteNoteStore,
} from '../src/index.js';

const store = () => new SqliteNoteStore(':memory:', { kind: 'workspace', id: 'w1' });

describe('note store', () => {
  it('adds, updates, archives and lists notes', () => {
    const s = store();
    const a = s.add({
      kind: 'decision',
      title: 'Use cents',
      body: 'Money is stored as integer cents.',
      author: 'claude-code',
      tags: ['Money', 'money'],
    });
    expect(a.tags).toEqual(['money']);
    const b = s.add({
      kind: 'gotcha',
      title: 'Orders API is paged',
      body: 'GET /api/orders returns 50 at a time.',
      author: 'you',
      pinned: true,
    });
    expect(s.list().map((n) => n.id)).toEqual([b.id, a.id]);
    s.update(a.id, { archived: true });
    expect(s.list().map((n) => n.id)).toEqual([b.id]);
    expect(s.list({ includeArchived: true })).toHaveLength(2);
    expect(s.update(a.id, { archived: false }).archived).toBe(false);
  });

  it('rejects bad notes and strips secrets', () => {
    const s = store();
    expect(() => s.add({ kind: 'nope' as never, title: 'x', body: '', author: 'a' })).toThrow(
      InvalidNote,
    );
    expect(() => s.add({ kind: 'fact', title: '  ', body: '', author: 'a' })).toThrow(InvalidNote);
    const n = s.add({
      kind: 'fact',
      title: 'Staging access',
      body: 'api_key=abcd1234efgh and sk-ant-abcdefghijklmnopqrstuv',
      author: 'a',
    });
    expect(n.body).not.toContain('abcd1234efgh');
    expect(n.body).not.toContain('sk-ant-abcdefghijklmnopqrstuv');
  });

  it('finds identifiers by their parts', () => {
    const s = store();
    const n = s.add({
      kind: 'convention',
      title: 'OrderController validates input',
      body: 'Use zod.',
      author: 'a',
    });
    expect(s.keywordSearch('order controller', 5)[0]?.id).toBe(n.id);
    expect(s.keywordSearch('OrderController', 5)[0]?.id).toBe(n.id);
    expect(s.keywordSearch('"; DROP TABLE notes; --', 5)).toEqual([]);
  });
});

describe('redaction', () => {
  it('keeps ordinary text', () => {
    const text = 'The token refresh happens in auth.ts; passwords are hashed with scrypt.';
    expect(redactSecrets(text)).toBe(text);
    expect(redactSecrets('postgres://app:hunter22@db:5432/x')).toBe(
      'postgres://app:[secret removed]@db:5432/x',
    );
  });
});

describe('hash embedder', () => {
  it('puts related wording closer than unrelated wording', () => {
    const e = new HashEmbedder();
    const [q, near, far] = e.embed([
      'order totals',
      'How OrderTotal is computed for orders',
      'Login page colours',
    ]);
    expect(cosine(q!, near!)).toBeGreaterThan(cosine(q!, far!));
  });
});

describe('hybrid search', () => {
  it('combines words, meaning and linked code, and leaves out archived notes', async () => {
    const s = store();
    const cents = s.add({
      kind: 'decision',
      title: 'Prices are integer cents',
      body: 'Never use floats for money.',
      author: 'a',
    });
    const paging = s.add({
      kind: 'gotcha',
      title: 'Orders endpoint pages results',
      body: 'Follow the next cursor.',
      author: 'a',
      anchors: [{ nodeId: 'n-orders', label: 'GET /orders' }],
    });
    const old = s.add({ kind: 'fact', title: 'Prices used floats', body: 'Old.', author: 'a' });
    s.update(old.id, { archived: true });
    const search = new NoteSearch([s]);

    const byWords = await search.search({ query: 'prices' });
    expect(byWords[0]?.note.id).toBe(cents.id);
    expect(byWords.map((h) => h.note.id)).not.toContain(old.id);

    const byCode = await search.search({ query: '', near: new Map([['n-orders', 1]]) });
    expect(byCode.map((h) => h.note.id)).toEqual([paging.id]);
    expect(byCode[0]?.why).toContain('linked code');

    const both = await search.search({ query: 'money', near: new Map([['n-orders', 0]]) });
    expect(both.map((h) => h.note.id)).toEqual(expect.arrayContaining([cents.id, paging.id]));
  });

  it('searches several stores together', async () => {
    const a = store();
    const b = new SqliteNoteStore(':memory:', { kind: 'workspace', id: 'w2' });
    a.add({ kind: 'fact', title: 'Deploys go through staging', body: '', author: 'a' });
    b.add({ kind: 'fact', title: 'Staging resets nightly', body: '', author: 'a' });
    const hits = await new NoteSearch([a, b]).search({ query: 'staging' });
    expect(hits.map((h) => h.note.scope.id).sort()).toEqual(['w1', 'w2']);
  });
});
