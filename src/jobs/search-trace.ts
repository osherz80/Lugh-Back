import { randomUUID } from 'crypto';
import { HYDE_QUERY_LENGTH_LIMIT, JobSearchFilters } from './job-search';

export type HydeDecision = 'skipped-length' | 'skipped-title' | 'ran';
export type EmbedCacheStatus = 'hit' | 'miss';

export type SearchTrace = {
  event: 'job_search';
  searchId: string;
  query: string;
  resource: string;
  filters?: JobSearchFilters;
  statusCode?: 400;
  hyde?: HydeDecision;
  hydeTitle?: string;
  embeddedText?: 'query' | 'hyde';
  embedCache?: EmbedCacheStatus;
  filterCount: number | null;
  vectorCount?: number;
  keywordCount?: number;
  poolCount?: number;
  rerankFailed?: boolean;
  tier1Count?: number;
  tier2Count?: number;
  returnedIds?: string[];
  hydeMs?: number;
  embedMs?: number;
  vectorMs?: number;
  keywordMs?: number;
  rerankMs?: number;
  totalMs?: number;
};

export function hydeDecision(
  query: string,
  hasTitleHit: boolean,
): HydeDecision {
  if (query.trim().length >= HYDE_QUERY_LENGTH_LIMIT) return 'skipped-length';
  if (hasTitleHit) return 'skipped-title';
  return 'ran';
}

export function sentFilters(
  filters: JobSearchFilters,
): JobSearchFilters | undefined {
  const sent: JobSearchFilters = {};
  if (filters.location) sent.location = filters.location;
  if (filters.workModel) sent.workModel = filters.workModel;
  if (filters.experienceLevel) sent.experienceLevel = filters.experienceLevel;
  return Object.keys(sent).length ? sent : undefined;
}

export function searchTraceLine(trace: SearchTrace): string {
  return JSON.stringify(trace);
}

export function blankQueryTrace(
  query: string,
  resource: string | undefined,
  filters?: JobSearchFilters,
): SearchTrace {
  return {
    event: 'job_search',
    searchId: randomUUID(),
    query,
    resource: resource ?? '',
    filters: filters && Object.keys(filters).length ? filters : undefined,
    statusCode: 400,
    filterCount: null,
  };
}
