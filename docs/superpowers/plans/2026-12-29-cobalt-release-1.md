# Cobalt Release 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** An installable Windows app with the role-based level map, quizzes, interview practice, applications tracker, activity grid and movable data folder.

**Architecture:** Electron main process owns files, SQLite and processes, split into services that do not import Electron. The React interface calls them through one validated bridge. The curriculum is converted at build time into a read-only content pack.

**Tech Stack:** Electron 45, TypeScript, React 19, electron-vite, `node:sqlite`, Zod, TanStack Query, React Flow, react-markdown with KaTeX and Mermaid, Vitest, Playwright, electron-builder.

**Spec:** `docs/superpowers/specs/2026-12-29-cobalt-design.md`

## Global Constraints

- Curriculum commit: `9aea51d1da44431424bd1198e59ce25a63db3a5a`. Its MIT licence and credit ship with the app.
- Interface: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, no remote scripts. External links: `https` only, opened in the browser.
- Every bridge call is allow-listed and its input parsed with Zod in the main process.
- No personal data in the repository, installer or logs. No telemetry.
- Default data folder: `<home>/Cobalt`. All owner data lives there except `location.json`.
- Defaults: role `applied-ai-engineer`, question level 3, 120 minutes a day, quiz pass mark 80%.
- Child processes use fixed argument lists and no shell.
- Unfinished sections (LeetCode, News, Papers, Notes, Claude) are not shown in the navigation.

## Review Focus

1. The data drive is unplugged at launch: the app must ask, not create an empty folder. (Task 3)
2. A copy fails midway through a move: the old folder must still work, with nothing half-switched. (Task 3)
3. The PC's time zone changes: past days in the grid must not move. (Task 4)
4. A LinkedIn CSV has quoted commas, line breaks inside a cell, and is imported twice: rows stay intact, with no duplicates. (Task 6)
5. The interview date has passed or is today: the plan must still produce a sensible day. (Task 5)

## File Structure

```
tools/build-content.ts          pinned curriculum -> resources/content
content/                        daily-questions.json, topic-map.json, placement.json
src/shared/                     types.ts, api.ts (Zod contract), dates.ts, scoring.ts
src/main/index.ts               window, protocol, lifecycle
src/main/bridge.ts              contract -> services
src/main/services/              content, database, location, activity, learning,
                                planner, today, applications, csv, exercises, roadmaps, settings
src/preload/index.ts
src/renderer/                   app shell, components/, screens/ (one per section)
tests/unit, tests/e2e
.github/workflows/build.yml
```

---

### Task 1: Project skeleton and shared contract

**Files:** `package.json`, `tsconfig.json`, `electron.vite.config.ts`, `vitest.config.ts`, `src/shared/{types,api,dates,scoring}.ts`; Test: `tests/unit/shared.test.ts`

**Produces:** `localDay(date: Date): string` (`YYYY-MM-DD`), `addDays(day, n)`, `daysBetween(a, b)`; `POINTS: Record<EventKind, number>`; `shade(points: number): 0|1|2|3|4`; `streak(days: Set<string>, today: string): number`; `api`, a map of method name to `{ input: ZodType }`.

- [x] Tests: `shade` of 0, 1, 3, 6, 10 is 0 to 4; `streak` ignores an empty today and stops at a gap; `addDays('2026-12-31', 1)` is `2027-01-01`; `daysBetween` is right across a clock change.
- [x] Implement, `npm run typecheck && npm test`, commit.

### Task 2: Content pack

**Files:** `tools/build-content.ts`, `content/*.json`, `src/main/services/content.ts`; Test: `tests/unit/content.test.ts`

**Produces:** `ContentStore` with `phases()`, `lessons()`, `lesson(id)`, `quiz(id)`, `roles()`, `topics()`, `questions(filter)`, `question(id)`, `sectionQuestions(lessonId): string[]`, `exercises()`, `dailyQuestions()`, `placement()`, `search(text)`.

- [x] Tests on the real pack: 542 lessons, 392 quizzes, 482 questions plus 60 scenarios, 51 exercises, 6 roles; every lesson has at least 3 section questions; both quiz shapes give one shape and every `correct` index is in range; all figure ids resolve to a script; 180 daily questions with unique ids; every placement lesson exists.
- [x] Implement: fetch the pinned commit with a sparse checkout, convert, write. Unknown quiz shapes throw.
- [x] Write the 180 daily questions, 18 for each of 10 topics. Commit.

### Task 3: Data folder and database

**Files:** `src/main/services/{location,database}.ts`; Tests: `location.test.ts`, `database.test.ts`

