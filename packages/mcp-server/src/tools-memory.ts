import type { GraphRepository } from '@linkmap/domain';
import { traverse } from '@linkmap/graph-engine';
import {
  anchorStates,
  memoryBrief,
  NOTE_KINDS,
  type Note,
  type NoteAnchor,
  NoteSearch,
  type NoteStore,
  type SearchHit,
  staleness,
} from '@linkmap/memory';
import { ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { ToolContext } from './context.js';
import { findNode, label } from './describe.js';
import { FileAccessError } from './files.js';

/** Keeps results small: agents get pointers and the gist, and ask for more by id. */
const RESULT_CHARS = 6000;
const BODY_CHARS = 700;

const kindArg = z.enum(NOTE_KINDS);
const aboutArg = z
  .array(z.string().min(1).max(300))
  .max(20)
  .optional()
  .describe(
    'Nodes it is about: ids from search/get_node, or names. Memory linked to code comes up again when that code does, and is flagged when the code changes.',
  );

/**
 * Memory: what agents and people learned about a workspace, kept for the next session and for
 * other agents. Offered only when the source provides a memory store.
 */
export function registerMemoryTools(ctx: ToolContext): void {
  const { source, tool, pick, workspaceArg, openLink, server } = ctx;
  const notesOf = source.notes;
  if (!notesOf) return;

  const open = (workspace?: string) => {
    const { info, repo } = pick(workspace);
    return { info, repo, notes: notesOf(info.id) };
  };
  const writable = (id: string) => {
    if (source.memoryWritable?.(id) === false) {
      throw new FileAccessError(
        "Memory is read-only for agents in this workspace. Tell the user what you would save; they can allow it on LinkMap's Memory page.",
      );
    }
  };
  const author = () => server.server.getClientVersion()?.name ?? 'agent';

  const brief = (workspace?: string) => {
    const { info, repo, notes } = open(workspace);
    const text = memoryBrief(notes, { repo });
    return text
      ? `# Memory for "${info.name}"\n${text}\n\nUse recall for more, context_for before changing code, and remember to save what you learn.`
      : `Nothing in memory for "${info.name}" yet. Save durable findings with remember as you work.`;
  };

  tool(
    'memory_brief',
    {
      title: 'Load memory',
      description:
        'Start here. The workspace memory in brief: pinned items, conventions, gotchas and decisions earlier sessions saved. Call once at the start of a task.',
      inputSchema: { workspace: workspaceArg },
    },
    ({ workspace }) => brief(workspace),
  );

  server.registerResource(
    'memory',
    new ResourceTemplate('linkmap://memory/{workspace}', {
      list: () => ({
        resources: source.list().map((w) => ({
          uri: `linkmap://memory/${encodeURIComponent(w.name)}`,
          name: `Memory: ${w.name}`,
          mimeType: 'text/markdown',
        })),
      }),
    }),
    {
      title: 'Workspace memory',
      description: 'What earlier sessions learned about this workspace, in brief.',
      mimeType: 'text/markdown',
    },
    (uri, { workspace }) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'text/markdown',
          text: brief(decodeURIComponent(String(workspace))),
        },
      ],
    }),
  );

  server.registerPrompt(
    'load_memory',
    {
      title: 'Load workspace memory',
      description: 'Puts the workspace memory into the conversation before you start.',
      argsSchema: {
        workspace: z.string().optional().describe('Workspace name or id. Empty when there is one.'),
      },
    },
    ({ workspace }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `${brief(workspace || undefined)}\n\nKeep this in mind for the task. Save anything durable you learn with remember.`,
          },
        },
      ],
    }),
  );

  tool(
    'remember',
    {
      title: 'Remember',
      description: `Saves something worth knowing next time to the workspace's memory, for later sessions and other agents. Save durable knowledge, not progress logs: decisions and their reasons, conventions, gotchas, how something works, summaries of investigations. One idea per item, a clear title, linked to the code it is about. Check recall first and update_memory instead of saving a duplicate. Never save secrets.`,
      readOnly: false,
      inputSchema: {
        workspace: workspaceArg,
        kind: kindArg.describe(NOTE_KINDS.join(' | ')),
        title: z.string().min(1).max(200),
        body: z.string().max(8000).describe('The details, in plain prose or markdown.'),
        tags: z.array(z.string().max(40)).max(12).optional(),
        about: aboutArg,
      },
    },
    ({ workspace, kind, title, body, tags, about }) => {
      const { info, repo, notes } = open(workspace);
      writable(info.id);
      const note = notes.add({
        kind,
        title,
        body,
        tags: tags ?? [],
        anchors: anchorsFor(repo, about),
        author: author(),
      });
      return `Remembered ${note.id}: "${note.title}"${note.anchors.length ? `, linked to ${note.anchors.map((a) => a.label).join(', ')}` : ''}.\n${openLink(info.id, `view=memory&note=${note.id}`)}`;
    },
  );

  tool(
    'recall',
    {
      title: 'Search memory',
      description:
        'Searches the workspace memory left by earlier sessions, other agents and the user: decisions, conventions, gotchas, summaries. Matches exact names, similar wording and items linked to the given code. Use it when starting on something and before changing unfamiliar code.',
      inputSchema: {
        workspace: workspaceArg,
        query: z.string().max(500).describe('What you are looking for. May be empty with about.'),
        about: aboutArg,
        kind: kindArg.optional(),
        limit: z.number().int().min(1).max(25).optional(),
      },
    },
    async ({ workspace, query, about, kind, limit }) => {
      const { info, repo, notes } = open(workspace);
      const near = nearby(repo, about);
      const hits = await new NoteSearch([notes]).search({
        query,
        limit: limit ?? 8,
        ...(kind ? { kind } : {}),
        ...(near.size ? { near } : {}),
      });
      if (hits.length === 0) {
        return `Nothing in memory matches${query ? ` "${query}"` : ''} in "${info.name}". Save what you learn with remember.`;
      }
      return `${render(hits, repo)}\n\n${openLink(info.id, 'view=memory')}`;
    },
  );

  tool(
    'context_for',
    {
      title: 'Context before a change',
      description:
        'Before changing something: what memory says about it and the code around it, plus what depends on it. Pass a node id or name (an endpoint, function, component, file).',
      inputSchema: {
        workspace: workspaceArg,
        node: z.string().min(1).max(300),
      },
    },
    async ({ workspace, node }) => {
      const { info, repo, notes } = open(workspace);
      const n = findNode(repo, node);
      const near = nearby(repo, [n.id]);
      const dependents = traverse(repo, n.id, 'in', { maxDepth: 3 });
      const hits = await new NoteSearch([notes]).search({ query: n.name, near, limit: 10 });
      return [
        `# ${label(n)}`,
        n.location ? `Defined in ${n.location.path}:${n.location.startLine}` : '',
        `${dependents.length} things depend on it${
          dependents.length
            ? `: ${dependents
                .slice(0, 8)
                .map((r) => label(r.node))
                .join(', ')}${dependents.length > 8 ? ', …' : ''}`
            : ''
        }. Use impact for the full list.`,
        '',
        hits.length ? `## Memory\n${render(hits, repo)}` : 'Nothing in memory about this yet.',
        '',
        openLink(info.id, `focus=${encodeURIComponent(n.id)}`),
      ]
        .filter((l, i, all) => l || all[i - 1])
        .join('\n');
    },
  );

  tool(
    'update_memory',
    {
      title: 'Update memory',
      description:
        'Corrects or extends a memory item (id from recall or memory_brief), e.g. when it is out of date. Only the fields given change.',
      readOnly: false,
      inputSchema: {
        workspace: workspaceArg,
        id: z.string().min(1).max(64),
        kind: kindArg.optional(),
        title: z.string().min(1).max(200).optional(),
        body: z.string().max(8000).optional(),
        tags: z.array(z.string().max(40)).max(12).optional(),
        about: aboutArg,
      },
    },
    ({ workspace, id, about, ...patch }) => {
      const { info, repo, notes } = open(workspace);
      writable(info.id);
      existing(notes, id);
      const note = notes.update(id, {
        ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
        ...(about ? { anchors: anchorsFor(repo, about) } : {}),
      });
      return `Updated note ${note.id}: "${note.title}".`;
    },
  );

  tool(
    'forget',
    {
      title: 'Forget',
      description:
        'Hides a memory item that is wrong or no longer useful. The user can restore it in LinkMap.',
      readOnly: false,
      inputSchema: { workspace: workspaceArg, id: z.string().min(1).max(64) },
    },
    ({ workspace, id }) => {
      const { info, notes } = open(workspace);
      writable(info.id);
      const note = existing(notes, id);
      notes.update(id, { archived: true });
      return `Forgot "${note.title}". It can be restored from LinkMap's Memory page.`;
    },
  );
}

