const { app, pool, request, resetDb, registerUser } = require('./helpers');

beforeEach(resetDb);
afterAll(() => pool.end());

describe('POST /api/auth/register', () => {
  it('creates a user and returns a token without the password', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Asha', email: 'Asha@Example.com ', password: 'secret123' });

    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toEqual({ id: 1, name: 'Asha', email: 'asha@example.com' });
  });

  it('stores the password as a bcrypt hash, never as plain text', async () => {
    await registerUser({ email: 'hash@example.com', password: 'plaintext1' });
    const { rows } = await pool.query('SELECT password_hash FROM users');
    expect(rows[0].password_hash).not.toContain('plaintext1');
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$10\$/);
  });

  it('rejects a duplicate email', async () => {
    await registerUser({ email: 'dup@example.com' });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'DUP@example.com', password: 'password123' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('An account with this email already exists.');
  });

  it.each([
    [{ email: 'a@b.co', password: 'password123' }, 'name'],
    [{ name: 'A', email: 'not-an-email', password: 'password123' }, 'email'],
    [{ name: 'A', email: 'a@b.co', password: 'short' }, 'password'],
  ])('validates %j', async (body, field) => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(400);
    expect(res.body.field).toBe(field);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with the right password', async () => {
    await registerUser({ email: 'login@example.com', password: 'password123' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'login@example.com', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('login@example.com');

    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.token}`);
    expect(me.body.user.email).toBe('login@example.com');
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    await registerUser({ email: 'known@example.com' });
    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'known@example.com', password: 'nope-nope' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ghost@example.com', password: 'nope-nope' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownEmail.body.error);
  });
});

describe('protected routes', () => {
  it('refuses requests without a token', async () => {
    const res = await request(app).get('/api/readings');
    expect(res.status).toBe(401);
  });

  it('refuses a tampered token', async () => {
    const res = await request(app).get('/api/readings').set('Authorization', 'Bearer abc.def.ghi');
    expect(res.status).toBe(401);
  });
});
