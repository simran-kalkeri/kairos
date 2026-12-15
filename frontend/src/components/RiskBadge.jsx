import { formatPercent, riskLevel } from '../format.js';

/** Status colour always comes with an icon and a text label. */
export default function RiskBadge({ probability, unscheduled }) {
  if (unscheduled) {
    return (
      <span className="risk risk-critical" title="There isn't enough free time in the plan for this task">
        <span aria-hidden="true">✕</span> Doesn't fit
      </span>
    );
  }
  const level = riskLevel(probability);
  if (!level) return <span className="risk risk-none">No deadline</span>;
  return (
    <span className={`risk risk-${level.key}`} title={`${formatPercent(probability)} chance of missing the deadline`}>
      <span aria-hidden="true">{level.icon}</span> {level.label} · {formatPercent(probability)}
    </span>
  );
}
