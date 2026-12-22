import type { GraphRepository } from '@linkmap/domain';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { typescriptPlugin } from '@linkmap/plugin-lang-typescript';

/** The default plugin set. This is the composition root for extractors. */
export const PLUGINS = [typescriptPlugin, reactHttpPlugin, expressPlugin];
export const DETECTORS = [reactDetector, expressDetector];

export function makeIndexer(repository: GraphRepository): Indexer {
  return new Indexer({ repository, plugins: PLUGINS, detectors: DETECTORS });
}
