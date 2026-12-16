import { formatPercent, riskLevel } from '../format.js';
import Icon from './Icon.jsx';

const ICONS = { good: 'check', warning: 'watch', serious: 'alert', critical: 'cross' };

/** Status colour always comes with an icon and a text label. */
export default function RiskBadge({ probability, unscheduled, hasDeadline = false, unknown = 0 }) {
  if (unscheduled) {
    return (
      <span className="risk risk-critical" title="There isn't enough free time in the plan for this task">
        <Icon name="cross" size={14} /> Doesn't fit
      </span>
    );
  }
  const level = riskLevel(probability);
  if (!level && hasDeadline) {
    return (
      <span className="risk risk-none" title="The deadline is after the end of the plan, so its risk isn't known yet">
        Due after the plan
      </span>
    );
  }
  if (!level) return <span className="risk risk-none">No deadline</span>;
  const extra = unknown > 0 ? `; in ${formatPercent(unknown)} of simulated weeks the work runs past the plan` : '';
  return (
    <span className={`risk risk-${level.key}`} title={`${formatPercent(probability)} chance of missing the deadline${extra}`}>
      <Icon name={ICONS[level.key]} size={14} /> {level.label} · {formatPercent(probability)}
    </span>
  );
}
