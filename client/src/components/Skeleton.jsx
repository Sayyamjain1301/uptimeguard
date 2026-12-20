// Grey animated placeholder shown while data loads.
function Skeleton({ height = 16, width = '100%' }) {
  return <div className="skeleton" style={{ height, width }} aria-hidden="true" />;
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <div className="cards">
        {[1, 2, 3, 4].map((n) => (
          <Skeleton key={n} height={86} />
        ))}
      </div>
      <div className="panel">
        <div style={{ display: 'grid', gap: 14 }}>
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} height={44} />
          ))}
        </div>
      </div>
    </div>
  );
}

export default Skeleton;
