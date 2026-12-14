import { useState } from 'react';
import { SLOTS, todayIso, validateReading } from '../lib';

const EMPTY = { date: '', slot: '', value: '' };

// Used both to add a reading and to edit one (pass `initial` and `onCancel`).
export default function ReadingForm({ initial, onSubmit, onCancel }) {
  const [form, setForm] = useState(() =>
    initial ? { ...initial, value: String(initial.value) } : { ...EMPTY, date: todayIso() },
  );
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const update = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({});
  };

  async function submit(e) {
    e.preventDefault();
    const found = validateReading(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await onSubmit({ date: form.date, slot: form.slot, value: Number(form.value) });
      if (!initial) setForm({ ...EMPTY, date: form.date });
    } catch (err) {
      // Errors from the API (duplicate slot, 4 per day) arrive with the field they belong to.
      setErrors({ [err.field || 'form']: err.message });
    } finally {
      setBusy(false);
    }
  }

  const fieldError = (name) =>
    errors[name] && (
      <span className="error" role="alert" id={`${name}-error`}>
        {errors[name]}
      </span>
    );

  return (
    <form className="reading-form" onSubmit={submit} noValidate aria-label={initial ? 'Edit reading' : 'Add reading'}>
      <label>
        Date
        <input
          type="date"
          name="date"
          max={todayIso()}
          value={form.date}
          onChange={update}
          aria-invalid={Boolean(errors.date)}
        />
        {fieldError('date')}
      </label>
      <label>
        Time slot
        <select name="slot" value={form.slot} onChange={update} aria-invalid={Boolean(errors.slot)}>
          <option value="">Choose…</option>
          {SLOTS.map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </select>
        {fieldError('slot')}
      </label>
      <label>
        Value (mg/dl)
        <input
          name="value"
          inputMode="numeric"
          placeholder="e.g. 110"
          value={form.value}
          onChange={update}
          aria-invalid={Boolean(errors.value)}
        />
        {fieldError('value')}
      </label>
      <div className="actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : initial ? 'Save' : 'Add reading'}
        </button>
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      {fieldError('form')}
    </form>
  );
}
