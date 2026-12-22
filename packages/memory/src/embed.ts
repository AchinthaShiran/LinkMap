import { createHash } from 'node:crypto';
import type { Embedder } from './types.js';

/** Splits camelCase, snake_case, paths and punctuation into lower-case words. */
export function words(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1);
}

function bucket(feature: string, dimensions: number): { index: number; sign: number } {
  const h = createHash('md5').update(feature).digest();
  return { index: h.readUInt32LE(0) % dimensions, sign: (h[4] ?? 0) & 1 ? 1 : -1 };
}

/**
 * A local embedder: hashed words, word pairs and character trigrams. It needs no network or
 * model, and matches related spellings ("order", "orders", "OrderController") and shared
 * vocabulary. It does not know synonyms; a model-backed embedder does, and can replace it.
 */
export class HashEmbedder implements Embedder {
  readonly id: string;

  constructor(readonly dimensions = 512) {
    this.id = `hash-v1-${dimensions}`;
  }

  embed(texts: string[]): Float32Array[] {
    return texts.map((text) => this.one(text));
  }

  private one(text: string): Float32Array {
    const v = new Float32Array(this.dimensions);
    const add = (feature: string, weight: number) => {
      const { index, sign } = bucket(feature, this.dimensions);
      v[index] = (v[index] ?? 0) + sign * weight;
    };
    const ws = words(text);
    ws.forEach((w, i) => {
      add(`w:${w}`, 1);
      if (i > 0) add(`p:${ws[i - 1]} ${w}`, 0.5);
      const padded = ` ${w} `;
      for (let j = 0; j + 3 <= padded.length; j++) add(`t:${padded.slice(j, j + 3)}`, 0.35);
    });
    return normalize(v);
  }
}

export function normalize(v: Float32Array): Float32Array {
  let sum = 0;
  for (const x of v) sum += x * x;
  const n = Math.sqrt(sum);
  if (n > 0) for (let i = 0; i < v.length; i++) v[i] = (v[i] ?? 0) / n;
  return v;
}

/** Dot product; equals cosine similarity for normalized vectors. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}
