# 🩸 Sweety – Blood Glucose Tracker

Sweety is a small web app for a diabetes patient. You record up to four blood glucose
readings a day and see daily, month-to-date and monthly reports.

**Stack:** Node.js + Express · PostgreSQL · React (Vite) · Jest + Supertest · Vitest + React Testing Library · Recharts · Docker Compose

![Reports](docs/screenshots/12-demo-reports.png)

- **Demo video (2½ min):** [docs/sweety-demo.mp4](docs/sweety-demo.mp4)
- **Screenshots:** [docs/screenshots](docs/screenshots)

## Features

**Required**

- **Sign up and log in.** Passwords are hashed with bcrypt (10 rounds), and a login returns a JWT. Every reading query is scoped to the logged-in user. Another user's reading returns 404, not 403, so the API never confirms it exists.
- **Add, view, edit and delete readings.** Each reading has a date, a slot and a value in mg/dl. The four slots are Morning (fasting), After breakfast, After lunch and After dinner.
- **Validation.** Every rule from the brief is checked twice: in the form, for instant feedback, and in the API, which is the real guard. The messages are the ones from the brief:

  | Rule | Message |
  | --- | --- |
  | Value is required | Please enter a glucose value. |
  | Whole number between 40 and 600 | Value must be between 40 and 600 mg/dl. |
  | One reading per slot per day | You already have an After lunch reading for this date. |
  | At most 4 readings per day | You can add only 4 readings per day. |
  | Date not in the future | Date cannot be in the future. |

- **Reports.** Each report shows the highest, lowest and average reading (average rounded to 1 decimal) and the number of readings. When a period has no readings, the report shows a friendly empty state.
  - *Daily:* the selected date, with each reading listed by slot.
  - *Month to date:* the 1st of the month up to the selected date.
  - *Monthly:* the whole previous month (shown as "Monthly (previous month)").

**Bonus tasks done**

- Pagination on `GET /api/readings?page=1&limit=20`, with Newer and Older buttons in the UI.
- A line chart of daily average, highest and lowest readings on the month reports (Recharts).
- `docker-compose.yml` that starts PostgreSQL alone or the whole app.
- Frontend tests for the reading form with React Testing Library.

## Project layout

```
server/            Express API
  src/routes/      auth, readings, reports
  src/db/          schema.sql, migrate.js, seed.js
  src/validation.js, dates.js, slots.js
  tests/           Jest + Supertest (run against a real PostgreSQL test database)
client/            React app (Vite)
  src/pages/       AuthPage, ReadingsPage, ReportsPage
  src/components/  ReadingForm (+ test), ReportCard, Layout
docs/              demo video and screenshots
```

## Run it locally

**Requirements:** Node.js 20+ and either Docker or a PostgreSQL 14+ server of your own.

### 1. Database

The easiest way is Docker. This command starts PostgreSQL on port **5433** and creates two
databases, `sweety` and `sweety_test`:

```bash
docker compose up -d db
```

If you use your own PostgreSQL instead, create both databases and point the URLs in
`server/.env` at them:

```sql
CREATE DATABASE sweety;
CREATE DATABASE sweety_test;
```

The tables are created on their own. The server runs `src/db/schema.sql` when it starts,
and the schema is idempotent. You can also run it by hand with `npm run migrate`.

### 2. Server

```bash
cd server
cp .env.example .env      # adjust the values if you are not using docker compose
npm install
npm run seed              # demo user with readings for last month and this month so far
npm run dev               # API on http://localhost:4000
```

### 3. Client

```bash
cd client
cp .env.example .env      # optional, the defaults work as they are
npm install
npm run dev               # app on http://localhost:5173 (calls to /api go to the server)
```

Log in with the demo account, **demo@sweety.app** / **demo1234**, or sign up as a new user.

### Everything in Docker

```bash
docker compose up --build
docker compose exec server node src/db/seed.js   # optional demo data
```

Then open http://localhost:8080.

## Tests

