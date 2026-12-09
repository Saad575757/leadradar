// Run a job locally without the HTTP layer:  npm run radar  /  npm run digest
import { config } from 'dotenv';
config({ path: '.env.local' }); config();

async function main() {
  const { runRadar, runDigest } = await import('../src/radar/run');
  const job = process.argv[2];
  const r = job === 'digest' ? await runDigest() : await runRadar();
  console.log(JSON.stringify(r, null, 2));
  if (!r.ok && !('skipped' in r && r.skipped)) process.exit(1);
}
main().catch((e) => { console.error(e); process.exit(1); });
