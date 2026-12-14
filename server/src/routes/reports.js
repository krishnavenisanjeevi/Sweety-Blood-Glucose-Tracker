const express = require('express');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { HttpError } = require('../errors');
const { SLOT_ORDER_SQL, slotLabel } = require('../slots');
const {
  today,
  isValidIsoDate,
  dailyRange,
  monthToDateRange,
  previousMonthRange,
} = require('../dates');

const router = express.Router();
router.use(requireAuth);

const RANGES = {
  daily: dailyRange,
  'month-to-date': monthToDateRange,
  monthly: previousMonthRange,
};

router.get('/:type', async (req, res, next) => {
  try {
    const { type } = req.params;
    if (!RANGES[type]) {
      throw new HttpError(404, 'Unknown report. Use daily, month-to-date or monthly.');
    }
    const date = req.query.date || today();
    if (!isValidIsoDate(date)) throw new HttpError(400, 'Please choose a valid date.');

    const { from, to } = RANGES[type](date);

    // highest, lowest and average come back as null when there are no readings.
    const summary = await pool.query(
      `SELECT max(value)::int AS highest,
              min(value)::int AS lowest,
              round(avg(value), 1)::float AS average,
              count(*)::int AS count
         FROM readings
        WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3`,
      [req.userId, from, to],
    );
    const report = { type, date, from, to, ...summary.rows[0] };

    if (type === 'daily') {
      const { rows } = await pool.query(
        `SELECT id, slot, value FROM readings
          WHERE user_id = $1 AND reading_date = $2 ORDER BY ${SLOT_ORDER_SQL}`,
        [req.userId, date],
      );
      report.readings = rows.map((row) => ({ ...row, slotLabel: slotLabel(row.slot) }));
    } else {
      // One row per day, used by the chart.
      const { rows } = await pool.query(
        `SELECT reading_date AS date, round(avg(value), 1)::float AS average,
                min(value)::int AS lowest, max(value)::int AS highest
           FROM readings
          WHERE user_id = $1 AND reading_date BETWEEN $2 AND $3
          GROUP BY reading_date ORDER BY reading_date`,
        [req.userId, from, to],
      );
      report.days = rows;
    }

    res.json(report);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
