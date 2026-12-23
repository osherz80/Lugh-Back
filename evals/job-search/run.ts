import { Logger } from '@nestjs/common';
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { inArray } from 'drizzle-orm';
import { db } from '../../src/db';
import { jobs } from '../../src/db/schema';
import { titleMatchesQuery } from '../../src/jobs/job-search';
import { JobsService } from '../../src/jobs/job.service';
import {
  RerankerService,
  formatJobForReranker,
} from '../../src/jobs/reranker.service';
import {
  LabeledQuery,
  average,
  expectedHyde,
  filterViolationCount,
  recallAt10,
  reciprocalRank,
  titleTierBroken,
} from '../../src/jobs/search-metrics';
import { SearchTrace } from '../../src/jobs/search-trace';

const queriesPath = resolve(__dirname, 'queries.json');
const dumpPath = resolve(__dirname, 'last-run.json');

async function main() {
  const queries = JSON.parse(
    readFileSync(queriesPath, 'utf8'),
  ) as LabeledQuery[];
  const wantedIds = [...new Set(queries.flatMap((row) => row.relevantJobIds))];
  const existing = wantedIds.length
    ? await db.select().from(jobs).where(inArray(jobs.id, wantedIds))
    : [];
  const existingById = new Map(existing.map((job) => [job.id, job]));
  const traces: SearchTrace[] = [];
  const originalLog = Logger.prototype.log;
  Logger.prototype.log = function (message: unknown, ...rest: unknown[]) {
    if (
      typeof message === 'string' &&
      message.includes('"event":"job_search"')
    ) {
      traces.push(JSON.parse(message) as SearchTrace);
    }
    return originalLog.call(this, message, ...rest);
  };

  const service = new JobsService(new RerankerService());
  const fixtureFailures: string[] = [];
  const recalls: number[] = [];
  const reciprocalRanks: number[] = [];
  let titleBreaks = 0;
  let filterViolations = 0;
  let hydeMismatches = 0;
  const dumpRows: {
    id: string;
    query: string;
    retrievedContexts: string[];
    referenceContexts: string[];
  }[] = [];

  try {
    for (const row of queries) {
      const missing = row.relevantJobIds.filter((id) => !existingById.has(id));
      if (row.relevantJobIds.length === 0 || missing.length > 0) {
        fixtureFailures.push(
          `${row.id}: relevantJobIds missing from jobs (${missing.length ? missing.join(', ') : 'none listed'})`,
        );
        continue;
      }

      const relevantJobs = row.relevantJobIds.map(
        (id) => existingById.get(id)!,
      );
      if (
        row.titleHitExpected &&
        !relevantJobs.some((job) => titleMatchesQuery(job.title, row.query))
      ) {
        fixtureFailures.push(
          `${row.id}: titleHitExpected but no relevant job title matches the query`,
        );
        continue;
      }

      const traceStart = traces.length;
      const returned = await service.searchJobs({
        resource: row.resource,
        query: row.query,
        ...row.filters,
      });
      const trace = traces[traces.length - 1];
      const tracedThisRow = traces.length > traceStart;
      const recall = recallAt10(
        row.relevantJobIds,
        returned.map((job) => job.id),
      );
      const rank = reciprocalRank(
        row.relevantJobIds,
        returned.map((job) => job.id),
      );
      recalls.push(recall);
      reciprocalRanks.push(rank);
      if (titleTierBroken(row.query, returned, row.titleHitExpected))
        titleBreaks += 1;
      filterViolations += filterViolationCount(row.filters, returned);
      if (
        !tracedThisRow ||
        trace?.hyde !== expectedHyde(row.query, row.titleHitExpected)
      )
        hydeMismatches += 1;

      dumpRows.push({
        id: row.id,
        query: row.query,
        retrievedContexts: returned.map((job) => formatJobForReranker(job)),
        referenceContexts: relevantJobs.map((job) => formatJobForReranker(job)),
      });
    }
  } finally {
    Logger.prototype.log = originalLog;
  }

  const recall = average(recalls);
  const mrr = average(reciprocalRanks);
  console.log(`rows ${queries.length}`);
  console.log(`scored ${recalls.length}`);
  console.log(`recall@10 ${recall === null ? 'n/a' : recall.toFixed(4)}`);
  console.log(`mrr ${mrr === null ? 'n/a' : mrr.toFixed(4)}`);
  console.log(`title tier breaks ${titleBreaks}`);
  console.log(`filter violations ${filterViolations}`);
  console.log(`hyde mismatches ${hydeMismatches}`);
  console.log(`fixture failures ${fixtureFailures.length}`);
  for (const failure of fixtureFailures) console.log(`fixture ${failure}`);

  if (dumpRows.length > 0) {
    writeFileSync(dumpPath, JSON.stringify({ rows: dumpRows }, null, 2));
    console.log(`dump ${dumpPath}`);
  }

  if (
    fixtureFailures.length > 0 ||
    filterViolations > 0 ||
    titleBreaks > 0 ||
    hydeMismatches > 0
  ) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
