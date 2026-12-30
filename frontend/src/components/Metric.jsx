export function Metric({ label, value, trend, icon }) {
  return <div className="metric"><div className="metric-icon">{icon}</div><div><span>{label}</span><strong>{value}</strong></div><em>{trend}</em></div>
}
