// Creates (or resets) a demo user with readings for the previous month and the
// current month up to today. Safe to run more than once.
const bcrypt = require('bcrypt');
const pool = require('./pool');
const migrate = require('./migrate');
const { SLOT_KEYS } = require('../slots');
const { toIso } = require('../dates');

const DEMO_USER = { name: 'Demo Patient', email: 'demo@sweety.app', password: 'demo1234' };

// Rough min/max per slot so the sample data looks like a real diary.
const VALUE_RANGES = {
  morning_fasting: [85, 140],
  after_breakfast: [120, 210],
  after_lunch: [130, 230],
  after_dinner: [120, 200],
};

function randomBetween(min, max) {
  return Math.round(min + Math.random() * (max - min));
}

async function seed() {
  await migrate();

  const hash = await bcrypt.hash(DEMO_USER.password, 10);
  const { rows } = await pool.query(
    `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
     RETURNING id`,
    [DEMO_USER.name, DEMO_USER.email, hash],
  );
  const userId = rows[0].id;
  await pool.query('DELETE FROM readings WHERE user_id = $1', [userId]);

  const now = new Date();
  const day = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  let count = 0;

  while (day <= now) {
    for (const slot of SLOT_KEYS) {
      // Skip about one reading in seven, like a patient who sometimes forgets.
      if (Math.random() < 0.15) continue;

      const [min, max] = VALUE_RANGES[slot];
      await pool.query(
        'INSERT INTO readings (user_id, reading_date, slot, value) VALUES ($1, $2, $3, $4)',
        [userId, toIso(day), slot, randomBetween(min, max)],
      );
      count += 1;
    }
    day.setDate(day.getDate() + 1);
  }

  return count;
}

if (require.main === module) {
  seed()
    .then((count) => {
      console.log(`Seeded ${count} readings. Log in with ${DEMO_USER.email} / ${DEMO_USER.password}`);
      return pool.end();
    })
    .catch((err) => {
      console.error('Seeding failed:', err.message);
      process.exit(1);
    });
}

module.exports = seed;
