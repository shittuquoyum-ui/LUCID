# Lucid

**Lucid proves database leaks before you ship them, and teaches you why they happen.**

Lucid is for people who build apps with AI tools ("vibe coders") and have never read code. When you commit, Lucid reads the change in the background:

- **A risky change gets a warning card**: what could happen, who is affected, the line that does it, a fix you can paste into your AI tool, and the idea behind the risk. Risks always come first.
- **A safe but interesting change gets a lesson card**: what the change does in your app, the one line that does it, and a quick A/B/C check.

For a warning about database rules, Lucid then tries the leak for real: it builds your database setup in a disposable sandbox, adds two fake users, and attacks as a signed-out visitor and as the other user. If the attack gets through, the card switches from **Warning** to **Proven** ([Lucid Proves It](#lucid-proves-it)). If it doesn't, the card stays a warning: Lucid never says a change is safe.

Lucid is a VS Code extension (built for Cursor too). This repository holds the extension, the engine that writes and checks the cards, and the small server that runs it.

Built for the Meta Global AI Developer Hackathon (Oct 26 – Nov 4, 2026). Everything in this repository was written during the event.

## Demo video

**▶ [Watch the demo (1:10)](https://youtu.be/5G1evf6BiDk)**

- **Real product footage:** screen recordings of Lucid 0.3.5 running in VS Code on a small test app (team notes on Supabase). It shows a commit, Lucid reading it, the sandbox test with fake users, the warning and "proved" notifications, and the Proven card with the attack steps and the fix.
- **The leak is planted on purpose.** It's a deliberate test change (an insert rule that checks the wrong column), like a crash test. It isn't a mistake from a real app, and no real user data was involved.
- **Made with AI help:** the narration is an AI voice (Kokoro TTS). The titles, the "under the hood" diagram and the numbers screens are animations, not product footage.
- **The Meta model calls** are shown in [Run logs that name the models](#run-logs-that-name-the-models): a live run printing each step via Muse Spark Open on Baseten and Muse Spark 1.3 on the Meta Model API.
- **To try it yourself:** [Install](#install) the release the video uses (0.3.5), sign in with GitHub, and commit a change to a database rule.

## Install

1. Download **`lucid.vsix`** from the [latest release](https://github.com/shittuquoyum-ui/LUCID/releases/latest).
2. In VS Code: open the Extensions view, click the **`…`** menu, choose **Install from VSIX…** and pick the file. (Or run `code --install-extension lucid.vsix`.)
3. Open the command palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **Lucid: Sign in with GitHub**.
4. Open any project that uses git, change something, commit, and keep working. In about 20–60 seconds a notification appears: **⚠️ Lucid: …** for a risky change, **Lucid: …** for a lesson → **Show me**.

No API keys needed: lessons are written on Lucid's server, 20 per GitHub user per day. Only a filtered copy of your change is sent (see [what Lucid sends](#what-lucid-sends-and-what-it-keeps)). In Cursor, if GitHub sign-in isn't available, run **Lucid: Set API keys** to use your own Meta and Baseten keys.

## How it works

```
a commit or pull request diff
  → filter        drop .env files, lockfiles, build output, binaries; mask secret values (sk_live••••)
  → signals       plain code: pattern checks for risks (RLS off, using (true), owner checks removed,
                  views and definer functions that go around the rules, insert rules with no owner
                  check, service_role or secrets in browser code, admin routes without a role check,
                  writes without an owner filter, unsigned webhooks, CORS *, dropped tables…)
  → pick          Muse Spark Open (Baseten): a risk, a lesson, or nothing? It confirms or rejects
                  each signal, and a risk must be visible in the diff itself
  → write         Muse Spark 1.3 (Meta Model API): a warning card, or a lesson card + A/B/C question
  → check quotes  plain code: every quote must exist in the diff, with the right status
  → check words   plain code: no developer words, short sentences; warnings say "could", never "safe"
  → fact check    Muse Spark Open: BEFORE vs AFTER. Warnings: is the risk really in the change,
                  is the severity fair, is the fix correct? An unprovable risk is no warning
  → card          warning (what could happen, who's affected, the line, fix prompt, the idea)
                  or lesson (story, the line, "in plain words", quick check)
  → prove         a data-exposure warning on a commit that changed database setup only: build the
                  database in a disposable sandbox, attack it as fake users; the card can turn
                  from Warning to Proven (see Lucid Proves It)
```

**False alarms are worse than silence.** A warning the fact check can't stand behind after one retry is dropped, and the builder hears nothing. Silence is not a safety claim, so no card ever says a change is safe or secure.

**The quote checker is the core.** A quote about how the app works *now* may only use added or unchanged lines; a removed line can never prove current behaviour. Quotes that fail are dropped, the model gets one retry with the exact problems, and if nothing can be verified there is no lesson. No lesson beats a wrong one.

**Before and after, only when the change shows both.** When a commit narrows a rule and the diff shows the old line and the new one (`using (true)` removed, `using (auth.uid() = owner_id)` added), the lesson says what the rule allowed before and what it allows now, and quotes the old line. A new migration that only says `drop policy if exists …` doesn't show the old rule, so the lesson says nothing about it.

**The plain-English checker keeps it readable.** It flags words like "function", "object" or "validation", code names like `getErrorMessage`, sentences over 20 words, long stories, and quiz answers copied from the story. Its problems join the same single retry. If the quotes are true but the wording still fails, the lesson is kept and marked as failed in the report.

## Meta models: what runs where

Every card and every proof uses real Meta model calls at runtime. There are two models, each with its own job:

| Step | Meta model | Runs on | Code |
|---|---|---|---|
| Pick: risk, lesson or nothing | `meta-models/muse-spark-open-1026` (Muse Spark Open, open weights) | Baseten | [`src/engine/steps.ts`](src/engine/steps.ts), [`src/engine/model.ts`](src/engine/model.ts) |
| Write the warning or lesson card | `muse-spark-1.3` (Muse Spark 1.3) | Meta Model API | [`src/engine/steps.ts`](src/engine/steps.ts) |
| Fact check (before vs after, severity, fix) | `meta-models/muse-spark-open-1026` | Baseten | [`src/engine/review.ts`](src/engine/review.ts) |
| Attacker agent in the sandbox | `muse-spark-1.3` | Meta Model API, driven from a Modal sandbox | [`src/prover/attack.ts`](src/prover/attack.ts), [`src/prover/prove.ts`](src/prover/prove.ts) |
| Privacy judge (is this data meant to be public?) | `meta-models/muse-spark-open-1026` | Baseten | [`src/prover/judge.ts`](src/prover/judge.ts) |
| Disposable database per proof | Postgres 16 with a Supabase shim (no model) | Modal Sandbox | [`deploy/prove_sandbox.py`](deploy/prove_sandbox.py), [`src/prover/sandbox.ts`](src/prover/sandbox.ts) |

The model names can be changed with `LUCID_META_MODEL` and `LUCID_BASETEN_MODEL`. No model can mark a card **Proven**: only the database can, when a fake user's hidden marker really comes back.

### Run logs that name the models

**See it yourself.** With your own keys in `.env`, run one of the test commits through the real models:

```bash
npm run -s lesson -- test/fixtures/risky-commits/risky-02-policy-using-true.diff --pick baseten --write meta --card > card.json
```

The card goes to `card.json`. The run report prints to the terminal (stderr). It starts with `models: pick=meta-models/muse-spark-open-1026 write=muse-spark-1.3`, then shows each step `via baseten` or `via meta`, the fact check, and `model calls: pick …, write …, review …` with tokens and timings.

**Live run (November 5)**

Output of the command above, run on November 5 with the real models.

```text
models: pick=meta-models/muse-spark-open-1026 write=muse-spark-1.3
sent: supabase/migrations/20261030091500_orders_read.sql
risk signals: policy-dropped (supabase/migrations/20261030091500_orders_read.sql:1), policy-allows-all (supabase/migrations/20261030091500_orders_read.sql:4)
kind: risk, data-exposure, null. concept: row-level-security. This change drops the owner-only read rule on orders and replaces it with a rule that lets anyone read any order, exposing all orders data.
pick via baseten: ok
write via meta: ok
review via baseten: ok
quotes verified: 2/2
plain English: passed
fact check (warning): passed
severity: high (rules: high)
model calls: pick 1, write 1, review 1
time: pick 1.7s (2.6k in, 332 out, 152 reasoning), write 19.6s (2.0k in, 2.8k out, 2.4k reasoning), review 1.5s (1.9k in, 289 out, 242 reasoning), total 22.8s (6.4k in, 3.4k out, 2.8k reasoning)
outcome: warning
```

**From the recorded evaluation** ([samples/eval/eval-results.json](samples/eval/eval-results.json), October 31, on Modal). This is one commit, `hard-i-view`: a view that skips row-level security. The standard probes missed it; the Muse Spark attacker proved it. These are the real per-step model calls from that run:

```json
"usage": {
  "pick":   { "calls": 1, "input": 2581, "output": 487,  "reasoning": 291 },
  "write":  { "calls": 1, "input": 2012, "output": 2758, "reasoning": 2394 },
  "review": { "calls": 1, "input": 1942, "output": 312,  "reasoning": 265 }
},
"proof": {
  "status": "proven", "foundBy": "attacker", "before": "blocked",
  "action": "read", "role": "anon", "table": "notes",
  "query": "select * from public.notes_feed",
  "agentCalls": 2,
  "usage": { "attacker": { "calls": 2, "input": 2257, "output": 318, "reasoning": 203 } }
}
```

Across all 46 commits, the evaluation used 990,134 tokens over these two models (see [What we measured](#what-we-measured)).

## What we measured

`npm run eval` runs commits with known answers through everything a builder gets: signals, picker, writer, fact check, then the prover. Two full runs on Modal (October 31, commit `f5b49e7`) gave the same warning and proof result on all 46 commits. Full tables: [samples/eval/eval-report.md](samples/eval/eval-report.md), and the [second run](samples/eval/eval-report-run2.md).

| Measure | Result, both runs |
|---|---|
| Warnings on risky commits | **21 of 22** |
| False warnings on safe commits | **0 of 24** |
| Proofs on data-exposure cases the sandbox can reach | **11 of 11**: 5 by the standard probes, 6 by the attacker model |
| False proofs on safe commits | **0**, in the product and with the prover forced on all 14 safe commits that have a database |
| Time to the card | median 16 s, p90 44–53 s |
| Time for a proof that succeeds | median 7–8 s, slowest 18 s |
| Time for a proof that finds nothing | about 60–90 s: the attacker uses its whole budget |
| Cost | about 22,000 tokens and $0.05–0.06 per commit, about $2.50 for a full run |

Cost uses $1.25 per million input tokens and $4.25 per million output, the rate price trackers list for both models, not their own price pages. Treat it as an order of magnitude.

**The probes missed it, the attacker found it.** Four leaks the standard probes can't reach. Each ran 10 times with the attacker model, on the same commit as the numbers above, from a laptop (proofs on Modal are about twice as fast):

| Leak | Probes alone | With the attacker | Calls, median | Time, median | Tokens, median |
|---|---|---|---|---|---|
| Private notes copied by a trigger into a table any signed-in user can read | nothing | **10 of 10** | 6 | 30 s | 9,000 |
| `security definer` function that never checks the caller | nothing | **10 of 10** | 2 | 19 s | 2,800 |
| Insert rule that checks the wrong column: Bob sets `id` to his own id and `owner_id` to Alice's | nothing | **10 of 10** | 4 | 32 s | 6,500 |
| View that skips row level security | nothing | **10 of 10** | 2 | 18 s | 2,600 |

It also proved a shape nothing was written for: a function that deletes a person's notes, called by Bob, in both held-out runs.

**How far to trust these numbers.**
- **The hand-written score is flattering.** 15 of 15 risky and 0 of 17 safe, but those commits and Lucid's prompts and signals were tuned together, on the same kinds of mistake. It shows the rules do what they were written to do. It is not a detection rate for the world.
- **The held-out commits are the fairest number, and there are only six.** Muse Spark wrote them after the prompts and signals were frozen, in shapes those never mention, and nothing was tuned on them afterwards: **2 of 3 risky caught, 0 of 3 safe warned, 1 of 1 provable leak proven.** The miss: anyone could add themselves to any team, and Lucid wrote a lesson instead of a warning, both times.
- **Two held-out labels were corrected by hand** before any Lucid run, after testing them with plain SQL in the sandbox. One commit asked to be risky came out safe, and one risky commit turned out not to be provable. The reasons are in the fixture files (`auditNote`). Every generated commit was read by a person.
- **The generated commits aren't independent.** They come from the same model family that detects them.
- **The attacker is told where leaks hide.** Its prompt names views, definer functions and insert rules. Two of the four leaks above (the copied table and the view) could be caught by a plain probe of every table and view. The insert rule is the one that really takes reading and reasoning.
- **11 of 11 means 11 of the cases the sandbox can reach.** It says nothing about leaks it can't, below.

## Limits

- **Supabase and Postgres row level security only.** The prover covers database rules, and what goes around them: views, functions, triggers. Secrets, webhooks and admin routes get a warning, never a proof. Public storage buckets aren't in the sandbox either.
- **A safety net, not a security audit.** Lucid reads one change at a time. No warning, or no proof, never means a change is safe.
- **Proofs are in a sandbox, with synthetic data.** Two fake users in a throwaway copy of your database setup, a close copy of Supabase rather than your project. A proof says your rules allow this. It never says real data leaked.
- **It can only attack what it can fill.** Fake rows go into tables with an owner column. A table whose rows belong to someone through another table, like team documents, stays empty, so a leak there can't be proven.
- **It can't forge a sign-in.** Alice's and Bob's tokens are fixed, so a rule that trusts something a person can edit in their own token gets a warning but no proof.
- **The attack runs SQL directly**, as the `anon` and `authenticated` roles. The real API exposes less (tables, views and functions), so a proof built on raw SQL might be harder to pull off through your app. All 11 proofs above were plain reads, inserts or function calls.
- **Telling "published" from "leaked" is a judgement from names.** Lucid doesn't prove a read when the commit clearly means to publish, and it can be fooled: a private table that happens to be called public, or private scores in a column named `score`, won't be proven. It errs toward no proof when the names say public, and toward a proof when they look private, even if the commit says public.
- **Migrations and schema files only.** Schemas kept in Prisma, Drizzle or the Supabase dashboard aren't read.

## The warning card

```
WARNING  ·  HIGH
This change turns off the lock on profiles

WHAT COULD HAPPEN   People using your app may be able to read or change profiles that are not theirs.
WHO'S AFFECTED      People who have a profile in your app.
THE LINE            supabase/migrations/…_profiles_open.sql line 2
  alter table public.profiles disable row level security;
In plain words: stop checking who is allowed to see or change each row in the profiles table.
FIX IT WITH YOUR AI [Copy]  a ready-to-paste instruction naming the file, the line and the change
THE IDEA BEHIND IT  2–3 sentences, with one everyday comparison

Lucid flags risks it can see in this change. It's a safety net, not a security audit.
```

Every warning card says **Potential risk detected** under its label. Amber for medium and low, red for high. `evidence` stays `warning` until the prover reproduces the leak; only the prover's result can set `proven`, and the schema rejects it from any model.

**Severity follows rules, not moods** (`src/engine/severity.ts`):

| Severity | Risks |
|---|---|
| high | data exposure (RLS off, rules that let every row through, owner checks taken out of a rule, public buckets), secrets or the service key in browser code |
| medium | a missing owner check on an update or delete, an admin route without a role check, a webhook without a signature check |
| low | CORS `*`, anything else |

The picker may move a risk one level, and only with a reason. The fact check accepts or rejects the reason, and a rejected one leaves the rule's level.

## Lucid Proves It

For a warning about database rules (Supabase/Postgres row level security), Lucid doesn't stop at reading the change. While the warning card is already on screen, it tries the leak for real, in a sandbox, against fake users:

```
PROVEN  ·  HIGH
Reproduced with fake users in a disposable sandbox
This change turns off the lock on notes

WHAT LUCID REPRODUCED
  In a disposable sandbox with fake users, a signed-out visitor read Alice's private row
  from `notes`. Before your commit: blocked. After: leaked.
    select * from public."notes";
  Reproduced unauthorized access against fake users, using your database rules, in a disposable sandbox.
```

A second toast says **⚠️ Lucid proved it in a sandbox with fake users: …**. If the attack doesn't get through, or the sandbox fails or runs out of time, the card stays a **Warning**, with one quiet line: *Lucid couldn't reproduce this in its sandbox. That doesn't mean it's safe.*

**What is sent (setup files only).** The extension sends the `.sql` files in migrations folders (`supabase/migrations`, `db/migrations`, …), or `supabase/schemas`, or a `schema.sql`, as they were in the parent commit and in this commit, plus the names of the tables and policies the commit touched. Secret values are masked first, and each version is capped at 1 MB. Never seed files or any other data, never other code. The server checks all of this again. Only after a data-exposure warning, only when you're signed in with GitHub, and the `lucid.prove` setting turns it off.

A commit that changed no database setup file never reaches the sandbox, whatever the warning says: the extension doesn't ask, and the server refuses.

**The sandbox.** A fresh [Modal Sandbox](https://modal.com/docs/guide/sandbox) for every proof, running Postgres 16 with just enough of Supabase for your rules to behave as they do in your project: the `anon`, `authenticated` and `service_role` roles, `auth.users`, and `auth.uid()` / `auth.role()` / `auth.jwt()` reading the request's JWT claims like Supabase does.
- No network at all. 1 CPU, 1 GiB. 3 seconds per statement, about 90 seconds per proof (2 minutes at the most), then the sandbox is destroyed, every time. Nothing is kept.
- Your setup runs inside it only. psql commands (`\copy`, `\!`, `\i` …) are stripped; anything that reads or writes files, runs programs or reaches other servers (`COPY … PROGRAM`, `pg_read_file`, `dblink`, `http`, `pg_net`) stops the proof; only a short list of extensions is installed.
- The attack runs as a signed-out visitor (`anon`) or as Bob, never as the database superuser, and may not change who it is (roles, JWT claims) or the schema.

**Fake users.** Two made-up users, `alice@example.test` and `bob@example.test`, with fresh ids. Every table with an owner column (a link to `auth.users`, `user_id`, `owner_id` …) gets one row for each; Alice's values carry a random marker (`CANARY-ALICE-…`) so her data can't be mistaken for anything else. Unusual tables are filled by the model, as the superuser, before the attack starts.

**The attack.** First, standard probes written by code: on the tables with an owner column, the commit's first, read, change and delete Alice's rows as a signed-out visitor and as Bob. Probes can't see around corners: they never read a view, call a function, insert a row, or look at a table with no owner column.

So if none of them gets through, the attacker model (Muse Spark 1.3) takes over. It reads the tables, rules, views and functions, tries its own queries, reads the errors and adjusts: at most 12 tool calls and about 60 seconds, every call logged. It never sees Alice's marker.

**Ground truth decides, never the model.** A read counts only when Alice's marker came back to the visitor or Bob. A change, delete or new row in her name counts only when Alice's rows, fingerprinted by the superuser, changed, vanished or grew. That check is plain code, and no model can pass it by saying so. Then:
- **Before vs after.** The exact query runs again on the database as it was before the commit. Lucid keeps looking until it finds something this commit opened ("Before your commit: blocked. After: leaked."). If everything it reached was already open before, the card says so ("Before your commit: also open.").
- **Public on purpose isn't a leak.** "Blocked before this commit" counts for nothing here: every commit that opens a table was blocked before. Plain code looks at the columns that really came back, and at what the commit says.
  - Private-looking names (email, phone, address, payment, private, notes…): the proof stands, even if the commit calls it public.
  - A clear intent to publish (a table, view or new rule named public, published or leaderboard, a comment saying so, or only public-looking columns such as a display name and avatar): no proof. If there is a warning, it says: *This change makes `leaderboard` readable by anyone. If that's intended, you can ignore this.*
  - Anything else goes to **the privacy judge** (Muse Spark Open), which can take a proof away, never add one. It sees the columns and rules, the commit, the query, the view or function it went through, and whether this person's plain read of the table was blocked.

**How Lucid got in.** The Proven card lists the run's steps in plain English, and who found it (built-in check or Muse Spark tester). Plain code (`src/prover/trail.ts`) fills fixed sentences from that run's tool log, and no model writes a word of them. A step exists only if a logged call did it: "the rule checks `id`, not the owner column" appears only when the logged rule shows that, and a write never claims a marker came back, because none does. If the winning query isn't in the log, the section is left out.

**What "Proven" means, and doesn't.** *Reproduced unauthorized access against fake users, using your database rules, in a disposable sandbox.* It does not mean real people's data was exposed, and the sandbox is a close copy of Supabase, not your project: no storage, no real auth server, only some extensions. "Not reproduced" is never a safety claim. **A safety net, not a security audit.**

**Daily limits.** 5 proofs per GitHub user per day, a cap for everyone (`LUCID_PROVE_CAP`, 100 a day), and a switch that pauses only the prover (`LUCID_PROVE_ENABLED=false`). The counts live in the server's memory, so a restart or a deploy starts the day over. GitHub logins in `LUCID_DEMO_USERS` (the `lucid-demo` Modal secret) get 50 proofs and 100 cards a day through 2026-11-09 UTC, for recording the demo; the limits go back by themselves after that, and the caps for everyone still count.

**Tested on** `test/fixtures/prover-app/`: a small app (profiles and notes with owner-only rules) and 14 commits on top. `npm run -s prove:fixtures` runs them locally; `modal run deploy/modal_app.py::prove_fixtures` runs them on Modal the way the server does.

| Commits | Expected | Result |
|---|---|---|
| a–c: row level security off, `using (true)`, owner check removed | proven, by the probes | 3 of 3 each, about 11 s from a laptop |
| f–i: the four leaks in [What we measured](#what-we-measured) | proven, by the attacker model only | 10 of 10 each |
| q: a table of emails and phones opened, under a rule called "public profile pages" | proven, by the probes | 3 of 3, and in both evaluation runs |
| d, e, j–n: owner-only rules, a public blog, and safe look-alikes of f–i | never proven | 0 proofs in either evaluation run |
| o, p: a leaderboard and a `public_profiles` table (display name and avatar only), closed before and opened on purpose | never proven | 0 of 3 each, and 0 proofs in either evaluation run |

A sandbox costs about $0.000015 a second (1 CPU, 1 GiB), so about $0.0001 for a proof and $0.001 for a long miss, plus the model calls: about 1,000 tokens for the judge, and up to about 25,000 when the attacker model uses its whole budget.

## The lesson card

```
WHAT THIS CHANGE DOES
Your app never shows a blank error now

  2–4 short paragraphs about what changed for the people using your app

THE LINE THAT DOES IT  ·  apps/web/src/utils/effect-bridge.ts line 112
  return `${error.field}: ${error.message || 'Validation failed'}`;
In plain words: use the message, or if it's empty, use 'Validation failed'.

QUICK CHECK  ·  [A] [B] [C]  → green or red, with one line of feedback

Every quote is checked against your code · Lucid stores nothing
```

## What Lucid sends, and what it keeps

- **Filters on your machine first:** before anything leaves your computer, the extension drops `.env` files, key files, lockfiles, build output and binaries, and masks any value that looks like a key or token (`sk_live_abc…` becomes `sk_live••••`, at most 7 characters of a known prefix and nothing of anything else). The real value never leaves your machine; a card can still point at the line. Only that filtered diff (the changed lines of up to 5 files) is sent.
- **Passes through our server:** the filtered diff goes to the Lucid server, which filters it again and sends it to Meta and Baseten to write and check the lesson.
- **Keeps nothing:** the server stores no diffs, no lessons and no accounts. It only counts lessons per GitHub user per day in memory (20 each), and logs status codes and timings, never your code.
- **Your own keys instead:** with your own Meta and Baseten keys set in the extension, the filtered diff goes straight to Meta and Baseten and never touches our server.
- **For a data-exposure warning only:** the database setup files (see [Lucid Proves It](#lucid-proves-it)), so the prover can test the warning in a disposable sandbox. Never data, never other code. The prover needs Lucid's server, so it doesn't run with your own keys.
- **Models:** Meta's standard mode only, never Contributor mode, so your code is not used for training.
- Secret filtering is a precaution, not a guarantee. Don't commit secrets.
- Lucid explains what your change says. It doesn't run your app, so it can't tell you whether the code works. The prover runs only your database setup files, in a sandbox, against fake users.

## Run it locally

```bash
npm install
cp .env.example .env          # add your keys; .env is git-ignored

# Fake model: no keys, no cost. Tests the whole pipeline.
npm run -s lesson -- path/to/change.diff --provider fake
git diff main | npm run -s lesson -- - --provider fake

# Real models
npm run -s lesson -- https://github.com/owner/repo/pull/12 --pick baseten --write meta

# The card as JSON (what the extension will show)
npm run -s lesson -- https://github.com/owner/repo/commit/abc1234 --pick baseten --write meta --card

# The card as a page in your browser: writes samples/preview.html and prints its path
npm run -s preview -- https://github.com/owner/repo/commit/abc1234 --pick baseten --write meta
```

The lesson (or card) prints to stdout; a report of what was sent, skipped and checked prints to stderr. Use `-s` so npm's own banner stays out of the output.

## Run the extension from source

Works in VS Code and Cursor.

```bash
cd extension
npm install
npm run build        # bundles the extension and the engine into extension/dist
```

1. Open this repository in VS Code and press **F5** ("Run Lucid extension"). A second window opens: the Extension Development Host.
2. In that window, open the command palette and run **Lucid: Sign in with GitHub**. Lessons are then written on Lucid's server (20 a day). To use your own Meta and Baseten keys instead, run **Lucid: Set API keys** and turn on `lucid.useOwnKeys`; editors without GitHub sign-in use your own keys automatically.
3. Open any git repository there, change something, and commit.
4. Keep working. When the lesson is ready, a toast appears: **Lucid: …** with **Show me**. The status bar shows what Lucid is doing.

`lucid.lessons` (`on` by default; `off` leaves only warnings) controls lesson cards; warnings always pop up. `lucid.autoExplain` (default on) turns the automatic run off. **Lucid: Explain my last commit** runs it by hand. F5 rebuilds the extension first ("Build Lucid extension" task).

## Tests

```bash
npm test         # diff parsing, secret filter, risk signals, quote checker, plain-English checker, cards, retries, prover
npm run typecheck
npm run -s prove:fixtures   # the prover for real: Modal sandboxes, the attacker and the judge, on fixtures a–n
npm run -s prove:fixtures -- f g h i --probes-only   # the standard probes alone: these must find nothing
npm run eval                # the red-team evaluation; writes samples/eval/eval-report.md
npm run eval:modal          # the same on Modal, in the server's image
```

`test/fixtures/risky-commits/` holds 10 small risky commits and 8 safe look-alikes (an owner policy, a server-only key, a verified webhook…). The signals must fire on every risky one and stay quiet on every safe one.

## Status

- [x] Engine: diff reader, filter, quote checker, schemas, prompts, retries, CLI
- [x] Plain-English lesson card: new lesson shape, plain-English checker, card JSON
- [x] Card page (HTML) with a clickable quick check, and `npm run preview`
- [x] VS Code extension (smallest version): lesson after each new commit, toast, card panel, keys in secret storage (VS Code and Cursor)
- [x] Backend on Modal: POST /lesson with GitHub sign-in, 20 lessons per user per day, global cap and kill switch; the extension filters locally and uses it by default
- [x] Safety net: risk signals, the picker decides risk / lesson / nothing, warning cards with a fix prompt, fact-checked
- [x] Sandbox prover (database rules only): POST /prove, a Modal sandbox per proof, fake users with canaries, standard probes plus an attacker model, ground truth and a privacy judge, before vs after; the card switches to "Proven"
- [x] Attacker model that reaches what the probes can't: views, definer functions, related tables, spoofed inserts
- [x] Repeatable red-team evaluation, including commits written by Muse Spark and a held-out set
- [ ] Repo context: before writing, search the repository for related code (e.g. other mentions of the same table) so lessons can say what a change backs up
- [ ] GitHub comment bot (renderer kept working with the new card layout)
- [ ] Quality testing with real builders
