import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { contentHash, type GraphRepository, type Project, stableId } from '@linkmap/domain';
import {
  type ExtractorPlugin,
  extractFile,
  languageFor,
  type ProjectDetector,
  type ProjectInfo,
  SDK_VERSION,
} from '@linkmap/plugin-sdk';
import { detectProjectTypes, walkProject } from './discover.js';

/** Files larger than this are skipped: usually generated or bundled code. */
const MAX_FILE_BYTES = 1_000_000;

export interface IndexerOptions {
  repository: GraphRepository;
  plugins: readonly ExtractorPlugin[];
  detectors: readonly ProjectDetector[];
  onProgress?: (event: IndexProgress) => void;
  /**
   * Whether to keep doc comments and docstrings as node metadata. Read at each scan, so a
   * setting change applies to the next one. Default: yes.
   */
  docComments?: () => boolean;
}

export type IndexProgress =
  | { type: 'project'; project: Project; files: number }
  | { type: 'file'; projectId: string; path: string; status: 'indexed' | 'unchanged' | 'skipped' }
  | { type: 'error'; projectId: string; path: string; message: string };

export interface IndexSummary {
  indexed: number;
  unchanged: number;
  removed: number;
  errors: { projectId: string; path: string; message: string }[];
  /** Files indexed this run that had syntax errors; their facts may be incomplete. */
  syntaxErrors: { projectId: string; path: string }[];
}

export class Indexer {
  /** Changes whenever a plugin is added, removed or bumped, forcing re-extraction. */
  private readonly pluginFingerprint: string;

  constructor(private readonly options: IndexerOptions) {
    this.pluginFingerprint = [
      `sdk@${SDK_VERSION}`,
      ...options.plugins.map((p) => `${p.name}@${p.version}`).sort(),
    ].join(',');
  }

  /** Stored per file: content plus the plugin set that produced its facts. */
  private fileFingerprint(content: string, docs: boolean): string {
    // Turning doc comments on or off changes the facts, so it re-extracts every file.
    return contentHash(`${this.pluginFingerprint}${docs ? '' : ',docs-off'}\u0000${content}`);
  }

  /** Registers a folder as a project. Re-adding the same folder updates it. */
  async addProject(rootPath: string, name?: string): Promise<Project> {
    const root = await realpath(resolve(rootPath));
    if (!(await stat(root)).isDirectory()) throw new Error(`Not a directory: ${rootPath}`);
    const workspace = this.options.repository.getWorkspace();
    if (!workspace) throw new Error('No workspace. Create one first.');

    const project: Project = {
      id: stableId('project', root.toLowerCase()),
      workspaceId: workspace.id,
      name: name ?? basename(root),
      rootPath: root,
      types: await detectProjectTypes(root, this.options.detectors),
    };
    this.options.repository.upsertProject(project);
    return project;
  }

  /** Indexes every project. Unchanged files are skipped by content hash. */
  async indexAll(): Promise<IndexSummary> {
    const summary: IndexSummary = {
      indexed: 0,
      unchanged: 0,
      removed: 0,
      errors: [],
      syntaxErrors: [],
    };
    for (const project of this.options.repository.listProjects()) {
      await this.indexProject(project, summary);
    }
    return summary;
  }

  async indexProject(
    stored: Project,
    summary: IndexSummary = { indexed: 0, unchanged: 0, removed: 0, errors: [], syntaxErrors: [] },
  ): Promise<IndexSummary> {
    const { repository, plugins, detectors, onProgress } = this.options;
    const docs = this.options.docComments?.() ?? true;

    // Types can change when dependencies change.
    const project = { ...stored, types: await detectProjectTypes(stored.rootPath, detectors) };
    repository.upsertProject(project);
    const info: ProjectInfo = project;

    const files = await walkProject(project.rootPath, (p) => languageFor(p) !== undefined);
    onProgress?.({ type: 'project', project, files: files.length });

    const previous = repository.fileHashes(project.id);
    for (const path of files) {
      const previousHash = previous.get(path);
      previous.delete(path);
      try {
        const full = join(project.rootPath, path);
        if ((await stat(full)).size > MAX_FILE_BYTES) {
          onProgress?.({ type: 'file', projectId: project.id, path, status: 'skipped' });
          continue;
        }
        const content = await readFile(full, 'utf8');
        const fingerprint = this.fileFingerprint(content, docs);
        if (previousHash === fingerprint) {
          summary.unchanged++;
          onProgress?.({ type: 'file', projectId: project.id, path, status: 'unchanged' });
          continue;
        }
        const facts = await extractFile(info, path, content, plugins, { docs });
        if (facts) {
          repository.replaceFileFacts({ ...facts, contentHash: fingerprint });
          summary.indexed++;
          if (facts.nodes.some((n) => n.kind === 'file' && n.props.syntaxErrors)) {
            summary.syntaxErrors.push({ projectId: project.id, path });
          }
          onProgress?.({ type: 'file', projectId: project.id, path, status: 'indexed' });
        }
      } catch (error) {
        // One bad file never stops the scan.
        const message = error instanceof Error ? error.message : String(error);
        summary.errors.push({ projectId: project.id, path, message });
        onProgress?.({ type: 'error', projectId: project.id, path, message });
      }
    }

    // Whatever is left in `previous` was deleted from disk.
    for (const path of previous.keys()) {
      repository.removeFile(project.id, path);
      summary.removed++;
    }
    return summary;
  }
}
