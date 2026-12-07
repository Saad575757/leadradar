import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import type { Source } from '@/db/schema';
import { env } from '@/env';
import { urlHash } from '@/lib/hash';
import { logError } from '@/lib/log';
import { getSettings } from '@/lib/settings';
import { truncate } from '@/lib/text';
import { prefilter } from './prefilter';
import { ADAPTERS } from './sources';

export type FetchStats = { sources: number; fetched: number; fresh: number; inserted: number; queued: number; errors: number };

async function fetchOne(source: Source, since: Date, stats: FetchStats) {
  const adapter = ADAPTERS[source.kind];
  try {
    const items = (await adapter.fetch(source, { since, userAgent: env().REDDIT_USER_AGENT })).slice(0, 150);
    stats.fetched += items.length;
    const fresh = items.filter((i) => !i.postedAt || i.postedAt >= since);
    stats.fresh += fresh.length;
    if (fresh.length) {
      const rows = fresh.map((i) => {
        const pf = prefilter(i.title, i.body);
        return {
          urlHash: urlHash(i.url), url: i.url, title: truncate(i.title, 300),
          // filtered rows keep only a stub body: they exist for dedupe, not for reading
          body: truncate(i.body, pf.pass ? 6000 : 300),
          author: i.author, sourceId: source.id, sourceKind: source.kind, sourceName: source.name, postedAt: i.postedAt,
          prefilterScore: pf.score, matched: [...pf.intent, ...pf.services],
          aiState: pf.pass ? ('pending' as const) : ('filtered' as const),
        };
      });
      const inserted = await db().insert(schema.leads).values(rows).onConflictDoNothing({ target: schema.leads.urlHash })
        .returning({ id: schema.leads.id, aiState: schema.leads.aiState });
      stats.inserted += inserted.length;
      stats.queued += inserted.filter((r) => r.aiState === 'pending').length;
      await db().update(schema.sources).set({ itemsTotal: sql`${schema.sources.itemsTotal} + ${inserted.length}` }).where(eq(schema.sources.id, source.id));
    }
    await db().update(schema.sources).set({ lastRunAt: new Date(), lastOkAt: new Date(), lastError: null }).where(eq(schema.sources.id, source.id));
  } catch (e) {
    stats.errors++;
    await db().update(schema.sources).set({ lastRunAt: new Date(), lastError: String((e as Error).message).slice(0, 500) }).where(eq(schema.sources.id, source.id));
    await logError('fetch:' + source.name, e);
  }
}

/** Fetch every enabled source (4 at a time), dedupe by URL hash, pre-filter, store. Idempotent. */
export async function fetchSources(onlyId?: number): Promise<FetchStats> {
  const s = await getSettings();
  const since = new Date(Date.now() - s.maxAgeHours * 3600_000);
  const list = await db().select().from(schema.sources)
    .where(onlyId ? and(eq(schema.sources.id, onlyId)) : eq(schema.sources.enabled, true));
  const stats: FetchStats = { sources: list.length, fetched: 0, fresh: 0, inserted: 0, queued: 0, errors: 0 };
  // Reddit is the strictest about bursts: run reddit sources one by one, the rest in parallel.
  const reddit = list.filter((x) => x.kind === 'reddit');
  const others = list.filter((x) => x.kind !== 'reddit');
  const redditRun = (async () => {
    for (const [i, src] of reddit.entries()) {
      const failedBefore = stats.errors;
      await fetchOne(src, since, stats);
      const [fresh] = await db().select({ lastError: schema.sources.lastError }).from(schema.sources).where(eq(schema.sources.id, src.id));
      if (stats.errors > failedBefore && /\b(429|403)\b/.test(fresh?.lastError ?? '')) {
        // Reddit said stop: don't hit it again this run.
        const rest = reddit.slice(i + 1);
        for (const r of rest) await db().update(schema.sources).set({ lastRunAt: new Date(), lastError: 'Skipped: Reddit rate-limited this run' }).where(eq(schema.sources.id, r.id));
        stats.errors += rest.length;
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  })();
  const pool = [...others];
  const workers = Array.from({ length: 3 }, async () => { while (pool.length) await fetchOne(pool.shift()!, since, stats); });
  await Promise.all([redditRun, ...workers]);
  return stats;
}
