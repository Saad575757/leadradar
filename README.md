# LeadRadar (GoSoft Labs)

Single-user lead generation and outreach assistant. Runs on free tiers only: Vercel Hobby, Neon, OpenRouter free models, ntfy push notifications, SMTP email and GitHub Actions.

- **Module 1, Inbound Lead Radar:** watches Reddit, Hacker News, Google Alerts and any RSS feed for people who want software or AI built. It filters by keywords, has an AI model score each post and draft a reply, and pushes hot leads to your phone (ntfy) with Contacted / Skip buttons. A daily email digest arrives at 9:00 PKT.
- **Module 2, LinkedIn Outreach Assistant (human-in-the-loop):** a daily queue of connection notes, comment ideas, welcome and follow-up messages, a pipeline kanban, and A/B analytics. **It never logs in to LinkedIn, scrapes it, or sends anything. You copy, paste and send yourself.**
- **Module 3, Offer & Conversion Helper:** a one-line offer per segment, plus a reply helper that suggests your next message and flags buying signals.

Architecture and schema: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 1. Local setup (10 minutes)

Requires Node 20+.

```bash
npm install
cp .env.example .env.local      # then fill it in (steps below)
npm run db:migrate              # creates schema "leadradar" + tables in Neon
npm run db:seed                 # default sources, segments, settings
npm run dev                     # http://localhost:4100
```

Run the jobs locally without HTTP: `npm run radar` (fetch → classify → alert) and `npm run digest`.
Tests: `npm test`. Typecheck: `npm run lint`.

### 1a. Neon database
1. Sign in at https://console.neon.tech and create a project (the free plan is enough).
2. Copy the connection string from **Dashboard → Connect** (pooled is fine) into `DATABASE_URL`.
   Everything is created in its own Postgres schema `leadradar`, so it is safe to share a database with other projects.

### 1b. OpenRouter key (free models)
1. Sign in at https://openrouter.ai, go to **Keys → Create key**, and put it in `OPENROUTER_API_KEY`.
2. The defaults are `OPENROUTER_MODEL=google/gemma-4-31b-it:free` and the backup `OPENROUTER_FALLBACK_MODELS=nvidia/nemotron-3.5-super-vl:free`.
   Both are free (`:free`). OpenRouter switches to the backup automatically when the main model is busy.
   Free models change over time; see https://openrouter.ai/models?max_price=0 and pick ones that support JSON output.
3. Free-model limits are roughly 20 requests/min, and 50/day if you have never bought credits (1,000/day after a one-time $10 top-up).
   The app uses `AI_RPM=15` and `AI_RPD=45` and never goes over them. One call scores 8 posts, so 45 calls/day covers plenty.
   Raise `AI_RPD` if you add credits.

Without a key the app still works: leads are scored by keywords only (capped below 80) and drafts use templates.

### 1c. Alerts: ntfy push + email
**Hot leads → ntfy (instant push, free):**
1. Install the **ntfy** app (Play Store / App Store / F-Droid). No account is needed.
2. Set `NTFY_TOPIC` to a long random name, e.g. `leadradar-` plus 20 random characters. Anyone who knows the topic can read it, so treat it like a password.
3. In the app tap **+**, keep the server `ntfy.sh`, and subscribe to that exact topic.
4. Notifications show the score, the reason and the draft reply (long-press to copy). They have **Open post**, **Contacted** and **Skip** buttons.
   The status buttons call `APP_URL/api/notify/lead` with a signed link, so they work only after deploying (they need a public https `APP_URL`).

