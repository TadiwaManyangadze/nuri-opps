# NuriOpps

**An opportunity command center for builders.** NuriOpps finds hackathons, free certifications and research calls every morning, scores them against your profile, helps you prepare for the ones worth going after, and reminds you on Telegram before it is too late. Built for personal use, and designed with African builders in mind.

- **Find:** reads your trusted sources first, then searches the web, and keeps one copy of each opportunity.
- **Decide:** a fit score you can explain, a weekly top 3, and a calendar of every deadline.
- **Prepare:** a *prep room* per opportunity with a plan counted back from the deadline, judging criteria, past winners, an AI review of your idea, your team and your submission pack.
- **Remind:** Telegram messages for deadlines, the weekly briefing and the prep steps due today, with buttons to tick them off from your phone.

```
GitHub Actions (07:00 Harare) ──▶ /api/cron/daily-scan
        │                                  │
        │   trusted sources + web search ──┤──▶ page reader ──▶ AI judges + scores ──▶ Supabase
        │                                  │
        └──────────────────────────────────┴──▶ Telegram: deadlines, weekly briefing, prep digest

You ──▶ Next.js app (Vercel) ──▶ Supabase (login, data, row-level security)
                             └─▶ AI (Gemini): Copilot, idea review, CV assistant
Telegram button taps ──▶ /api/telegram/webhook (secret-protected) ──▶ your prep room
```

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind v4 · shadcn/ui (Base UI) · Supabase · Vercel AI SDK (Gemini) · Serper or Tavily · Jina Reader · Telegram · GitHub Actions · Vercel

---

## What you get

