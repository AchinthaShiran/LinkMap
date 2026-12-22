import type { GraphRepository } from '@linkmap/domain';
import { Indexer } from '@linkmap/indexer';
import { expressDetector, expressPlugin } from '@linkmap/plugin-fw-express';
import { fastapiDetector, fastapiPlugin } from '@linkmap/plugin-fw-fastapi';
import { jvmHttpPlugin } from '@linkmap/plugin-fw-jvm-http';
import { reactDetector, reactHttpPlugin } from '@linkmap/plugin-fw-react';
import { androidDetector, retrofitPlugin } from '@linkmap/plugin-fw-retrofit';
import { javaPlugin } from '@linkmap/plugin-lang-java';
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
  javaPlugin,
  retrofitPlugin,
  jvmHttpPlugin,
];
export const DETECTORS = [reactDetector, expressDetector, fastapiDetector, androidDetector];

export function makeIndexer(
  repository: GraphRepository,
  options: { docComments?: () => boolean } = {},
): Indexer {
  return new Indexer({ repository, plugins: PLUGINS, detectors: DETECTORS, ...options });
}
