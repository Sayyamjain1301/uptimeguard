function SummaryCards({ summary }) {
  const cards = [
    { label: 'Total services', value: summary.totalServices, tone: '' },
    { label: 'Up', value: summary.up, tone: 'tone-up' },
    { label: 'Down', value: summary.down, tone: 'tone-down' },
    { label: 'Open incidents', value: summary.openIncidents, tone: 'tone-warn' },
  ];
  return (
    <div className="cards">
      {cards.map((card) => (
        <div key={card.label} className={`card ${card.tone}`}>
          <div className="card-value">{card.value}</div>
          <div className="card-label">{card.label}</div>
        </div>
      ))}
    </div>
  );
}

export default SummaryCards;