| Area | Feature |
|---|---|
| **Find** | **Daily scan** at 07:00 Harare time, or **Scan now** any time (up to 10 finished scans a day). Reads `config/sources.json` first, then web search. |
| | **Trusted sources**: add the sites you check yourself (pages, listings, RSS feeds). |
| | **Scan memory**: pages the AI rejected are remembered, so each scan reads new pages. |
| | **Remove duplicates**: the same opportunity posted at several addresses is kept once. Different editions (2026 vs 2027) and different calls (papers vs reviewers) stay separate. |
| **Decide** | **Fit score** with a breakdown (skills, interests, eligibility, time to prepare) and a re-score button. |
| | **CV assistant**: upload a PDF; it fills in your profile and keeps a short text summary (never the file). |
| | **Weekly briefing**: your top 3 by deadline, fit and progress. |
| | **Pipeline**, **Calendar**, **Insights** (funnel, fit vs. what you applied to) and **Source health** (which searches and sources work). |
| **Prepare** | **Prep room**: plan, judging criteria, past winners, idea review, team, submission pack, readiness score. See [Prep room](#prep-room). |
| | **Apply Copilot**: a chat that knows the listing, your profile, your CV and your prep room. It has no tools, so it can only talk. |
| **Remind** | Telegram: deadline reminders (72h and 24h), Monday briefing, and the **morning prep digest** with ✓ Done / +1 day buttons. |
| **Share** | **Builder card**: an optional public page at `/u/your-name` with a link preview for LinkedIn. |
| **Account menu** | Click your name (bottom of the sidebar): **My profile**, **CV assistant**, **Theme** (Daylight, Graphite, Sand), **Remove duplicates**, **Sign out**. |

---

## 1. Run it on your computer

You need **Node.js 22 or newer** and a free [Supabase](https://supabase.com) account.

**Windows (PowerShell), in the project folder:**

```powershell
npm install -g pnpm          # if "corepack enable" gives a permission error, use this instead
pnpm install
copy .env.example .env.local
notepad .env.local           # fill in your keys (section 2)
pnpm run doctor              # checks the file and tells you what is missing
pnpm dev                     # open http://localhost:3000
```

**macOS / Linux:** the same, with `corepack enable` (or `npm i -g pnpm`) and `cp .env.example .env.local`.

If `pnpm install` fails with network errors (`ERR_PNPM_META_FETCH_FAIL`, DNS errors), your connection dropped. Run it again; it resumes. On a weak connection run `pnpm config set fetch-retries 8` first.

Stop the app with **Ctrl+C**. After you change `.env.local`, stop it and run `pnpm dev` again, because it only reads the file at startup.

### First run

1. Create the database (section 3), then open <http://localhost:3000/auth/sign-up> and sign up.
2. Click your name at the bottom of the sidebar, choose **CV assistant**, upload your CV, review, and **Save to my profile**.
3. Press **Scan now**. A scan takes 2 to 3 minutes on a free AI key, because it spaces its requests out. You also get a few "Demo" items on first login, with a button to remove them.

---

## 2. Keys and settings

Put these in `.env.local` (and, when you deploy, in Vercel). Run `pnpm run doctor` to check.

| Variable | Needed? | What it is / where to get it |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Supabase → Project Settings → API → Project URL. Starts with `https://` once, no trailing `/`. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | The `anon` / publishable key on the same page. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | The `service_role` / secret key. **Server only.** Used by the daily scan, the public builder card and the Telegram webhook. |
| `GOOGLE_GENERATIVE_AI_API_KEY` | AI (one of two) | Free, no card: [aistudio.google.com/apikey](https://aistudio.google.com/apikey). |
| `AI_GATEWAY_API_KEY` | AI (one of two) | Vercel AI Gateway. Its free credits need a payment method. Leave **empty** (do not leave `your-...` placeholders) if you use Google. |
| `TAVILY_API_KEY` | Search (one of two) | [tavily.com](https://tavily.com): free tier, no card. |
| `SERPER_API_KEY` | Search (one of two) | [serper.dev](https://serper.dev). If both search keys are set, Serper is used. |
| `CRON_SECRET` | **Yes** (to deploy) | Any long random string. Protects the daily-scan address and derives the Telegram webhook secret. Never share it. |
| `TELEGRAM_BOT_TOKEN` | Optional | Create a bot with `@BotFather` → `/newbot`. |
| `GOOGLE_MODEL`, `AI_PROVIDER`, `AI_MODEL`, `AI_MIN_INTERVAL_MS`, `SEARCH_PROVIDER`, `JINA_API_KEY`, `NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL` | Optional | Overrides. Defaults are sensible; see `.env.example`. |

Make a `CRON_SECRET` in PowerShell with: `-join ((48..57)+(97..122) | Get-Random -Count 40 | % {[char]$_})`

---

## 3. Create the database

Supabase → **SQL Editor** → **New query** → paste everything from `supabase/schema.sql` → **Run**. You should see "Success". It only adds what is missing, so **run it again after every update** that changes it.

Then Supabase → **Authentication → URL Configuration**: set *Site URL* and add `http://localhost:3000/**` under *Redirect URLs* (and your live address later, ending in `/**`). While testing you can turn off *Confirm email* under Providers → Email.

---

## 4. Put it online

GitHub stores the code and runs the daily job. It cannot host the app (GitHub Pages only serves static files, and this app needs a server). Vercel hosts it for free.

### 4a. GitHub (keep the repo **private**)

```powershell
git init -b main
git add .
git commit -m "NuriOpps"
gh repo create nuri-opps --private --source=. --push
```

No GitHub CLI? Create an empty private repo at <https://github.com/new>, then `git remote add origin https://github.com/YOUR_USERNAME/nuri-opps.git` and `git push -u origin main`. Your secrets stay out: `.env.local` is git-ignored, only `.env.example` is committed. Check with `git check-ignore -v .env.local`.

### 4b. Vercel

1. <https://vercel.com> → sign up with GitHub → **Add New → Project** → import `nuri-opps`. **Do not deploy yet.**
2. Open **Environment Variables**. Add `ENABLE_EXPERIMENTAL_COREPACK` = `1` (makes Vercel use the pnpm version in `package.json`).
3. Copy your `.env.local`, **delete every line with nothing after the `=`**, and paste what is left into the first Key box. Vercel splits it into variables.
4. Click **Create project / Deploy** (2 to 4 minutes). If the install step fails, set **Settings → Build & Development → Install Command** to `npx pnpm@12.3.4 install` and redeploy.
5. Copy your address (like `https://nuri-opps-xxxx.vercel.app`). In Supabase → Authentication → URL Configuration, set it as the *Site URL* and add `https://nuri-opps-xxxx.vercel.app/**` as a *Redirect URL*.
6. Optional speed-up: Vercel **Settings → Functions → Function Region**: pick one near your Supabase region.

Every `git push` now redeploys by itself.

### 4c. Turn on the daily scan

GitHub → your repo → **Settings → Secrets and variables → Actions → New repository secret**:

- `NURIOPPS_APP_URL` = your Vercel address, with `https://` and **no trailing slash**
- `CRON_SECRET` = **exactly** the value you put in Vercel

Then **Actions → NuriOpps daily scan → Run workflow** (tick *briefing* to test the Monday message too). A green tick means it works. Until both secrets exist, the job skips itself with a notice instead of failing.

### 4d. Telegram (optional)

1. In Telegram, open your bot and press **Start**. Message `@userinfobot` to get your chat ID.
2. In the **live** app: your name → **My profile** → turn on Telegram → paste the chat ID → **Save** → **Send test alert**.
3. For the tap-to-update buttons: press **Turn on action buttons** (once, from your live https address; Telegram refuses localhost). Then **Send today's prep digest** shows you exactly what the morning message looks like.

---

## Using it

### Trusted sources

Generic web search misses a lot, so `config/sources.json` lists sites the scanner reads **first, on every scan**. Edit it in Notepad and save; the next scan uses it.

```json
{ "name": "Deep Learning Indaba 2027", "type": "listing", "url": "https://deeplearningindaba.com/2027/", "pathIncludes": "/2027/", "maxItems": 8 }
```

| `type` | Meaning |
|---|---|
| `page` | Read this one page (a specific call or programme). |
| `listing` | Open the page and follow its links. `pathIncludes` keeps only links containing that text. |
| `feed` | An RSS or Atom address. Many WordPress sites have one at `/feed/`. |

Broad sites contribute only their best matches: items are ranked by how well their titles fit your skills, stack and interests, then capped by `maxItems` (default 6). A source that fails never stops the scan; **Insights → Source health** shows it with the error. Some starter addresses are best guesses (the `/feed/` ones, for example), and Source health tells you which work.

### Prep room

Open any opportunity and choose **Start prep room**, or use **Prep room** in the sidebar. Everything saves automatically.

- **Plan:** steps counted back from the deadline, with a buffer before the final one. Hackathons, certifications and research calls each get their own plan, and a deadline under 36 hours gets a short one. **Rebuild schedule** re-plans the rest from today and keeps finished steps and your own tasks.
- **Judging criteria and rules:** a new room reads the official page for you. If it cannot (pages built with JavaScript, login walls), the room says so and opens **Paste the rules**: copy the judging and rules text from the page, paste it in, and the AI sorts it into criteria, tracks, rules and team size. Only what it finds is saved, never your pasted text. Always check it against the official page. Rate how well your idea covers each criterion, and the room shows your weakest area.
- **Past winners:** for events that repeat, it searches the web, reads the best pages and lists only winners a page actually names, each with a link to its source. It says *why* something won only when the page does, and shows a "pattern" only when two or more winners back it. New or one-off events usually have none, and it tells you so.
- **Idea review:** once your idea is written and criteria exist, you get a strict but fair second opinion: a 1 to 5 score and a fix per criterion, strengths, risks, what to cut to finish in time, how to make the demo count, and questions judges may ask. If you ran Past winners, it compares your idea with them. It shows its score beside yours and flags where you rate higher; **Fill my unrated criteria** never changes a rating you gave. It marks itself out of date when you edit the idea. It is an opinion on your text, not a prediction.
- **Team:** shows which key roles nobody covers (frontend, backend, ML, design, pitch) and gives you your builder-card link to recruit.
- **Submission pack:** repo, demo, video, slides and submission links, validated as real web addresses.
- **Readiness** (out of 100): plan 50, idea 10, fit to criteria 15, team 15, submission pack 10. A checklist, not a forecast.

### Telegram messages

| Message | When |
|---|---|
| Deadline reminder | Saved, shortlisted or drafting items closing within 72h, and again inside 24h |
| Weekly briefing | Mondays: your top 3 for the week |
| **Prep digest** | Every morning, only if prep steps are due today or overdue. ✓ Done and +1 day buttons update your prep room, even with your laptop off. Nothing due means no message. |

Buttons are safe: Telegram must present a secret derived from `CRON_SECRET`, only your linked chat works, only on your own rooms, and a tap changes only the one step it names. If you edit the same room in the browser at the exact moment you tap on your phone, the later save wins.

### Other behaviour worth knowing

- **Insights** compute the funnel from each item's *current* stage (there is no history table) and ignore Demo items. With fewer than 5 submissions, treat the percentages as anecdotes.
- **The weekly briefing** score is 50% urgency (next 14 days) + 40% fit + 10% "already shortlisted or saved". Logic: `lib/briefing.ts`.
- **The builder card** lists only name, headline, location, skills, stack, interests, your "looking for" line and LinkedIn link. It is hidden from search engines, and turning the switch off removes it immediately.

---

## Free-tier limits (as of December 2026; they change)

| Service | Limit that matters |
|---|---|
| Google Gemini (free key) | About 15 requests a minute and ~500 a day. Scans space their requests out, so they take 2 to 3 minutes. Pitches, the Copilot, the idea review and past winners share the same allowance. |
| Tavily (free) | About 1,000 credits a month. A scan uses roughly 8 searches; past winners uses 3. |
| Vercel (Hobby) | Functions may run up to 5 minutes, which a scan needs. |
| Supabase (free) | Free projects can be paused after a long period of inactivity. The daily scan keeps yours active. |

Manual scans: 10 finished scans a day (failed attempts are counted separately). The automatic scan reads up to 12 new pages; **Scan now** reads up to 20.

---

## Security and privacy

- Every table has row-level security, and every API route also filters by `user_id`.
- The daily-scan address requires `CRON_SECRET` (constant-time compare). The Telegram webhook requires a secret derived from it.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses row-level security: server only, never prefix it with `NEXT_PUBLIC_`.
- Web pages, your CV and pasted text are treated as **untrusted data** in every AI prompt. The Copilot has no tools, so it cannot act for you.
- Your **CV PDF is never stored**. Only a text summary you can edit or delete is kept.
- The public builder card reads an explicit whitelist of columns, only for people who switched it on.
- **Privacy:** Google may use free-tier Gemini data to improve its products, and your profile, CV summary and pasted text are sent to the AI. If that matters, use a paid key.

---

## Development

| Command | What it does |
|---|---|
| `pnpm dev` | Start locally |
| `pnpm run doctor` | Check `.env.local` for missing keys |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Run all unit and flow tests (~115) |
| `pnpm build` | Production build |

CI (`.github/workflows/ci.yml`) runs install, typecheck, tests and build on every push.

```
app/            pages and API routes (scan, cron, prep room, Telegram, profile)
components/     nuri/ (the app) and ui/ (shadcn components)
lib/            logic: scan, sources, dedupe, prep, reminders, themes, AI helpers
config/         sources.json (your trusted sources)
supabase/       schema.sql (safe to re-run)
scripts/        check-env.mjs
tests/          unit and flow tests
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `corepack enable` says EPERM on Windows | Use `npm install -g pnpm` instead. |
| `pnpm install` fails with DNS or network errors | Your connection dropped. Run it again; it resumes. |
| Sign-up says **Failed to fetch** | The Supabase URL in `.env.local` is wrong, often `https://` twice. Fix it and restart `pnpm dev`. |
| Sent back to the login page after signing in | The database step was skipped or incomplete: re-run `supabase/schema.sql`. |
| `column ... does not exist` | Re-run `supabase/schema.sql` after pulling an update. |
| Scan: **No search key configured** | Add `TAVILY_API_KEY` or `SERPER_API_KEY`, then restart. |
| Scan: **Unauthenticated request to AI Gateway** | The app is using the Gateway because `AI_GATEWAY_API_KEY` holds a placeholder or value. Empty that line, set `GOOGLE_GENERATIVE_AI_API_KEY`, restart. |
| Scan: AI error **404 / not found** | Old `gemini-2.5-*` models are closed to new keys. Use the default or set `GOOGLE_MODEL=gemini-3.5-flash-lite`. |
| Scan is slow, or shows 429 / rate limit | Free Gemini allows about 15 requests a minute. Let it finish, or try later. |
| Scan: **Daily manual scan limit reached** | 10 finished scans a day. The automatic one still runs. |
| Scan finishes with 0 new | Read the line under it; it explains why (already known, expired, not relevant). |
| Prep room: **could not read the official page** | Use **Paste the rules**. |
| Telegram buttons do nothing | Press **Turn on action buttons** from your live https address, not localhost. |
| Daily scan job fails in GitHub | `NURIOPPS_APP_URL` must start with `https://` and have no trailing slash, and `CRON_SECRET` must match Vercel. With neither set, the job skips itself. |
| Daily scan returns an HTML page or 401 | Vercel **Settings → Deployment Protection** is protecting the address. Leave the production address public. |
| Browser shows the old tab icon | Hard-refresh with Ctrl+F5, or open a private window. Google updates its own icon over days or weeks. |
| Console warns about "hydration" | A browser extension is changing the page. It is harmless. |
| `ERR_PNPM_IGNORED_BUILDS` | Run `pnpm approve-builds esbuild` (already set in `pnpm-workspace.yaml`). |
