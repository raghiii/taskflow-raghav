# TaskFlow — Frontend

Single-page app for **TaskFlow**: authentication, projects, Kanban tasks, filters, and task create/edit. Consumes the HTTP API at **`VITE_API_URL`** (default `http://localhost:4000`).

---

## Tech stack

| Layer | Choice |
|--------|--------|
| **Runtime / language** | React 19, TypeScript |
| **Bundler & dev server** | Vite 8 (`@vitejs/plugin-react`) |
| **Routing** | React Router 7 |
| **UI primitives & styling** | **Radix UI** (`@radix-ui/react-*`), **Tailwind CSS v4**, **`class-variance-authority`**, **clsx** / **tailwind-merge**, **lucide-react** (see **UI component stack** below). |
| **HTTP client** | Native `fetch` via `src/lib/api.ts` (JWT in `Authorization`) |
| **Forms & validation** | react-hook-form, Zod, `@hookform/resolvers` |
| **Notifications** | Sonner (`<Toaster />` in `main.tsx`) |
| **Drag and drop** | `@dnd-kit/core` (Kanban columns) |
| **Theming** | next-themes (`class` on `<html>`, persisted as `taskflow-theme`) |

---

## UI component stack

Everything below is declared in **`package.json`**. Custom pieces live in **`src/components/ui/`** (composed by hand, not from a monolithic UI kit package).

| Dependency | Role |
|------------|------|
| **Radix UI** (`@radix-ui/react-*`) | Accessible, unstyled primitives: Dialog, Dropdown Menu, Label, Avatar, Separator, Slot, etc. |
| **Tailwind CSS v4** | Styling via `@tailwindcss/vite`; theme tokens in `src/index.css` (CSS variables, light/dark). |
| **class-variance-authority (`cva`)** | Variants for components such as `Button` and `Badge`. |
| **clsx** + **tailwind-merge** | `cn()` in `src/lib/utils.ts` for merging class names. |
| **lucide-react** | Icons (navbar, buttons, drag handle). |
| **Native `<select>`** | Wrapped in `components/ui/select-native.tsx` where a plain select is enough (filters, task form). |

---

## Folder layout

```
frontend/
├── Dockerfile              # Multi-stage: npm ci → vite build → nginx serves dist/
├── nginx.conf              # SPA fallback (try_files → index.html)
├── index.html
├── vite.config.ts          # React plugin, Tailwind plugin, `@` → src/
├── package.json
├── .env.example            # VITE_API_URL
└── src/
    ├── main.tsx            # ThemeProvider, AuthProvider, Router, Sonner
    ├── App.tsx             # Route definitions
    ├── index.css           # Tailwind import + theme variables (light/dark)
    ├── vite-env.d.ts       # `import.meta.env` typings
    ├── pages/              # login, register, projects list, project detail
    ├── components/
    │   ├── app-navbar.tsx
    │   ├── protected-layout.tsx
    │   ├── task-dialog.tsx
    │   ├── task-kanban.tsx
    │   └── ui/             # Button, Card, Dialog, Input, Badge, …
    └── lib/
        ├── api.ts          # API client + ApiError
        ├── types.ts        # Shared TS types
        ├── auth-context.tsx
        ├── use-auth.ts
        ├── utils.ts        # cn()
        └── task-i18n.ts    # e.g. priority labels
```

---

## Environment variables

| Variable | Purpose |
|----------|--------|
| `VITE_API_URL` | Base URL for API calls (no trailing slash). Baked in at **build time** for production Docker images. |

Copy `.env.example` to `.env` for local `npm run dev`.

---

## Scripts

```bash
npm install
npm run dev      # Vite dev server (default port 5173)
npm run build    # Typecheck + production bundle → dist/
npm run preview  # Serve dist/ locally
npm run lint     # ESLint
```

---

## Docker

The repo root **`docker-compose.yml`** builds this app with `VITE_API_URL` as a build arg and serves **`dist/`** with nginx on port **3000** (mapped from container port 80). See the main **`README.md`** in the repository root for `docker compose up` instructions.
