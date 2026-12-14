import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { band, formatDate } from '../lib';

function Stat({ label, value, unit = 'mg/dl' }) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className="stat-value">
        {value}
        {unit && <small> {unit}</small>}
      </div>
    </div>
  );
}

export default function ReportCard({ title, report }) {
  const range =
    report.from === report.to
      ? formatDate(report.from)
      : `${formatDate(report.from)} – ${formatDate(report.to)}`;

  return (
    <section className="card report" aria-label={title}>
      <header>
        <h2>{title}</h2>
        <span className="muted">{range}</span>
      </header>

      {report.count === 0 ? (
        <div className="empty">
          <p>🌱 No readings in this period.</p>
          <p className="muted">Add a reading for these dates and it will show up here.</p>
        </div>
      ) : (
        <>
          <div className="stats">
            <Stat label="Highest" value={report.highest} />
            <Stat label="Lowest" value={report.lowest} />
            <Stat label="Average" value={report.average.toFixed(1)} />
            <Stat label="Readings" value={report.count} unit="" />
          </div>

          {report.readings && (
            <table>
              <thead>
                <tr>
                  <th>Slot</th>
                  <th className="num">mg/dl</th>
                </tr>
              </thead>
              <tbody>
                {report.readings.map((r) => (
                  <tr key={r.id}>
                    <td>{r.slotLabel}</td>
                    <td className="num">
                      <span className={`pill ${band(r.value)}`}>{r.value}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {report.days?.length > 1 && (
            <div className="chart">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={report.days} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <ReferenceArea y1={70} y2={180} fill="#16a34a" fillOpacity={0.06} />
                  <XAxis dataKey="date" tickFormatter={(d) => d.slice(8)} fontSize={12} />
                  <YAxis domain={[40, 'auto']} fontSize={12} />
                  <Tooltip
                    labelFormatter={formatDate}
                    formatter={(v, name) => [`${v} mg/dl`, name]}
                  />
                  <Line type="monotone" dataKey="average" name="Daily average" stroke="#dc2626" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
                  <Line type="monotone" dataKey="highest" name="Highest" stroke="#f59e0b" strokeWidth={1} dot={false} strokeDasharray="4 3" isAnimationActive={false} />
                  <Line type="monotone" dataKey="lowest" name="Lowest" stroke="#2563eb" strokeWidth={1} dot={false} strokeDasharray="4 3" isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
              <p className="muted small">Daily average with highest and lowest. The green band is 70–180 mg/dl.</p>
            </div>
          )}
        </>
      )}
    </section>
  );
}
