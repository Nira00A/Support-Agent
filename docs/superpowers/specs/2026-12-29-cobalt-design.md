# Cobalt: design

Status: approved on 2026-12-29 with the improvements listed below. "Cobalt" is a
working title.

**Improvements added at approval:** a job applications section, a movable data
folder, a level-map roadmap, a drag-and-drop roadmap builder, full news articles
saved in the app, and no coding inside the app.

## 1. Intent

A Windows desktop app, for one person, that turns the
[ai-engineering-from-scratch](https://github.com/rohitg00/ai-engineering-from-scratch)
curriculum into a daily interview-preparation routine. It brings together the
curriculum, LeetCode, AI news, papers, system design, notes and Claude, and it
records what was done each day.

**Why:** interviews come first. The full curriculum is about 1,210 hours, so the
app must choose what matters for a role and a date, then show whether the plan
is on track.

**Success looks like**

- Opening the app answers "what do I do today?" without any planning.
- Every lesson, quiz, LeetCode solve and note shows up in the activity grid
  without being logged by hand.
- Weak interview topics are visible and come back until they are fixed.
- No AI credits are bought. Claude runs through the owner's own Claude Code.

### Goals

1. Role-based roadmap with the original notes, exercises, quizzes and interview
   questions in each section.
2. GitHub-style activity grid and a daily log.
3. LeetCode roadmap that notices solved problems by itself.
4. AI news, fetched once a day and then fixed, plus a month-by-month archive of
   new architectures covering the last five months.
5. Paper recreation workspaces.
6. System design notes and guided workflows.
7. Obsidian-style notes.
8. A daily technical question that builds software development skills.
9. Claude inside the app, running through the owner's Claude Code.
10. One place for job applications across Naukri, LinkedIn and other sites.
11. Roadmaps that feel like a game map, plus roadmaps the owner draws.

### Non-goals

- Multiple users, accounts, cloud sync or a mobile version.
- macOS and Linux installers.
- Writing or running code inside the app. Code is written in the owner's own
  editor, such as Antigravity.
- Submitting to LeetCode, or applying to jobs automatically.
- Obsidian plugins or canvas files.
- GPU training. Paper recreations are small-scale.
- The curriculum's certification tracks and translations.

### Anti-goals

- A tracker that needs more upkeep than studying.
- Silent use of the Pro quota.
- AI-written content that looks like it came from the curriculum.
- Losing notes or progress.

## 2. Constraints

| Constraint | Effect on the design |
|---|---|
| Claude Pro only, no API key | Claude runs through the installed Claude Code program. Its use counts toward the normal Pro limits. |
| Anthropic's terms bar apps from offering Claude login to other users, and do not address personal apps | The app never shows a Claude login, never reads or stores Claude credentials, and is for the owner's use only. |
| The GitHub repository is public | No personal data, username, cookie, notes or progress in the repository, the installer or the logs. |
| LinkedIn bans tools that scrape or automate its site and can restrict accounts. No official Naukri interface for a job seeker's applications was found. | The app never signs in to, scrapes or automates a job site (section 9a). |
| No code-signing certificate | Windows SmartScreen warns on first install. |
| Development happens on Linux | Windows behaviour is tested on GitHub's Windows machines, then by the owner. |

## 3. Approaches

| Approach | For | Against |
|---|---|---|
| **Electron (chosen)** | Claude Code's terminal and the LeetCode MCP server both fit a Node app directly. Mature Windows installers and tests. | Larger download and more memory. |
| Tauri | Small download, low memory. | Still needs Node bundled for the LeetCode server, plus a Rust layer for processes and the terminal. |
| Local website | Simplest to build. | Not a real desktop download. Weak access to Claude Code, files and secure storage. |

The owner approved Electron, Windows and the build order in section 12.

## 4. Architecture

```
┌──────────────────────────── Interface (sandboxed) ──────────────────────────┐
│ Today │ Roadmap │ My maps │ Practice │ Applications │ LeetCode │ News        │
│ Papers │ System design │ Notes │ Claude     Lesson figures (isolated frame) │
└──────────────────────────────────┬──────────────────────────────────────────┘
                 preload bridge: typed, validated, allow-listed calls
┌──────────────────────────────────┴──────────────────────────────────────────┐
│ Main process                                                                │
│ content │ planner │ progress │ jobs │ news │ leetcode │ storage │ claude     │
└────┬─────────┬──────────────────────────┬───────┬──────────┬────────┬───────┘
 content     SQLite                     feeds   LeetCode   data     Claude
 pack        (progress, caches)                 MCP server folder   Code
```

- **Stack:** Electron, TypeScript, React, Vite, Electron's built-in
  SQLite (`node:sqlite`), Zod, React Flow, CodeMirror 6, Vitest, Playwright. No
  native add-ons, which keeps the Windows build simple.
- **Layout:** `src/main` (one folder per service), `src/preload`,
  `src/renderer` (one folder per screen), `src/shared` (message schemas and
  types), `content/` (material written for this app), `tools/` (importer).
- **Rule:** the interface never touches files, the network or processes. Each
  service has one public interface and can be tested without Electron.

### Where data lives

Everything the owner creates sits in **one folder**, `C:\Users\<name>\Cobalt` at
first:

```
Cobalt\
  cobalt.db      progress, plan, applications
  daily\         daily log, one Markdown file per day
  notes\         notes
  roadmaps\      roadmaps drawn in the app
  exercises\     exercise folders opened in the editor
  papers\  news\  backups\
```

It is not placed in Documents, because Windows often syncs that folder to
OneDrive, and syncing a live database can damage it.

**Moving the folder.** Settings has "Change location". The app:

1. refuses a target inside the current folder, one that is not empty, or one
   without enough space
2. closes the database and copies everything
3. compares every copied file with the original
4. switches to the new folder
5. sends the old folder to the Recycle Bin

If any step before 4 fails, the original stays in use and untouched. If a chosen
folder already holds Cobalt data, the app offers to use it as it is.

If the folder is missing at start, for example on an unplugged drive, the app says
so and offers to retry or choose a folder. It never starts empty by itself.

Two things stay outside the folder: a small file recording where it is, and the
LeetCode cookie, which Windows encrypts for this account only. Uninstalling or
updating never deletes the folder.

## 5. Curriculum content

A build tool turns a **pinned commit** of the curriculum
(`9aea51d1da44431424bd1198e59ce25a63db3a5a`) into the content pack. Updating the
curriculum is a deliberate change of that commit, with the differences reviewed.

What it includes: 542 lessons, 392 quizzes, 482 interview questions, 60
scenarios, 51 exercises, role paths, cheatsheets, images, and the scripts behind
the lessons' 553 interactive figures.

Known irregularities the importer must handle:

- Quizzes come in two shapes: an object with `questions`, and a bare list. Both
  become one internal shape. Unknown shapes fail the build.
- 150 lessons have no quiz (section 8).
- 332 lessons have no directly linked interview question (section 6).
- Lessons use Mermaid, maths, `figure` blocks and relative images.
- The inference engineer role has interview cards but no lesson path, so it is
  not offered as a role.

Lesson ids are their folder paths. If an update removes a lesson, its progress
is kept and shown as retired. The curriculum's MIT licence and author credit
ship with the app and appear in About.

**Lesson figures** run the original scripts in an isolated frame with no access
to the app or the network. A figure that fails shows its name and a link to the
online lesson. Proving this works is an early task in release 1.

## 6. Roadmap and daily plan

### First run

1. Choose a role. Default: Applied AI Engineer.
2. Choose a question level: up to 2 (working), 3 (senior) or 4 (staff).
   Default: 3.
3. Set an interview date (optional) and minutes per day (default 120).
4. Take the placement quiz, or skip it.

Everything can be changed later without losing progress.

**Placement quiz:** 20 questions, four from each of software engineering, maths,
ML basics, deep learning and LLM basics. Scoring below 3 of 4 in an area adds up
to five foundation lessons for it. Skipping adds none.
Questions come from the curriculum's existing quizzes; the software engineering
ones use its setup lessons.

### Completing a section

A lesson is complete when all that apply are done:

- the notes were read to the end
- its quiz scores at least 80%
- its three interview questions are answered and rated

**Every section gets three interview questions.** The curriculum links questions
directly to only 210 of its 542 lessons, and 119 of those have three or more. So
each section uses its linked questions first, then fills up to three from the
interview topic that matches the lesson. That lesson-to-topic map is a reviewed
data file in this repository. Setup lessons, which match no interview topic, draw
on the software development question set. The import fails if any lesson ends up
with fewer than three.

Nothing is locked. Lessons can be opened in any order, and one can be marked as
already known, which is recorded separately from completion.

### Level map

The roadmap is a winding path of numbered levels, like a Candy Crush map. Each
level is a lesson, and each stage of the role path is a stretch of the map with
its own banner. A level earns one star each for notes, quiz and interview
questions; lessons without a quiz have two. The map opens at the current level.
A plain list of all 20 phases is one click away.

### My maps

A drag-and-drop canvas for drawing roadmaps. Nodes can be a lesson, an interview
topic, a link or free text. They can be moved, connected, coloured and ticked off,
and lesson nodes show live progress. A new map can start empty or from the current
role path. Each map is one file in `roadmaps\`.

### Workload

For Applied AI Engineer, by the curriculum's own time estimates:

| Work | Up to level 2 | Up to level 3 | Up to level 4 |
|---|---|---|---|
| 12 lessons | 15 h | 15 h | 15 h |
| Interview questions | 209, 29 h | 315, 53 h | 356, 68 h |
| 150 LeetCode problems at 30 min | 75 h | 75 h | 75 h |
| **Total** | **119 h** | **143 h** | **158 h** |

### Planning rules

- Each day's time is split 35% lessons, 30% interview questions including
  reviews, 30% LeetCode and 5% daily question. Unused time in one category moves
  to the others.
- Due reviews come before new questions.
- The day's plan is fixed when first opened. Missed work is spread over the
  remaining days, and the next day never exceeds the daily limit.
- If the work does not fit before the date, the app says by how many hours. It
  then drops work in this order: level 4 questions, hard LeetCode problems,
  level 3 questions. Dropped items stay available.
- With no date, the plan has no deadline and shows an estimated finish.

LeetCode takes no part in the plan until release 2; its share is split across
the other categories until then.

### Exercises

There is no code editor in the app. "Open in editor" creates a folder for one of
the 51 exercises with the problem, a starter file and the curriculum's own checks,
then opens it in the chosen editor. Antigravity, VS Code and Cursor are detected,
and any other editor can be set by hand.

Running `python check.py` there prints the results and saves them, and the app
picks up a pass by itself. This needs Python and NumPy on the PC. Exercises are
optional and never block a level.

## 7. Activity grid and daily log

One append-only event list feeds the grid, streak and statistics.

| Event | Points |
|---|---|
| Lesson completed, paper stage completed | 3 |
| Exercise passed, LeetCode problem accepted, mock interview finished | 2 |
| Lesson read, quiz passed, interview question answered, daily question answered, daily log written, job application sent | 1 |

- The four shades start at 1, 3, 6 and 10 points in a day.
- Opening the app earns nothing. The same event on the same item counts once per
  day.
- A streak is consecutive days with at least one point. Today does not break it
  until the day ends.
- Days follow the PC's local date at the time of the event and do not move if
  the time zone changes later.
- LeetCode solves use their real solve time, so they can fill in earlier days.
- Clicking a day shows its events and its log.

The **daily log** is a Markdown file per day, `daily/YYYY-MM-DD.md`, so it also
appears in Notes.

## 8. Interview practice

- **Question bank:** filtered by role, topic, level and kind. The learner answers
  first, then sees the model answer, follow-ups and common wrong answers, and
  rates the attempt as missed, shaky or solid.
- **Reviews:** a missed or shaky question returns after 1, 3, 7 and 21 days. A
  solid answer moves it forward; anything else returns it to day 1. After a solid
  answer on day 21 it is retired.
- **Weak topics:** each topic shows its share of solid answers over the last 20
  attempts. Fewer than 5 attempts shows as "not enough data".
- **Daily question:** one a day from a set of 180 written for this app. It covers
  databases, APIs, concurrency, networking, testing, debugging, security, Git,
  operating systems and code design. No repeats until all are used.
- **Mock interview (release 2):** Claude runs a 20, 45 or 60 minute round on a
  chosen topic. It asks follow-ups, then grades against the model answer with
  the evidence for each mark. Grading happens only when asked.

**Missing quizzes.** From release 2, the learner can ask Claude to write a quiz
for a lesson without one. It is made from that lesson's text, checked for shape,
saved for good and labelled "Written by Claude". Until then, the quiz step does
not apply to those lessons. Two lessons on the Agentic path are affected and none
on the Applied path.

## 9. LeetCode

- **Roadmap:** 150 problems grouped by pattern and ordered by difficulty,
  selected for this app. It stores the title, link, difficulty and pattern only.
  Problem statements stay on LeetCode, and problems open in the browser.
- **Sync:** the app runs a pinned, bundled copy of
  [`@jinzcdev/leetcode-mcp-server`](https://www.npmjs.com/package/@jinzcdev/leetcode-mcp-server)
  (1.5.1) and asks for recent accepted submissions. It syncs on opening, when
  the window regains focus (at most every 5 minutes), and on request.
- **Username only:** enough for recent solves. A busy gap between openings may
  miss older ones.
- **With the session cookie (optional):** reads full solved history. The cookie
  is effectively a login, so it is encrypted, passed only to that server's
  environment, never logged, and never given to Claude.
- Problems outside the roadmap still count in the activity grid.
- A solved problem asks for a one-line note on the key idea and enters the same
  review schedule as interview questions.
- If LeetCode is unreachable or changes, the last sync time is shown and
  problems can be ticked off by hand.

## 9a. Applications

One table for every job application, grouped by site, such as everything sent
through Naukri and everything sent through LinkedIn.

- **Sites:** Naukri, LinkedIn, Indeed, Instahyre, Wellfound, Foundit and Company
  site to start. Sites can be added, renamed and removed.
- **Columns:** company, role, site, status, applied date, next step and its date,
  location, link, contact and notes.
- **Statuses:** saved, applied, assessment, interview, offer, rejected, withdrawn.
- **Finding jobs:** type a role and city once and open that search on every chosen
  site in the browser, where the owner is already signed in.
- **Adding:** paste a job link and the site is recognised from its address.
- **Importing:** LinkedIn's official data export includes a list of jobs applied
  for, which the app reads. Any other CSV with a company column also works.
  Duplicates are skipped.
- **To do:** next steps that are due appear on Today. An application with no news
  for 10 days suggests a follow-up.
- The table can be exported to CSV.

**Why it does not connect directly.** LinkedIn's rules ban tools that scrape or
automate its site, and breaking them can get an account restricted. No official
way to read a Naukri account's applications was found. Losing either account
during a job search would cost more than the typing saves.

Release 2 adds "paste a job description", where Claude fills in the row, and
tests reading application confirmation emails with the owner's permission.

## 10. News and architecture archive

### Daily feed

- Sources: arXiv, Hugging Face Daily Papers and blog, Hacker News, and the
  OpenAI, Google DeepMind and Anthropic news pages. Sources are a list in
  settings.
- On the first opening each local day, sources load in parallel with a 10 second
  limit each. Items are de-duplicated and ranked by recency, source and how many
  sources carry them. The top 15 become the edition.
- Claude writes one summary per edition. This is the **only automatic use of the
  Pro quota** and can be turned off. Without Claude, the edition shows titles
  and source excerpts.
- Each article is saved in full as readable text, so it can be read inside the app
  and offline, with a link to the original. Sites that block this, or need a
  subscription, show the excerpt and link instead.
- Once saved, an edition never changes. Past editions can be browsed.
- If every source fails, the previous edition is shown with its date and a retry
  button. If some fail, the edition says which.

### Architecture archive

- Five months at a time, newest first, with up to six architectures a month.
  Older months remain available.
- Candidates come from arXiv and Hugging Face by date. Claude chooses only from
  that list, so it cannot invent a paper, and each entry links to its source.
- The first fill asks before running, because it uses five Claude calls. A month
  is fixed once it ends.
- Each entry says what changed, why it matters, what it replaces and what to
  build. One click starts a paper workspace.

Feed text is untrusted. It is shown as plain text, and Claude reads it with all
tools turned off.

## 11. Notes, papers, system design and Claude

### Notes

- Plain Markdown files. Obsidian can open the same folder.
- `[[links]]`, backlinks, tags, search, quick open, graph view and live preview.
- "Add note" on any lesson, question, problem, paper or news item creates a note
  linked to it.
- Saves are automatic and replace the file in one step, so a crash cannot leave
  half a file. If another program changed the file, both versions are kept.
- Renaming a note updates links to it. Deleting moves it to the Recycle Bin.

### Papers

- Stages: read, explain the claim, derive the maths, implement, compare results,
  write up. Each stage has a template and earns activity points.
- Seeded with ten papers: Attention Is All You Need, GPT-2, ViT, LoRA, DDPM, RAG,
  Switch Transformer, speculative decoding, DPO and Mamba.
- Each paper has its own folder, opened in the editor like an exercise. Each states
  its small-scale target.

### System design

- The 22 AI system design questions are in the bank from release 1.
- Release 5 adds 15 classic problems written for this app, such as a rate limiter
  and a news feed.
- Guided workflow with a timer: requirements, estimates, API and data, high-level
  design, deep dive, failures and evaluation, then comparison with a model
  answer. Diagrams use Mermaid. Each attempt is saved as a note.

### Claude

Claude explains, quizzes, runs mock interviews, grades answers and summarises
inside the app, using `claude -p` with streamed replies and all tools turned off.
Coding with Claude Code happens in the editor, where it already works.

- **Login:** the owner signs in to Claude Code once, outside the app. The app
  only checks its status. If Claude is missing or signed out, the app shows how
  to fix it and everything else keeps working.
- **No accidental billing:** variables that would send Claude Code to a paid API
  or another provider are removed before starting it.
- **Quota:** one quick action at a time, cancellable. Results that do not change
  are cached. A counter shows today's calls. When the limit is reached, the app
  reports it and does not retry.
- **Context:** Claude is given the lesson or question on screen, plus the current
  role and weak topics.
- Prompts go through standard input, never the command line.

## 12. Releases

Each release is an installer that works by itself.

1. **Core:** installer, theme, movable data folder, first run, placement quiz,
   level map, My maps, quizzes, interview and system design questions, reviews,
   daily question, applications, activity grid, daily log, exercises opened in the
   editor, backups.
2. **LeetCode and Claude:** LeetCode roadmap and sync, Claude chat, mock
   interviews, quizzes for uncovered lessons, applications filled in by Claude.
3. **News:** daily feed with full articles, and the architecture archive.
4. **Notes:** full editor, links, backlinks, graph and search.
5. **Papers and system design:** paper workspaces, classic problems and the guided
   workflow.

Each release gets its own plan, written after the previous one is in use.

## 13. Look and feel

Inspired by Claude Code's terminal style, with blue as the accent. It uses its
own name and mark, not Anthropic's.

```
┌ cobalt ──────────────────────────────────────────────── 34 days left ┐
│ > Today          Tue 29 Dec                         streak 12 days   │
│   Roadmap                                                            │
│   LeetCode       ● Lesson     Retrieval-augmented generation  90 min │
│   News           ○ Interview  4 due, 3 new                    40 min │
│   Papers         ○ LeetCode   2 sliding window problems       60 min │
│   System design  ○ Question   What does an index cost you?     5 min │
│   Notes                                                              │
│   Claude         ░░▒▓░▒▒▓█▒░▒▓▓▒░░▒▓█▓▒░▒▒▓▓█▒▓                      │
└ ctrl+k search ─────────────────────────────────── claude ready ──────┘
```

- Near-black background, one blue accent, monospace for navigation, labels and
  code. Lesson text uses a readable proportional font.
- Dark theme first, with a light theme available.
- Everything works from the keyboard. Text meets WCAG AA contrast. Grid shades
  also show their numbers on hover and focus.

## 14. Production readiness

### Security

- Interface sandboxed, with context isolation on and Node access off.
- Every message to the main process is allow-listed and validated on arrival.
- Strict content policy with no remote scripts. Only `https` links open, and they
  open in the browser. Markdown is sanitised.
- Child processes start from fixed argument lists, without a shell.
- Dependencies are locked and checked in CI.

### Reliability

- Versioned database migrations, with a backup before each one.
- A daily backup keeps the last 14. Restore and full export are in settings.
- The database is checked at start. If it is damaged, the app offers the latest
  backup and never resets silently.
- Child processes end with the app. Only one copy of the app runs at a time.
- Offline, everything works except news, LeetCode sync and Claude.
- Local logs rotate and leave out note text, prompts and secrets. No telemetry.

### Targets

| Measure | Target |
|---|---|
| Open to usable Today screen | under 3 s |
| Open a lesson | under 300 ms |
| Search 1,000 notes | under 200 ms |
| Installer size | under 300 MB |

### Tests

- Unit tests for planning, reviews, streaks, dates, ranking and link updates.
- An importer test over the whole pinned curriculum: no lesson silently drops,
  and every lesson has three interview questions.
- Every exercise folder is created and checked with its reference solution.
- Moving the data folder is tested with failures at each step.
- Migrations tested from each earlier version.
- Claude, LeetCode and feeds tested with recorded stand-ins, covering signed-out,
  limit-reached, timeout and malformed replies.
- The installed app is opened and driven on Windows in CI for each release.

Real Claude, LeetCode and SmartScreen behaviour needs a short manual check on the
owner's PC, listed in each release's notes.

### Delivery

GitHub Actions builds the Windows installer. Updating means running a newer
installer; data stays in place. Automatic updates are left out while the
installer is unsigned.

## 15. Risks

| Risk | Response |
|---|---|
| Anthropic changes how subscriptions cover `claude -p` | All Claude use sits behind one service. The rest of the app does not depend on it. |
| LeetCode changes its unofficial interface | Pinned server, visible sync state, manual ticking. |
| A feed moves or closes | Sources fail separately and are a setting. |
| A lesson figure fails to draw | All 553 were drawn in an isolated frame without errors before the plan was written. A link is the fallback. |
| Typing in applications is tedious | Pasted links, LinkedIn import, and Claude filling rows in release 2. |
| The Pro quota runs out during study | One automatic call a day, a visible counter and cached results. |

News sources and LeetCode could not be reached from the development environment
while this was written. Their formats are checked at the start of the release
that uses them.

## 16. Left to the builder

Exact colours and fonts within section 13, database table details, internal
message names, ranking weights, and which 150 LeetCode problems and foundation
lessons to use. The two lists are committed as data files so they can be reviewed.
