# Sweety: implementation reference

This document explains how Sweety is built: where each feature lives, how a request
moves through the code, and why some decisions were made. For setup and running, see the
[README](../README.md).

## Contents

1. [Architecture](#1-architecture)
2. [Database](#2-database)
3. [Server structure](#3-server-structure)
4. [Authentication](#4-authentication)
5. [Readings and validation](#5-readings-and-validation)
6. [Reports](#6-reports)
7. [Dates and timezones](#7-dates-and-timezones)
8. [Client structure](#8-client-structure)
9. [Error handling end to end](#9-error-handling-end-to-end)
10. [Tests](#10-tests)
11. [Docker](#11-docker)
12. [How to extend it](#12-how-to-extend-it)
13. [Known limitations](#13-known-limitations)

---

## 1. Architecture

```mermaid
flowchart LR
  B[Browser<br/>React app] -- "/api/* + JWT" --> P{Vite proxy<br/>or nginx}
  P --> S[Express API<br/>:4000]
  S -- SQL via pg --> D[(PostgreSQL)]
```

- **Client:** a React single-page app built with Vite. It calls relative `/api/...` URLs.
- **Proxy:** in development the Vite dev server forwards `/api` to `localhost:4000`.
  In Docker, nginx does the same. Because the browser only ever talks to one origin, CORS
  rarely comes into play. It is still configured (`CLIENT_ORIGIN`) for the case where the
  client points at a separate API URL (`VITE_API_URL`).
- **Server:** Express with plain SQL through the `pg` driver. No ORM: the queries are
  small, and the report aggregates are easier to read in SQL.
- **Database:** PostgreSQL with two tables.

A typical request, adding a reading:

```
ReadingForm (validates locally)
  → api.createReading()           client/src/api.js  adds "Authorization: Bearer <token>"
  → POST /api/readings            server/src/app.js
  → requireAuth                   middleware/auth.js  verifies JWT, sets req.userId
  → validateReading(req.body)     validation.js       shape rules (value, slot, date)
  → checkDayRules()               routes/readings.js  rules that need the DB
  → INSERT ... RETURNING          PostgreSQL          unique constraint is the last guard
  → 201 + reading JSON
  ← errors go through next(err) → middleware/errorHandler.js → { error, field }
```

## 2. Database

Schema: `server/src/db/schema.sql`. It uses `CREATE ... IF NOT EXISTS`, so it is safe to
run on every start. `server/src/index.js` runs it before `app.listen`.

```sql
users    (id, name, email UNIQUE, password_hash, created_at)
readings (id, user_id → users ON DELETE CASCADE, reading_date DATE, slot TEXT,
          value INTEGER, created_at, updated_at)
```

Constraints that matter:

| Constraint | Why |
| --- | --- |
| `slot CHECK IN ('morning_fasting', ...)` | Only the four known slots can be stored, whatever the API does. |
| `value CHECK BETWEEN 40 AND 600` | The same rule as the API, enforced again at the bottom. |
| `UNIQUE (user_id, reading_date, slot)` | One reading per slot per day, even under concurrent requests. With only four slots, it also caps a day at four readings. |
| Index on `(user_id, reading_date)` | Every list and report query filters on exactly these columns. |

`reading_date` is a `DATE`, not a timestamp, because a reading belongs to a calendar day,
not to an instant. `server/src/db/pool.js` sets a type parser so `pg` returns DATE columns
as the plain string `'2026-10-15'` instead of a JavaScript `Date`. Without it, a date can
move by a day when it is converted between timezones.

**Seed** (`server/src/db/seed.js`, `npm run seed`): upserts `demo@sweety.app`, deletes
that user's readings, and inserts random but realistic values for each slot, from the
1st of last month until today. About 15% of slots are skipped, to look like a real
diary. It is safe to run again.

## 3. Server structure

```
server/src/
  index.js            runs the migration, then starts listening
  app.js              Express app: middleware and routers (exported separately for tests)
  config.js           reads .env, chooses the test DB when NODE_ENV=test
  errors.js           HttpError(status, message, field)
  slots.js            the four slots, their labels, SQL for ordering by slot
  dates.js            date helpers and the three report ranges
  validation.js       validateReading(): rules that need no database
  middleware/
    auth.js           signToken(), requireAuth
    errorHandler.js   turns errors into JSON responses
  routes/
    auth.js           /api/auth/register, /login, /me
    readings.js       /api/readings CRUD
    reports.js        /api/reports/:type
  db/
    schema.sql, migrate.js, pool.js, seed.js
```

Conventions used throughout:

- Each route handler is `async` with `try { ... } catch (err) { next(err) }`. A handler
  only throws `HttpError` for an expected failure, and the error handler formats the
  response.
- Every query is parameterised (`$1`, `$2`, ...). The only values put into SQL as text
  are constants from our own code (`COLUMNS`, `SLOT_ORDER_SQL`, and the `where` fragment
  built from fixed strings), never user input.
- Every readings or reports query includes `user_id = $1` with `req.userId` from the token.
  This is how a user only ever sees their own data.

`app.js` and `index.js` are separate so the tests can import the app and call it with
Supertest without opening a port.

## 4. Authentication

Files: `server/src/routes/auth.js`, `server/src/middleware/auth.js`,
`client/src/AuthContext.jsx`, `client/src/api.js`.

**Register:** the name is trimmed, the email is trimmed and lowercased, and the password
must be at least 8 characters. The password is hashed with `bcrypt.hash(password, 10)`;
only the hash is stored. The insert uses `ON CONFLICT (email) DO NOTHING RETURNING ...`.
If no row comes back, the email was taken, and the API returns 409. Doing this in one
query avoids a race between "check the email" and "insert".

**Login:** the user is loaded by email and checked with `bcrypt.compare`. A wrong
password and an unknown email return the same 401 message, so the API does not reveal
which emails are registered.

**Token:** both endpoints return `{ token, user }`. The token is a JWT signed with
`JWT_SECRET`, with `{ sub: userId, name }`, and it expires after `JWT_EXPIRES_IN`
(default 7 days).

**Protecting routes:** `requireAuth` reads `Authorization: Bearer <token>`, verifies it
and sets `req.userId`. The readings and reports routers apply it with
`router.use(requireAuth)`, so every route in them is protected.

**Client side:**
- `api.js` stores the token in `localStorage` (`sweety.token`) and adds the header to
  every request.
- If an authenticated request comes back as 401 (expired or invalid token), `api.js`
  clears the token and does a full redirect to `/login`. The full redirect also resets
  all React state.
- `AuthContext` holds `user`. On load, if there is a saved token, it calls `/auth/me` and
  shows "Loading…" until it knows whether the token still works.
- `App.jsx` has two small wrappers. `RequireAuth` sends logged-out users to `/login`, and
  `GuestOnly` sends logged-in users away from the login and sign-up pages.

## 5. Readings and validation

Files: `server/src/validation.js`, `server/src/routes/readings.js`,
`client/src/lib.js`, `client/src/components/ReadingForm.jsx`.

### Where each rule is enforced

| Rule | Client (`lib.js`) | API | Database |
| --- | --- | --- | --- |
| Value required | ✓ | `validateReading` | `NOT NULL` |
| Whole number 40–600 | ✓ | `validateReading` | `CHECK` |
| Valid slot | ✓ | `validateReading` | `CHECK` |
| Date valid and not in the future | ✓ | `validateReading` | – |
| One reading per slot per day | – | `checkDayRules` | `UNIQUE` |
| At most 4 readings per day | – | `checkDayRules` | implied by `UNIQUE` plus 4 slots |

The client checks exist for instant feedback only. The API is the real guard; the
database constraints are the last line if something gets past the code.

### `validateReading(body)`

Checks in this order: value, slot, date. It returns a clean `{ date, slot, value }`, with
`value` as a number. The value must be a JSON number or a string of digits
(`/^\d+$/`). This is stricter than `Number(value)`, which would accept `"1e2"`, `"0x64"`
or `[120]`.

### `checkDayRules(userId, reading, excludeId)`

This loads the slots that already exist for that user and date. When editing, it leaves
out the reading being edited, so the reading doesn't clash with itself. Then:

1. If there are already 4 readings: "You can add only 4 readings per day."
2. If the slot is taken: "You already have an After lunch reading for this date."

The four-a-day check runs first on purpose. When a day is full, every slot is also taken,
and "only 4 per day" is the more useful message.

**Concurrency:** two identical requests can both pass `checkDayRules` before either one
inserts. The unique constraint then rejects the second insert with PostgreSQL error
`23505`. `handleWriteError` turns that into the same duplicate-slot 409, so the user sees
a normal message instead of a 500.

### Endpoints

- `GET /api/readings?page=1&limit=20&from=&to=`: newest date first, and within a day the
  latest slot first. `SLOT_ORDER_SQL` sorts by slot order instead of alphabetically. It
  returns `{ data, page, limit, total, totalPages }`. `limit` is clamped to the range
  1–100.
- `POST /api/readings`: validate, check the day rules, insert. Returns 201.
- `PUT /api/readings/:id`: first checks that the reading belongs to the user (otherwise
  404), then validates and checks the day rules with `excludeId`, then updates. Date and
  slot can both change.
- `DELETE /api/readings/:id`: `DELETE ... WHERE id = $1 AND user_id = $2`. If no row was
  deleted, it returns 404.

Someone else's reading returns **404, not 403**, so the API never confirms that a
reading id exists for another user.

## 6. Reports

File: `server/src/routes/reports.js` (ranges in `server/src/dates.js`).

`GET /api/reports/:type?date=YYYY-MM-DD`, where `type` is one of:

| Type | Range function | Example, date = 2026-10-15 |
| --- | --- | --- |
| `daily` | `dailyRange` | 2026-10-15 to 2026-10-15 |
| `month-to-date` | `monthToDateRange` | 2026-10-01 to 2026-10-15 |
| `monthly` | `previousMonthRange` | 2026-09-01 to 2026-09-30 |

`previousMonthRange` builds `new Date(y, m - 2, 1)` and `new Date(y, m - 1, 0)`. Day 0 of
a month is the last day of the month before, so January rolls back to December of the
previous year, and leap years work without special cases.

All three reports run the same summary query:

```sql
SELECT max(value), min(value), round(avg(value), 1), count(*)
  FROM readings
 WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3
```

When there are no rows, the aggregates come back as `null` and `count` as 0. The client
uses `count === 0` to show the empty state. The rounding happens in PostgreSQL, on the
`numeric` type, so 132.75 becomes 132.8 without floating-point surprises.

What each report adds to the response:
- **daily:** `readings`, the day's readings in slot order, each with a `slotLabel`.
- **month-to-date and monthly:** `days`, one row per day with the average, lowest and
  highest. The chart uses this.

## 7. Dates and timezones

Dates are plain `'YYYY-MM-DD'` strings everywhere: in the request body, in the database
column and in JSON responses. Because ISO dates sort as strings, a check like
`date > today()` is a plain string comparison.

The only time-dependent question is what today is, for the future-date rule.
- **Server:** `dates.today()` uses the server's local time. Pin it with `TZ` in `.env`;
  the default in `.env.example` is `Asia/Kolkata`.
- **Client:** `todayIso()` uses the browser's local time. It sets `max` on the date input
  and powers the client-side check.

If the browser and the server are in different timezones, the two can disagree for a few
hours around midnight. The server's answer wins. The README lists this as a known
assumption.

## 8. Client structure

```
client/src/
  main.jsx               BrowserRouter + AuthProvider + App
  App.jsx                routes: /login, /register, / (readings), /reports
  api.js                 fetch wrapper, token storage, ApiError
  AuthContext.jsx        user state and login, register, logout
  lib.js                 slots, date helpers, validateReading, band()
  styles.css             all styling (plain CSS, no framework)
  components/
    Layout.jsx           top bar and navigation, renders the current page
    ReadingForm.jsx      add and edit form (+ ReadingForm.test.jsx)
    ReportCard.jsx       stats, daily table, chart, empty state
  pages/
    AuthPage.jsx         login and sign-up (one component, `mode` prop)
    ReadingsPage.jsx     add form, list, inline edit, delete, pagination
    ReportsPage.jsx      date picker and the three ReportCards
```

**`ReadingForm`** is used both for adding and for editing. When `initial` is passed, it
pre-fills the fields and shows Save and Cancel. On submit:
1. It runs `validateReading` from `lib.js`. Any errors are shown under their fields.
2. Otherwise it calls `onSubmit(reading)`, which returns a promise.
3. If the promise rejects with an `ApiError`, the message is shown under `err.field`: for
   example, the duplicate-slot error appears under the slot select.
4. After a successful add, it clears the slot and value but keeps the date, because
   people usually enter several readings for the same day.

**`ReadingsPage`** loads one page (`PAGE_SIZE = 10`) and reloads after every change.
Delete asks for confirmation with `window.confirm`. If deleting removes the last row on
a page, it steps back one page. Edit swaps the table row for a `ReadingForm`.

**`ReportsPage`** fetches all three reports in parallel when the selected date changes.
It uses a `cancelled` flag so a slow response for an old date cannot overwrite a newer
one.

**`ReportCard`** shows the four stats and the empty state, plus the slot table (daily) or
a Recharts line chart (month reports, when there are at least 2 days). The green band in
the chart and the colour pills (`band()`: below 70, 70–180, above 180) are visual hints
only, not medical advice.

**Server-side slots:** the client keeps its own copy of the slot list in `lib.js`. The
API also serves the list at `GET /api/slots`; the client could load it from there if the
slots ever became configurable.

## 9. Error handling end to end

- **Server:** throw `new HttpError(status, message, field)`. `errorHandler` sends
  `{ error: message, field }` with that status. Invalid JSON gives a 400. Anything
  unexpected is logged on the server and returns a generic 500 message, so internals
  never leak to the client.
- **Client:** `api.js` turns a non-2xx response into `ApiError(message, status, field)`,
  and a network failure into `ApiError('Cannot reach the server...')`. Forms show
  `err.message` next to `err.field`, or at the bottom of the form when there is no field.

The error messages the brief specifies are written in exactly one place on each side:
`validation.js` and `routes/readings.js` on the server, `lib.js` on the client.

## 10. Tests

**API tests** (`server/tests`, Jest + Supertest, run with `npm test`):
- They run against a real PostgreSQL database (`TEST_DATABASE_URL`), not mocks. That way
  the constraints, the SQL aggregates and the date handling are really exercised.
- `tests/helpers.js` sets `NODE_ENV=test`, empties the tables with
  `TRUNCATE ... RESTART IDENTITY` before each test, and provides `registerUser()` and
  `daysAgo(n)`.
- `--runInBand` runs the test files one after another, because they share one database.
- Files: `auth.test.js`, `readings.test.js` (every rule, its boundaries, concurrency,
  isolation between users) and `reports.test.js` (the brief's example dates, January,
  leap years, rounding, empty reports).

**Client tests** (`client/src/components/ReadingForm.test.jsx`, Vitest + React Testing
Library, run with `npm test`):
- They render the form with a mocked `onSubmit` and use `user-event` like a real user.
- They check every local validation message, that a valid submit sends a number, that
  an API error is shown under the right field, and that the edit mode pre-fills.

**Writing a new API test:**

```js
const { app, pool, request, resetDb, registerUser, daysAgo } = require('./helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

it('does something', async () => {
  const { token } = await registerUser();
  const res = await request(app)
    .post('/api/readings')
    .set('Authorization', `Bearer ${token}`)
    .send({ date: daysAgo(1), slot: 'after_lunch', value: 120 });
  expect(res.status).toBe(201);
});
```

## 11. Docker

`docker-compose.yml` defines three services:

| Service | What it is | Port |
| --- | --- | --- |
| `db` | `postgres:16-alpine`, with a data volume. `server/src/db/init-test-db.sql` creates `sweety_test` the first time the volume is created. | 5433 → 5432 |
| `server` | `server/Dockerfile`: Node 20, production dependencies only. Waits until `db` is healthy. | 4000 |
| `client` | `client/Dockerfile`: a multi-stage build. Vite builds the app, then nginx serves it. `client/nginx.conf` proxies `/api/` to `server:4000` and sends every other path to `index.html`, so React Router can handle it. | 8080 → 80 |

To run only the database while developing locally: `docker compose up -d db`.

## 12. How to extend it

**Add an endpoint:** create the handler in a file under `routes/`, and mount it in
`app.js`. Add `router.use(requireAuth)` if it needs a logged-in user, and filter every
query by `req.userId`.

**Add a fifth slot**, for example "Bedtime":
1. `server/src/db/schema.sql`: add it to the `CHECK` list. For an existing database, this
   needs an `ALTER TABLE` migration.
2. `server/src/slots.js` and `client/src/lib.js`: add `{ key, label }`.
3. Raise `MAX_READINGS_PER_DAY` if the limit should change too.

**Add a report type**, for example weekly: add a range function to `dates.js` and an
entry in `RANGES` in `routes/reports.js`, then add it to `REPORTS` in
`client/src/pages/ReportsPage.jsx`.

**Change a validation message:** change it in `validation.js` or `routes/readings.js`
(server), in `lib.js` (client), and in the tests that assert on it.

## 13. Known limitations

- The JWT is kept in `localStorage`, which is readable by any script on the page. An
  httpOnly cookie would be safer in production.
- There is no rate limiting on login.
- The schema is a single idempotent file, not versioned migrations. Changing an existing
  column needs a manual `ALTER`.
- "Today" depends on the server's timezone, not the user's (see section 7).
- The 70–180 mg/dl band is fixed. A real app would use target ranges set per patient.
