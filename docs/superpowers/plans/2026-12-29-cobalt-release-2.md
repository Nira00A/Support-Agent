# Cobalt release 2 implementation plan

**Goal:** Build everything in the approved release 2 design, on top of release 1
data, without losing any of it.

**Architecture:** New main-process services beside the existing ones, one new
migration, one fetcher that owns the network, and a rebuilt interface shell.

**Spec:** `docs/superpowers/specs/2026-12-29-cobalt-release-2-design.md`

## Global constraints

- Migration 1 is released and never edited. Migration 2 holds all new tables.
- Interface calls go through `src/shared/api.ts`, validated by Zod.
- Fetched text is untrusted. Claude never writes files or runs commands.
- Tokens live outside the data folder, encrypted, and never reach the interface.
- My maps, Practice and Settings keep every release 1 feature.
- Each service has unit tests written before it, run and seen failing.

## Review focus

1. A release 1 folder opens with its progress, logs, maps and applications intact.
2. The clock moves backwards, or a feed fails: news neither freezes nor repeats.
3. A note is edited in Obsidian while open in Cobalt: neither version is lost.
4. Claude is missing, signed out, at its limit, cancelled or answers in the wrong shape.
5. A playlist is private, empty, over 200 videos, or a video cannot be embedded.

## Tasks

- [x] **1. Data.** Migration 2; stars, playlists, levels, focus, calendar events.
      Tests: upgrade from a real release 1 database; level boundaries; spans.
- [x] **2. Notes.** `Notes` service: one file per item, links, tags, backlinks,
      search, rename, conflict copy, old daily logs listed.
- [x] **3. Questions.** Custom question store merged into the bank; 200 written
      questions in `content/questions/`; prerequisites in the index.
- [x] **4. LeetCode.** Lists from NeetCode data, plan share, sync through the MCP
      server in its own process.
- [x] **5. Claude.** Find, start, stream, cancel, count; context folder; structured
      replies; problems on request.
- [x] **6. Network.** Fetcher, news editions, hackathons, Kaggle, YouTube details,
      24-hour rule.
- [x] **7. Interface.** Shell, moon mark, table, right column, notes panel, editor,
      graph, courses, calendar, news, hackathons, connections, dock, animation.
- [ ] **8. Proof.** End-to-end tests, live source checks, Windows install and
      upgrade, self-review, README.

## Proof, 2026-12-29

- Windows build of `fe53435`: 138 unit tests and 20 end-to-end tests passed; the
  installer (115 MB) was built, installed, opened and removed.
- **Still open, so task 8 is not ticked:** the news, hackathon, Kaggle, LeetCode
  and YouTube sources were tested with saved replies only. The build machine could
  not reach the real sites. Claude was tested for real on Linux, not on Windows.