**Produces:** `Location.resolve(): {status:'ready'|'missing'|'new', dir}`, `Location.check(target): MoveCheck`, `Location.move(target, hooks): Promise<void>`; `openDatabase(dir): Db`; `Db.backup()`, `Db.restore(file)`, `Db.close()`; numbered migrations with a backup before each.

- [x] Tests: missing folder reports `missing` and creates nothing; move copies, verifies and switches; refuses nested and non-empty targets; offers existing Cobalt data; a failure in copy or in verify leaves the pointer and the old files as they were and removes only what it created; 15 backups keep 14; a damaged file reports damage and is not replaced.
- [x] Implement, commit.

### Task 4: Activity and learning progress

**Files:** `src/main/services/{activity,learning,settings}.ts`; Tests: `activity.test.ts`, `learning.test.ts`

**Produces:** `Activity.record(kind, ref, title, at?)`, `days(from, to)`, `day(day)`; `Learning.markRead`, `submitQuiz(lessonId, answers): QuizResult`, `answerQuestion(id, rating, text)`, `dueReviews(day)`, `levels(roleId): Level[]` with `stars`, `maxStars`, `status`, `weakTopics()`.

- [x] Tests: the same event twice in a day counts once; stored days do not change with the time zone; 80% passes and 79% does not; reviews run 1, 3, 7, 21 then retire, and a miss returns to 1; stars reach 3, or 2 without a quiz; a topic under 5 attempts has no score.
- [x] Implement, commit.

### Task 5: Planner and Today

**Files:** `src/main/services/{planner,today}.ts`; Test: `planner.test.ts`

**Produces:** pure `planDay(input: PlanInput): DayPlan` and `forecast(input): Forecast` (`fits`, `shortMinutes`, `finishDay`, `dropped`); `Today.get(day)` which stores the plan on first call.

- [x] Tests: never over the daily minutes; reviews before new questions; no LeetCode share means its time goes to the others; too much work drops level 4 before level 3 and reports hours short; a past or same-day date still gives a plan; a second call the same day returns the same plan; daily questions do not repeat until all are used.
- [x] Implement, commit.

### Task 6: Applications

**Files:** `src/main/services/{applications,csv}.ts`; Tests: `applications.test.ts`, `csv.test.ts`

**Produces:** `Applications.list/save/remove`, `platforms/savePlatform/removePlatform`, `detectPlatform(url)`, `searchLinks(role, city, ids)`, `importCsv(text, platformId): {added, skipped, failed}`, `exportCsv()`, `dueSteps(day)`.

- [x] Tests: `https://www.naukri.com/...` and `https://in.linkedin.com/...` are recognised, `https://notnaukri.com` is not; quoted commas and line breaks survive; the second import adds 0; export then import keeps every field; exported cells starting `=`, `+`, `-` or `@` are neutralised; 10 quiet days suggest a follow-up; only `https` search links are produced.
- [x] Implement, commit.

### Task 7: Exercises and My maps

**Files:** `src/main/services/{exercises,roadmaps}.ts`, `resources/exercise-check.py`; Tests: `exercises.test.ts`, `roadmaps.test.ts`

**Produces:** `Exercises.prepare(id): dir` (never overwrites the owner's file), `Exercises.collect(): string[]`, `detectEditors()`, `open(dir, editor)`; `Roadmaps.list/get/save/remove/fromRole`.

- [x] Tests: preparing twice keeps edited work; with real Python, the starter fails and the reference solution passes and writes `result.json`; map names cannot escape the folder; saving replaces the file in one step.
- [x] Implement, commit.

### Task 8: Window, bridge and interface

**Files:** `src/main/{index,bridge}.ts`, `src/preload/index.ts`, `src/renderer/**`

Screens: first run with placement quiz, Today, Roadmap (level map and list), lesson reader with quiz and questions, My maps, Practice, Applications, Settings, and Ctrl+K search. Lesson figures load in a `sandbox="allow-scripts"` frame.

- [x] Build the shell and theme, then each screen against the bridge.
- [x] Drive each screen and look at it in dark and light, at 1280 and 1920 wide. Commit per group of screens.

### Task 9: End-to-end tests and Windows installer

**Files:** `tests/e2e/app.spec.ts`, `electron-builder.yml`, `.github/workflows/build.yml`, `README.md`

- [x] End-to-end: first run, read a lesson, pass its quiz, answer a question, see the star and the grid change; add an application and see its next step on Today; draw a map and reopen it; move the data folder and find everything; restart and keep it all.
- [x] CI on Windows: tests, installer, silent install, launch the installed app, upload the installer.
- [x] Push, watch the run, fix until green.
