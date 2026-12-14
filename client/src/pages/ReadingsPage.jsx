import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import ReadingForm from '../components/ReadingForm';
import { band, formatDate, slotLabel } from '../lib';

const PAGE_SIZE = 10;

export default function ReadingsPage() {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setResult(await api.listReadings({ page, limit: PAGE_SIZE }));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  const showNotice = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 2500);
  };

  async function add(reading) {
    setNotice('');
    await api.createReading(reading);
    showNotice('Reading added.');
    if (page === 1) await load();
    else setPage(1);
  }

  async function save(id, reading) {
    setNotice('');
    await api.updateReading(id, reading);
    setEditingId(null);
    showNotice('Reading updated.');
    await load();
  }

  async function remove(r) {
    if (!window.confirm(`Delete the ${slotLabel(r.slot)} reading of ${formatDate(r.date)}?`)) return;
    try {
      await api.deleteReading(r.id);
      showNotice('Reading deleted.');
      // Step back a page if we just emptied the last one.
      if (result.data.length === 1 && page > 1) setPage(page - 1);
      else await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <section className="card">
        <h2>Add a reading</h2>
        <ReadingForm onSubmit={add} />
        {notice && <p className="notice" role="status">{notice}</p>}
      </section>

      <section className="card">
        <h2>Your readings</h2>
        {error && <p className="error" role="alert">{error}</p>}
        {!result ? (
          <p className="muted">Loading…</p>
        ) : result.total === 0 ? (
          <div className="empty">
            <p>📝 No readings yet.</p>
            <p className="muted">Add your first reading above to start your diary.</p>
          </div>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Slot</th>
                  <th className="num">mg/dl</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {result.data.map((r) =>
                  editingId === r.id ? (
                    <tr key={r.id} className="editing">
                      <td colSpan={4}>
                        <ReadingForm
                          initial={r}
                          onSubmit={(reading) => save(r.id, reading)}
                          onCancel={() => setEditingId(null)}
                        />
                      </td>
                    </tr>
                  ) : (
                    <tr key={r.id}>
                      <td>{formatDate(r.date)}</td>
                      <td>{slotLabel(r.slot)}</td>
                      <td className="num">
                        <span className={`pill ${band(r.value)}`}>{r.value}</span>
                      </td>
                      <td className="row-actions">
                        <button type="button" className="link" onClick={() => setEditingId(r.id)}>Edit</button>
                        <button type="button" className="link danger" onClick={() => remove(r)}>Delete</button>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <div className="pager">
              <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                ← Newer
              </button>
              <span className="muted">
                Page {result.page} of {result.totalPages} · {result.total} readings
              </span>
              <button
                type="button"
                className="secondary"
                disabled={page >= result.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Older →
              </button>
            </div>
          </>
        )}
      </section>
    </>
  );
}
