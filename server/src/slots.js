const SLOTS = [
  { key: 'morning_fasting', label: 'Morning (fasting)' },
  { key: 'after_breakfast', label: 'After breakfast' },
  { key: 'after_lunch', label: 'After lunch' },
  { key: 'after_dinner', label: 'After dinner' },
];

const SLOT_KEYS = SLOTS.map((s) => s.key);

// Sorts readings in the order the slots happen during a day, not alphabetically.
const SLOT_ORDER_SQL = `array_position(ARRAY['${SLOT_KEYS.join("','")}'], slot)`;

function slotLabel(key) {
  const slot = SLOTS.find((s) => s.key === key);
  return slot ? slot.label : key;
}

module.exports = { SLOTS, SLOT_KEYS, SLOT_ORDER_SQL, slotLabel, MAX_READINGS_PER_DAY: 4 };
