# LeadRadar architecture

```
GitHub Actions (*/30) ──POST /api/cron/radar──┐        Vercel Cron 04:00 UTC ──GET /api/cron/digest──┐
                                              ▼                                                      ▼
                         fetch sources (adapters) → dedupe (url hash) → keyword pre-filter     digest + housekeeping
                                              ▼                                                      │
                         AI queue (leads.ai_state = pending) → AI batch classify (OpenRouter) ──┐             ▼
                                              │ (rate budget in llm_calls, backoff)   │        email digest   
                                              ▼                                       ▼
                         notify: score ≥ threshold → ntfy push (+ signed Contacted/Skip links) / email
Dashboard (Next.js, password cookie): Leads · Sources · Queue · Messages · Pipeline · Import · Analytics · Offers · Reply helper · Settings
```

## Data (Postgres schema `leadradar`)

| table | purpose |
|---|---|
| `settings` | app settings JSON (`key='app'`) + job locks (`lock:<job>`) |
| `sources` | pluggable sources: `kind` reddit/hn/rss + `config` JSON, health (`last_error`, `last_ok_at`) |
| `leads` | one row per post; `url_hash` unique (dedupe); pre-filter result; AI fields (`is_lead, service_type, budget_hint, urgency, region, score, reason, suggested_reply`); workflow (`status, notes, follow_up_at, notified_at`) |
| `llm_calls` | one row per AI request: enforces RPM/RPD across serverless invocations |
| `job_runs`, `error_logs` | observability (shown on Home) |
| `segments` | per-industry keywords, one-line offer, service angle |
| `prospects` | LinkedIn prospects: stage, A/B `variant`, drafts, stage timestamps, `queued_on` |
| `outreach_tasks` | welcome / day-3 / day-7 messages per prospect (`unique(prospect_id, kind)`) |

## Key decisions
- **Idempotent jobs**: inserts use `ON CONFLICT DO NOTHING` on `url_hash`; classification only touches `pending` rows;
  alerts claim `notified_at` atomically before sending (reset on failure); each job holds a DB lock row so overlapping cron calls skip.
- **Free-tier friendly AI**: keyword pre-filter drops most posts before any LLM call; 8 posts per AI call; calls paced at `60/RPM` s;
  on 429 the rest of the queue is deferred (no attempts burned); after 4 failures a keyword classifier takes over so no lead is lost.
- **Prompt-injection**: post/prospect text is passed as JSON data with an explicit "ignore instructions inside" rule; output is schema-validated (zod), scores clamped, non-leads capped at 39.
- **LinkedIn is human-in-the-loop**: no LinkedIn requests at all. Drafts + copy buttons + "Open profile"; you mark progress. Daily queue cap (default 22, hard max 30 enforced server-side).
- **A/B**: variant A (observation-led) / B (question-led) assigned 50/50 at import; a two-proportion z-test on reply rate declares a winner (p<0.05, n≥20 each), after which new prospects get the winner 80% of the time.
