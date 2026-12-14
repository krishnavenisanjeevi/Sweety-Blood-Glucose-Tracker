const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db/pool');
const { signToken, requireAuth } = require('../middleware/auth');
const { HttpError } = require('../errors');

const router = express.Router();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BCRYPT_ROUNDS = 10;

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email });

router.post('/register', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!name) throw new HttpError(400, 'Please enter your name.', 'name');
    if (!EMAIL.test(email)) throw new HttpError(400, 'Please enter a valid email address.', 'email');
    if (password.length < 8) {
      throw new HttpError(400, 'Password must be at least 8 characters.', 'password');
    }

    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, name, email`,
      [name, email, hash],
    );
    if (!rows.length) {
      throw new HttpError(409, 'An account with this email already exists.', 'email');
    }
    const user = rows[0];
    res.status(201).json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) throw new HttpError(400, 'Please enter your email and password.');

    const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = rows[0];
    // Same message whether the email or the password is wrong, so the API does not
    // reveal which emails are registered.
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      throw new HttpError(401, 'Incorrect email or password.');
    }
    res.json({ token: signToken(user), user: publicUser(user) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, name, email FROM users WHERE id = $1', [
      req.userId,
    ]);
    if (!rows.length) throw new HttpError(401, 'Please log in to continue.');
    res.json({ user: rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
