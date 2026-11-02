# Lucid

**You shipped it. Now see it.**

Lucid is for people who build apps with AI and have never read code. Every time you commit, Lucid reads your change in the background and, when it's ready, shows you a card beside your code.

**A risky change gets a warning** (⚠️, amber, or red when it's serious): a policy that lets every row through, a lock turned off, a master key in browser code, a delete that never checks who owns the item. The card says:

- **What could happen** and **who's affected**, in plain words
- **The line** that does it, quoted from your change
- **Fix it with your AI**: a ready-to-paste instruction for Cursor, Claude Code or Lovable, with a Copy button
- **The idea behind it**, so you know why it happens

**Any other change worth understanding gets a lesson**: what it does in *your* app, the line that does it, and a quick A/B/C check.

You never have to ask. Commit, keep working, and the card comes to you. Lucid flags risks it can see in a change. It's a safety net, not a security audit: when it says nothing, that doesn't mean a change is safe.

## Getting started

1. Install Lucid.
2. Open the command palette (`Ctrl+Shift+P` / `Cmd+Shift+P`) and run **Lucid: Sign in with GitHub**.
3. Open any project that uses git, change something, and commit.
4. Keep working. When the card is ready, a message appears: **⚠️ Lucid: …** for a warning, **Lucid: …** for a lesson → **Show me**.

The **👁 Lucid** button in the status bar reopens your last card. While Lucid is reading, it spins and shows which step it's on.

## When Lucid proves it

For a warning about your database rules (row level security turned off, a rule that lets everyone read, an owner check taken out, a view or function that goes around the rules), Lucid goes one step further while you keep working. It builds your database setup in a disposable sandbox, adds two fake users, Alice and Bob, and tries to reach Alice's rows as a signed-out visitor and as Bob. First with plain attempts, then with an AI attacker that reads your rules and looks for a way around them.

- **If it gets through**, the card switches from **Warning** to **Proven** and a second message appears: **⚠️ Lucid proved it in a sandbox with fake users: …**. The card shows what happened, for example *"a signed-out visitor read 1 of Alice's private rows from `notes`. Before your commit: blocked. After: leaked."*, the exact query, and **How Lucid got in**: the steps of that run in plain English, taken from its own log, and whether a built-in check or the Muse Spark tester found it.
- **If it doesn't, or the sandbox has a problem**, the card stays a warning, with one quiet line: *Lucid couldn't reproduce this in its sandbox. That doesn't mean it's safe.*

"Proven" means: reproduced unauthorized access against fake users, using your database rules, in a disposable sandbox. It never means real people's data was exposed. Up to 5 sandbox tests a day.

## Honest by design

- **Every quote is checked against your code.** If the writer quotes a line that isn't in your change, the line is dropped. If nothing can be verified, you get no card rather than a wrong one.
- **A second model fact-checks every card** against what your change actually did before and after. A warning must show the risk in your change itself, phrase what could happen as a possibility, and give a correct fix. A warning it can't stand behind is dropped: a false alarm is worse than silence.
- **Lucid explains what your change says.** It doesn't run your code, so it can't tell you whether the code works.

## What Lucid sends, and what it keeps

- **Filtered on your computer first.** Before anything leaves your machine, Lucid drops `.env` files, key files, lockfiles, build output and images, and masks anything that looks like a password, key or token (`sk_live••••`). The real value never leaves your machine. Only that filtered change is sent.
- **Through Lucid's server to the AI models.** The filtered change goes to Lucid's server, which filters it again and asks Meta's and Baseten's models to write and check the card.
- **For a database-rules warning only: your database setup files.** The `.sql` files in your migrations folders (or `supabase/schemas`, or `schema.sql`), as they were before the commit and after it, with secret values masked, 1 MB at most. Never seed files or any data, never other code. They run only inside a sandbox with no network, which is destroyed after the test.
- **Nothing is kept.** The server stores no code, no cards, no setup files and no accounts. GitHub sign-in is only used to count cards (20 per person per day) and sandbox tests (5).
- Secret filtering is a precaution, not a guarantee. Don't commit secrets.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `lucid.lessons` | on | Lessons about changes that carry no risk. Set to off and only warnings pop up. |
| `lucid.prove` | on | Test warnings about database rules in Lucid's sandbox. Sends your database setup files only (migrations, schema.sql), before and after the commit; never data or other code. |
| `lucid.autoExplain` | on | Explain each new commit automatically. Turn off to only use **Lucid: Explain my last commit**. |
| `lucid.useOwnKeys` | off | Use your own Meta and Baseten keys (**Lucid: Set API keys**) instead of Lucid's server. Your filtered change then goes straight to Meta and Baseten. |
| `lucid.serverUrl` | Lucid's server | Where cards are written when you're signed in with GitHub. |

If your editor has no GitHub sign-in, Lucid uses your own keys automatically.

## Commands

- **Lucid: Sign in with GitHub**
- **Lucid: Explain my last commit**: run Lucid by hand on your latest commit
- **Lucid: Show last lesson**
- **Lucid: Set API keys**: keys are kept in your editor's secret storage, never in settings or files

Lucid only reacts to commits you make. Switching branches, pulling or rebasing doesn't trigger it.
