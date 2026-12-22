import { describe, expect, it } from 'vitest';
import { sdkImports } from '../src/external.js';

describe('sdkImports', () => {
  it('finds service libraries in TypeScript, Python and Kotlin imports', () => {
    const ts = "import { VertexAI } from '@google-cloud/vertexai';\nimport React from 'react';";
    expect(sdkImports(ts)).toEqual([{ module: '@google-cloud/vertexai', line: 1 }]);
    const py = 'import os\nfrom google.cloud import aiplatform\nimport stripe';
    expect(sdkImports(py).map((i) => i.module)).toEqual(['google.cloud', 'stripe']);
    const kt = 'package x\n\nimport com.google.firebase.auth.FirebaseAuth';
    expect(sdkImports(kt)).toEqual([{ module: 'com.google.firebase.auth.FirebaseAuth', line: 3 }]);
  });

  it('ignores relative and unknown imports', () => {
    expect(sdkImports("import x from './openai';\nimport y from 'lodash';")).toEqual([]);
  });
});