function existing(notes: NoteStore, id: string): Note {
  const note = notes.get(id);
  if (!note || note.archived)
    throw new FileAccessError(`Nothing in memory with id ${id}. Use recall to find it.`);
  return note;
}

function anchorsFor(repo: GraphRepository, about: string[] | undefined): NoteAnchor[] {
  return (about ?? []).map((key) => {
    const node = findNode(repo, key);
    return { nodeId: node.id, label: label(node) };
  });
}

/** The given nodes and their neighbours two steps out, with distance. */
function nearby(repo: GraphRepository, about: string[] | undefined): Map<string, number> {
  const near = new Map<string, number>();
  for (const key of about ?? []) {
    const node = findNode(repo, key);
    near.set(node.id, 0);
    for (const direction of ['in', 'out'] as const) {
      for (const r of traverse(repo, node.id, direction, { maxDepth: 2 })) {
        near.set(r.node.id, Math.min(near.get(r.node.id) ?? r.depth, r.depth));
      }
    }
  }
  return near;
}

function render(hits: SearchHit[], repo: GraphRepository): string {
  const out: string[] = [];
  let used = 0;
  for (const [i, { note, why }] of hits.entries()) {
    const body = note.body.length > BODY_CHARS ? `${note.body.slice(0, BODY_CHARS)}…` : note.body;
    const stale = staleness(anchorStates(note, repo));
    const block = [
      `${i + 1}. [${note.kind}] ${note.title}  (id ${note.id}; ${note.author}, ${note.updatedAt.slice(0, 10)}; matched: ${why.join(', ')})`,
      body ? indent(body) : '',
      note.anchors.length
        ? `   About: ${note.anchors.map((a) => a.label ?? a.nodeId).join(', ')}`
        : '',
      stale ? `   ${stale}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    if (used + block.length > RESULT_CHARS && out.length) {
      out.push(`…${hits.length - i} more; narrow the query to see them.`);
      break;
    }
    out.push(block);
    used += block.length;
  }
  return `${out.join('\n\n')}\n\nMemory is what earlier sessions recorded; check it against the code before relying on it.`;
}

function indent(text: string): string {
  return text
    .split('\n')
    .map((l) => `   ${l}`)
    .join('\n');
}
