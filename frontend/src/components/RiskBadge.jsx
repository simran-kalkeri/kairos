import { formatPercent, riskLevel } from '../format.js';
import Icon from './Icon.jsx';

const ICONS = { good: 'check', warning: 'watch', serious: 'alert', critical: 'cross' };

/** Status colour always comes with an icon and a text label. */
export default function RiskBadge({ probability, unscheduled }) {
  if (unscheduled) {
    return (
      <span className="risk risk-critical" title="There isn't enough free time in the plan for this task">
        <Icon name="cross" size={14} /> Doesn't fit
      </span>
    );
  }
  const level = riskLevel(probability);
  if (!level) return <span className="risk risk-none">No deadline</span>;
  return (
    <span className={`risk risk-${level.key}`} title={`${formatPercent(probability)} chance of missing the deadline`}>
      <Icon name={ICONS[level.key]} size={14} /> {level.label} · {formatPercent(probability)}
    </span>
  );
}
