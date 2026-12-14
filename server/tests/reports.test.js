const { app, pool, request, resetDb, registerUser } = require('./helpers');
const { dailyRange, monthToDateRange, previousMonthRange } = require('../src/dates');

let token;
let userId;
const report = (type, date) =>
  request(app).get(`/api/reports/${type}?date=${date}`).set('Authorization', `Bearer ${token}`);

// Insert directly so the tests can use fixed past dates.
async function insert(date, slot, value, uid = userId) {
  await pool.query(
    'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)',
    [uid, date, slot, value],
  );
}

beforeEach(async () => {
  await resetDb();
  const u = await registerUser();
  token = u.token;
  userId = u.user.id;
});
afterAll(() => pool.end());

describe('date ranges (the example from the brief)', () => {
  it('works out the three ranges for 15 Oct 2026', () => {
    expect(dailyRange('2026-10-15')).toEqual({ from: '2026-10-15', to: '2026-10-15' });
    expect(monthToDateRange('2026-10-15')).toEqual({ from: '2026-10-01', to: '2026-10-15' });
    expect(previousMonthRange('2026-10-15')).toEqual({ from: '2026-09-01', to: '2026-09-30' });
  });

  it('handles January (previous month is last December) and leap years', () => {
    expect(previousMonthRange('2026-01-10')).toEqual({ from: '2025-12-01', to: '2025-12-31' });
    expect(previousMonthRange('2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('GET /api/reports', () => {
  beforeEach(async () => {
    await insert('2026-09-01', 'morning_fasting', 90);
    await insert('2026-09-30', 'after_dinner', 210);
    await insert('2026-10-01', 'morning_fasting', 100);
    await insert('2026-10-15', 'after_dinner', 180);
    await insert('2026-10-15', 'morning_fasting', 110);
    await insert('2026-10-15', 'after_lunch', 141);
    await insert('2026-10-16', 'after_lunch', 300); // after the selected date
  });

  it('daily: stats and readings for the selected date, in slot order', async () => {
    const res = await report('daily', '2026-10-15');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ highest: 180, lowest: 110, average: 143.7, count: 3 });
    expect(res.body.readings.map((r) => r.slotLabel)).toEqual([
      'Morning (fasting)',
      'After lunch',
      'After dinner',
    ]);
  });

  it('month-to-date: 1st of the month to the selected date', async () => {
    const res = await report('month-to-date', '2026-10-15');
    expect(res.body).toMatchObject({
      from: '2026-10-01',
      to: '2026-10-15',
      highest: 180,
      lowest: 100,
      average: 132.8, // (100+180+110+141)/4 = 132.75
      count: 4,
    });
  });

  it('monthly: the whole previous month', async () => {
    const res = await report('monthly', '2026-10-15');
    expect(res.body).toMatchObject({
      from: '2026-09-01',
      to: '2026-09-30',
      highest: 210,
      lowest: 90,
      average: 150,
      count: 2,
    });
    expect(res.body.days).toHaveLength(2);
  });

  it('returns an empty report when there are no readings', async () => {
    const res = await report('daily', '2026-08-01');
    expect(res.body).toMatchObject({ count: 0, highest: null, lowest: null, average: null, readings: [] });
  });

  it("ignores other users' readings", async () => {
    const other = await registerUser();
    await insert('2026-10-15', 'after_breakfast', 590, other.user.id);
    const res = await report('daily', '2026-10-15');
    expect(res.body.highest).toBe(180);
  });

  it('rejects an unknown report type and a bad date', async () => {
    expect((await report('weekly', '2026-10-15')).status).toBe(404);
    expect((await report('daily', '2026-13-01')).status).toBe(400);
  });
});
