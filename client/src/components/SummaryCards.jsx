import { AlertTriangle, CheckCircle2, Server, XCircle } from 'lucide-react';

function SummaryCards({ summary }) {
  const cards = [
    { label: 'Total services', value: summary.totalServices, tone: '', Icon: Server },
    { label: 'Up', value: summary.up, tone: 'tone-up', Icon: CheckCircle2 },
    { label: 'Down', value: summary.down, tone: 'tone-down', Icon: XCircle },
    {
      label: 'Open incidents',
      value: summary.openIncidents,
      tone: 'tone-warn',
      Icon: AlertTriangle,
    },
  ];
  return (
    <div className="cards">
      {cards.map(({ label, value, tone, Icon }) => (
        <div key={label} className={`card ${tone}`}>
          <div className="card-icon">
            <Icon size={22} />
          </div>
          <div>
            <div className="card-value">{value}</div>
            <div className="card-label">{label}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

export default SummaryCards;