**Daily digest → email (SMTP):** set `SMTP_HOST`, `SMTP_PORT` (465 = SSL, 587 = STARTTLS), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` and `ALERT_EMAIL_TO`.
Hostinger: `smtp.hostinger.com`, port 465, with your mailbox address and password.
If ntfy isn't set, hot leads also go by email (with one-click Contacted / Skip / Won links). If email isn't set, the digest summary is pushed via ntfy.

Settings → **Send test alert** sends a test push and a test email.

### 1d. Secrets
Generate each of `SESSION_SECRET` and `CRON_SECRET`:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
`ADMIN_PASSWORD` is your dashboard password. Changing it signs out every session.

---

## 1e. Run locally on Windows (no deploy)

LeadRadar can run entirely on this PC; the jobs run while the PC is on.

```bat
npm run build
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows\install-tasks.ps1
```

This registers three Task Scheduler tasks for your user (no admin needed). They run hidden, without console windows:

| Task | When | What |
|---|---|---|
| LeadRadar Server | at logon | dashboard on http://localhost:4100 |
| LeadRadar Radar | every 30 minutes | fetch → AI classify → email hot leads (`logs
adar.log`) |
| LeadRadar Digest | daily 09:00 | drafts every note in today's LinkedIn queue (AI while 15 calls stay free for the radar, template after that), then emails the digest with a Focus-mode button, plus cleanup (`logs\digest.log`) |

If the PC was asleep or off, a missed run starts as soon as it is available again.
To run a job by hand, use `scripts\windows\radar.cmd` or `digest.cmd`.
To remove the tasks:
`powershell -Command "Get-ScheduledTask -TaskName 'LeadRadar*' | Unregister-ScheduledTask -Confirm:$false"`

Keep `APP_URL=http://localhost:4100`. The Contacted / Skip / Won links in alert emails then work when opened on this PC.

## 2. (Optional) Deploy on Vercel (free)

1. Push this folder to a **private** GitHub repository.
2. At https://vercel.com/new, import the repo. The framework is detected as Next.js.
3. Add every variable from `.env.example` under **Settings → Environment Variables**. Set `APP_URL` to your Vercel URL, e.g. `https://leadradar-xyz.vercel.app`.
4. Deploy. If you haven't already, run `npm run db:migrate && npm run db:seed` once from your machine with the production `DATABASE_URL`.
5. **Daily digest:** `vercel.json` registers a Vercel Cron at `0 4 * * *` (04:00 UTC = 09:00 PKT). Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.
   On the Hobby plan Vercel may run it at any time within that hour.
6. Open **Settings** in the app and click **Send test alert**: check that the push and the email arrive.

## 3. Run on GitHub Actions (works while your PC is off)

