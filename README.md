# MERN Task Tracker

A small full-stack task tracker built with the MERN stack. You add tasks with a title and description, move each one through **Open → In Progress → Done**, and delete it when finished. It is a compact, end-to-end example of a React frontend talking to an Express + MongoDB REST API, with Docker images for both services and a GitHub Actions CI pipeline.

[![MERN CI](https://github.com/simran-kalkeri/task-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/simran-kalkeri/task-tracker/actions/workflows/ci.yml)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_8-47A248?logo=mongodb&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

## Table of Contents

- [Features](#features)
- [Demo / Screenshots](#demo--screenshots)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Installation & Setup](#installation--setup)
- [Usage](#usage)
- [API Documentation](#api-documentation)
- [Testing](#testing)
- [Deployment](#deployment)
- [Contributing](#contributing)
- [Roadmap / Future Improvements](#roadmap--future-improvements)
- [License](#license)
- [Contact / Author](#contact--author)

## Features

- **Create tasks** with a required title and an optional description.
- **Track progress**: a *Next Status* button moves a task from `Open` to `In Progress` to `Done`, then back to `Open`.
- **Delete tasks** with one click.
- **REST API** with full CRUD on `/tasks`, backed by a Mongoose model with timestamps and an enum-checked `status`.
- **Configurable API URL**: the frontend reads `REACT_APP_API_URL`, so it can point at a local or hosted backend.
- **Dockerised**: separate Dockerfiles for the backend and the frontend (production build served with `serve`), wired together with `docker-compose.yml`.
- **CI**: GitHub Actions installs both apps, runs the backend tests, builds the frontend and builds the Docker images on every push or pull request to `main`.

## Demo / Screenshots

No live demo or screenshots yet.

<!-- Add a screenshot here, e.g. ![Task Tracker](docs/screenshot.png) -->

## Tech Stack

| Layer | Technologies |
|-------|--------------|
| **Frontend** | React 19 (Create React App / `react-scripts` 5), Axios |
| **Backend** | Node.js, Express 5, `cors`, `dotenv` |
| **Database** | MongoDB (Mongoose 8). The code expects a MongoDB Atlas or local connection string |
| **Tools & DevOps** | Docker, Docker Compose, GitHub Actions, Jest + Supertest, nodemon |

## Project Structure

```
task-tracker/
├── .github/workflows/ci.yml   # CI: install, test, build frontend, docker compose build
├── docker-compose.yml         # backend (5000) + frontend (3000)
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       ├── app.js             # Express app, MongoDB connection, mounts /tasks
│       ├── models/task.js     # title, description, status (Open | In Progress | Done)
│       ├── routes/tasks.js    # CRUD routes
│       └── tests/app.test.js  # Jest + Supertest health-check test
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── public/
    └── src/
        ├── App.js             # page layout, refreshes the list after a task is added
        └── components/
            ├── TaskForm.js    # create-task form (POST)
            └── TaskList.js    # list, cycle status (PUT), delete (DELETE)
```

`backend/node_modules/` is currently committed to the repo, and `frontend_backup` is an empty leftover submodule entry from an earlier frontend setup. Neither is needed to run the app.

## Installation & Setup

### Prerequisites

- Node.js 20 (the version used in CI and the Dockerfiles)
- A MongoDB connection string (local MongoDB or MongoDB Atlas)
- Optional: Docker and Docker Compose

### Environment variables

| File | Variable | Purpose |
|------|----------|---------|
| `backend/.env` | `PORT` | API port (default `5000`) |
| `backend/.env` | `MONGO_URI` | MongoDB connection string (**required**) |
| `frontend/.env` | `REACT_APP_API_URL` | Full tasks endpoint, e.g. `http://localhost:5000/tasks` |

`REACT_APP_API_URL` must include the `/tasks` path, because the frontend calls it directly and adds `/<id>` for updates and deletes.

### Run locally

```bash
git clone https://github.com/simran-kalkeri/task-tracker.git
cd task-tracker

# Backend
cd backend
npm install
npm run dev          # or: npm start
# -> Server running on port 5000

# Frontend (new terminal)
cd frontend
npm install
npm start
# -> http://localhost:3000
```

### Run with Docker Compose

```bash
export MONGO_URI="<your MongoDB connection string>"
docker compose up --build
```

The backend runs on `http://localhost:5000` and the frontend on `http://localhost:3000`.

## Usage

Open `http://localhost:3000`, type a task title (and optional description) and click **Add Task**. Each task card shows its status, with **Next Status** and **Delete** buttons.

From the command line:

```bash
curl -X POST http://localhost:5000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Write README","description":"Follow the template"}'

curl http://localhost:5000/tasks
```

## API Documentation

Base URL: `http://localhost:5000`

| Method | Endpoint | Description | Success | Errors |
|--------|----------|-------------|---------|--------|
| POST | `/tasks` | Create a task | `201` task | `400` validation error |
| GET | `/tasks` | List all tasks | `200` array | `500` |
| GET | `/tasks/:id` | Get one task | `200` task | `404`, `500` |
| PUT | `/tasks/:id` | Update fields (e.g. `status`) | `200` updated task | `404`, `400` |
| DELETE | `/tasks/:id` | Delete a task | `200` message | `404`, `500` |

**Create a task**

```json
// POST /tasks
{ "title": "Write README", "description": "Follow the template" }

// 201 Created
{
  "_id": "6718…",
  "title": "Write README",
  "description": "Follow the template",
  "status": "Open",
  "createdAt": "2025-10-24T10:00:00.000Z",
  "updatedAt": "2025-10-24T10:00:00.000Z",
  "__v": 0
}
```

**Update status**

```json
// PUT /tasks/6718…
{ "status": "In Progress" }
```

**Delete**

```json
// DELETE /tasks/6718…  → 200
{ "message": "Task deleted successfully" }

// Unknown id → 404
{ "message": "Task not found" }
```

## Testing

```bash
# Backend (Jest + Supertest)
cd backend
npm test

# Frontend (React Testing Library, watch mode)
cd frontend
npm test
```

What the tests cover today:

- `backend/src/tests/app.test.js` checks a `GET /health` route on a small Express app defined inside the test. It does not import `src/app.js` or touch the task routes yet.
- `frontend/src/App.test.js` is the default Create React App test. It looks for a "learn react" link that the app no longer renders, so it currently fails.
- In CI, the backend test step runs `npm test || echo "No tests yet"`, so a failing backend test does not fail the build.

To check by hand: start both apps, add a task, click **Next Status** three times (Open → In Progress → Done → Open), then delete it and refresh the page to confirm it is gone.

## Deployment

The repo includes Docker and CI config:

- **CI**: `.github/workflows/ci.yml` runs on pushes and pull requests to `main`. It uses Node 20 and a MongoDB service container, installs and tests the backend, builds the frontend, and runs `docker compose build`.
- **Backend image**: `node:20-bullseye`. It installs dependencies and starts with `npm run dev` (nodemon) on port 5000. For production, consider switching the `CMD` to `npm start`.
- **Frontend image**: builds the React app and serves `build/` with `serve` on port 3000.
- **Hosting**: the committed `frontend/.env` points at a backend hosted on Render, so the API is set up to deploy to Render or a similar Node host. The frontend build can go to any static host (Vercel, Netlify, Render static site).

Note: Create React App reads `REACT_APP_*` variables when it **builds**, not when it runs. The `REACT_APP_API_URL` in `docker-compose.yml` has no effect on the already-built image. Set the value before `npm run build` (for example as a Docker build arg or in `frontend/.env`).

## Contributing

1. Fork the repo and create a branch: `git checkout -b feature/your-feature`.
2. Make your change and run `npm test` in `backend/` (and `frontend/` if you touched the UI).
3. Push your branch and open a pull request against `main`. CI must pass before merge.
4. Describe what changed and how you tested it. For larger changes, open an issue first.

## Roadmap / Future Improvements

- Remove `backend/node_modules/` and the `.env` files from version control, add a `.gitignore` for the backend and repo root, and provide `.env.example` files instead.
- Remove the empty `frontend_backup` submodule entry.
- Export the Express app from `app.js` so the tests can cover the real `/tasks` routes, replace the default CRA test, and make CI fail when tests fail.
- Edit task title and description in the UI (the API already supports it through `PUT /tasks/:id`).
- Basic styling and filters by status.
- Remove the deprecated `useNewUrlParser` / `useUnifiedTopology` options, which Mongoose 8 ignores.

## License

No license has been chosen for this project yet, so all rights are reserved by the author. Open an issue if you'd like to use it.

## Contact / Author

**Simran Kalkeri**: GitHub [@simran-kalkeri](https://github.com/simran-kalkeri) · [LinkedIn](https://www.linkedin.com/in/simran-kalkeri/)
