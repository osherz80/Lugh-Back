export const EMBEDDING_CACHE_LIMIT = 500;

export class EmbeddingCache {
  private readonly entries = new Map<string, number[]>();

  constructor(private readonly limit = EMBEDDING_CACHE_LIMIT) {}

  key(model: string, taskType: string, text: string): string {
    return `${model}\0${taskType}\0${text.trim()}`;
  }

  get(key: string): number[] | undefined {
    const value = this.entries.get(key);
    if (!value) return undefined;
    this.entries.delete(key);
    this.entries.set(key, value);
    return value.slice();
  }

  set(key: string, value: number[]): void {
    if (this.entries.has(key)) this.entries.delete(key);
    this.entries.set(key, value.slice());
    while (this.entries.size > this.limit) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

export async function embedWithCache(
  cache: EmbeddingCache,
  text: string,
  taskType: string,
  model: string,
  remote: (trimmed: string) => Promise<{ values: number[]; model?: string }>,
): Promise<{ values: number[]; cache: 'hit' | 'miss'; model: string }> {
  const trimmed = text.trim();
  const key = cache.key(model, taskType, trimmed);
  const hit = cache.get(key);
  if (hit) return { values: hit, cache: 'hit', model };

  const fetched = await remote(trimmed);
  const storeModel = fetched.model ?? model;
  cache.set(cache.key(storeModel, taskType, trimmed), fetched.values);
  return { values: fetched.values.slice(), cache: 'miss', model: storeModel };
}
