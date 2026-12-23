import { JobSearchFilters, titleMatchesQuery } from './job-search';
import { HydeDecision, hydeDecision } from './search-trace';

export type LabeledQuery = {
  id: string;
  query: string;
  resource: 'job';
  filters?: JobSearchFilters;
  relevantJobIds: string[];
  titleHitExpected: boolean;
};

export function recallAt10(
  relevantIds: readonly string[],
  returnedIds: readonly string[],
): number {
  const returned = new Set(returnedIds.slice(0, 10));
  const hits = relevantIds.filter((id) => returned.has(id)).length;
  return hits / relevantIds.length;
}

export function reciprocalRank(
  relevantIds: readonly string[],
  returnedIds: readonly string[],
): number {
  const relevant = new Set(relevantIds);
  const index = returnedIds.slice(0, 10).findIndex((id) => relevant.has(id));
  if (index < 0) return 0;
  return 1 / (index + 1);
}

export function titleTierBroken(
  query: string,
  returned: readonly { title: string }[],
  titleHitExpected: boolean,
): boolean {
  if (!titleHitExpected) return false;
  let seenOther = false;
  for (const job of returned) {
    const titleHit = titleMatchesQuery(job.title, query);
    if (!titleHit) seenOther = true;
    else if (seenOther) return true;
  }
  return false;
}

export function filterViolationCount(
  filters: JobSearchFilters | undefined,
  returned: readonly {
    location?: string | null;
    workModel?: string | null;
    experienceLevel?: string | null;
  }[],
): number {
  if (!filters) return 0;
  return returned.filter((job) => {
    if (filters.location && !sameText(job.location, filters.location))
      return true;
    if (filters.workModel && !sameText(job.workModel, filters.workModel))
      return true;
    if (
      filters.experienceLevel &&
      !sameText(job.experienceLevel, filters.experienceLevel)
    )
      return true;
    return false;
  }).length;
}

export function expectedHyde(
  query: string,
  titleHitExpected: boolean,
): HydeDecision {
  return hydeDecision(query, titleHitExpected);
}

export function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sameText(
  actual: string | null | undefined,
  expected: string,
): boolean {
  return (actual ?? '').toLowerCase() === expected.toLowerCase();
}
