import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelEvent, ModelProvider, ModelTurn } from '@linkmap/assistant';
import { SqliteGraphRepository } from '@linkmap/graph-store';
import { Indexer } from '@linkmap/indexer';
import { linkWorkspace } from '@linkmap/linker';
import { DETECTORS, PLUGINS } from '@linkmap/workspaces';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  type LinkCheckEvent,
  runLinkCheck,
  type UncertainCall,
  uncertainCalls,
  validate,
} from '../src/index.js';

function write(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

async function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'linkmap-check-'));
  write(root, {
    'api/package.json': '{"dependencies":{"express":"^5.0.0"}}',
    'api/src/server.js': [
      "const express = require('express');",
      'const app = express();',
      "app.get('/api/v1/users/:id', (req, res) => res.json({}));",
      "app.get('/api/v2/users/:id', (req, res) => res.json({}));",
      "app.get('/api/reports/daily', (req, res) => res.json({}));",
      "app.get('/health', (req, res) => res.send('ok'));",
    ].join('\n'),
    'web/package.json': '{"dependencies":{"react":"^19.0.0"}}',
    'web/src/Users.jsx': [
      'export function User({ id }) {',
      '  const load = () => fetch(`/users/${id}`);',
      "  const report = () => fetch('/reports/today');",
      "  const ping = () => fetch('https://stats.example.com/hit');",
      "  const odd = () => fetch('/zzz/nothing');",
      '  return <button onClick={load}>Load</button>;',
      '}',
    ].join('\n'),
  });
  const repo = new SqliteGraphRepository(':memory:');
  repo.createWorkspace('check');
  const indexer = new Indexer({ repository: repo, plugins: PLUGINS, detectors: DETECTORS });
  await indexer.addProject(join(root, 'web'), 'web');
  await indexer.addProject(join(root, 'api'), 'api');
  await indexer.indexAll();
  linkWorkspace(repo);
  return repo;
}

/** Answers each batch with a function of the calls it was shown. */
function provider(
  answer: (text: string) => unknown,
  usage = { inputTokens: 900, outputTokens: 100 },
) {
  const turns: ModelTurn[] = [];
  const p: ModelProvider = {
    id: 'anthropic',
    label: 'Fake',
    model: 'fake-model',
    status: async () => ({ ready: true, summary: '', problems: [] }),
    async *stream(turn): AsyncIterable<ModelEvent> {
      turns.push(turn);
      const text =
        turn.messages[0]?.parts[0]?.type === 'text' ? turn.messages[0].parts[0].text : '';
      yield {
        type: 'end',
        stopReason: 'tool_use',
        usage,
        message: {
          role: 'assistant',
          parts: [{ type: 'tool_call', id: 't', name: 'record_matches', input: answer(text) }],
        },
      };
    },
  };
  return { p, turns };
}

const idsIn = (text: string, call: string) =>
  [
    ...(new RegExp(`<call id="${call}">([\\s\\S]*?)</call>`).exec(text)?.[1] ?? '').matchAll(
      /id (\w+):/g,
    ),
  ].map((m) => m[1]);

async function collect(gen: AsyncIterable<LinkCheckEvent>) {
  const out: LinkCheckEvent[] = [];
  for await (const e of gen) out.push(e);
  return out;
}

const limits = { maxCallsPerRun: 25, maxTokensPerRun: 50_000, monthlyTokens: 500_000 };

