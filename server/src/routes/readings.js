const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../errors');
const { validateReading } = require('../validation');
const { slotLabel, SLOT_ORDER_SQL, MAX_READINGS_PER_DAY } = require('../slots');
const { isValidIsoDate } = require('../dates');

const router = express.Router();
router.use(requireAuth);

const COLUMNS = 'id, reading_date AS date, slot, value, created_at, updated_at';

function duplicateSlotError(slot) {
  return new HttpError(409, `You already have an ${slotLabel(slot)} reading for this date.`, 'slot');
}

function parseId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, 'Reading not found.');
  return id;
}

// excludeId is the reading being edited, so it doesn't count against itself.
async function checkDayRules(userId, { date, slot }, excludeId = null) {
  const { rows } = await pool.query(
    `SELECT slot FROM readings
      WHERE user_id = $1 AND reading_date = $2 AND ($3::int IS NULL OR id <> $3)`,
    [userId, date, excludeId],
  );
  if (rows.length >= MAX_READINGS_PER_DAY) {
    throw new HttpError(409, `You can add only ${MAX_READINGS_PER_DAY} readings per day.`, 'date');
  }
  if (rows.some((row) => row.slot === slot)) {
    throw duplicateSlotError(slot);
  }
}

// If two requests for the same slot pass checkDayRules at the same moment, the unique
// (user_id, reading_date, slot) constraint rejects the second insert.
function handleWriteError(err, slot, next) {
  if (err.code === '23505') return next(duplicateSlotError(slot));
  return next(err);
}

router.get('/', async (req, res, next) => {
  try {
    const { from, to } = req.query;
    if (from && !isValidIsoDate(from)) throw new HttpError(400, 'Invalid "from" date.');
    if (to && !isValidIsoDate(to)) throw new HttpError(400, 'Invalid "to" date.');

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));

    const params = [req.userId, from || null, to || null];
    const where = `user_id = $1
      AND ($2::date IS NULL OR reading_date >= $2)
      AND ($3::date IS NULL OR reading_date <= $3)`;

    const { rows } = await pool.query(
      `SELECT ${COLUMNS} FROM readings WHERE ${where}
        ORDER BY reading_date DESC, ${SLOT_ORDER_SQL} DESC
        LIMIT $4 OFFSET $5`,
      [...params, limit, (page - 1) * limit],
    );
    const countResult = await pool.query(
      `SELECT count(*)::int AS total FROM readings WHERE ${where}`,
      params,
    );
    const { total } = countResult.rows[0];

    res.json({ data: rows, page, limit, total, totalPages: Math.ceil(total / limit) });
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const reading = validateReading(req.body);
    await checkDayRules(req.userId, reading);

    const { rows } = await pool.query(
      `INSERT INTO readings (user_id, reading_date, slot, value)
       VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
      [req.userId, reading.date, reading.slot, reading.value],
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    handleWriteError(err, req.body.slot, next);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = parseId(req);
    const reading = validateReading(req.body);

    // Someone else's reading also gets a 404, so the API never confirms it exists.
    const existing = await pool.query('SELECT id FROM readings WHERE id = $1 AND user_id = $2', [
      id,
      req.userId,
    ]);
    if (!existing.rows.length) throw new HttpError(404, 'Reading not found.');

    await checkDayRules(req.userId, reading, id);

    const { rows } = await pool.query(
      `UPDATE readings SET reading_date = $1, slot = $2, value = $3, updated_at = now()
        WHERE id = $4 AND user_id = $5 RETURNING ${COLUMNS}`,
      [reading.date, reading.slot, reading.value, id, req.userId],
    );
    res.json(rows[0]);
  } catch (err) {
    handleWriteError(err, req.body.slot, next);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM readings WHERE id = $1 AND user_id = $2', [
      parseId(req),
      req.userId,
    ]);
    if (!rowCount) throw new HttpError(404, 'Reading not found.');
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
