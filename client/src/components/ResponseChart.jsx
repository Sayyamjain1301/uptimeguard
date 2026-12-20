import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function ResponseChart({ checks }) {
  // Checks arrive newest first; the chart reads left (old) to right (new).
  const data = [...checks].reverse().map((check) => ({
    time: new Date(check.checkedAt).toLocaleTimeString(),
    responseTimeMs: check.responseTimeMs,
  }));

  if (data.length === 0)
    return <p className="muted">No checks yet. Run one to see the chart.</p>;

  return (
    <div className="chart" data-testid="response-chart">
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis dataKey="time" minTickGap={30} />
          <YAxis unit=" ms" width={70} />
          <Tooltip />
          <Line
            type="monotone"
            dataKey="responseTimeMs"
            name="Response time (ms)"
            stroke="#2563eb"
            dot={false}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export default ResponseChart;
