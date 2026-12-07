import { neon } from '@neondatabase/serverless';
import { drizzle, type NeonHttpDatabase } from 'drizzle-orm/neon-http';
import * as schema from './schema';
import { env } from '@/env';

let _db: NeonHttpDatabase<typeof schema> | null = null;

/** Neon HTTP driver: no pooled connections to leak on serverless. */
export function db() {
  if (!_db) _db = drizzle(neon(env().DATABASE_URL), { schema });
  return _db;
}
export { schema };
