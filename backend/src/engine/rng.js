// Seeded random numbers, so simulations give the same answer for the same state.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Standard normal draw (Box-Muller).
export function normal(rng) {
  let u = 0;
  while (u === 0) u = rng();
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Student-t draw with `df` degrees of freedom, used by the evaluation to add heavy-tailed noise.
export function studentT(rng, df) {
  const z = normal(rng);
  let chi2 = 0;
  for (let i = 0; i < df; i += 1) chi2 += normal(rng) ** 2;
  return z / Math.sqrt(chi2 / df);
}
