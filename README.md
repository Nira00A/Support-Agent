# Cobalt

A Windows desktop app for AI engineering interview preparation. It turns the
[AI Engineering from Scratch](https://github.com/rohitg00/ai-engineering-from-scratch)
curriculum into a daily plan, a level map and interview practice, and it tracks
job applications in one place. It works offline, and your data stays on your PC.

## Install

1. Sign in to GitHub, open the latest successful run under **Actions > Build**,
   and download `Cobalt-Setup` from the foot of that page. GitHub keeps it for
   90 days; after that, run the workflow again.
2. Unzip it and run the installer.
3. Windows shows a SmartScreen warning because the installer is not signed.
   Choose **More info**, then **Run anyway**.

To update, run a newer installer. Your progress is kept.

## What release 1 does

| Section | What it is for |
|---|---|
| Today | The day's plan, a year of activity, next steps for applications, a daily log |
| Roadmap | Your role's lessons as levels, with stars for notes, quiz and interview questions |
| My maps | Roadmaps you draw by dragging lessons, topics, links and notes |
| Practice | 722 interview questions, spaced reviews, and 51 exercises that open in your editor |
| Applications | Every application, grouped by job site, with CSV import and export |
| Settings | Role, interview date, daily time, theme, editor and data folder |

LeetCode, Claude, news, notes and papers follow in later releases. The
[design](docs/superpowers/specs/2026-12-29-cobalt-design.md) has the full plan.

## Your data

Everything is in one folder, `C:\Users\<you>\Cobalt` at first. **Settings > Change
location** moves it to another folder or drive and checks every file on the way.
A backup is made each day you open the app, and 14 are kept.

Exercises need [Python](https://www.python.org/downloads/) and NumPy:

```
python -m pip install numpy
```

## Develop

Needs Node 24 and Git.

```
npm ci
npm run content     # builds the curriculum from its pinned commit
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run e2e` | Drives the real app |
| `npm run typecheck` | Type checks |
| `npm run dist` | Builds the Windows installer, on Windows |

## Credit

Lessons, quizzes, exercises and most interview questions are by Rohit Ghumare and
contributors, under the MIT licence, which ships with the app. The 180 software
development questions were written for Cobalt.
