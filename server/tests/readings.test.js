const { app, pool, request, resetDb, registerUser, daysAgo } = require('./helpers');

let token;
const auth = () => ({ Authorization: `Bearer ${token}` });
const add = (body) => request(app).post('/api/readings').set(auth()).send(body);

beforeEach(async () => {
  await resetDb();
  ({ token } = await registerUser());
});
afterAll(() => pool.end());

const yesterday = daysAgo(1);

describe('creating readings', () => {
  it('adds a valid reading', async () => {
    const res = await add({ date: yesterday, slot: 'after_lunch', value: 145 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ date: yesterday, slot: 'after_lunch', value: 145 });
  });

  it('accepts a numeric string', async () => {
    const res = await add({ date: yesterday, slot: 'after_lunch', value: '120' });
    expect(res.status).toBe(201);
    expect(res.body.value).toBe(120);
  });

  it.each([
    [undefined, 'Please enter a glucose value.'],
    ['', 'Please enter a glucose value.'],
    [39, 'Value must be between 40 and 600 mg/dl.'],
    [601, 'Value must be between 40 and 600 mg/dl.'],
    [120.5, 'Value must be between 40 and 600 mg/dl.'],
    ['abc', 'Value must be between 40 and 600 mg/dl.'],
    ['1e2', 'Value must be between 40 and 600 mg/dl.'],
    ['0x64', 'Value must be between 40 and 600 mg/dl.'],
    [[120], 'Value must be between 40 and 600 mg/dl.'],
    [true, 'Value must be between 40 and 600 mg/dl.'],
  ])('rejects value %p', async (value, message) => {
    const res = await add({ date: yesterday, slot: 'after_lunch', value });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe(message);
  });

  it('accepts the boundary values 40 and 600', async () => {
    expect((await add({ date: yesterday, slot: 'morning_fasting', value: 40 })).status).toBe(201);
    expect((await add({ date: yesterday, slot: 'after_dinner', value: 600 })).status).toBe(201);
  });

  it('rejects a second reading in the same slot on the same day', async () => {
    await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const res = await add({ date: yesterday, slot: 'after_lunch', value: 150 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('You already have an After lunch reading for this date.');
  });

  it('allows the same slot on a different day', async () => {
    await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const res = await add({ date: daysAgo(2), slot: 'after_lunch', value: 150 });
    expect(res.status).toBe(201);
  });

  it('rejects a fifth reading for the day', async () => {
    for (const slot of ['morning_fasting', 'after_breakfast', 'after_lunch', 'after_dinner']) {
      expect((await add({ date: yesterday, slot, value: 100 })).status).toBe(201);
    }
    const res = await add({ date: yesterday, slot: 'after_lunch', value: 100 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('You can add only 4 readings per day.');
  });

  it('rejects a future date', async () => {
    const res = await add({ date: daysAgo(-1), slot: 'after_lunch', value: 100 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Date cannot be in the future.');
  });

  it('accepts today', async () => {
    const res = await add({ date: daysAgo(0), slot: 'morning_fasting', value: 100 });
    expect(res.status).toBe(201);
  });

  it.each(['2026-02-30', '15-10-2026', 'yesterday'])('rejects invalid date %p', async (date) => {
    const res = await add({ date, slot: 'after_lunch', value: 100 });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe('date');
  });

  it('rejects an unknown slot', async () => {
    const res = await add({ date: yesterday, slot: 'midnight_snack', value: 100 });
    expect(res.status).toBe(400);
    expect(res.body.field).toBe('slot');
  });

  it('keeps only one reading when the same slot is submitted twice at once', async () => {
    const results = await Promise.all([
      add({ date: yesterday, slot: 'after_dinner', value: 110 }),
      add({ date: yesterday, slot: 'after_dinner', value: 120 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});

describe('listing, editing and deleting', () => {
  it('lists readings newest first with pagination', async () => {
    for (let i = 1; i <= 5; i += 1) await add({ date: daysAgo(i), slot: 'after_lunch', value: 100 + i });
    const res = await request(app).get('/api/readings?page=2&limit=2').set(auth());
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ page: 2, limit: 2, total: 5, totalPages: 3 });
    expect(res.body.data.map((r) => r.date)).toEqual([daysAgo(3), daysAgo(4)]);
  });

  it('only shows the logged-in user their own readings', async () => {
    await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const other = await registerUser();
    const res = await request(app).get('/api/readings').set('Authorization', `Bearer ${other.token}`);
    expect(res.body.data).toEqual([]);
  });

  it('edits a reading', async () => {
    const { body } = await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const res = await request(app)
      .put(`/api/readings/${body.id}`)
      .set(auth())
      .send({ date: yesterday, slot: 'after_lunch', value: 155 });
    expect(res.status).toBe(200);
    expect(res.body.value).toBe(155);
  });

  it('does not count the reading being edited as a duplicate of itself', async () => {
    const { body } = await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const res = await request(app)
      .put(`/api/readings/${body.id}`)
      .set(auth())
      .send({ date: yesterday, slot: 'after_lunch', value: 141 });
    expect(res.status).toBe(200);
  });

  it('rejects an edit that moves a reading into a taken slot', async () => {
    await add({ date: yesterday, slot: 'after_dinner', value: 130 });
    const { body } = await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const res = await request(app)
      .put(`/api/readings/${body.id}`)
      .set(auth())
      .send({ date: yesterday, slot: 'after_dinner', value: 140 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('You already have an After dinner reading for this date.');
  });

  it("cannot edit or delete another user's reading", async () => {
    const { body } = await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const other = await registerUser();
    const otherAuth = { Authorization: `Bearer ${other.token}` };

    const put = await request(app)
      .put(`/api/readings/${body.id}`)
      .set(otherAuth)
      .send({ date: yesterday, slot: 'after_lunch', value: 199 });
    const del = await request(app).delete(`/api/readings/${body.id}`).set(otherAuth);

    expect(put.status).toBe(404);
    expect(del.status).toBe(404);
    const mine = await request(app).get('/api/readings').set(auth());
    expect(mine.body.data[0].value).toBe(140);
  });

  it('deletes a reading', async () => {
    const { body } = await add({ date: yesterday, slot: 'after_lunch', value: 140 });
    const del = await request(app).delete(`/api/readings/${body.id}`).set(auth());
    expect(del.status).toBe(204);
    const res = await request(app).get('/api/readings').set(auth());
    expect(res.body.total).toBe(0);
  });
});
