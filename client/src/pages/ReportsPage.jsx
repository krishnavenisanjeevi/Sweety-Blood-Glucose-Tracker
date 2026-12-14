import { useEffect, useState } from 'react';
import { api } from '../api';
import ReportCard from '../components/ReportCard';
import { todayIso } from '../lib';

const REPORTS = [
  { type: 'daily', title: 'Daily report' },
  { type: 'month-to-date', title: 'Month to date' },
  { type: 'monthly', title: 'Monthly (previous month)' },
];

export default function ReportsPage() {
  const [date, setDate] = useState(todayIso());
  const [reports, setReports] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    Promise.all(REPORTS.map((r) => api.report(r.type, date)))
      .then((results) => {
        if (!cancelled) {
          setReports(results);
          setError('');
        }
      })
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [date]);

  return (
    <>
      <section className="card toolbar">
        <h2>Reports</h2>
        <label className="inline">
          Selected date
          <input type="date" value={date} max={todayIso()} onChange={(e) => setDate(e.target.value)} />
        </label>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      {!reports ? (
        <p className="muted center">Loading…</p>
      ) : (
        <div className="reports">
          {REPORTS.map((r, i) => (
            <ReportCard key={r.type} title={r.title} report={reports[i]} />
          ))}
        </div>
      )}
    </>
  );
}
