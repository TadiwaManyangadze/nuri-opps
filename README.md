# NuriOpps: Opportunity Command Center

Finds hackathons, free certifications and research fellowships every morning, scores them against your
profile, reminds you before deadlines, and helps you apply. Built for personal use.

| Feature | What it does |
|---|---|
| **Daily scan** | GitHub Actions calls the app at 07:00 CAT. It reads your **trusted sources** first (`config/sources.json`), then searches the web, then scores fit |
| **Weekly briefing** | Top 3 things to focus on, ranked by deadline, fit and your progress. Shown on the dashboard and sent to Telegram on Mondays |
| **Deadline reminders** | Telegram nudge for saved/shortlisted/drafting items closing within 72h, and again inside 24h |
| **Calendar view** | Month grid of every deadline, click a day to see what closes |
| **Apply Copilot** | Chat inside each opportunity: eligibility check, gap analysis, draft answers, prep plan, practice questions. It has no tools, so it can only talk |
| **Why this score** | Skills, interests, eligibility and time-to-prepare bars, plus a re-score button |
| **CV assistant** | Upload your CV in the account menu. It fills in your profile and keeps a short text summary so the Apply Copilot drafts with your real experience |
| **Prep room** | One workspace per opportunity: a plan counted back from the deadline, the judging criteria and rules (read from the official page), your idea, your team and the roles you still need, and a submission pack, with a readiness score |
| **Remove duplicates** | The same opportunity is often posted at several addresses; one click keeps the copy you worked on and removes the rest |
| **Themes** | Daylight, Graphite and Sand, switchable from the account menu |
| **Insights** | Pipeline funnel, fit score vs. what you actually applied to, per-category stats |
| **Source health** | Scan history and which search queries find real opportunities |
| **Builder card** | Optional public page at `/u/your-slug` with a LinkedIn-ready preview image |

**Stack:** Next.js 16 · React 19 · Supabase (auth, Postgres, RLS) · Vercel AI SDK (Gemini) · Serper · Jina Reader · Telegram · GitHub Actions

---

## 1. Run it on your computer

