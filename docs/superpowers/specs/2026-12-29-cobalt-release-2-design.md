# Cobalt release 2: design update

Status: approved on 2026-12-29 with the additions in section 17. It changes and extends the
[approved design](2026-12-29-cobalt-design.md). Where the two differ, this one
wins once approved.

## 1. Intent

After trying release 1, the owner asked for a new look modelled on Deep-ML's
problems page, notes on everything, a way back, more questions on detailed
lessons, LeetCode lists, Claude Code inside the app, a view of every connected
app, daily news, hackathons, an animated calendar and more life in the interface.

**Success looks like**

- The app looks and feels like the screenshots, in Cobalt's own name and mark.
- Any lesson or question can be annotated without leaving it.
- Claude can answer "what should I fix first?" from real progress.
- News and hackathons are waiting when the app opens, at a small, known cost to
  the Pro plan.
- A joined hackathon is on the calendar without typing its dates twice.

**Anti-goals:** animations that slow studying down, Claude changing anything by
itself, losing release 1 data, breaking another site's rules in the owner's name.

## 2. What changes

| Request | What it becomes |
|---|---|
| Remove the daily log | Gone from Today. Logs already written stay as files and appear in Notes. Their activity points stay. |
| Notes on every lesson and question | A note panel beside each one (section 5) |
| Back | An arrow on every page below a main one, such as a lesson or question. Main pages have none. Also Alt+Left and the mouse's back button. It returns to the same scroll position, tab and filters. |
| More questions on detailed lessons | 188 new questions, plus more on request (section 6) |
| LeetCode lists | NeetCode 150, Blind 75, NeetCode 450 and own lists (section 7) |
| Deep-ML style | Section 4 |
| Claude Code in the corner | Section 8 |
| Connected apps | Section 9 |
| News every 24 hours | Section 10 |
| Hackathons | Section 11 |
| Calendar | Section 12 |
| Animation | Section 13 |

## 3. Architecture

```
┌────────────────────────── Interface (sandboxed) ───────────────────────────┐
│ Today │ Learn │ Practice │ Compete │ News │ Jobs │ Settings     Claude dock │
└─────────────────────────────────┬──────────────────────────────────────────┘
                preload bridge: typed, validated, allow-listed calls
┌─────────────────────────────────┴──────────────────────────────────────────┐
│ Main process                                                                │
│  existing  content │ planner │ progress │ jobs │ storage                    │
│  new       notes │ calendar │ leetcode │ news │ hackathons │ claude         │
│                                                                             │
│  new       fetcher: https only, fixed list of hosts, size and time limits    │
│  new       secrets: encrypted by Windows, never sent to the interface        │
│  new       refresher: runs once when 24 hours have passed                    │
└──┬──────────┬───────────────┬──────────────────┬─────────────────┬─────────┘
   │          │               │                  │                 │
 SQLite    data folder    LeetCode MCP      news feeds,       Claude Code
           notes\         server            Kaggle, other     (your Pro plan)
           claude\  ◄──── separate process  hackathon lists        │
              ▲                                                    │
              └────────── read-only, this folder and notes\ ───────┘
```

Two things are new in kind. The app now **uses the network**, through one
service that only reaches listed hosts. And Claude now **reads files**, but only
a folder the app prepares for it.

### Approaches for what Claude can see

| Approach | For | Against |
|---|---|---|
| **Prepared folder, read-only (chosen)** | Claude reads only what a question needs. Easy to inspect: the owner can open the folder. No extra server. | The app must keep the folder fresh. |
| A local MCP server over the database | Always live, precise queries | More code and another process, for the same answers |
| Put everything in each prompt | Simplest | Spends the Pro limit on every message and does not grow |

## 4. Look and structure

Black ground, near-black panels, thin borders, white headings, Inter for text,
a pixel font for the name and small readouts, pixel flame and robot. Blue is the
accent. Green, amber and red mark difficulty, as in the screenshots. The light
theme stays. Cobalt's mark is a white pixel crescent moon with
a blue star, drawn in the same blocky style as Deep-ML's.

Navigation moves to the top: **Today, Learn** (roadmap, courses, notes), **My
maps, Practice** (questions, LeetCode, reviews, exercises), **Compete**
(hackathons, calendar), **News, Jobs, Settings**. My maps, Practice and Settings
keep everything they do in release 1.

| In the screenshots | In Cobalt |
|---|---|
| Streak flame, level and XP bar | Streak and level, from existing activity points |
| Bell | Due reviews, next steps, deadlines within 7 days, failed updates |
| Tabs: Personal, All, Coding, Labs, Math, Intuition | For you, All, Design, Exercises, Math, Intuition |
| Prereq network | Drawn from the prerequisites all 542 lessons list |
| Search, topics, Unsolved, sort, Random, Starred, difficulty | The same |
| Job Filter | For my role |
| Daily challenge | The daily question |
| Table and pages | The same, with status solid, shaky, missed or review due |
| Focus mode | Name a goal; the app builds a path from matching lessons and their prerequisites. Uses no Claude. |
| Your progress, Activity month, My playlists | The same, on the right. The year grid moves to Learn. |
| Four cards at the bottom | Learning path, LeetCode, Hackathons, Calendar |