`.github/workflows/radar.yml` runs the jobs on GitHub's servers, straight against the Neon database:
- **radar** every 30 minutes, at :07 and :37 (fetch → classify → hot-lead email)
- **digest** at 04:00 UTC = 09:00 PKT (drafts today's LinkedIn notes, sends the digest email)

The dashboard still runs on your PC; it reads the same database, so everything the cloud jobs found is there when you open it.

1. In the repo, go to **Settings → Secrets and variables → Actions → New repository secret** and add each of these, copying the value from `.env.local`:
   `DATABASE_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `CRON_SECRET`, `OPENROUTER_API_KEY`,
   `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `ALERT_EMAIL_TO`, `APP_URL`
2. Under **Actions → LeadRadar jobs → Run workflow**, pick `radar`, run it, and check for a green tick.

Running both the PC tasks and GitHub is safe: a DB lock stops two radar runs at once, URL dedupe stops double leads, and only the first digest of the PKT day is sent (the dashboard's "Send digest now" always sends).

Notes:
- The repo is public, so Actions minutes are unlimited. If you make it private again, change the radar cron to hourly (`17 * * * *`):
  private repos get 2,000 free minutes/month, and every run bills at least 1 minute.
- Public repo: never commit `.env.local`, and keep real values only in Actions secrets (GitHub masks them in the public run logs).
- GitHub can start scheduled runs a few minutes late, and it disables schedules in public repos after 60 days without commits.
- Links in alert emails point to `APP_URL` (`http://localhost:4100`), so the Contacted/Skip/Won buttons work only while your PC and the dashboard are on.

---

## 4. Sources

Manage sources on the **Sources** page. **Add & test** fetches a source immediately, so a broken feed shows up straight away.

| Type | What to enter | Notes |
|---|---|---|
| RSS / Atom | any feed URL | Google Alerts, job boards, blogs, Reddit search feeds. robots.txt is respected (Google Alerts feeds are personal subscription feeds and are always allowed). |
| Reddit | subreddit and/or search query | See "Reddit access" below. |
| Hacker News | keyword query, or `freelancer-thread` | Free Algolia API. `freelancer-thread` follows the monthly "Freelancer? Seeking freelancer?" thread. Keyword searches skip the "Who wants to be hired?" and "Who is hiring?" threads (job seekers and full-time roles). |

**Google Alerts:** go to https://www.google.com/alerts and create an alert, e.g. `"looking for a developer" app` or `"need a whatsapp bot"`.
Under **Show options**, set **Deliver to: RSS feed**. Copy the feed icon's URL and paste it as an RSS source.

**Reddit access:** Reddit throttles anonymous feed requests, and from cloud IPs (Vercel) they usually get `429`/`403`. Reliable, ToS-compliant access is Reddit's free official API:
1. Go to https://www.reddit.com/prefs/apps, choose **create another app**, then type **script**. Use any redirect URI, e.g. `http://localhost`.
2. Put the client id (under the app name) and the secret into `REDDIT_CLIENT_ID` / `REDDIT_CLIENT_SECRET`.
3. Keep `REDDIT_USER_AGENT` descriptive (`web:leadradar:1.0 (by u/yourname)`).

Read Reddit's Data API terms: Reddit requires approval for commercial use, so make sure your usage qualifies.
When Reddit returns 429, the radar skips the remaining Reddit sources for that run instead of retrying.

**Adding a new source type in code:** implement `SourceAdapter` in `src/radar/sources/<name>.ts` (`validate` + `fetch` returning `{url,title,body,author,postedAt}[]`).
Then register it in `src/radar/sources/index.ts` and add the kind to `SourceKind` in `src/db/schema.ts`. Anything that has an RSS feed needs no code.

## 5. Tuning

All of these are under **Settings**:
- Alert threshold (default 70)
- Post age window
- Posts per the AI call and calls per run (free-tier budget)
- LinkedIn daily cap (default 22, hard max 30, enforced server-side)
- Agency profile and **past project types**: edit these to match your real work, because replies mention the most relevant one.

The **Offers** page holds each segment's keywords (used to auto-detect a prospect's segment), its one-line offer and its service angle.

---

## 6. What to test after setup

**Module 1: radar**
1. Home → **Run radar now** shows counts. Sources → every source shows "Last run" with no red error (Reddit needs API keys on Vercel).
2. Leads → view "AI: leads". Entries show a score, a reason and a suggested reply that ends with a question.
   Check "Keyword-filtered" to confirm that offers of services / job seekers were dropped.
3. Lower the threshold to 50 and run again: hot leads arrive in the ntfy app. Tap **Contacted** (after deploy), and the lead's status updates on the dashboard.
4. Settings → **Send digest now**, and the digest email arrives.
5. Call `/api/cron/radar` without the secret: you get **401**. With `Authorization: Bearer <CRON_SECRET>`: you get 200.
6. Run the GitHub Action manually and check that it shows a green tick.

**Module 2: LinkedIn assistant**
1. Import → paste a prospects CSV. Re-importing the same CSV reports duplicates and adds nothing.
2. Queue → **Draft missing notes**. Each note is under 300 characters (the counter shows this) and contains no clichés. Paste a post and click **Write 2 comments**. Click **✓ Sent**, and the progress bar moves.
   The queue never holds more than your cap, and marking more than 30 sent in a day is refused.
3. Import → paste names from the people who accepted (or upload Connections.csv). Those prospects move to Connected and get a welcome task.
4. Messages → draft and send the welcome. A Day-3 follow-up is scheduled. Click **They replied**: pending follow-ups are cancelled.
5. Pipeline → change a stage with the dropdown. Analytics shows acceptance and reply rates per segment and variant.

**Module 3: offers and reply helper**
1. Offers → edit a segment's offer, then redraft a follow-up: the new offer is used.
2. Reply helper → pick a prospect and paste a reply such as "how much would it cost, can we do a demo?". You get a suggested message, buying signals, and a stage suggestion you can apply with one tap.
