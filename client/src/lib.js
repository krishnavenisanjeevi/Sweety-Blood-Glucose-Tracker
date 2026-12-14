export const SLOTS = [
  { key: 'morning_fasting', label: 'Morning (fasting)' },
  { key: 'after_breakfast', label: 'After breakfast' },
  { key: 'after_lunch', label: 'After lunch' },
  { key: 'after_dinner', label: 'After dinner' },
];

export const slotLabel = (key) => SLOTS.find((s) => s.key === key)?.label ?? key;

export const MIN_VALUE = 40;
export const MAX_VALUE = 600;

const pad = (n) => String(n).padStart(2, '0');
export const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayIso = () => toIso(new Date());

// '2026-10-15' -> '15 Oct 2026', without timezone surprises.
export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

// The same rules the API enforces, checked first so the user gets instant feedback.
// Rules that need other readings (one per slot, four per day) come back from the API.
export function validateReading({ date, slot, value }) {
  const errors = {};
  const raw = String(value ?? '').trim();
  if (raw === '') errors.value = 'Please enter a glucose value.';
  else if (!/^\d+$/.test(raw) || Number(raw) < MIN_VALUE || Number(raw) > MAX_VALUE) {
    errors.value = `Value must be between ${MIN_VALUE} and ${MAX_VALUE} mg/dl.`;
  }
  if (!slot) errors.slot = 'Please choose a time slot.';
  if (!date) errors.date = 'Please choose a date.';
  else if (date > todayIso()) errors.date = 'Date cannot be in the future.';
  return errors;
}

// Colour band used to highlight readings in tables (not medical advice).
export function band(value) {
  if (value < 70) return 'low';
  if (value > 180) return 'high';
  return 'normal';
}
