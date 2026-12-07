import { config } from 'dotenv';
config({ path: '.env.local' }); config();

async function main() {
  const { sql } = await import('drizzle-orm');
  const { db, schema } = await import('../src/db');
  const { saveSettings } = await import('../src/lib/settings');
  const { SEGMENT_SEED } = await import('../src/outreach/segments-seed');

  await saveSettings({}); // writes defaults if missing
  for (const s of SEGMENT_SEED) await db().insert(schema.segments).values(s).onConflictDoNothing({ target: schema.segments.key });

  const [{ n }] = await db().select({ n: sql<number>`count(*)::int` }).from(schema.sources);
  if (n === 0) {
    const reddit = (name: string, subreddit?: string, query?: string) => ({ kind: 'reddit' as const, name, config: { ...(subreddit ? { subreddit } : {}), ...(query ? { query } : {}) } });
    const DEV = '(app OR website OR automation OR chatbot OR "whatsapp bot" OR software OR developer OR agency OR saas OR mvp)';
    await db().insert(schema.sources).values([
      reddit('r/forhire', 'forhire'),
      reddit('r/hiring', 'hiring'),
      reddit('r/slavelabour', 'slavelabour'),
      reddit('r/AutomateYourself', 'AutomateYourself'),
      reddit('r/startups · build/hire', 'startups', `(hire OR hiring OR "looking for" OR "need a") ${DEV}`),
      reddit('r/SaaS · build/hire', 'SaaS', '(hire OR "looking for" OR "need a" OR "technical cofounder") (developer OR agency OR mvp)'),
      reddit('r/Entrepreneur · build/hire', 'Entrepreneur', `(hire OR "looking for" OR "need a" OR recommend) ${DEV}`),
      reddit('r/smallbusiness · build/hire', 'smallbusiness', `(hire OR "looking for" OR "need a" OR recommend) ${DEV}`),
      reddit('r/webdev · hiring', 'webdev', '(hiring OR "looking for a developer" OR "need a developer" OR freelance)'),
      reddit('Reddit · WhatsApp bot', undefined, '"whatsapp bot" OR "whatsapp automation" OR "whatsapp chatbot"'),
      reddit('Reddit · need an app built', undefined, '"looking for a developer" OR "need an app built" OR "hire an agency" OR "build my app"'),
      { kind: 'hn' as const, name: 'HN · Seeking freelancer thread', config: { thread: 'freelancer' as const } },
      { kind: 'hn' as const, name: 'HN · looking for developer', config: { query: 'looking for developer' } },
      { kind: 'hn' as const, name: 'HN · need agency', config: { query: 'need agency build' } },
    ]);
  }
  console.log('Seed done');
}
main().catch((e) => { console.error(e); process.exit(1); });
