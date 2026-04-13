# TaskFlow

## 1. Overview

TaskFlow is a small task-management product: users **register and sign in**, **create projects**, **add tasks** with title, status, priority, assignee, and due date, and **assign work** to themselves or teammates. The UI is built with **React**, **TypeScript**, **React Router**, **Radix UI** primitives (`@radix-ui/react-*`), **Tailwind CSS v4**, **`class-variance-authority`**, **`clsx`** / **`tailwind-merge`**, and **lucide-react** icons. Presentational pieces live under `frontend/src/components/ui/` (composed by hand, not from a separate UI package).

This repository ships a **minimal Node.js + PostgreSQL API** that implements the **Appendix A** contract from the assignment (`http://localhost:4000`). That keeps `docker compose up` self-contained (Postgres + migrations + API + static React app) while the frontend stays a normal SPA that talks to the API over HTTP with **JWT Bearer** auth stored in **`localStorage`**.

**Bonus features included:** **drag-and-drop** task moves between status columns (with **optimistic updates** + rollback on failure) and a **dark mode** toggle that persists via **`next-themes`** (`localStorage` key `taskflow-theme`).

---

## 2. Architecture Decisions

- **Frontend (`frontend/`)**  
  - **React Router** for `/login`, `/register`, `/`, and `/projects/:id`.  
  - **Auth context** reads/writes JWT + user JSON to `localStorage` so refresh keeps you signed in.  
  - **Protected routes** render a shared shell with navbar; unauthenticated users are redirected to `/login`.  
  - **API wrapper** (`src/lib/api.ts`) centralizes `fetch`, attaches `Authorization`, and throws typed **`ApiError`**s so pages can show visible error states (toasts + alerts + inline validation).  
  - **Optimistic UI** for task **status** changes: the board updates immediately; failed PATCH requests revert the card and show a toast.  
  - **UI layer:** Radix for accessible primitives, Tailwind for styling, `cva` for variants — custom components in `components/ui/`.

- **Backend (`backend/`)**  
  - A **thin Express + `pg`** service implements the Appendix A REST surface (plus **`GET /users`** for assignee pickers — documented below).  
  - **golang-migrate** runs **`up` on every backend container start** before Node boots, so reviewers do not need a manual migration step for the happy path.  
  - **Idempotent seed** (`SEED_ON_START=true`) ensures the rubric’s demo user/project/tasks exist without hand-inserting rows.

- **Tradeoffs / intentional omissions**  
  - **No MSW / json-server in the default path**: Docker already provides a real API + DB; duplicating the contract in mocks would drift over time. The UI is still a plain HTTP client and could be pointed at mocks by swapping `VITE_API_URL`.  
  - **Project access** is **owner-only** (simple `owner_id = current user` checks). Team features beyond assignee IDs were out of scope.  
  - **Drag-and-drop** moves **status** across columns; **in-column reordering** is not persisted (would need an `order` column and extra endpoints).

### Backend folder (`backend/`) — layout

Everything here is **real** Express + PostgreSQL code that **implements the Appendix A API contract** (not json-server/MSW). Typical layout:

| Path | Purpose |
|------|--------|
| `src/index.ts` | Express app: JWT auth, Zod validation, CRUD for projects/tasks, `GET /users`, `GET /health`, `pg` queries. |
| `src/seed.ts` | Idempotent demo data when `SEED_ON_START=true` (test user, teammate, project, three tasks). |
| `migrations/*.up.sql` / `*.down.sql` | **golang-migrate** SQL: `users`, `projects`, `tasks` tables (paired up/down per version). |
| `docker-entrypoint.sh` | Runs `migrate … up`, then `node dist/index.js`. |
| `Dockerfile` | Multi-stage build: compile TypeScript, production deps, copy `migrate` binary + migrations. |
| `package.json` / `tsconfig.json` | Scripts (`build`, `start`, `dev`) and compiler options. |
| `.dockerignore` | Excludes `node_modules` / `dist` from the Docker build context. |