**Left out:** Premium and the advert, because there is nothing to sell. Discuss and
Buddies, because they need other users. The Interview column of companies,
because no reliable source says which company asked a question.

Difficulty: level 1 is easy, 2 medium, 3 and 4 hard.

## 5. Notes

- Every lesson, question, exercise, LeetCode problem, news item and hackathon has
  one note, opened in a panel beside it. The file is created on the first keystroke.
- Notes are plain Markdown in `notes\`, so Obsidian can open the folder. A small
  header links the file to its item.
- `[[links]]` with suggestions, backlinks, `#tags`, search, quick open, a graph,
  and live preview while typing.
- Saves are automatic and replace the file in one step. If another program
  changed it, both versions are kept. Deleting uses the Recycle Bin. Renaming
  updates links.

This brings the notes release forward.

## 6. More interview questions

- **Written for Cobalt: 188 questions.** Six roles share 53 lessons, 51 of them
  beyond setup. Today 18 of the 51 have no question of their own. Afterwards each
  has at least six, mostly levels 2 to 4: design, debugging, trade-offs and
  estimates. Each has a model answer, follow-ups and common wrong answers, and is
  labelled "Written for Cobalt".
- **On request:** "Write more" on any lesson asks Claude for five questions from
  that lesson's text. They are checked for shape, saved for good and labelled
  "Written by Claude". This also serves the 155 advanced lessons outside the role
  paths that have none.
- A lesson still needs three answered questions for its star. The rest are extra.

## 7. LeetCode

- Lists: NeetCode 150, Blind 75 and the full NeetCode 450, grouped by 18
  patterns, from NeetCode's MIT-licensed data. Own lists can be made. Only titles,
  links, difficulty and pattern are stored.
- Problems open on LeetCode. Sync, the optional cookie, reviews and the one-line
  note stay as approved.
- LeetCode takes its 30% of the daily plan, following NeetCode 150 in order.

## 8. Claude Code dock

- A pixel robot sits at the bottom right of every page, also on Ctrl+J. It opens
  a chat with streamed replies that knows which page is open.
