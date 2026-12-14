const { HttpError } = require('./errors');
const { SLOT_KEYS } = require('./slots');
const { isValidIsoDate, today } = require('./dates');

const MIN_VALUE = 40;
const MAX_VALUE = 600;

// Validates the shape of a reading. Rules that need the database (one per slot,
// four per day) live in the readings route.
function validateReading(body = {}) {
  const { date, slot, value } = body;

  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    throw new HttpError(400, 'Please enter a glucose value.', 'value');
  }
  // Accept a JSON number or a string of plain digits only, so "1e2", "0x64",
  // "12.5" or [120] are never read as a whole number.
  let num = NaN;
  if (typeof value === 'number') num = value;
  else if (typeof value === 'string' && /^\d+$/.test(value.trim())) num = Number(value.trim());
  if (!Number.isInteger(num) || num < MIN_VALUE || num > MAX_VALUE) {
    throw new HttpError(400, `Value must be between ${MIN_VALUE} and ${MAX_VALUE} mg/dl.`, 'value');
  }

  if (!SLOT_KEYS.includes(slot)) {
    throw new HttpError(400, 'Please choose a time slot.', 'slot');
  }

  if (!isValidIsoDate(date)) {
    throw new HttpError(400, 'Please enter a valid date.', 'date');
  }
  if (date > today()) {
    throw new HttpError(400, 'Date cannot be in the future.', 'date');
  }

  return { date, slot, value: num };
}

module.exports = { validateReading, MIN_VALUE, MAX_VALUE };
