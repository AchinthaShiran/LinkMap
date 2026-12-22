import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { walkProject } from '@linkmap/indexer';
import { z } from 'zod';
import { excerpt, withApproval } from './approvals.js';
import type { ToolContext } from './context.js';
import { applyEdit, findProject, MAX_READ_BYTES, prepareEdit, readProjectFile } from './files.js';

/** Tools that read, search and change repository files. */
export function registerFileTools(ctx: ToolContext): void {
  const { server, tool, pick, openLink, workspaceArg, editMode, editsAllowed } = ctx;

  tool(
    'read_file',
    {
      title: 'Read a file',
      description:
        'Reads a file from a repository in the workspace, with line numbers. Paths are relative to the repository root. Large files need a line range.',
      inputSchema: {
        workspace: workspaceArg,
        repository: z.string().min(1),
        path: z.string().min(1).max(1000),
        start_line: z.number().int().min(1).optional(),
        end_line: z.number().int().min(1).optional(),
      },
    },
    ({ workspace, repository, path, start_line, end_line }) => {
      const { repo } = pick(workspace);
      return readProjectFile(findProject(repo.listProjects(), repository), path, {
        ...(start_line ? { start: start_line } : {}),
        ...(end_line ? { end: end_line } : {}),
      });
    },
  );

  tool(
    'find_in_files',
    {
      title: 'Search file contents',
      description:
        'Finds lines containing some text in a repository (case-insensitive, plain text, not regex). Skips ignored and generated folders.',
      inputSchema: {
        workspace: workspaceArg,
        repository: z.string().min(1),
        text: z.string().min(2).max(200),
        limit: z.number().int().min(1).max(200).optional(),
      },
    },
    async ({ workspace, repository, text, limit }) => {
      const { repo } = pick(workspace);
      const project = findProject(repo.listProjects(), repository);
      const needle = text.toLowerCase();
      const max = limit ?? 50;
      const files = await walkProject(project.rootPath, (p) =>
        /\.(tsx?|jsx?|mjs|cjs|py|kt|java|json|ya?ml|md|gradle|kts|toml|sql|html|css)$/i.test(p),
      );
      const hits: string[] = [];
      for (const file of files) {
        if (hits.length >= max) break;
        const absolute = join(project.rootPath, file);
        try {
          if (statSync(absolute).size > MAX_READ_BYTES) continue;
          readProjectFile(project, file, { start: 1, end: 1 }); // applies the same guard as read_file
        } catch {
          continue;
        }
        const lines = readFileSync(absolute, 'utf8').split(/\r?\n/);
        lines.forEach((line, i) => {
          if (hits.length < max && line.toLowerCase().includes(needle))
            hits.push(`${file}:${i + 1}: ${line.trim().slice(0, 200)}`);
        });
      }
      return hits.length ? hits.join('\n') : `"${text}" is not in ${project.name}.`;
    },
  );

  tool(
    'edit_file',
    {
      title: 'Edit a file',
      description:
        editMode === 'propose'
          ? 'Proposes replacing old_text (exact, occurring once) with new_text in a repository file. The user sees the change and decides whether to apply it; do not assume it was applied.'
          : 'Replaces old_text (exact, occurring once) with new_text in a repository file. Only works when the user allowed edits for the workspace.',
      inputSchema: {
        workspace: workspaceArg,
        repository: z.string().min(1),
        path: z.string().min(1).max(1000),
        old_text: z.string().min(1),
        new_text: z.string(),
      },
      readOnly: false,
    },
    async ({ workspace, repository, path, old_text, new_text }) => {
      const { info, repo } = pick(workspace);
      editsAllowed(info.id);
      const edit = { repository, path, oldText: old_text, newText: new_text };
      const prepared = prepareEdit(repo.listProjects(), edit);
      if (editMode === 'propose') {
        return `Proposed a change to ${prepared.project.name}/${prepared.relative}. The user will review it and may apply it.`;
      }
      return withApproval(
        server,
        repo,
        {
          kind: 'edit_file',
          summary: `edit ${prepared.project.name}/${prepared.relative}`,
          detail: `Replace:\n${excerpt(old_text)}\n\nWith:\n${excerpt(new_text)}`,
          payload: edit,
          run: () => applyEdit(repo.listProjects(), edit),
        },
        openLink(info.id, 'view=approvals'),
      );
    },
  );

  tool(
    'create_file',
    {
      title: 'Create a file',
      description:
        editMode === 'propose'
          ? 'Proposes a new file in a repository. The user decides whether to create it.'
          : 'Creates a new file in a repository. Only works when the user allowed edits for the workspace.',
      inputSchema: {
        workspace: workspaceArg,
        repository: z.string().min(1),
        path: z.string().min(1).max(1000),
        content: z.string(),
      },
      readOnly: false,
    },
    async ({ workspace, repository, path, content }) => {
      const { info, repo } = pick(workspace);
      editsAllowed(info.id);
      const edit = { repository, path, newText: content };
      const prepared = prepareEdit(repo.listProjects(), edit);
      if (editMode === 'propose') {
        return `Proposed a new file ${prepared.project.name}/${prepared.relative}. The user will review it and may create it.`;
      }
      return withApproval(
        server,
        repo,
        {
          kind: 'create_file',
          summary: `create ${prepared.project.name}/${prepared.relative}`,
          detail: excerpt(content),
          payload: edit,
          run: () => applyEdit(repo.listProjects(), edit),
        },
        openLink(info.id, 'view=approvals'),
      );
    },
  );
}
