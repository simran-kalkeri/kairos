// Learns how far off your time estimates usually are, per category of work.
//
// For each finished task, r = ln(actual / estimate). The log ratios of a category
// are modelled as normal, and the category mean is shrunk towards your overall
// mean, which is itself shrunk towards 0 (no bias). See docs/design.md.

export const DEFAULT_PRIORS = Object.freeze({ k0: 2, k: 3, sigma0: 0.5 });
export const GENERAL = 'general';

const Z = { 0.5: 0.6745, 0.8: 1.2816, 0.9: 1.6449, 0.95: 1.96 };

export function normalizeCategory(category) {
  const s = String(category ?? '').trim().toLowerCase();
  return s || GENERAL;
}

function summarize(n, mu, variance, strength) {
  return {
    n,
    mu,
    sigma: Math.sqrt(variance),
    predictiveSigma: Math.sqrt(variance * (1 + 1 / (n + strength))),
    multiplier: Math.exp(mu),
  };
}

/**
 * @param {{category?: string, estimateMinutes: number, actualMinutes: number}[]} samples
 */
export function learnBias(samples, priors = DEFAULT_PRIORS) {
  const { k0, k, sigma0 } = priors;
  const rows = [];
  for (const s of samples) {
    const e = Number(s.estimateMinutes);
    const a = Number(s.actualMinutes);
    if (!(e > 0) || !(a > 0) || !Number.isFinite(e) || !Number.isFinite(a)) continue;
    rows.push({ category: normalizeCategory(s.category), r: Math.log(a / e) });
  }

  const n = rows.length;
  const muAll = rows.reduce((acc, x) => acc + x.r, 0) / (n + k0);
  const ssAll = rows.reduce((acc, x) => acc + (x.r - muAll) ** 2, 0);
  const varAll = (ssAll + k0 * sigma0 ** 2) / (n + k0);

  const groups = new Map();
  for (const x of rows) {
    if (!groups.has(x.category)) groups.set(x.category, []);
    groups.get(x.category).push(x.r);
  }

  const categories = {};
  for (const [category, rs] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const nc = rs.length;
    const mean = rs.reduce((acc, r) => acc + r, 0) / nc;
    const mu = (nc * mean + k * muAll) / (nc + k);
    const ss = rs.reduce((acc, r) => acc + (r - mu) ** 2, 0);
    const variance = (ss + k * varAll) / (nc + k);
    categories[category] = summarize(nc, mu, variance, k);
  }

  return { priors: { k0, k, sigma0 }, overall: summarize(n, muAll, varAll, k0), categories };
}

/** The learned bias to apply to a task of this category. */
export function biasFor(model, category) {
  const found = model.categories[normalizeCategory(category)];
  if (found) return { ...found, source: 'category' };
  // No history in this category yet: use the overall bias, with the extra
  // uncertainty of a category that has n_c = 0.
  const { overall, priors } = model;
  return {
    n: 0,
    mu: overall.mu,
    sigma: overall.sigma,
    predictiveSigma: Math.sqrt(overall.sigma ** 2 * (1 + 1 / priors.k)),
    multiplier: overall.multiplier,
    source: 'overall',
  };
}

export function correctedEstimate(model, category, estimateMinutes) {
  return estimateMinutes * biasFor(model, category).multiplier;
}

/** Central predictive interval for how long a task will really take. */
export function predictiveInterval(model, category, estimateMinutes, coverage = 0.8) {
  const z = Z[coverage];
  if (z === undefined) throw new Error(`Unsupported coverage ${coverage}`);
  const b = biasFor(model, category);
  return {
    low: estimateMinutes * Math.exp(b.mu - z * b.predictiveSigma),
    mid: estimateMinutes * Math.exp(b.mu),
    high: estimateMinutes * Math.exp(b.mu + z * b.predictiveSigma),
  };
}
