import { EmbeddingCache, embedWithCache } from './embedding-cache';

describe('EmbeddingCache', () => {
  it('reuses a trimmed string and keeps different task types apart', async () => {
    const cache = new EmbeddingCache();
    let calls = 0;
    const remote = async () => {
      calls += 1;
      return { values: [calls] };
    };

    const first = await embedWithCache(
      cache,
      ' React ',
      'RETRIEVAL_QUERY',
      'gemini-embedding-001',
      remote,
    );
    const second = await embedWithCache(
      cache,
      'React',
      'RETRIEVAL_QUERY',
      'gemini-embedding-001',
      remote,
    );
    const document = await embedWithCache(
      cache,
      'React',
      'RETRIEVAL_DOCUMENT',
      'gemini-embedding-001',
      remote,
    );
    const otherCase = await embedWithCache(
      cache,
      'react',
      'RETRIEVAL_QUERY',
      'gemini-embedding-001',
      remote,
    );

    expect(first.cache).toBe('miss');
    expect(second).toEqual({
      values: [1],
      cache: 'hit',
      model: 'gemini-embedding-001',
    });
    expect(document.cache).toBe('miss');
    expect(otherCase.cache).toBe('miss');
    expect(calls).toBe(3);
  });

  it('does not reuse a Gemini vector for the local model key', async () => {
    const cache = new EmbeddingCache();
    const remote = async (trimmed: string) => ({ values: [trimmed.length] });

    await embedWithCache(
      cache,
      'React',
      'RETRIEVAL_QUERY',
      'gemini-embedding-001',
      remote,
    );
    const local = await embedWithCache(
      cache,
      'React',
      'local',
      'local-embedding',
      remote,
    );

    expect(local.cache).toBe('miss');
  });

  it('drops the least recently used entry past the limit', () => {
    const cache = new EmbeddingCache(2);
    cache.set(cache.key('m', 't', 'a'), [1]);
    cache.set(cache.key('m', 't', 'b'), [2]);
    cache.get(cache.key('m', 't', 'a'));
    cache.set(cache.key('m', 't', 'c'), [3]);

    expect(cache.get(cache.key('m', 't', 'b'))).toBeUndefined();
    expect(cache.get(cache.key('m', 't', 'a'))).toEqual([1]);
    expect(cache.get(cache.key('m', 't', 'c'))).toEqual([3]);
  });

  it('stores the model name returned by the local server', async () => {
    const cache = new EmbeddingCache();
    const first = await embedWithCache(
      cache,
      'React',
      'local',
      'local-embedding',
      async () => ({
        values: [4],
        model: 'bge-m3',
      }),
    );
    const second = await embedWithCache(
      cache,
      'React',
      'local',
      'bge-m3',
      async () => ({ values: [9] }),
    );

    expect(first).toEqual({ values: [4], cache: 'miss', model: 'bge-m3' });
    expect(second.cache).toBe('hit');
    expect(second.values).toEqual([4]);
  });
});
