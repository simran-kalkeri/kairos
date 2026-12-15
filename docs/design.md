# Kairos design

Kairos is a single-user planner. You give it tasks with your own time estimates, deadlines and dependencies, and the hours you have free each week. It learns how far off your estimates usually are, plans your work into your free time, and tells you which deadlines are at risk.

It uses no LLM. Everything below is plain statistics and scheduling, so every number it shows can be traced to a formula and tested.

## Data

| Collection | Fields |
|---|---|
| `tasks` | `title`, `description`, `category`, `estimateMinutes`, `deadline`, `dependsOn[]`, `status` (`Open` / `In Progress` / `Done`), `completedAt` |
| `worksessions` | `task`, `start`, `end` (one timer run; a task's actual time is the sum of its sessions) |
| `settings` | `timezone`, `availability` (weekly windows such as Mon 18:00–22:00), `horizonDays`, `minBlockMinutes` |
| `plansnapshots` | the plan you last committed to, used to show what slipped |

### Status rules

| From | Allowed next |
|---|---|
| `Open` | `In Progress`, `Done` |
| `In Progress` | `Open` (pause), `Done` |
| `Done` | `Open` (reopen) |

- A task can't start or finish while any task it depends on isn't `Done`.
- Starting a timer moves an `Open` task to `In Progress`. Only one timer runs at a time; starting another stops the first. Finishing a task stops its timer.
- `dependsOn` must point at existing tasks, not the task itself, and must not create a cycle.
- Only `title`, `description`, `category`, `estimateMinutes`, `deadline`, `dependsOn` and `status` can be set by a client; anything else in a request body is ignored.

## 1. Learning your estimation bias

For every finished task with an estimate `e` and logged time `a`, Kairos records the log ratio `r = ln(a / e)`. `r = 0` means a perfect estimate; `r = ln 1.5` means it took 50% longer.

The log ratios for each category are modelled as normal with mean `μ_c` and spread `σ_c`. With few tasks in a category, the raw mean is noisy, so Kairos shrinks it:

- Overall bias: `μ_all = Σr / (n + k₀)`, which pulls towards 0 (no bias) until there is data. `k₀ = 2`.
- Category bias: `μ_c = (n_c · mean_c + k · μ_all) / (n_c + k)`, which pulls towards your overall bias. `k = 3`.
- Overall spread: `σ_all² = (Σ(r − μ_all)² + k₀ · σ₀²) / (n + k₀)`, with prior spread `σ₀ = 0.5`.
- Category spread: `σ_c² = (Σ(r − μ_c)² + k · σ_all²) / (n_c + k)`, which pulls towards your overall spread.

The corrected estimate is `e · exp(μ_c)`. A brand-new category falls back to your overall bias, and a brand-new user gets their own estimates back unchanged. The code is in `backend/src/engine/estimation.js`.

## 2. Planning

1. **Free time.** The weekly windows are expanded into concrete free intervals from now to the horizon, in the user's timezone.
2. **Remaining work.** For each unfinished task: corrected estimate minus time already logged, at least `minBlockMinutes`. Tasks with no estimate use the median corrected estimate of the other tasks.
3. **Modified deadlines.** A task that others depend on must finish early enough for them to finish too: `d'_j = min(d_j, min over dependents k of (d'_k − p_k))`, computed in reverse topological order.
4. **Earliest deadline first.** Repeatedly take the ready task (all dependencies done or already planned) with the earliest modified deadline, and pour its work into the earliest free time, splitting it across intervals when needed. Ties go to the task created first. Tasks without a deadline come last.

Without the minimum block size, this order gives the smallest possible maximum lateness for a single worker with precedence constraints (earliest due date with modified due dates; see Lawler 1973 for the problem `1|prec|Lmax`). Free-time windows only stretch the calendar and don't change which order is best. `backend/tests/scheduler.test.js` checks this against brute force over every valid order on 500 random instances, and fails if either the deadline ordering or the deadline modification is removed.

The minimum block size (25 minutes by default) skips free gaps too short to be useful, so with it the plan is a practical approximation of that optimum.

The output is a list of time blocks, each task's projected finish, and whether it misses its deadline.

## 3. Deadline risk

The plan uses one best guess per task, but real durations vary. Kairos simulates the planned order 2,000 times. Each run draws every task's duration from its category's learned distribution, `e · exp(N(μ_c, σ_c² · (1 + 1/(n_c + k))))`, and maps the cumulative work onto free time. A task's risk is the share of runs in which it finishes after its deadline. The random generator is seeded, so the same state gives the same numbers.

## 4. What slipped

`POST /plan/commit` saves the current projected finishes. Later plans list every task whose projected finish has moved later than the committed one, and by how much.

## Evaluation

`npm run evaluate` runs a synthetic study with simulated users whose true biases differ by category, change over time and have heavy-tailed noise, so the data does not simply match the model's assumptions. It compares the raw estimates, one global multiplier and Kairos's per-category model, and checks how well the risk forecasts are calibrated. Results go to `results/`, and the README labels them as synthetic.
