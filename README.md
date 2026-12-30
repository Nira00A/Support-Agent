# Cobalt

A Windows desktop app for AI engineering interview preparation. It turns the
[AI Engineering from Scratch](https://github.com/rohitg00/ai-engineering-from-scratch)
curriculum into a daily plan, a level map and interview practice, and it tracks
job applications in one place. It works offline, and your data stays on your PC.

## Install

1. Download `Cobalt-Setup` from the
   [latest release](https://github.com/Nira00A/Support-Agent/releases/latest).
2. Run it.
3. Windows shows a SmartScreen warning because the installer is not signed.
   Choose **More info**, then **Run anyway**.

## Update

Cobalt looks for a newer version when you open it and shows an **Update** button
at the top. Press it to download, then **Restart to update**. You can also use
**Settings > Updates**, or switch the check off there. A backup is saved first and
your progress is kept. The installer is not signed, so updates rely on GitHub's
secure connection and the checksum published with each release.

Every push to the default branch that passes the Windows build becomes a release.
Put `[skip ci]` in the commit message to push without one.

## What is in it

| Section | What it is for |
|---|---|
| Today | The day's plan along the path of the role you choose: the next lesson from its start, one from the core of the role, their questions, one daily question, deadlines and news |
| Learn | The roadmap as levels with three stars each, My paths with every role you have chosen and its progress, a full path from scratch to advanced for all six roles with what connects them, YouTube courses you watch in the app, your starred hackathons, and notes |
| My maps | Roadmaps you draw by dragging lessons, topics, links and notes |
| Practice | 922 interview questions, spaced reviews, playlists, LeetCode lists, and 51 exercises that open in your editor |
| Compete | AI hackathons with a filter for prize money, ideas that never repeat earlier ones and a canvas to draw your workflow, and a calendar with a bar for everything that runs over days |
| News | AI news once every 24 hours with a dated summary, and a library of the past days |
| Jobs | Every application, grouped by job site, with CSV import and export |
| Settings | Role, dates, daily time, theme, editor, data folder and every connected app |

Every lesson, question, video and article has a note. Notes are Markdown files with
`[[links]]` and `#tags`, so Obsidian can open the same folder.

## Connected apps

All of these are optional. Each one has a switch or a **Disconnect** button in
**Settings > Connected apps**.

**The agent** answers in the bottom right corner or, with **Full height**, down the
right fifth of the window. It also writes the news summary, hackathon ideas and new
problems. Choose who that is at the top of the chat. Each one uses a program on your
PC and your own plan, so there are no API credits to buy:

| Agent | Program | Install in PowerShell | Then run |
|---|---|---|---|
| Claude | Claude Code | `irm https://claude.ai/install.ps1 \| iex` | `claude auth login` |
| GPT | Codex CLI, with a ChatGPT plan | `irm https://chatgpt.com/codex/install.ps1 \| iex` | `codex login` |
| Gemini | Antigravity CLI, with a Google account | `irm https://antigravity.google/cli/install.ps1 \| iex` | `agy` |
| DeepSeek or any local model | Ollama | `winget install Ollama.Ollama` | `ollama pull deepseek-r1:8b` |

Cobalt never sees a password, and refuses a Claude or Codex sign-in that is charged
per use. It gives no agent permission to change files or run commands. Claude can read a folder with
your progress and notes. The others get only the parts that fit your question. What
an agent reads goes to its company under your account, except with a model that runs
on your PC, and Settings can leave out notes and jobs.

**LeetCode** needs only your public username. Cobalt then ticks off problems you
have solved. A session cookie is optional and gives your full history. It is
encrypted on your PC and sent only to leetcode.com.

**YouTube, news and hackathon sites** are read without an account.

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
development questions and 200 of the interview questions were written for Cobalt.
[NeetCode](https://github.com/neetcode-gh/leetcode) lists are used under the MIT licence.
