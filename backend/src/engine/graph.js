// Dependency graph helpers. `deps` maps a task id to the ids it depends on.

export class CycleError extends Error {
  constructor(cycle) {
    super(`Dependencies form a cycle: ${cycle.join(' -> ')}`);
    this.name = 'CycleError';
    this.cycle = cycle;
  }
}

/** Returns one cycle as a list of ids (first id repeated at the end), or null. */
export function findCycle(ids, deps) {
  const WHITE = 0;
  const GREY = 1;
  const BLACK = 2;
  const color = new Map(ids.map((id) => [id, WHITE]));
  const stack = [];

  function visit(id) {
    color.set(id, GREY);
    stack.push(id);
    for (const d of deps.get(id) ?? []) {
      if (!color.has(d)) continue;
      if (color.get(d) === GREY) return [...stack.slice(stack.indexOf(d)), d];
      if (color.get(d) === WHITE) {
        const found = visit(d);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(id, BLACK);
    return null;
  }

  for (const id of ids) {
    if (color.get(id) === WHITE) {
      const found = visit(id);
      if (found) return found;
    }
  }
  return null;
}

export function dependentsOf(ids, deps) {
  const out = new Map(ids.map((id) => [id, []]));
  for (const id of ids) {
    for (const d of deps.get(id) ?? []) if (out.has(d)) out.get(d).push(id);
  }
  return out;
}

/** Kahn's algorithm. Prerequisites come before the tasks that need them. */
export function topologicalOrder(ids, deps) {
  const known = new Set(ids);
  const indegree = new Map(ids.map((id) => [id, (deps.get(id) ?? []).filter((d) => known.has(d)).length]));
  const dependents = dependentsOf(ids, deps);
  const queue = ids.filter((id) => indegree.get(id) === 0);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const k of dependents.get(id)) {
      indegree.set(k, indegree.get(k) - 1);
      if (indegree.get(k) === 0) queue.push(k);
    }
  }
  if (order.length !== ids.length) throw new CycleError(findCycle(ids, deps));
  return order;
}

/**
 * d'_j = min(d_j, min over dependents k of d'_k - p_k), in reverse topological order.
 * A task must finish early enough for everything waiting on it to finish too.
 * @param {(id) => number} durationMs work time of a task, in milliseconds
 * @param {(id) => number} deadline epoch ms, or Infinity when there is none
 */
export function modifiedDeadlines(order, deps, durationMs, deadline) {
  const dependents = dependentsOf(order, deps);
  const out = new Map();
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const j = order[i];
    let d = deadline(j);
    for (const k of dependents.get(j)) d = Math.min(d, out.get(k) - durationMs(k));
    out.set(j, d);
  }
  return out;
}