You need **Node 22+** and a free [Supabase](https://supabase.com) account.

```bash
corepack enable                 # gives you the right pnpm version
pnpm install
cp .env.example .env.local      # then fill in the keys, see below
pnpm doctor                     # checks .env.local and tells you what is missing
pnpm dev                        # open http://localhost:3000
```

### Keys you need

| What | Where to get it | Variable |
|---|---|---|
| Database + login | Supabase → new project → Settings → API | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| AI (either one) | [aistudio.google.com/apikey](https://aistudio.google.com/apikey): free, no card. Or Vercel AI Gateway (free credits need a payment method) | `GOOGLE_GENERATIVE_AI_API_KEY` or `AI_GATEWAY_API_KEY` |
| Web search (either one) | [serper.dev](https://serper.dev) or [tavily.com](https://tavily.com) (free, no card) | `SERPER_API_KEY` or `TAVILY_API_KEY` |
| Telegram (optional) | `@BotFather` → `/newbot` | `TELEGRAM_BOT_TOKEN` |
| Cron password | run `openssl rand -hex 32` | `CRON_SECRET` |

### Create the database (required, once)

Supabase → **SQL Editor** → New query → paste all of `supabase/schema.sql` → **Run**.
It is safe to run again whenever you pull an update: it only adds what is missing.

### Supabase login settings

Authentication → URL Configuration → add `http://localhost:3000/**` (and later your live URL) under *Redirect URLs*.
While testing, you can turn off *Confirm email*.

### First run

1. Sign up at `/auth/sign-up`.
2. Click your name at the bottom of the sidebar → **CV assistant** → upload your CV → review → **Save to my profile**.
3. Click **Trigger live scan**. You get a few demo items on first login; real ones appear after a scan.

---

## 2. Put the code on GitHub

Make the repository **Private**: it is your personal tool. Secrets are never committed (`.env.local` is git-ignored; only `.env.example` is).

**Option A: GitHub CLI**
```bash
git init -b main
git add .
git commit -m "NuriOpps"
gh repo create nuri-opps --private --source=. --push
```

**Option B: website**
1. Create an empty private repo at <https://github.com/new> (no README, no .gitignore).
2. Then:
```bash
git init -b main
git add .
git commit -m "NuriOpps"
git remote add origin https://github.com/YOUR_USERNAME/nuri-opps.git
git push -u origin main
```

Every push now runs **CI** (typecheck, tests, build) under the repo's *Actions* tab.

> **GitHub can store the code and run the daily job, but it cannot host the app itself.** GitHub Pages only serves static files; this app needs a server for login, the database and AI. Host it on Vercel (free), next section.

---

## 3. Host it so it runs without your laptop

1. <https://vercel.com> → **Add New → Project** → import your GitHub repo.
2. In **Environment Variables**, add every variable from `.env.example`.
3. **Deploy.** Copy your URL, e.g. `https://nuri-opps.vercel.app`.
4. In Supabase → Authentication → URL Configuration, add that URL to *Redirect URLs*.
5. In GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret**, add:
   - `NURIOPPS_APP_URL` = your Vercel URL (no trailing slash)
   - `CRON_SECRET` = the same value you put in Vercel
6. GitHub → **Actions → NuriOpps daily scan → Run workflow** to test. Tick *briefing* to also test the weekly briefing.

From now on the scan runs every day at 07:00 Harare time, and the briefing comes on Mondays.

## 4. Telegram setup (optional, for reminders + briefing)

Open your bot in Telegram and press **Start**. Message `@userinfobot` to get your chat ID. In the app: your name (bottom of the sidebar) → **My profile** → enable Telegram → paste the chat ID → **Send test alert**.

---

## Trusted sources (the best way to improve results)

Generic web search misses a lot. `config/sources.json` lists sites the scanner reads **on every scan, before** web search. Open it in Notepad, add or remove entries, save: the next scan uses them. No restart needed on your own computer.

```json
{ "name": "Deep Learning Indaba 2027", "type": "listing", "url": "https://deeplearningindaba.com/2027/", "pathIncludes": "/2027/", "maxItems": 8 }
```

| type | meaning |
|---|---|
| `page` | Read this one page (use for a specific call or programme) |
| `listing` | Open the page and follow its links; `pathIncludes` keeps only links containing that text |
| `feed` | An RSS/Atom address. Many WordPress sites have one at `/feed/` |

Broad sites only contribute their best matches: items are ranked by how well the title fits your profile (skills, stack, interests), then capped by `maxItems` (default 6). If a source fails, the scan carries on and **Insights → Source health** shows it with the error. Included to start: Deep Learning Indaba, AI4D, the beVisioneers fellowship, Opportunities For Africans, Opportunity Desk, Zindi and Devpost. Some addresses are best guesses (for example the `/feed/` ones); Source health tells you which work.

The scanner also **remembers pages the AI rejected** (irrelevant for 30 days, expired for 90) in the `scan_seen` table, so each scan reads new pages instead of the same old ones. Run `supabase/schema.sql` once to create it; if you forget, scans still work, just without memory.

## Prep room

Open any opportunity and choose **Start prep room** (or use the **Prep room** page in the sidebar). It saves automatically.

- **Plan:** steps are spread from today to the deadline, with a buffer before the final step. Hackathons, certifications and research calls each get their own plan, and a deadline under 36 hours gets a short one. **Rebuild schedule** re-plans the remaining steps from today and keeps finished steps and your own tasks.
- **Judging criteria and rules:** a new room reads the official page for you. If the page cannot be read (JavaScript-only pages, login walls) the room says so and opens **Paste the rules**: open the page yourself, copy the text about judging, rules, eligibility and team size, and paste it in. The AI sorts it into criteria, tracks, rules and team size. Only what it finds is saved, never your pasted text. You can also open the box any time with the *Paste the rules* button, for example to add the FAQ or a rules PDF's text. Always check against the official page. Rate how well your idea covers each criterion, and the room shows your weakest area.
- **Team:** shows which roles nobody on your team covers yet, and (if your builder card is on) a link to share when recruiting.
- **Past winners:** for events that repeat, *Find past winners* searches the web, reads the best pages and lists only winners a page names, each with a link to its source. It says *why* something won only when the page says so. A "pattern" is shown only when at least two different winners back it. New or one-off events usually have none, and the room tells you so. It needs a search key (Serper or Tavily) and the AI key.
- **Idea review:** once you have written your idea and have criteria, *Review my idea against the criteria* gives a strict, fair second opinion: a 1 to 5 score and a concrete fix per criterion, strengths, risks, what to cut to finish in time, how to make the demo count, and questions judges may ask. If you have run Past winners, it compares your idea with them. It sits beside your own ratings and flags where you rate higher than the reviewer; *Fill my unrated criteria* never changes ratings you already gave. It goes out of date when you edit the idea. It is an opinion on your text, not a prediction of results.
- **Readiness:** plan 50, idea 10, fit to criteria 15, team 15, submission pack 10 (out of 100). It is a checklist, not a prediction of winning.
- The Apply Copilot knows what is in the room, so its advice is about *this* event.

## Telegram prep reminders

Every morning (in the same 07:00 run as the daily scan) you get **one** Telegram message if any prep steps are due today or overdue. It groups them by opportunity, shows how long until each closes and how ready you are, and puts **✓ Done** and **+1 day** buttons under each step. Tapping a button updates your Prep Room, even with your laptop off. If nothing is due, you get nothing.

Set it up once, **from your live Vercel address** (Telegram only talks to https addresses):

1. Make sure `TELEGRAM_BOT_TOKEN` is set in Vercel, then in the app open your name → **My profile**, turn on Telegram, add your chat ID, and press Save.
2. Press **Turn on action buttons**. This points Telegram at your app. You can press it again any time.
3. Press **Send today's prep digest** to see exactly what the morning message looks like. It always sends something, so you can test even when nothing is due.

How it stays safe: Telegram must present a secret that only your app and Telegram know (derived from `CRON_SECRET`, so there is no new variable). A tap only works from the chat linked to your account, only on your own rooms, and only changes the one step it names. If you tap the same button twice, the second tap is harmless.

Limits: if you edit the same room in the browser at the very moment you tap on your phone, the later save wins. A step ticked from Telegram shows up in an open room when you return to the tab. If the action buttons are not turned on, the message still arrives, without buttons.

## How the new features work (and their limits)

- **Weekly briefing**: `priority = 50% urgency (next 14 days) + 40% fit + 10% already-shortlisted/saved`. Rolling deadlines rank below anything closing soon. Logic: `lib/briefing.ts`.
- **Why this score**: the AI judges the overall score; the bars show what drove it and are *not* a weighted sum. "Time to prepare" is calculated from the deadline. Old items have no breakdown until you press *Break down this score*.
- **CV assistant**: the PDF is sent to the AI provider to read and is **not stored**. Only a short text summary is saved in your profile (you can edit or delete it), and it is used by the Apply Copilot and fit scoring. Suggestions are merged into your profile without overwriting what you wrote. After a new CV, use *Re-score* on items you care about.
- **Remove duplicates**: titles are compared as well as addresses. Different editions (2026 vs 2027) and different calls (papers vs reviewers) are kept separate. Demo items are never touched.
- **Insights**: the funnel is computed from each item's *current* stage (there is no history table), and demo items are excluded. With fewer than 5 submissions the percentages are anecdotes, not trends.
- **Source health**: per-query yield is recorded from your first scan after upgrading. Queries are in `lib/scraper.ts`; edit them to taste.
- **Builder card**: this is a card others can find *you* with. It is not a matching service: with one user there is nobody to match. Share the link in a LinkedIn post or add it to your profile. It is hidden from search engines by default, and only name, headline, location, skills, stack, interests, the "looking for" line and LinkedIn URL are ever public. Turn the switch off and it disappears immediately.

## Commands

| Command | |
|---|---|
| `pnpm dev` | Start locally |
| `pnpm doctor` | Check `.env.local` |
| `pnpm typecheck` | TypeScript check |
| `pnpm test` | Unit tests (ranking, analytics, validation) |
| `pnpm build` | Production build |

## Security notes

- Every table has row-level security, and every API route also filters by `user_id`.
- The cron endpoint requires `CRON_SECRET` (constant-time compare).
- Scraped web text and CV text are treated as untrusted data in all AI prompts; the Copilot has no tools, so it cannot act on your behalf.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS. Server only; never prefix it with `NEXT_PUBLIC_`.
- The public card endpoint selects an explicit whitelist of columns and only for profiles that switched the card on.

## Troubleshooting

| Problem | Fix |
|---|---|
| Sent back to login after signing in | You skipped `supabase/schema.sql` (no profile row) |
| `column ... does not exist` | Re-run `supabase/schema.sql` after pulling updates |
| "No search key configured" | Add `SERPER_API_KEY` or `TAVILY_API_KEY`, restart `pnpm dev` |
| "Unauthenticated request to AI Gateway" | No AI key is set. Add `GOOGLE_GENERATIVE_AI_API_KEY` (free) and restart `pnpm dev` |
| AI error 404 "not found" | Old `gemini-2.5-*` models are closed to new keys. Use the default, or set `GOOGLE_MODEL=gemini-3.5-flash-lite` |
| Scan is slow, or says rate limit / 429 | Free Gemini allows about 15 requests a minute and ~500 a day. The scan paces itself; just let it finish, or try later |
| Builder card link shows 404 | Card switch is off, not saved yet, or `SUPABASE_SERVICE_ROLE_KEY` is missing |
| `ERR_PNPM_IGNORED_BUILDS` | Run `pnpm approve-builds esbuild` (already configured in `pnpm-workspace.yaml`) |
| Cron returns 401/503 | `CRON_SECRET` differs between Vercel and GitHub, or is unset |


> **Privacy note:** Google may use free-tier Gemini API data to improve its products. Your CV and profile text are sent to the AI. If that matters to you, use a paid key or the Vercel AI Gateway with billing.
