import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { downloadCsv, getErrorMessage, getReport } from '../api/client';
import EmptyState from '../components/EmptyState';
import ErrorMessage from '../components/ErrorMessage';
import { PageSkeleton } from '../components/Skeleton';
import { useToast } from '../context/ToastContext';
import { formatDuration, formatMs, formatPercent } from '../utils/format';

const PERIODS = [
  { label: '7 days', value: 7 },
  { label: '30 days', value: 30 },
  { label: '90 days', value: 90 },
];

function Reports() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setReport(await getReport(days));
      setError('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async (type) => {
    try {
      const blob = await downloadCsv(type, days);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `uptimeguard-${type}-${days}d.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (loading && !report) return <PageSkeleton />;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="page-sub">
            Uptime, incidents and recovery time for the chosen period.
          </p>
        </div>
        <div className="row">
          <div className="segmented" role="tablist" aria-label="Report period">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                role="tab"
                aria-selected={days === p.value}
                onClick={() => setDays(p.value)}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn" onClick={() => handleExport('services')}>
            <Download size={15} /> Services CSV
          </button>
          <button type="button" className="btn" onClick={() => handleExport('incidents')}>
            <Download size={15} /> Incidents CSV
          </button>
        </div>
      </div>
      <ErrorMessage message={error} onRetry={load} />
      {report && (
        <>
          <div className="stat-grid">
            <div className="card tone-up">
              <div>
                <div className="card-value">
                  {formatPercent(report.totals.uptimePercent)}
                </div>
                <div className="card-label">Overall uptime</div>
              </div>
            </div>
            <div className="card tone-warn">
              <div>
                <div className="card-value">{report.totals.incidents}</div>
                <div className="card-label">Incidents</div>
              </div>
            </div>
            <div className="card">
              <div>
                <div className="card-value">
                  {formatDuration(report.totals.downtimeSeconds)}
                </div>
                <div className="card-label">Total downtime</div>
              </div>
            </div>
            <div className="card">
              <div>
                <div className="card-value">
                  {formatDuration(report.totals.mttrSeconds)}
                </div>
                <div className="card-label">MTTR (mean time to recover)</div>
              </div>
            </div>
            <div className="card">
              <div>
                <div className="card-value">
                  {formatDuration(report.totals.mttaSeconds)}
                </div>
                <div className="card-label">MTTA (mean time to acknowledge)</div>
              </div>
            </div>
          </div>
          <section className="panel">
            {report.services.length === 0 ? (
              <EmptyState icon={BarChart3} title="Nothing to report yet">
                Add a service and come back after a few checks.
              </EmptyState>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Uptime</th>
                      <th>Avg response</th>
                      <th>Incidents</th>
                      <th>Downtime</th>
                      <th>Longest outage</th>
                      <th>MTTR</th>
                      <th>MTTA</th>
                      <th>SLA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.services.map((row) => (
                      <tr key={row.serviceId}>
                        <td>
                          {row.name} <span className="chip">{row.type}</span>
                        </td>
                        <td className="mono">{formatPercent(row.uptimePercent)}</td>
                        <td className="mono">{formatMs(row.avgResponseTimeMs)}</td>
                        <td>{row.incidents}</td>
                        <td>{formatDuration(row.downtimeSeconds)}</td>
                        <td>{formatDuration(row.longestOutageSeconds)}</td>
                        <td>{formatDuration(row.mttrSeconds)}</td>
                        <td>{formatDuration(row.mttaSeconds)}</td>
                        <td>
                          {row.slaTargetPercent === null ? (
                            '-'
                          ) : (
                            <>
                              <span
                                className={`badge ${row.slaMet === false ? 'badge-down' : 'badge-up'}`}
                              >
                                {row.slaMet === null
                                  ? 'No data'
                                  : row.slaMet
                                    ? 'Met'
                                    : 'Breached'}
                              </span>{' '}
                              <span className="muted small">
                                goal {row.slaTargetPercent}%
                                {row.errorBudgetRemainingPercent !== null &&
                                  `, ${row.errorBudgetRemainingPercent}% budget left`}
                              </span>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default Reports;
