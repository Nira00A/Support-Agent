# Cobalt

A Windows desktop app for AI engineering interview preparation. It turns the
[AI Engineering from Scratch](https://github.com/rohitg00/ai-engineering-from-scratch)
curriculum into a daily plan, a level map, interview practice and timed mock interviews, and it tracks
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
| Today | What to do next, then the day's plan along the path of the role you choose, starred problems that are due again, one daily question and what is coming up |
| Learn | The roadmap as levels with three stars each, where two stars move the pointer to the next lesson and nothing is ever locked, My paths with every role you have chosen and its progress, a full path for all six roles, YouTube courses you watch in the app, starred hackathons, notes, and AI news once every 24 hours |
| My maps | Roadmaps you draw by dragging lessons, topics, links and notes |
| Practice | 974 interview questions, spaced reviews, playlists, LeetCode lists, 51 exercises that open in your editor, and one place for everything you starred to do again in 2, 3 or 7 days and for the weak points you have not fixed yet |
| Interview | Timed mock interviews with follow-up questions and a score, system design rounds with a drawing board, take-home assignments done in your own editor, how ready you are for a junior, mid-level or senior job, and day-by-day plans made from a job description |
| Compete | AI hackathons with a filter for prize money, ideas that never repeat earlier ones and a canvas to draw your workflow, and a calendar with one row for each hackathon, roadmap stage, course, interview and event |
| Jobs | Every application grouped by job site, your resume shown as you made it, what an agent makes of it, open jobs on the web that fit it, one job checked against it, and LinkedIn posts with a picture |
| Settings | Role, dates, daily time, theme, editor, data folder and every connected app |

Every lesson, question, video and article has a note, in a panel below the page like the
terminal of a code editor. <kbd>Ctrl</kbd>+<kbd>&#96;</kbd> opens and folds it, and its top edge can be dragged.
Code that you paste into a note becomes a block coloured in its own language, with a Copy
button. <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd> pastes it as plain text. The arrow in
front of a heading collapses what is under it, in notes and in lessons.

Notes are Markdown files with `[[links]]` and `#tags`, so Obsidian can open the same folder.

## Split screens

Up to four pages can be open at once, in halves and quarters as in Windows.

| To do this | Do this |
|---|---|
| Choose the place | Drag any link, such as **Interview** in the bar, over the window. Cobalt suggests a place and shows where it will land |
| Pick it from a menu | Right-click the link |
| Let Cobalt place it | Press the mouse wheel on the link |
| Start with an empty screen | <kbd>Ctrl</kbd>+<kbd>&#92;</kbd>, or the split button in the bar. It suggests pages that go well with what is open |
| Move a screen | Drag its title bar, or right-click it. Dropped in the middle of another, the two change places |
| Change the sizes | Drag the line between them. A double-click makes them even |
| Go to a screen | Click it, or press **Ctrl+1** to **Ctrl+4** |

The bar and the back button work in the screen you are using. A note can have a screen of
its own, and everything is there again after a restart. The screens hold Cobalt's own
pages. To put a browser beside them, use the snapping of Windows.

## Connected apps

All of these are optional. Each one has a switch or a **Disconnect** button in
**Settings > Connected apps**.

**The agent** answers in the bottom right corner or, with **Full height**, down the
right fifth of the window. It is also your interviewer, and writes the news summary,
hackathon ideas, new problems, company plans and posts. Choose who that is at the top of the chat or beside any button that asks an agent. Down the right side it takes a fifth of the window, and you can drag its edge out to half. Only connected ones are offered, and they are set up under **Agents**. Each one uses a program on your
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
on your PC, and Settings can leave out notes and jobs. Email addresses, phone numbers and
links are taken out of a resume before an agent reads it.

Claude and GPT can also search the web for jobs that fit your resume. Cobalt then opens
the searches of the job sites for the others, because their programs offer no search
that runs without asking. It never signs in to a job site or applies for you.

**LeetCode** needs only your public username. Cobalt then ticks off problems you
have solved. A session cookie is optional and gives your full history. It is
encrypted on your PC and sent only to leetcode.com.

**LinkedIn** posts are written by the agent from what you learned, the way you ask,
with a picture that Cobalt draws and your own screenshots. Cobalt copies the text and
opens LinkedIn, and you post it yourself. It never signs in to LinkedIn.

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