```bash
cd server && npm test     # 48 API tests (needs the sweety_test database)
cd client && npm test     # 12 tests for the reading form
```

The API tests use a real PostgreSQL database (`TEST_DATABASE_URL`), so the unique
constraint, the date maths and the SQL averages are all tested for real. The tables are
emptied before each test. The tests cover:

- **Auth:** bcrypt hashing, duplicate email, field validation, the same error for a wrong password and an unknown email, and missing or tampered tokens.
- **Readings:** every validation rule and its boundaries (40, 600, 39, 601, 120.5), invalid dates such as 30 Feb, the duplicate slot, the fifth reading of a day, two identical requests at the same moment, pagination order, and users not being able to see, edit or delete each other's readings.
- **Reports:** the exact example from the brief (15 Oct 2026), January rolling back to December, leap-year February, rounding (132.75 shows as 132.8), and empty reports.

The whole UI was also run end to end in a real browser (Playwright). The screenshots in
[`docs/screenshots`](docs/screenshots) come from that run.

## API

All routes except `register`, `login` and `health` need `Authorization: Bearer <token>`.

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | `{ name, email, password }` → `{ token, user }` |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | The current user |
| GET | `/api/readings?page&limit&from&to` | `{ data, page, limit, total, totalPages }`, newest first |
| POST | `/api/readings` | `{ date: 'YYYY-MM-DD', slot, value }` |
| PUT | `/api/readings/:id` | Same body as POST |
| DELETE | `/api/readings/:id` | 204 |
| GET | `/api/reports/daily?date=` | Stats plus the day's readings |
| GET | `/api/reports/month-to-date?date=` | Stats plus per-day averages |
| GET | `/api/reports/monthly?date=` | The previous month: stats plus per-day averages |

Errors come back as `{ error, field }`. `field` tells the form which input to highlight.

## Notes

### Assumptions

- **Slot keys.** The API uses fixed keys: `morning_fasting`, `after_breakfast`, `after_lunch` and `after_dinner`. The UI shows the labels from the brief.
- **What "today" means.** A date is in the future when it is later than today in the server's timezone (`TZ`, default `Asia/Kolkata`). Dates travel and are stored as plain `YYYY-MM-DD` values in a `DATE` column, so a reading never moves to another day because of timezone conversion.
- **Which message wins.** If a day already has four readings, the "only 4 readings per day" message is shown rather than the duplicate-slot message. Both rules are true then, and the first one tells the user more.
- **Monthly report.** The brief defines it as the whole previous month relative to the selected date, not the month of the selected date.
- **Rounding.** Only the average is rounded, to 1 decimal. Highest and lowest are whole numbers, because readings are whole numbers.
- **Editing.** An edit may change the date and the slot, so the same day rules apply. A reading does not count as a duplicate of itself.
- **Two requests at once.** A unique constraint on `(user_id, reading_date, slot)` blocks a duplicate even when two requests arrive together. Since there are only four slots, the same constraint also means a day can never hold more than four readings.
- **Whole numbers.** The API accepts a JSON number or a string of plain digits. `"1e2"`, `"0x64"` and `"12.5"` are rejected even though JavaScript's `Number()` would read the first two as 100.
- **Passwords** must be at least 8 characters. The brief did not set a rule, but some minimum is sensible.
- **Login state.** The JWT is kept in `localStorage` to keep the app simple. See the next section.

### What I would improve with more time

- Store the JWT in an httpOnly cookie, with refresh tokens, instead of `localStorage`.
- Add rate limiting on login, and server-side schema validation with a library such as zod.
- Add real migrations (node-pg-migrate or knex) instead of one idempotent schema file.
- Let the user set their timezone, and send it with each request, so "today" is right for users anywhere.
- Add the remaining bonus tasks: Redis caching for reports, a BullMQ daily reminder and a doctor role.
- Add a Playwright end-to-end suite in CI (GitHub Actions) that runs both test suites.
- Use the configurable target ranges a doctor gives a patient instead of the fixed 70–180 band in the chart.
