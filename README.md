# expense-backend-v1

Expense app API: Node.js 24, Express 5, CommonJS, `mysql2` pool.
This is the **uninstrumented baseline** (`session-01`): no metrics, no structured
logs, no tracing. Those arrive as small diffs in later sessions.

## Run

```bash
npm ci --omit=dev
npm start            # node src/server.js
```

Configuration is **environment variables only** (read and validated in
`src/config.js`; the process exits with a clear message if one is missing):

| Variable           | Default | Notes |
|--------------------|---------|-------|
| `PORT`             | `8080`  | |
| `DB_HOST`          | required | |
| `DB_PORT`          | `3306`  | |
| `DB_NAME`          | required | |
| `DB_USER`          | required | |
| `DB_PASSWORD`      | required | |
| `DB_POOL_SIZE`     | `10`    | mysql2 pool `connectionLimit` |
| `JWT_SECRET`       | required | at least 32 characters |
| `COOKIE_SECURE`    | `true`  | set `false` only for plain-http local testing |
| `ENABLE_DEBUG_API` | `false` | mounts `/api/debug/*` (failure injection) |
| `DEBUG_TOKEN`      | empty   | required (8+ chars) when the debug API is on |

For local development, `npm run dev` loads `.env` if present (see `.env.example`).
Quote values containing `#`: Node's env-file parser treats an unquoted `#` as a comment.

On a VM, `/etc/expense/backend.env` (mode 600) with a systemd unit
`expense-backend.service` running `npm start` as user `expense` from
`/opt/expense/backend`. The unit and env file belong to the infra repo.

## Routes (all under `/api`)

| Method | Route | |
|---|---|---|
| POST | `/api/auth/signup` | sets the auth cookie, 409 on duplicate email |
| POST | `/api/auth/signin` | updates `last_login_at` |
| POST | `/api/auth/signout` | clears the cookie |
| GET / PUT | `/api/auth/me` | current user / change display name |
| GET | `/api/expenses` | `page`, `limit` ≤ 100, `q`, `categoryIds`, `from`, `to`, `minAmount`, `maxAmount`, `sort=date\|amount`, `order=asc\|desc`; returns `items`, `total`, `sum` |
| POST | `/api/expenses` | body `{ amount, categoryId, expenseDate, description }` |
| PUT / DELETE | `/api/expenses/:id` | 404 unless it is the caller's |
| GET | `/api/expenses/summary` | `?month=YYYY-MM`; the heaviest endpoint |
| GET / POST | `/api/categories` | GET includes each category's spend for `?month=` |
| PUT | `/api/categories/:id` | custom categories only |
| GET | `/api/budgets` | `?month=YYYY-MM` |
| PUT | `/api/budgets/:categoryId` | `?month=`, body `{ amount }` (upsert) |
| GET | `/api/insights/trend` | `?months=6` |
| GET | `/api/insights/month` | `?month=YYYY-MM` |
| POST | `/api/sample-data` | ~3 months of data; 409 if the user has more than 20 expenses |
| GET | `/api/health/live` | 200 while the process is up (no DB call) |
| GET | `/api/health/ready` | 200 if `SELECT 1` answers within 1s, else 503 |

Every router declares **full parameterised paths** and is mounted at the root, so
`req.route.path` is the complete template (`/api/expenses/:id`). Session 3 uses
it as the `route` label.

Errors are always `{ "error": { "code", "message" } }`: 400 validation,
401 unauthenticated, 404 not found (including other users' records), 409
conflict, 500 unexpected.

Auth: JWT in the `expense_token` cookie (httpOnly, Secure, SameSite=Lax).
`trust proxy` is set to 1 because the app runs behind ALB → nginx.

## Failure injection (Session 7 onward)

Only when `ENABLE_DEBUG_API=true`, and every call needs `X-Debug-Token: $DEBUG_TOKEN`:

```bash
H='X-Debug-Token: <token>'
curl -XPOST -H "$H" -H 'content-type: application/json' localhost:8080/api/debug/latency -d '{"ms":800,"route":"/api/expenses/summary"}'
curl -XPOST -H "$H" -H 'content-type: application/json' localhost:8080/api/debug/errors  -d '{"rate":0.2}'
curl        -H "$H" localhost:8080/api/debug/state
curl -XPOST -H "$H" localhost:8080/api/debug/reset
```

Omit `route` to affect every route. `ms: 0` or `rate: 0` removes that flag.
Flags are in memory, per process, and change without a restart.

## Where instrumentation goes later

- `src/app.js`: the middleware block has a placeholder comment
  "Metrics middleware goes here in Session 3".
- `src/db.js`: every query goes through `query()`.
- Logging is plain `console.log` / `console.error` on purpose (Session 15).
- `src/server.js` is the entry point for `node --require` (OTel, Session 16).

Graceful shutdown: on SIGTERM or SIGINT the server stops accepting connections,
waits up to 10s for in-flight requests, closes the pool and exits 0.
