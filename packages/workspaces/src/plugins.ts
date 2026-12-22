import type { GraphRepository } from '@linkmap/domain';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { fastapiDetector, fastapiPlugin } from '@linkmap/plugin-fw-fastapi';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { androidDetector, retrofitPlugin } from '@linkmap/plugin-fw-retrofit';
import { kotlinPlugin } from '@linkmap/plugin-lang-kotlin';
import { pythonPlugin } from '@linkmap/plugin-lang-python';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';

/** The default plugin set. This is the composition root for extractors. */
export const PLUGINS = [
  typescriptPlugin,
  reactHttpPlugin,
  expressPlugin,
  pythonPlugin,
  fastapiPlugin,
  kotlinPlugin,
  retrofitPlugin,
];
export const DETECTORS = [reactDetector, expressDetector, fastapiDetector, androidDetector];

export function makeIndexer(repository: GraphRepository): Indexer {
  return new Indexer({ repository, plugins: PLUGINS, detectors: DETECTORS });
}