Database credentials and API env vars come from **`.env`** (see `.env.example` at repo root).

### Frontend folder (`frontend/`) — layout

See **`frontend/README.md`** for the full stack (Vite, UI stack, `src/` map, and scripts). In short: **React + TypeScript + Vite**, **React Router**, **Tailwind v4**, and **Radix UI**-based components (see frontend README).

---

## 3. Running Locally

Prerequisites: **Docker** + **Docker Compose** (per the rubric). Nothing else is required for the full stack.

```bash
git clone https://github.com/your-name/taskflow.git
cd taskflow
cp .env.example .env
docker compose up --build
```

- **Web UI:** [http://localhost:3000](http://localhost:3000)  
- **API:** [http://localhost:4000](http://localhost:4000) (e.g. `GET /health`)

The React bundle is built with `VITE_API_URL` (default **`http://localhost:4000`**) so the browser calls the API on the host loopback while the stack runs in containers.

### Local development without Docker (optional)

From `backend/`: install deps and run `npm run dev` (after Postgres is available and migrations have been applied).  
From `frontend/`: `npm install` and `npm run dev`, with `VITE_API_URL=http://localhost:4000` in `frontend/.env`.

---

## 4. Running Migrations

**Up (automatic):** migrations run **before** the API process starts inside the `backend` container (`docker-entrypoint.sh` invokes `migrate … up`). A normal `docker compose up` applies them with no extra steps.

**Down (manual):** to roll back one migration while the stack is running:

```bash
docker compose exec backend sh -c '/usr/local/bin/migrate -path /app/migrations -database "$DATABASE_URL" down 1'
```

To re-apply:

```bash
docker compose exec backend sh -c '/usr/local/bin/migrate -path /app/migrations -database "$DATABASE_URL" up'
```

Migration files live in `backend/migrations/` as paired **`*.up.sql`** / **`*.down.sql`** files for **golang-migrate**.

---

## 5. Database schema (PostgreSQL)

**Schema management (rubric):** The database is **PostgreSQL**. The **only** source of truth for tables, constraints, and indexes is **hand-written SQL** in **`backend/migrations/`**, applied by **golang-migrate**. The API uses the **`pg`** library with **parameterized SQL strings** — there is **no** ORM (no Prisma, TypeORM, Sequelize, etc.) and **no** “auto-migrate” or schema sync from application models.

| Migration | Files |
|-----------|--------|
| Initial schema | `000001_init.up.sql` / `000001_init.down.sql` |

### Logical model

- **`users`** — registered accounts (passwords stored as **bcrypt** hashes, never returned by the API).
- **`projects`** — each row is owned by exactly one user (`owner_id` → `users.id`).
- **`tasks`** — each row belongs to one project (`project_id` → `projects.id`); may be assigned to a user (`assignee_id` → `users.id`, optional).

### Tables (reference)

**`users`**

| Column | Type | Notes |
|--------|------|--------|
| `id` | `UUID` | Primary key, default `uuid_generate_v4()` |
| `name` | `TEXT` | Not null |
| `email` | `TEXT` | Not null, **unique** |
| `password_hash` | `TEXT` | Not null |
| `created_at` | `TIMESTAMPTZ` | Not null, default `NOW()` |

**`projects`**

| Column | Type | Notes |
|--------|------|--------|
| `id` | `UUID` | Primary key |
| `name` | `TEXT` | Not null |
| `description` | `TEXT` | Nullable |
| `owner_id` | `UUID` | Not null, **FK** → `users(id)` **ON DELETE CASCADE** |
| `created_at` | `TIMESTAMPTZ` | Not null |

**`tasks`**

| Column | Type | Notes |
|--------|------|--------|
| `id` | `UUID` | Primary key |
| `project_id` | `UUID` | Not null, **FK** → `projects(id)` **ON DELETE CASCADE** |
| `title` | `TEXT` | Not null |
| `description` | `TEXT` | Nullable |
| `status` | `TEXT` | Not null, **CHECK** `IN ('todo','in_progress','done')` |
| `priority` | `TEXT` | Not null, **CHECK** `IN ('low','medium','high')` |
| `assignee_id` | `UUID` | Nullable, **FK** → `users(id)` **ON DELETE SET NULL** |
| `due_date` | `DATE` | Nullable |
| `created_at` | `TIMESTAMPTZ` | Not null |
| `updated_at` | `TIMESTAMPTZ` | Not null |

**Indexes:** `idx_projects_owner` (`owner_id`), `idx_tasks_project` (`project_id`), `idx_tasks_status` (`status`), `idx_tasks_assignee` (`assignee_id`).

The authoritative DDL is in **`backend/migrations/000001_init.up.sql`**.

---

## 6. Test Credentials

After seeding (default `SEED_ON_START=true`):

| Field    | Value              |
| -------- | ------------------ |
| Email    | `test@example.com` |
| Password | `password123`      |

A second user (`teammate@example.com`, same password) exists for assignee pickers.

---

## 7. API Reference

Base URL: **`http://localhost:4000`**

### Auth

**`POST /auth/register`** — body:

```json
{ "name": "Jane Doe", "email": "jane@example.com", "password": "secret123" }
```

**`201`**

```json
{
  "token": "<jwt>",
  "user": { "id": "uuid", "name": "Jane Doe", "email": "jane@example.com" }
}
```

**`POST /auth/login`**

```json
{ "email": "jane@example.com", "password": "secret123" }
```

**`200`** — same shape as register (without `201`).

### Users (extension used by the UI)

**`GET /users`** — header `Authorization: Bearer <token>`  
**`200`**

```json
{ "users": [{ "id": "uuid", "name": "…", "email": "…" }] }
```

### Projects

**`GET /projects`** — Bearer token  
**`200`**

```json
{
  "projects": [
    {
      "id": "uuid",
      "name": "Website Redesign",
      "description": "Q2 project",
      "owner_id": "uuid",
      "created_at": "2026-04-01T10:00:00.000Z"
    }
  ]
}
```

**`POST /projects`** — `{ "name": "…", "description": "optional" }` → **`201`** project object.

**`GET /projects/:id`** — **`200`** project + `tasks: Task[]`.

**`PATCH /projects/:id`** — partial name/description → **`200`** project.

**`DELETE /projects/:id`** → **`204`**.

### Tasks

**`GET /projects/:id/tasks?status=todo&assignee=<uuid>`** — **`200`**

```json
{ "tasks": [/* … */] }
```

**`POST /projects/:id/tasks`**

```json
{
  "title": "Design homepage",
  "description": "optional",
  "priority": "high",
  "status": "todo",
  "assignee_id": "uuid-or-null",
  "due_date": "2026-04-15"
}
```

(`status` optional; defaults to `todo` — extension for the UI.)

**`201`** — created task.

**`PATCH /tasks/:id`** — any subset of fields → **`200`** updated task.

**`DELETE /tasks/:id`** → **`204`**.

### Health

**`GET /health`** → `{ "ok": true }`

### Errors

```json
{ "error": "validation failed", "fields": { "email": "is required" } }
```

```json
{ "error": "unauthorized" }
```

```json
{ "error": "forbidden" }
```

```json
{ "error": "not found" }
```

---

## 8. What You’d Do With More Time

- **Real collaboration model** (project membership, roles) instead of owner-only projects.  
- **Pagination** for project/task lists and **search**.  
- **E2E tests** (Playwright) around auth + task flows.  
- **OpenAPI** spec generated from Zod types (or tRPC) to keep the Appendix contract and UI in lockstep.  
- **Persist column ordering** for Kanban (server-side `position` + stable drag IDs).  
- **Stricter MSW fixtures** for pure-frontend CI if we split the API out again.

---

## Appendix A Note (Frontend Track)

The assignment’s Appendix A mock base URL is **`http://localhost:4000`**. This repo satisfies that by shipping a **small compliant API** plus Dockerized Postgres rather than client-only mocks, so reviewers can run **`docker compose up`** with zero manual API setup.
