# Cobalt 3: interviews, proof of work and sharing

Status: requested by the owner on 2026-12-30 ("Build 1, 3, 5, 6, 9, 10, 14, 17, LinkedIn, 27, 29 … improve the UI/UX too").
It extends the [release 2 design](2026-12-29-cobalt-release-2-design.md), whose rules stay in force.

## Intent

Studying is covered. What is missing is proof: can the owner answer under time
pressure, at the level they apply for, and can other people see it?

**Rules that do not change.** Everything stays on the PC. The agents use the
owner's own plan and get no tools, files or web in these features. There is no
coding space in the app. Cobalt never signs in to, reads or automates LinkedIn
or a job site. Today gets no design questions.

## Features

| Asked for | What it is | Without an agent |
|---|---|---|
| Mock interviews (1) | 15, 30 or 45 minutes. Questions come from the bank at the chosen level, the agent asks follow-ups and scores the round at the end. | The setup shows how to connect one |
| System design (6) | One problem in six stages with a time for each, a drawing board the interviewer can read, and a score. | Same |
| Readiness (3) | Three bars, junior, mid and senior, for each role. Worked out on the PC from lessons, answers, coding, mocks, design rounds and projects. Each part says what would raise it. | Works |
| Company plans (5) | From a pasted job description: likely rounds, topics, and a day-by-day list up to the interview. | The dated plan needs one |
| Take-homes (9) | 25 from the curriculum or one written for a role. Files open in the owner's editor, a clock runs, and the agent reviews what was handed in. | Timer, files and model answer work |
| Mistake notebook (10) | Missed answers, wrong quiz answers and gaps from interviews arrive by themselves. They come back after 1, 3, 7 and 21 days. | Works |
| Revision sheets (14) | One page for each lesson, made from its goals, key terms and pitfalls. The agent can write a sharper one. A path can be read as a deck or saved as one PDF. | Works |
| Portfolio project (17) | One project per role, with milestones, what counts as done, and lessons for each step. | Works |
| LinkedIn | The agent writes the post and designs the picture as the owner asks. Screenshots can be added. The owner posts it. | Writing and pictures by hand work |
| Resume match (27) | Reads a PDF, Word or text resume. Lists every requirement as met, partly met or missing, with the lines that prove it. | Needs one |
| Statistics (29) | Replies by site and by resume, the funnel, and the time to a reply. | Works |

## Decisions

- **Scores are computed, not guessed.** The agent grades named parts from 1 to 5
  or marks each requirement as met. Cobalt does the arithmetic, so the same grades
  always give the same number.
- **Reference answers go to the interviewer**, so it grades against the
  curriculum and not only against its own memory.
- **Waiting for the agent does not cost interview time.** The clock adds up the
  time the owner spends answering.
- **Company facts.** The agent cannot browse. Each round is marked as stated in
  the job description or as typical, and it is told not to claim knowledge of a
  company's real process.
- **Pictures.** None of the agents can make image files through a personal plan.
  They choose the words and layout of a card, or draw one as SVG, and Cobalt
  turns it into a PNG.
- **LinkedIn "connect"** saves the owner's name, headline and profile link for the
  pictures. Posting through LinkedIn's interface would need a developer app and a
  stored token, and the owner asked to upload by hand.
- **Mistakes about questions** share the schedule questions already have, so
  nothing comes back twice.

## Interface

- **Navigation:** Today, Learn, My maps, Practice, Interview, Compete, Jobs,
  Settings. News moves under Learn, which keeps the bar at eight entries.
- **Menus** say in a line what each page is for. Pages that have neighbours show
  them in a strip under the bar, so moving between them takes one press.
- **Today** opens with the next thing to do. The plan is grouped into learn, solve
  and answer, with how much is done.
- **Search** (Ctrl+K) also opens pages.
- **Jobs** shows tables only for sites with applications.

## Data

Migration 5 adds `interviews`, `interview_turns`, `mistakes`, `take_homes`,
`sheets`, `projects`, `company_plans`, `posts`, `resumes` and `resume_matches`,
and gives applications a resume, the furthest stage reached and the day of the
first reply. Pictures for posts are files in `posts\`.
