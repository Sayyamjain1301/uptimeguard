// One coloured bar per day. Grey = no data, green = healthy, amber/red = problems.
const barClass = (percent) => {
  if (percent === null || percent === undefined) return '';
  if (percent >= 99.9) return 'b-up';
  if (percent >= 99) return 'b-ok';
  if (percent >= 95) return 'b-warn';
  return 'b-down';
};

function UptimeBar({ days, compact = false }) {
  const withData = days.filter((d) => d.total > 0).length;
  return (
    <div
      className={`uptime-bar ${compact ? 'compact' : ''}`}
      role="img"
      aria-label={`Uptime for the last ${days.length} days, ${withData} days with data`}
    >
      {days.map((day) => (
        <i
          key={day.date}
          className={barClass(day.uptimePercent)}
          title={
            day.uptimePercent === null
              ? `${day.date}: no data`
              : `${day.date}: ${day.uptimePercent}% (${day.total} checks)`
          }
        />
      ))}
    </div>
  );
}

export default UptimeBar;
