# Grindlog – Social Training & Performance Tracker

[![CI](https://github.com/carlos94ds/Pace/actions/workflows/ci.yml/badge.svg)](https://github.com/carlos94ds/Pace/actions/workflows/ci.yml)

Grindlog helps athletes train with more discipline and consistency. It combines a training calendar, a personal performance dashboard, automatic weekly reports and a privacy-first social layer where friends motivate each other.

## Status

**December 2026 – Recovery.** A recovery card on the home page: once a day (also on rest days) it asks how you slept, with the hours slept; a check-in that day doesn't ask again. It shows a recovery score from 0 to 100 (sleep, hours, how the body felt, energy) with the last 14 days, advice after low days, the training load of the last 7 days against your usual week with a warning when it jumps, and tapering advice from ten days before a competition. Sleep is asked at the day's first training and the body after the last one (also when that one was missed). Weekly reports show patterns over the last eight weeks, such as how sleep affects your trainings and the weekday you're late most.

**December 2026 – Contacts and report advice.** Optional phone number at registration and in the settings, "findable by phone number" privacy switch, friend suggestions from your phone contacts (picked with the Contact Picker or pasted; stored only as hashes, can be cleared in the settings), and a final advice under every weekly, monthly and yearly report: verdict, score, strong points, points of attention and a concrete plan for the next period.

**Phase 7 – Testing and deployment: done.** All seven phases are complete. CI runs every test on every push from an empty database; the browser tests also pass against the live site; nightly database backups are verified by restoring them. See the production checklist in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#production-checklist).

**Phase 6 – Weight, notifications and polish: done.** Weight history with a mandatory photo of the scale (stored privately, location data removed, deleted together with the entry), notification centre with unread count, and every page checked in dark mode, large text and another language.

**Phase 5 – Social: done.** User search, friend requests (send, accept, decline, cancel), removing friends, suggestions, friend profiles and an activity feed that follow each user's privacy settings, reactions on trainings and achievements, achievements with notifications for streak milestones and friends' milestones.

**Phase 4 – Dashboard and weekly reports: done.** Dashboard with all metrics (hours, days, sessions, average duration, punctuality, consistency, current and longest streak, hours per sport, goal progress), filters for week, month, year and custom range, charts. Weekly goals. Automatic weekly reports every Sunday at 18:00 local time with goal results, analysis, week-on-week comparison and a rule-based conclusion; report archive.

**Phase 3 – Training: done.** Month and week calendar coloured by sport, adding/editing/deleting sessions with all fields, custom sports and gyms, history with filters, and totals (training days, hours, hours per sport).

**Phase 2 – Accounts and profiles: done.** Registration, login, password reset, profile with photo, privacy and notification settings, account deletion including files.

**Phase 1 – Foundation: done.** Monorepo, design system, 7 languages, Express API with health check, full database schema migrated on Railway MySQL.

## Getting started

Requirements: Node.js 24+ and access to the Railway project.

```bash
npm install
cp server/.env.example server/.env   # fill in DATABASE_URL (see the comment in the file)
npm run db:migrate                   # apply migrations to the development database
npm run db:seed                      # built-in sports and achievements
npm run dev                          # client on http://localhost:5173, API on :3000
```

| Command                                                                | What it does                                                                                 |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `npm run dev`                                                          | Client and API with hot reload                                                               |
| `npm test`                                                             | Unit and API tests (API tests use the `pace_test` database)                                  |
| `npm run test:e2e`                                                     | Browser tests (desktop + mobile) via Playwright; first run `npx playwright install chromium` |
| `npm run lint` / `npm run typecheck`                                   | Code checks                                                                                  |
| `npm run build` && `npm start`                                         | Production build, served by Express on one port                                              |
| `npm run db:studio`                                                    | Browse the database (or use MySQL Workbench)                                                 |
| `E2E_BASE_URL=<url> npx playwright test --project=desktop --workers=1` | Browser tests against a deployed site                                                        |
| `npm run report:generate -w server -- <email> [weekStart]`             | Create a weekly report now instead of on Sunday 18:00                                        |

Deployment: every push to `main` deploys to Railway (https://pace-app-production.up.railway.app), with `prisma migrate deploy` before each release and a health check on `/api/health`. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#10-deployment-on-railway).

| Document                                     | Contents                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture, how the frontend, backend and database talk to each other, security model, deployment |
| [docs/DATABASE.md](docs/DATABASE.md)         | Proposed MySQL schema (Prisma), relationships, indexes, constraints                                 |
| [docs/CHALLENGES.md](docs/CHALLENGES.md)     | Technical challenges and how they will be handled                                                   |
| [docs/ROADMAP.md](docs/ROADMAP.md)           | Development phases with deliverables and "done when" criteria                                       |

## Tech stack

| Layer        | Technology                                                                                   |
| ------------ | -------------------------------------------------------------------------------------------- |
| Frontend     | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, react-i18next |
| Backend      | Node.js, Express, TypeScript, Zod                                                            |
| Database     | MySQL 8, Prisma ORM (migrations), MySQL Workbench for inspection                             |
| File storage | S3-compatible object storage (private bucket)                                                |
| Hosting      | Railway (app service + MySQL + bucket)                                                       |
