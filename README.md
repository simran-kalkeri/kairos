# Kairos

**A planner that learns how long your work really takes.** You give Kairos your tasks with your own time estimates, deadlines and dependencies, plus the hours you're free each week. It times your work, learns how far off your estimates usually are for each kind of task, plans the corrected work into your free time, and tells you which deadlines are at risk before it's too late.

**[Project site](https://simran-kalkeri.github.io/kairos/)** · **[Try the live demo](https://simran-kalkeri.github.io/kairos/app/)**: the whole app on a sample student's week, running in your browser. Nothing is sent anywhere, and your changes stay on your device.

Kairos uses no LLM. It runs on statistics and scheduling algorithms, so every number it shows comes from a formula you can check, and the core is covered by tests.

[![CI](https://github.com/simran-kalkeri/kairos/actions/workflows/ci.yml/badge.svg)](https://github.com/simran-kalkeri/kairos/actions/workflows/ci.yml)
[![Demo site](https://github.com/simran-kalkeri/kairos/actions/workflows/pages.yml/badge.svg)](https://simran-kalkeri.github.io/kairos/)
![Node.js](https://img.shields.io/badge/Node.js-24-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?logo=mongodb&logoColor=white)

> This repository started as a basic MERN task tracker. It was rebuilt as Kairos in December 2026; the old version is in the git history.

## Contents

- [What it does](#what-it-does)
- [How it works](#how-it-works)
- [Results](#results)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Running it](#running-it)
- [API](#api)
- [Testing](#testing)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [License](#license)
- [Contact](#contact)

## What it does

- **Learns your pace per kind of work.** Every task has a category (assignment, reading, coding, …), your estimate and the time you actually spent, from a built-in timer or logged by hand. Kairos learns a correction factor for each category: for example, "assignments take you 1.43× your estimate, reading 1.2×".
- **Plans your week.** It fits all unfinished work into your weekly free-time windows, in your timezone. Prerequisites go first. Then the most urgent deadline goes first, where "urgent" also counts the work waiting on each task. Then it rearranges tasks where that helps, to use short gaps and keep the number of late tasks down. The plan is drawn as a weekly timetable: free time, planned work coloured by category and deadline flags, with hover linking each task to its blocks.
- **Warns you about deadlines.** For each task with a deadline, it simulates 2,000 possible weeks using your own variability. It reports the chance of missing the deadline and the time by which the task is done in 9 runs out of 10.
- **Shows what slipped.** Commit to a plan, and later Kairos lists every task that now finishes later than you committed to, and by how much.
- **Enforces sensible status rules.** Open → In Progress → Done, with pause and reopen. A task can't be started or finished while something it depends on is unfinished, and dependency cycles are rejected.

## How it works

The full write-up, with formulas, is in [docs/design.md](docs/design.md). In short:

1. **Estimation bias.** For each finished task, Kairos records the log of actual over estimated time. For each category, those values are modelled as normal. A category's mean is shrunk towards your overall mean, and the overall mean towards "no bias". This means one odd task can't swing the multiplier, and a new category starts from your overall pace. See [`estimation.js`](backend/src/engine/estimation.js).
2. **Scheduling.** Kairos starts with earliest-deadline-first using *modified deadlines*: a task must finish early enough for everything waiting on it to finish too, so `d'ⱼ = min(dⱼ, min over dependents k of d'ₖ − pₖ)`.
   - Without a minimum block length, this order has the smallest possible maximum lateness for one person working through dependent tasks. That is the classic result for the scheduling problem `1|prec|Lmax` (Lawler, 1973).
   - It doesn't try to keep the number of late tasks down, though. And with a minimum block length it can leave short gaps unused. So Kairos then improves the order with a local search: it keeps moving the single task, to the position allowed by its dependencies, that most improves the plan. Plans are compared first on tasks that don't fit at all, then on maximum lateness, then on how many tasks are late, then on total lateness. The search starts from the EDF order and only accepts strict improvements, so it is never worse.

   See [`scheduler.js`](backend/src/engine/scheduler.js).
3. **Risk.** A Monte Carlo simulation draws every task's real duration from your learned distribution and works through the planned order in your free time. A seeded random generator makes it reproducible. See [`risk.js`](backend/src/engine/risk.js).

The engine in `backend/src/engine/` is plain JavaScript with no database or framework code. The API loads your data and calls it.

## Results

### The scheduler is checked against brute force

[`scheduler.test.js`](backend/tests/scheduler.test.js) generates random instances of 2 to 6 tasks, with random durations, deadlines, dependencies and free-time windows. It compares each plan with the best of every valid order, found by brute force.

- **Maximum lateness, no minimum block:** Kairos matches the optimum on all 500 instances. The test fails if either the deadline ordering or the deadline modification is removed; both were checked by deliberately breaking each one.
- **The full comparison:** this adds tasks that don't fit, the number of late tasks and total lateness. The best order is found by brute force:

| Plans that match the best order | EDF alone | EDF + local search |
|---|---|---|
| No minimum block (297 instances) | 273 (91.9%) | **296 (99.7%)** |
| 25-minute minimum block (298 instances) | 272 (91.3%) | **297 (99.7%)** |

The local search was never worse than EDF. A separate set of 400 random weeks (evening and weekend windows, 3 to 7 tasks) gave similar numbers. With the 25-minute block, EDF missed the best order in 35 weeks and the local search in 2. With no block, EDF missed it in 23 weeks and the local search in none. The search runs only while there are at most 60 open tasks (about 0.3 s). Above that, Kairos plans with EDF alone.

### Estimate correction and risk (synthetic data)

These numbers come from **simulated users, not real people**. No real usage data has been collected yet. The simulation is built to be harder than the model's own assumptions:

- 300 synthetic users with 60 tasks each;
- every user has an overall bias plus a different bias per category;
- biases drift over time;
- noise is heavy-tailed (Student-t), not normal;
- estimates are rounded to multiples of 5 minutes.

Each task is predicted using only the tasks before it. Full tables are in [results/evaluation.md](results/evaluation.md).

| Method (all 18,000 predictions) | Median error | Actual within 25% of prediction |
|---|---|---|
| Your raw estimate | off by a factor of 1.49 | 30.6% |
| One overall multiplier (no categories, no shrinkage) | 1.36 | 38.1% |
| **Kairos** | **1.31** | **42.2%** |

With 30 or more finished tasks, Kairos's median error is a factor of 1.30, and 44.0% of tasks land within 25%. For raw estimates, the figures are 1.49 and 31.2%.

Kairos's 80% range for a task's real duration contained the actual time 78.6–82.1% of the time, depending on how much history there was.

For deadline risk, 4,800 forecasts were scored against what actually happened in the simulation; 48.4% of those tasks were late. Brier scores (lower is better):

| Forecast | Brier score |
|---|---|
| **Kairos** (learned bias and spread) | **0.140** |
| Same simulation without learning | 0.236 |
| A plain plan from raw estimates (late or not late) | 0.419 |

To reproduce:

```bash
cd backend
npm run evaluate   # writes results/evaluation.json and results/evaluation.md
```

CI reruns this and fails if the committed results change.

## Tech stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite, plain CSS (light and dark themes), hand-built SVG charts |
| **Backend** | Node.js 24, Express 5, Mongoose 8, ES modules |
| **Engine** | Dependency-free JavaScript: shrinkage estimation, EDF scheduling, Monte Carlo simulation, timezone handling with `Intl` |
| **Database** | MongoDB |
| **Testing** | Vitest, Supertest, `mongodb-memory-server`, Testing Library |
| **DevOps** | Docker (multi-stage frontend build served by nginx), Docker Compose, GitHub Actions |

## Project structure

```
├── .github/workflows/
│   ├── ci.yml                   # tests, evaluation check, builds, Docker images
│   └── pages.yml                # publishes the project site and the in-browser demo
├── docker-compose.yml           # mongo + backend (5000) + frontend (8080)
├── docs/design.md               # model, formulas and rules
├── site/                        # project site on GitHub Pages
├── results/                     # synthetic evaluation output
├── backend/
│   ├── src/
│   │   ├── engine/              # pure planning engine (no database code)
│   │   │   ├── estimation.js    # learns per-category bias
│   │   │   ├── availability.js  # weekly windows -> free intervals, timezones
│   │   │   ├── graph.js         # cycles, topological order, modified deadlines
│   │   │   ├── scheduler.js     # earliest-deadline-first planning
│   │   │   ├── risk.js          # Monte Carlo deadline risk
│   │   │   └── plan.js          # puts it together
│   │   ├── models/              # Task, WorkSession, Settings, PlanSnapshot
│   │   ├── routes/              # tasks, timer, plan, insights, settings
│   │   ├── services/            # status rules, dependency checks, loading data
│   │   ├── app.js               # Express app (no listening, so tests can use it)
│   │   └── server.js            # connects to MongoDB and listens
│   ├── scripts/
│   │   ├── evaluate.js          # synthetic evaluation
│   │   └── seed-sample.js       # sample data for a demo
│   └── tests/                   # engine tests and API tests
└── frontend/
    └── src/
        ├── views/               # Plan, Tasks, Insights, Settings
        ├── components/          # task form and card, charts, risk badge
        ├── http-api.js          # talks to the API
        ├── demo/                # the same API in the browser, for the demo site
        └── test/
```

## Running it

### Locally

You need Node.js 22 or newer and a MongoDB connection string (local MongoDB or Atlas).

```bash
git clone https://github.com/simran-kalkeri/kairos.git
cd kairos

# API
cd backend
cp .env.example .env        # then set MONGO_URI
npm install
npm run seed:sample         # optional: sample tasks so there is something to see
npm run dev                 # http://localhost:5000

# Web app (new terminal)
cd frontend
cp .env.example .env        # VITE_API_URL=http://localhost:5000
npm install
npm run dev                 # http://localhost:5173
```

`npm run seed:sample` only runs on an empty database, unless you pass `-- --reset`, which deletes all tasks first. The sample history is generated, not real.

### The demo, without a server

The [live demo](https://simran-kalkeri.github.io/kairos/app/) is the same frontend built in demo mode. `frontend/src/demo/api.js` answers the app's API calls in the browser: it runs the backend's own planning engine (`backend/src/engine`, bundled in), keeps the API's rules for tasks, the timer and settings, and stores the data in `localStorage`. It starts from generated sample data in your own timezone.

```bash
cd frontend
npm install
npm run dev:demo            # http://localhost:5173/kairos/app/
npm run build:demo          # static files in dist/, served under /kairos/app/
```

The normal build doesn't include any of the demo code.

The [project site](https://simran-kalkeri.github.io/kairos/) is the static page in `site/`. Its sample week is planned by the real engine: `node scripts/site-data.mjs` (in `frontend/`) writes `site/assets/data.js`, and the Pages workflow reruns it on every deploy.

### With Docker Compose

```bash
docker compose up --build
```

This starts MongoDB, the API on `http://localhost:5000` and the web app on `http://localhost:8080`. To use an external database instead, set `MONGO_URI` before starting.

### Environment variables

| File | Variable | Purpose |
|---|---|---|
| `backend/.env` | `MONGO_URI` | MongoDB connection string (**required**) |
| `backend/.env` | `PORT` | API port (default `5000`) |
| `backend/.env` | `CORS_ORIGIN` | Comma-separated origins allowed to call the API (default `http://localhost:5173`) |
| `frontend/.env` | `VITE_API_URL` | Base URL of the API (default `http://localhost:5000`). Read at build time. |

## API

Base URL: `http://localhost:5000`. Errors are JSON: `{ "error": "..." }`.

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/health` | Status and database connection |
| GET | `/tasks` | List tasks, newest first. Filters: `?status=Open`, `?category=reading` |
| POST | `/tasks` | Create a task: `title` (required), `description`, `category`, `estimateMinutes`, `deadline`, `dependsOn` |
| GET | `/tasks/:id` | One task, with `loggedMinutes` and `timerRunning` |
| PUT | `/tasks/:id` | Edit any of the fields above and/or `status`. Status changes follow the rules in [docs/design.md](docs/design.md) |
| DELETE | `/tasks/:id` | Delete a task, its logged time and references to it |
| GET / POST | `/tasks/:id/sessions` | List time logged, or log time by hand: `{ "minutes": 40 }` |
| GET | `/timer` | The running timer, if any |
| POST | `/timer/start`, `/timer/stop` | Start timing a task (`{ "taskId": "..." }`, stops any other timer) or stop |
| GET | `/plan` | The plan: blocks, projected finishes, corrected estimates, risk. `?runs=2000&seed=1` |
| POST | `/plan/commit` | Save the current plan so later plans show what slipped |
| GET | `/insights` | The learned model and the history it was learned from |
| GET / PUT | `/settings` | Timezone, weekly free-time windows, planning horizon, shortest work block |

Status codes: `400` for invalid input or a malformed id, `404` for a missing task, `409` for a status change the rules don't allow (with the reason).

## Testing

```bash
cd backend && npm test    # 37 engine tests + 22 API tests against an in-memory MongoDB
cd frontend && npm test   # 20 tests: status rules in the UI, creating tasks, error messages, timetable helpers, category colours, the demo's in-browser API
```

CI runs both suites, checks that `npm run evaluate` reproduces the committed results, builds the frontend and builds the Docker images. The demo site is built and published by a separate workflow.

## Limitations

- **Single user, no login.** Kairos is a personal tool meant to run locally or on a private server. Don't expose the API publicly as it is.
- **The results above are synthetic.** They show the method works on data that behaves like real estimation errors, not that it works for any particular person. Real numbers need someone to use it for a few weeks.
- **The risk simulation keeps the planned order fixed** within each simulated week and ignores the minimum block length, so its forecasts can differ from what re-planning during the week would achieve.
- **The plan is not guaranteed optimal.** The local search usually finds the best order, but not always (see the table above). With the minimum block length (25 minutes by default), the EDF optimality result no longer applies.
- **Deadlines after the planning window:** when the simulation runs past the end of the plan for a task whose deadline is later still, that outcome is unknown. The task's risk only counts the simulated weeks with a known outcome as late, and its tooltip says how many ran past.
- **Two edits made at the same moment** can still create a dependency cycle, because the cycle check reads and then writes. The next plan request then reports the cycle. For one person using one app this is unlikely.
- Free-time windows can't cross midnight. Split them into two windows instead.

## Roadmap

- Collect real usage data and report the same metrics on it.
- Optional accounts, so it can be hosted for more than one person.
- Calendar import (ICS) to subtract meetings and classes from free time.
- Give recent tasks more weight than old ones, so the model adapts faster as your pace changes.

## License

No license has been chosen for this project yet, so all rights are reserved by the author. Open an issue if you'd like to use it.

## Contact

**Simran Kalkeri**: GitHub [@simran-kalkeri](https://github.com/simran-kalkeri) · [LinkedIn](https://www.linkedin.com/in/simran-kalkeri/)
