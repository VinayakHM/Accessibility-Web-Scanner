# Clearpath Accessibility Scanner

A small, full-stack website accessibility scanner inspired by the report, issue-review, and scan-log workflows in the supplied references. The interface is an original implementation and does not use BrowserStack branding.

## Run locally

```sh
npm install
npm --prefix backend install
cp backend/.env.example backend/.env
docker compose --env-file backend/.env up -d db
npm --prefix backend run install:browsers
npm run dev
```

Open the Vite URL printed in the terminal. The frontend proxies `/api` requests to the backend API on port `4173`. PostgreSQL runs in the `postgres:17-alpine` Docker image and stores data in a named volume.

The backend runs its SQL migration automatically on startup. Scan reports, issues, and logs persist in PostgreSQL and remain available after the API restarts. To stop the database container, run `docker compose down`; to also delete its stored data, run `docker compose down -v`.

For a production build:

```sh
npm run build
npm --prefix backend start
```

The API listens on `127.0.0.1:4173` by default. Set `PORT`, `HOST`, `DATABASE_URL`, and `FRONTEND_ORIGIN` in `backend/.env` when deploying. Host the Vite build separately or behind a reverse proxy.

The credentials in `backend/.env.example` and the Docker Compose defaults are for local development only. Replace them before deployment, and do not commit `backend/.env` or production credentials.

## What it does

- Scans one submitted page in an isolated headless Chromium session.
- Runs axe-core WCAG 2.0, 2.1, 2.2, and best-practice rules.
- Shows a summary, severity counts, grouped findings, affected element markup/selectors, and scan logs.
- Supports split and table issue views, severity filtering, and scan progress.
- Keeps scan reports, issue details, and logs in PostgreSQL.
- Marks in-progress scans as failed if the backend restarts before they finish.

Automated checks cannot establish WCAG conformance. Manual review is still required, especially for context-dependent checks such as meaningful alternative text, keyboard usability, and whether labels make sense to users.

## Network safety

The API accepts only HTTP(S) URLs on standard ports, rejects local/private/reserved IP addresses, and applies the same checks to browser requests and redirects. For public deployment, also enforce outbound network restrictions at the host/container level; application-side DNS validation alone is not a substitute for an egress firewall.

## Checks

```sh
npm test
npm run lint
npm run build
```
