import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import ReadingForm from './ReadingForm';
import { ApiError } from '../api';
import { toIso } from '../lib';

const yesterday = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return toIso(d);
};
const tomorrow = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return toIso(d);
};

function setup(props = {}) {
  const onSubmit = props.onSubmit ?? vi.fn().mockResolvedValue();
  const user = userEvent.setup();
  render(<ReadingForm onSubmit={onSubmit} {...props} />);
  const fields = {
    date: screen.getByLabelText('Date'),
    slot: screen.getByLabelText('Time slot'),
    value: screen.getByLabelText('Value (mg/dl)'),
    submit: screen.getByRole('button', { name: /add reading|save/i }),
  };
  return { user, onSubmit, ...fields };
}

async function fill(user, f, { date, slot, value }) {
  if (date !== undefined) {
    await user.clear(f.date);
    if (date) await user.type(f.date, date);
  }
  if (slot !== undefined) await user.selectOptions(f.slot, slot);
  if (value !== undefined) {
    await user.clear(f.value);
    if (value) await user.type(f.value, value);
  }
}

describe('ReadingForm', () => {
  it('submits a valid reading as a number', async () => {
    const f = setup();
    await fill(f.user, f, { date: yesterday(), slot: 'after_lunch', value: '145' });
    await f.user.click(f.submit);

    expect(f.onSubmit).toHaveBeenCalledWith({ date: yesterday(), slot: 'after_lunch', value: 145 });
  });

  it('defaults the date to today', () => {
    const f = setup();
    expect(f.date).toHaveValue(toIso(new Date()));
  });

  it('asks for a value when it is empty', async () => {
    const f = setup();
    await fill(f.user, f, { slot: 'after_lunch' });
    await f.user.click(f.submit);

    expect(await screen.findByText('Please enter a glucose value.')).toBeInTheDocument();
    expect(f.onSubmit).not.toHaveBeenCalled();
  });

  it.each(['39', '601', '12.5', 'abc'])('rejects the value %s', async (value) => {
    const f = setup();
    await fill(f.user, f, { slot: 'after_lunch', value });
    await f.user.click(f.submit);

    expect(await screen.findByText('Value must be between 40 and 600 mg/dl.')).toBeInTheDocument();
    expect(f.onSubmit).not.toHaveBeenCalled();
  });

  it('rejects a future date', async () => {
    const f = setup();
    await fill(f.user, f, { date: tomorrow(), slot: 'after_lunch', value: '120' });
    await f.user.click(f.submit);

    expect(await screen.findByText('Date cannot be in the future.')).toBeInTheDocument();
    expect(f.onSubmit).not.toHaveBeenCalled();
  });

  it('asks for a slot', async () => {
    const f = setup();
    await fill(f.user, f, { value: '120' });
    await f.user.click(f.submit);

    expect(await screen.findByText('Please choose a time slot.')).toBeInTheDocument();
  });

  it('shows the error the API returns, such as a duplicate slot', async () => {
    const onSubmit = vi
      .fn()
      .mockRejectedValue(new ApiError('You already have an After lunch reading for this date.', 409, 'slot'));
    const f = setup({ onSubmit });
    await fill(f.user, f, { slot: 'after_lunch', value: '120' });
    await f.user.click(f.submit);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You already have an After lunch reading for this date.',
    );
    expect(f.slot).toHaveAttribute('aria-invalid', 'true');
  });

  it('clears the value after adding, keeping the date for the next reading', async () => {
    const f = setup();
    await fill(f.user, f, { date: yesterday(), slot: 'after_lunch', value: '145' });
    await f.user.click(f.submit);

    expect(f.value).toHaveValue('');
    expect(f.slot).toHaveValue('');
    expect(f.date).toHaveValue(yesterday());
  });

  it('pre-fills the form when editing', () => {
    setup({ initial: { date: yesterday(), slot: 'after_dinner', value: 160 }, onCancel: vi.fn() });
    expect(screen.getByLabelText('Value (mg/dl)')).toHaveValue('160');
    expect(screen.getByLabelText('Time slot')).toHaveValue('after_dinner');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });
});