describe('link check', () => {
  let repo: Awaited<ReturnType<typeof workspace>>;
  beforeEach(async () => {
    repo = await workspace();
  });

  it('selects only uncertain internal calls, with code and candidates', () => {
    const calls = uncertainCalls(repo);
    expect(calls.map((c) => c.url).sort()).toEqual(['/reports/today', '/users/{}']);
    const users = calls.find((c) => c.url === '/users/{}');
    expect(users?.context).toContain('2:   const load = () => fetch(`/users/${id}`);');
    expect(users?.candidates.map((c) => c.path)).toEqual(
      expect.arrayContaining(['/api/v1/users/:id', '/api/v2/users/:id']),
    );
    expect(users?.candidates[0]?.routeLine).toMatch(/^app\.get\('/);
  });

  it('offers calls with no candidates only when asked, as unmatched', () => {
    expect(uncertainCalls(repo).some((c) => c.url === '/zzz/nothing')).toBe(false);
    const odd = uncertainCalls(repo, { includeUnmatched: true }).find(
      (c) => c.url === '/zzz/nothing',
    );
    expect(odd).toMatchObject({ kind: 'unmatched', candidates: [] });
    expect(
      uncertainCalls(repo, { includeUnmatched: true }).some((c) => c.url.includes('stats')),
    ).toBe(false);
  });

  it('offers one-match likely links only when asked', () => {
    const base = uncertainCalls(repo).map((c) => c.referenceId);
    const likely = uncertainCalls(repo, { includeLikely: true }).filter((c) => c.kind === 'likely');
    for (const c of likely) {
      expect(base).not.toContain(c.referenceId);
      expect(c.candidates.length).toBeGreaterThan(0);
    }
  });

  it('stores valid picks as AI links, drops invented ids, and does not ask again', async () => {
    const { p, turns } = provider((text) => ({
      matches: [
        { call: 'c1', choice: idsIn(text, 'c1')[0], confidence: 'high', reason: 'Same resource.' },
        { call: 'c2', choice: 'made-up-id', confidence: 'high', reason: 'x' },
      ],
    }));
    const events = await collect(runLinkCheck({ repo, provider: p, limits }));
    const done = events.at(-1);
    expect(done).toMatchObject({
      type: 'done',
      checked: 2,
      suggested: 1,
      none: 0,
      skipped: 1,
      tokens: 1000,
    });
    expect(turns[0]?.effort).toBe('low');

    const ai = [...repo.aiSuggestions().values()];
    expect(ai).toHaveLength(1);
    expect(ai[0]).toMatchObject({ producer: 'ai-check', model: 'fake-model', confidence: 'high' });
    const edges = repo.findNodes({}).flatMap((n) => repo.edgesOf(n.id, 'out', ['http_calls']));
    const aiEdge = edges.find((e) => repo.evidenceFor(e.id).some((ev) => ev.source === 'ai'));
    expect(aiEdge?.confidence).toBe('inferred');
    expect(repo.evidenceFor(aiEdge?.id ?? '')[0]?.rationale).toContain('Suggested by fake-model');

    // The answered call is not sent again; the call with an invalid answer is.
    const answeredRef = ai[0]?.referenceId;
    const left = uncertainCalls(repo);
    expect(left).toHaveLength(1);
    expect(left[0]?.referenceId).not.toBe(answeredRef);
    expect(repo.aiUsage(new Date().toISOString().slice(0, 7))).toMatchObject({
      inputTokens: 900,
      outputTokens: 100,
      calls: 1,
    });
  });

  it('records "none" without a link, and a human decision wins over AI', async () => {
    const { p } = provider(() => ({
      matches: [
        { call: 'c1', choice: 'none', confidence: 'medium', reason: 'Different resource.' },
        { call: 'c2', choice: 'none', confidence: 'low', reason: 'No report endpoint for today.' },
      ],
    }));
    const events = await collect(runLinkCheck({ repo, provider: p, limits }));
    expect(events.at(-1)).toMatchObject({ suggested: 0, none: 2 });
    expect(uncertainCalls(repo)).toEqual([]);
    expect(uncertainCalls(repo, { includeAnswered: true })).toHaveLength(2);

    const users = uncertainCalls(repo, { includeAnswered: true }).find(
      (c) => c.url === '/users/{}',
    );
    repo.saveDecision({
      referenceId: users?.referenceId ?? '',
      targetNodeId: null,
      decidedAt: 'now',
    });
    expect(uncertainCalls(repo, { includeAnswered: true }).map((c) => c.url)).toEqual([
      '/reports/today',
    ]);
  });

  it('stops before a batch that would pass the run budget or the monthly cap', async () => {
    const { p, turns } = provider(() => ({ matches: [] }));
    const small = await collect(
      runLinkCheck({ repo, provider: p, limits: { ...limits, maxTokensPerRun: 1_000 } }),
    );
    expect(small.find((e) => e.type === 'stopped')).toMatchObject({
      reason: 'run_budget',
      notChecked: 2,
    });
    expect(turns).toHaveLength(0);

    repo.addAiUsage({
      month: new Date().toISOString().slice(0, 7),
      inputTokens: 499_000,
      outputTokens: 0,
      calls: 1,
    });
    const capped = await collect(runLinkCheck({ repo, provider: p, limits }));
    expect(capped.find((e) => e.type === 'stopped')).toMatchObject({ reason: 'monthly_cap' });
    expect(turns).toHaveLength(0);

    const one = await collect(
      runLinkCheck({
        repo,
        provider: p,
        limits: { ...limits, maxCallsPerRun: 1, monthlyTokens: 10_000_000 },
      }),
    );
    expect(one[0]).toMatchObject({ type: 'plan', eligible: 2, willCheck: 1 });
  });

  it('validates answers', () => {
    const call: UncertainCall = {
      referenceId: 'r',
      kind: 'unresolved',
      url: '/x',
      where: '',
      context: '',
      inputHash: 'h',
      candidates: [{ id: 'e1', method: 'GET', path: '/x', where: '' }],
    };
    expect(
      validate(
        { matches: [{ call: 'c1', choice: 'e1', confidence: 'weird', reason: '  a\n b ' }] },
        [call],
      ),
    ).toEqual([{ call, choice: 'e1', confidence: 'low', reason: 'a b' }]);
    expect(validate({ matches: 'nope' }, [call])).toEqual([]);
    expect(validate({ matches: [{ call: 'c9', choice: 'e1' }] }, [call])).toEqual([]);
  });
});