- **What it reads:** `claude\` in the data folder, with progress, weak topics,
  plan, activity, LeetCode, applications, hackathons, calendar, news summaries and
  a guide to how Cobalt is built. It also reads `notes\` and the lesson on screen.
- **What it cannot do:** run commands, use the web, write files, or read anything
  else on the PC. The LeetCode cookie, Kaggle token and the contact field of
  applications are never written to that folder.
- Whatever Claude reads is sent to Anthropic, as in any Claude Code session. The
  dock says so once, and applications and notes can each be switched off.
- Replies show no remote images, and links show their address before opening.
- Everything else about login, quota and billing stays as approved. Anthropic's
  help page, dated 30 October 2026, says `claude -p` signed in with a plan draws
  from the plan's normal limits.

## 9. Connected apps

One Settings page listing each app, its state, last update, what Cobalt can read,
and connect or disconnect.

| App | Connection |
|---|---|
| Claude Code | Real. Shows sign-in state and calls today. |
| LeetCode | Real. By username, or fuller history with the optional cookie. |
| Kaggle | Real. A token from Kaggle's settings page lists competitions joined. |
| Code editor | Real. Detected or picked by hand. |
| Devpost, Unstop, Devfolio, MLH | Listings, where their rules allow it. No official way to read joined events was found, so the owner marks those. |
| LinkedIn, Naukri, Indeed and others | Opens searches; LinkedIn's export file can be imported. The app does not sign in to them, for the reasons in section 9a of the approved design. |

The page states which kind each one is, so "connected" never overstates it.

## 10. News

- When the app opens, or its window returns to the front, and 24 hours have passed
  since the last successful update, it fetches news once. Otherwise it shows the
  saved edition and when the next one is due.
- A failed update does not start the 24 hours. It retries at most every 15 minutes,
  and shows the last edition meanwhile.
- Sources stay as approved. The best 15 items, without duplicates, form the
  edition, filed under its date.
- **One Claude call** writes the day's summary, two or three sentences for each
  item, and which lessons they touch.
- **Library:** every edition's summaries are kept for good and can be searched.
  Full article text is kept 30 days, or for good if the item has a note or star.

The architecture archive and paper workspaces stay in their later releases.

## 11. Hackathons

- The same 24-hour update refreshes open hackathons: name, site, dates, deadline,
  place, themes, prize and link. Sorted by deadline, filtered by site, online or
  city, and theme.
- **Ideas:** one more Claude call suggests an idea for up to five new hackathons
  that fit the owner's role. "Ideas" on any other gives three, saved with it.
- **Joining:** Kaggle entries appear by themselves. For the rest, "I joined this"
  or a pasted link adds it.
- A joined hackathon gets a checklist, such as idea, data, build, demo and submit.
  It can be edited, and it is what the progress bar measures.
- Reminders appear on Today at 7, 3 and 1 days before the deadline.

Automatic Claude use becomes **two calls every 24 hours**, up from one. Each can
be switched off on its own.

## 12. Calendar

- A month view with a bar from start to end for each hackathon, competition,
  interview, application step and roadmap stage. Own events can be added.
- Each bar carries a thin progress line. Hackathons use their checklist; roadmap
  stages use completed lessons.
- Opening it draws the bars from left to right, then fills their progress.
  Changing month slides that way. Ticking a step moves its line at once.
- Bars can be dragged to other dates, except those that come from a site.

## 13. Animation

Pages slide in the direction of travel. The flame flickers, the robot blinks, the
level bar fills, activity squares appear in order. Finishing something shows its
points moving into the level bar, and a new level gets one short celebration.

Nothing lasts over a second or blocks a click, apart from the flame and robot.
Only position, size and opacity are animated. Windows' "reduce motion" setting
turns it all off.

## 14. Production readiness

**Data.** One new database migration, with the usual backup first. It is tested
from a real release 1 database. News, hackathons and Claude replies live in
separate tables, so clearing a cache never touches progress.

**Security**

- The interface still has no network access. Only the fetcher does: https only, a
  fixed host list, redirects checked against it, 5 MB and 10 seconds per request.
- Fetched text is treated as untrusted: shown as plain text, and given to Claude
  for summaries with every tool off.
- Tokens are encrypted by Windows, write-only in the interface, never logged or
  backed up, and removed by Disconnect.
- Claude starts with a fixed argument list, no shell, read-only file tools and its
  own folder as the limit. Paid-API variables are removed.

**Reliability**

- Each source fails alone and says so on the connections page.
- Offline, all but updates, sync and Claude works.
- Only one update runs at a time, and closing the app cancels it cleanly. A half
  finished update is discarded.

**Targets:** Today opens in under 3 seconds and never waits for the network.
Animations hold 60 frames a second on a table of 900 questions. Searching 1,000
notes takes under 200 ms. The installer stays under 300 MB.

**Tests**

- Unit: 24-hour rule across restarts, clock changes and failures; note conflicts,
  renames and links; calendar spans; list and level maths.
- Claude: signed out, limit reached, cancelled, malformed reply, and an attempt to
  read outside its folder.
- Sources: recorded real replies, plus broken, empty, huge and slow ones.
- On Windows: upgrade from release 1 with its data, then every screen.

## 15. Not yet known

| Open point | Settled by |
|---|---|
| Format of each news feed. All but Anthropic's page are blocked here. | Allowing those hosts, then recording real replies |
| Whether Devpost, Unstop, Devfolio and MLH permit reading their lists | Reading their terms first. A site that forbids it becomes a link that opens in the browser. |
| How far back LeetCode's public list goes | A check against a real account |
| That Claude Code truly refuses files outside its folder on Windows | The first task of that part. If it does not, the prepared text goes in the prompt and file tools stay off. |

## 16. Delivery

Two installers, each usable by itself. Both keep release 1 data.

1. **Release 2.0, needs no network:** new look, back, notes, calendar, animation,
   connected apps page, LeetCode lists ticked by hand, focus, playlists,
   prerequisite network and the 188 questions.
2. **Release 2.1:** Claude dock, LeetCode sync, news, hackathons, Kaggle and
   "Write more".

## 17. Additions made at approval

### Kept in place

My maps, Practice and Settings stay as named entries in the top navigation.

### Problems on request

- In the dock, asking for problems ("five hard RAG debugging problems") makes
  Claude write them, and Cobalt adds them to Practice.
- "New problems" in Practice does the same from a short form: what about, how
  hard, how many and which kind, including coding problems to solve in the editor.
- Claude still cannot write files. It answers in a fixed shape, and Cobalt checks
  every field, refuses anything malformed or already in the bank, and saves the
  rest. They are labelled "Written by Claude", join reviews and activity like any
  other question, and can be deleted.

### Courses

- A section under Learn for YouTube playlists and videos. Paste a link to add one,
  or build a course from several links.
- Videos play inside Cobalt in YouTube's own embedded player. A note sits under
  the player, and "Insert time" adds a link that returns to that moment.
- Each video remembers where it stopped and is marked as watched near its end, or
  by hand. A course shows its progress, earns activity points and can have dates,
  which puts it on the calendar.
- Playlist contents come from YouTube's public feed, its embed information and the
  player. No YouTube account or key is used. Private playlists and videos whose
  owners forbid embedding open in the browser instead.

**Architecture effect.** Only the player frame may load YouTube, inside the page's
content policy. It cannot reach the app. YouTube sets its own cookies in that
frame, and Settings can clear them.

### Optimisation

- Screens beyond Today load on first use. The editor, graph, diagrams and map
  libraries are not in the first download.
- Long tables show one page at a time. Lists read from the database use indexes.
- Notes are indexed once and re-read only when their file changes.
- Targets in section 14 are measured in the end-to-end tests.
