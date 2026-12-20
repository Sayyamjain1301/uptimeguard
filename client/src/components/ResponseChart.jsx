import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function ResponseChart({ checks }) {
  // Checks arrive newest first; the chart reads left (old) to right (new).
  // When the checks cover more than a day the labels include the date.
  const times = checks.map((check) => new Date(check.checkedAt).getTime());
  const spansDays =
    times.length > 1 && Math.max(...times) - Math.min(...times) > 86400000;
  const labelOptions = spansDays
    ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { hour: '2-digit', minute: '2-digit' };
  const data = [...checks].reverse().map((check) => ({
    time: new Date(check.checkedAt).toLocaleString([], labelOptions),
    responseTimeMs: check.responseTimeMs,
  }));

  if (data.length === 0)
    return <p className="muted">No checks yet. Run one to see the chart.</p>;

  return (
    <div className="chart" data-testid="response-chart">
      <ResponsiveContainer width="100%" height={260}>
        <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="rt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.35} />
              <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="time" minTickGap={30} stroke="var(--muted)" fontSize={12} />
          <YAxis unit=" ms" width={70} stroke="var(--muted)" fontSize={12} />
          <Tooltip
            contentStyle={{
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 8,
            }}
          />
          <Area
            type="monotone"
            dataKey="responseTimeMs"
            name="Response time (ms)"
            stroke="var(--primary)"
            strokeWidth={2}
            fill="url(#rt)"
            connectNulls={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export default ResponseChart;
