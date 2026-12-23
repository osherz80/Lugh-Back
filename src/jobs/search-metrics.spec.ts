import {
  filterViolationCount,
  recallAt10,
  reciprocalRank,
  titleTierBroken,
} from './search-metrics';
import { blankQueryTrace, hydeDecision, searchTraceLine } from './search-trace';

describe('search trace', () => {
  it('records a blank query as a 400 and leaves the retrieval timings off the line', () => {
    const line = searchTraceLine(
      blankQueryTrace('   ', 'job', { location: 'Tel Aviv' }),
    );
    const trace = JSON.parse(line);

    expect(trace.statusCode).toBe(400);
    expect(trace.query).toBe('   ');
    expect(trace.filterCount).toBeNull();
    expect(trace.filters).toEqual({ location: 'Tel Aviv' });
    expect(trace.embedMs).toBeUndefined();
    expect(trace.rerankMs).toBeUndefined();
    expect(trace.hyde).toBeUndefined();
  });

  it('names the HyDE gate from length and title presence', () => {
    expect(hydeDecision('nurse', false)).toBe('ran');
    expect(hydeDecision('React', true)).toBe('skipped-title');
    expect(
      hydeDecision(
        'full stack engineer that know how to scale production environments',
        false,
      ),
    ).toBe('skipped-length');
  });
});

describe('labeled search metrics', () => {
  it('averages recall as the share of relevant ids inside the returned 10', () => {
    expect(recallAt10(['a', 'b', 'c'], ['b', 'x', 'a'])).toBeCloseTo(2 / 3);
    expect(recallAt10(['a'], ['z', 'y'])).toBe(0);
  });

  it('uses the reciprocal rank of the first relevant id', () => {
    expect(reciprocalRank(['a', 'b'], ['z', 'b', 'a'])).toBeCloseTo(1 / 2);
    expect(reciprocalRank(['a'], ['z'])).toBe(0);
  });

  it('breaks the title tier when a title match sits below another result', () => {
    const returned = [
      { title: 'Accountant' },
      { title: 'Senior React Engineer' },
    ];
    expect(titleTierBroken('React', returned, true)).toBe(true);
    expect(
      titleTierBroken(
        'React',
        [{ title: 'Senior React Engineer' }, { title: 'Accountant' }],
        true,
      ),
    ).toBe(false);
    expect(titleTierBroken('nurse', returned, false)).toBe(false);
  });

  it('counts a returned job that disagrees with a sent filter', () => {
    const violations = filterViolationCount(
      { location: 'Tel Aviv', workModel: 'Hybrid' },
      [
        { location: 'Haifa', workModel: 'Hybrid', experienceLevel: 'Senior' },
        {
          location: 'tel aviv',
          workModel: 'hybrid',
          experienceLevel: 'Junior',
        },
      ],
    );

    expect(violations).toBe(1);
  });
});
