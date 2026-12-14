// Dates are passed around as 'YYYY-MM-DD' strings. "Today" uses the server's local
// timezone, which can be pinned with TZ in .env.

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function pad(n) {
  return String(n).padStart(2, '0');
}

function toIso(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function today() {
  return toIso(new Date());
}

// Also rejects dates that match the format but don't exist, like 2026-02-30.
function isValidIsoDate(value) {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// Date ranges for the three reports, all inclusive.
function dailyRange(date) {
  return { from: date, to: date };
}

function monthToDateRange(date) {
  return { from: `${date.slice(0, 7)}-01`, to: date };
}

function previousMonthRange(date) {
  const [y, m] = date.split('-').map(Number);
  const first = new Date(y, m - 2, 1);
  const last = new Date(y, m - 1, 0); // day 0 of a month is the last day of the month before
  return { from: toIso(first), to: toIso(last) };
}

module.exports = {
  toIso,
  today,
  isValidIsoDate,
  dailyRange,
  monthToDateRange,
  previousMonthRange,
};
