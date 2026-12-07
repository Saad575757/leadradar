import { pgSchema, serial, text, integer, boolean, timestamp, jsonb, uniqueIndex, index } from 'drizzle-orm/pg-core';

/** Everything lives in its own Postgres schema so it can share a Neon DB with other projects. */
export const lr = pgSchema('leadradar');

const ts = (name: string) => timestamp(name, { withTimezone: true });
const created = () => ts('created_at').defaultNow().notNull();

// ---------- shared ----------
export const settings = lr.table('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').defaultNow().notNull(),
});

export const jobRuns = lr.table('job_runs', {
  id: serial('id').primaryKey(),
  job: text('job').notNull(),
  startedAt: ts('started_at').defaultNow().notNull(),
  finishedAt: ts('finished_at'),
  ok: boolean('ok'),
  stats: jsonb('stats'),
  error: text('error'),
}, (t) => [index('job_runs_started_idx').on(t.startedAt)]);

export const errorLogs = lr.table('error_logs', {
  id: serial('id').primaryKey(),
  scope: text('scope').notNull(),
  message: text('message').notNull(),
  context: jsonb('context'),
  createdAt: created(),
}, (t) => [index('error_logs_created_idx').on(t.createdAt)]);

/** One row per AI request; used to stay under RPM/RPD across serverless invocations. */
export const llmCalls = lr.table('llm_calls', {
  id: serial('id').primaryKey(),
  at: ts('at').defaultNow().notNull(),
  purpose: text('purpose').notNull(),
  ok: boolean('ok').default(true).notNull(),
}, (t) => [index('llm_calls_at_idx').on(t.at)]);

// ---------- Module 1: inbound radar ----------
export type SourceKind = 'reddit' | 'hn' | 'rss';
export type SourceConfig = { subreddit?: string; query?: string; url?: string; tags?: string; thread?: 'freelancer' };

export const sources = lr.table('sources', {
  id: serial('id').primaryKey(),
  kind: text('kind').$type<SourceKind>().notNull(),
  name: text('name').notNull(),
  config: jsonb('config').$type<SourceConfig>().notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  lastRunAt: ts('last_run_at'),
  lastOkAt: ts('last_ok_at'),
  lastError: text('last_error'),
  itemsTotal: integer('items_total').default(0).notNull(),
  createdAt: created(),
});

export type AiState = 'pending' | 'done' | 'filtered' | 'failed';
export type LeadStatus = 'new' | 'contacted' | 'skipped' | 'won' | 'lost';
export const LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'skipped', 'won', 'lost'];

export const leads = lr.table('leads', {
  id: serial('id').primaryKey(),
  urlHash: text('url_hash').notNull(),
  url: text('url').notNull(),
  title: text('title').notNull(),
  body: text('body').default('').notNull(),
  author: text('author'),
  sourceId: integer('source_id'),
  sourceKind: text('source_kind').$type<SourceKind>().notNull(),
  sourceName: text('source_name').notNull(),
  postedAt: ts('posted_at'),
  createdAt: created(),
  updatedAt: ts('updated_at').defaultNow().notNull(),
  // pre-filter
  prefilterScore: integer('prefilter_score').default(0).notNull(),
  matched: jsonb('matched').$type<string[]>().default([]).notNull(),
  // AI classification
  aiState: text('ai_state').$type<AiState>().default('pending').notNull(),
  aiAttempts: integer('ai_attempts').default(0).notNull(),
  aiError: text('ai_error'),
  nextAttemptAt: ts('next_attempt_at'),
  classifiedBy: text('classified_by').$type<'ai' | 'heuristic'>(),
  isLead: boolean('is_lead'),
  serviceType: text('service_type'),
  budgetHint: text('budget_hint'),
  urgency: text('urgency'),
  region: text('region'),
  score: integer('score'),
  reason: text('reason'),
  suggestedReply: text('suggested_reply'),
  // workflow
  status: text('status').$type<LeadStatus>().default('new').notNull(),
  notes: text('notes'),
  followUpAt: ts('follow_up_at'),
  notifiedAt: ts('notified_at'),
}, (t) => [
  uniqueIndex('leads_url_hash_uq').on(t.urlHash),
  index('leads_ai_state_idx').on(t.aiState),
  index('leads_score_idx').on(t.score),
  index('leads_created_idx').on(t.createdAt),
]);

// ---------- Module 2 + 3: outreach ----------
export const segments = lr.table('segments', {
  id: serial('id').primaryKey(),
  key: text('key').notNull(),
  name: text('name').notNull(),
  keywords: jsonb('keywords').$type<string[]>().default([]).notNull(),
  offer: text('offer').default('').notNull(),
  angle: text('angle').default('').notNull(),
}, (t) => [uniqueIndex('segments_key_uq').on(t.key)]);

export type Stage = 'not_contacted' | 'request_sent' | 'connected' | 'messaged' | 'replied' | 'meeting' | 'won' | 'lost';
export const STAGES: Stage[] = ['not_contacted', 'request_sent', 'connected', 'messaged', 'replied', 'meeting', 'won', 'lost'];
export type Variant = 'A' | 'B';

export const prospects = lr.table('prospects', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  title: text('title').default('').notNull(),
  company: text('company').default('').notNull(),
  linkedinUrl: text('linkedin_url'),
  industry: text('industry').default('').notNull(),
  city: text('city').default('').notNull(),
  notes: text('notes').default('').notNull(),
  source: text('source').default('csv').notNull(),
  segmentId: integer('segment_id'),
  stage: text('stage').$type<Stage>().default('not_contacted').notNull(),
  variant: text('variant').$type<Variant>().default('A').notNull(),
  connectionNote: text('connection_note'),
  angle: text('angle'),
  recentPost: text('recent_post'),
  commentOptions: jsonb('comment_options').$type<string[]>(),
  queuedOn: text('queued_on'), // YYYY-MM-DD (PKT) the day it was put in the daily queue
  requestSentAt: ts('request_sent_at'),
  connectedAt: ts('connected_at'),
  messagedAt: ts('messaged_at'),
  repliedAt: ts('replied_at'),
  meetingAt: ts('meeting_at'),
  closedAt: ts('closed_at'),
  createdAt: created(),
  updatedAt: ts('updated_at').defaultNow().notNull(),
}, (t) => [
  uniqueIndex('prospects_linkedin_uq').on(t.linkedinUrl),
  index('prospects_stage_idx').on(t.stage),
]);

export type TaskKind = 'welcome' | 'followup_3' | 'followup_7';
export const outreachTasks = lr.table('outreach_tasks', {
  id: serial('id').primaryKey(),
  prospectId: integer('prospect_id').notNull().references(() => prospects.id, { onDelete: 'cascade' }),
  kind: text('kind').$type<TaskKind>().notNull(),
  variant: text('variant').$type<Variant>().notNull(),
  body: text('body'),
  dueAt: ts('due_at').notNull(),
  status: text('status').$type<'pending' | 'sent' | 'cancelled'>().default('pending').notNull(),
  sentAt: ts('sent_at'),
  createdAt: created(),
}, (t) => [uniqueIndex('tasks_prospect_kind_uq').on(t.prospectId, t.kind), index('tasks_due_idx').on(t.status, t.dueAt)]);

export type Lead = typeof leads.$inferSelect;
export type Source = typeof sources.$inferSelect;
export type Prospect = typeof prospects.$inferSelect;
export type Segment = typeof segments.$inferSelect;
export type OutreachTask = typeof outreachTasks.$inferSelect;
