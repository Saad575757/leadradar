import type { SourceKind } from '@/db/schema';
import { hnAdapter } from './hn';
import { redditAdapter } from './reddit';
import { rssAdapter } from './rss';
import type { SourceAdapter } from './types';

/** Add a new adapter here; RSS-based sources need no code (add them from the dashboard). */
export const ADAPTERS: Record<SourceKind, SourceAdapter> = { reddit: redditAdapter, hn: hnAdapter, rss: rssAdapter };
