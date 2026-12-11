# 1RM estimate

The app estimates a one-rep max from every set with a load, by blending a reps + RPE
formula with a velocity formula. Each lift has its own constants, and two of them adapt
to the lifter without a 1RM test.

Code: `RM_CURVES`, `repsRM`, `velRM`, `setRir`, `rmFit`, `setRM`, `estimateRMs` in
[client/src/lib/metrics.ts](../../client/src/lib/metrics.ts). Shown on the set screen
("1RM est"), in History ("e1RM"), and in Trends ("Estimated 1RM per day"). Reps in
reserve come from the [RPE model](rpe.md).

## Why a blend

Neither method wins alone:

- Near failure, reps + RPE is more accurate (squat: 4.4 % vs 7.0 % per set).
- More than 5 reps from failure, reps + RPE has nothing to go on; velocity still works.
- Their errors are independent (correlation 0.08), so averaging them helps.

The app's earlier method fitted a straight line through load vs fastest-rep velocity and
read it at a fixed 0.30 m/s. The line is fine; the read-off speed was not. In the squat
the line meets the true 1RM at 0.36 m/s, so that method read 7 to 9 % high.

Squat, each estimate scored against a measured 1RM (Jukic: 46 lifters, 276 sets):

| Method | One set | Whole day (median) |
|--------|---------|--------------------|
| Earlier app method (own line read at 0.30 m/s) | 9.1 % (bias +7.4 %) | 10.0 % |
| Standard formula `w(1 + reps/30)` | 5.7 % (bias +4.0 %) | |
| Velocity formula alone | 7.0 % | 6.9 % |
| Reps formula alone | 4.4 % | 3.9 % |
| Blend 2:1, no history | 4.1 % | 3.7 % |
| Blend 2:1, after one day of the lifter's history | 3.6 % | 3.1 % (78 % within 5 %) |

## Model

Per set:

```
reps:      1RM = load · (1 + (reps + RIR − 1) / k)
velocity:  1RM = load / (1 − slope · (v_fastest − vmax))
both:      (2 · reps + velocity) / 3
```

- `RIR` = 10 − felt RPE when entered (RPE 5 or more). Otherwise 10 − the estimated RPE,
  when it is above 5. Otherwise there is no reps estimate.
- Deadlift sets without a felt RPE get no reps estimate: the velocity RPE model is too
  loose there.
- The velocity estimate is skipped when it puts the load under 55 % of 1RM, because the
  constants are checked only at 60 to 90 %. It never goes below the load lifted.
- With one estimate, that one is used.
- Day value: median of the day's set estimates. The best set of the day reads 2 to 3 %
  high, so it is not used.

Constants:

| Lift | k | slope (share of 1RM per m/s) | vmax (m/s) | Source |
|------|---|------|------|--------|
| Squat | 33 | 1.07 | 0.36 | Fitted and tested on Jukic |
| Bench | 30 | 0.65 | 0.17 | k from Nuzzo; vmax near the published 0.16; slope from memory, **unverified** |
| Deadlift | 31 | 0.82 | 0.18 | k from Nuzzo (7 study groups); slope and vmax fitted on Shaw |

`vmax` is where the lifter's load-velocity line meets their true 1RM. It is higher than
the speed of a failed rep, because the line straightens out the last few percent.
Other exercises get the reps formula only, with k 31.

### Personalization

1. **k, from the lifter's sets agreeing with each other.** On any day with two or more
   sets of the same exercise that have a RIR, the k that makes them imply the same 1RM
   is found by a regression. A variation has its own 1RM, so its sets are compared only
   with each other, never with the main lift or another variation. It is pulled toward the lift's starting k (weight 20) and clamped to
   15..60. A heavy single or double near RPE 10 next to a higher-rep set pins it best.
2. **vmax, from velocity agreeing with the reps estimate.** Each such set implies a
   vmax given the day's reps-based 1RM. The personal value averages them with the
   starting vmax counted as 3 sets.

The slope is not personalized.

## Load calculator

The Load tab turns the last warmup (weight, reps, felt RPE) into a load for the main set
(reps, target RPE). Both sets go through the reps formula to the same 1RM, with the
lifter's `k` for the selected lift (`planLoad`):

```
load = warmup · (1 + (reps + 10 − felt RPE − 1) / k) / (1 + (target reps + 10 − target RPE − 1) / k)
```

The result is rounded to 2.5 kg (5 lb). It uses only what is typed in; no velocity. Warmups are usually far from failure, where
the reps formula is weakest (6 % error at 6+ reps in reserve, see below) and felt RPE is
least reliable, so a warmup at RPE 6 or harder gives a better number.

## Evidence

| Dataset | Contents | Used for |
|---------|----------|----------|
| [Jukic et al. 2024](https://osf.io/5ejcp/) | Back squat. 46 lifters, measured 1RM, sets to failure at 70/80/90 % on two days, done heaviest first | All squat numbers |
| [Shaw et al. 2022](https://osf.io/z2h3f/) | Deadlift. 17 lifters, velocity at 60 and 80 % of a measured 1RM | Deadlift slope, vmax, error |
| [Nuzzo et al. 2023](https://osf.io/s94gf/) | 952 study groups, reps to failure at a % of 1RM, by exercise | Rep constant per lift |
| [Greig et al. 2023](https://osf.io/6dxp5/) | Meta-analysis of 107 load-velocity 1RM models, 434 lifters | Velocity error by lift in the literature |
| [Lake et al. 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5968962/) | Deadlift 1RM velocity vs last rep of failure sets (published numbers) | Deadlift vmax check |

### Velocity

- **The load-velocity line is straight** between 70 and 90 % (median R² 0.98; 80 % sits
  0.004 m/s off the 70–90 % midpoint on average).
- **It must be read at the right speed.** Squat: each lifter's line meets their true 1RM
  at 0.36 m/s on average (sd 0.07), while failed reps move at about 0.27. Deadlift: the
  60–80 % line reaches 100 % at 0.17 m/s (sd 0.08); Lake measured 0.16 at a true max.
  Read at 0.30 m/s, deadlift 1RM comes out 12 % high.
- **The literature agrees velocity overshoots.** Greig et al.: load-velocity models
  overestimate 1RM by 3.7 % on average whatever the modelling, with errors around 9 %.
  Per-model median error in their data: squat 9.1 %, bench 7.8 %, deadlift 7.6 %.
  [A 2025 preprint](https://sportrxiv.org/index.php/server/preprint/view/675) on the
  same squat data finds the line bends at 85 to 95 % of 1RM.
- **Deadlift velocity works about as well as squat:** 5.6 to 5.9 % per set with the
  lift's constants. With a personal vmax it reached 3.9 to 5.2 %, but that test anchored
  on known percentages, so it is optimistic.
- **Using a last-rep threshold instead underestimates.** Lake et al. found deadlift 1RM
  predicted from last-rep speed of failure sets came out 9 to 15 % low.

### Reps

- **Formula shape.** With `w(1 + reps/k)` the best k drifts with load (38, 36, 33 at 90,
  80, 70 %). With `w(1 + (reps − 1)/k)` it is flatter (28.5, 32, 31), so the app uses
  that form. A single at RPE 10 is then exactly its own 1RM.
- **Rep constant by lift** (trained lifters, 70–95 % 1RM, Nuzzo): bench 30 (middle half
  of studies 28–33), squat 34 (30–44), deadlift 31 (28–34, only 7 groups). Jukic's squat
  lifters: 32 (middle half 26–36).
- **Lifts differ less than lifters.** Average reps at 80 %: bench 8.7, deadlift 10.0,
  squat 11.1. The claim that the deadlift allows more reps at a given % could not be
  confirmed. Differences between lifters are larger, which is the case for a personal k.
  An older study ([LeSuer 1997](https://journals.lww.com/nsca-jscr/abstract/1997/11000/the_accuracy_of_prediction_equations_for.1.aspx))
  found rep formulas underestimated deadlift 1RM in untrained lifters.
- **Personal k needs the pull.** Fitting k from a lifter's own sets without pulling it
  toward the lift's value gave 6.8 % error, worse than no personalization (4.6 %). With
  the pull it gave 4.0 %.

### RIR source and distance from failure

Squat, every possible stopping point of every set, error in % of 1RM:

| True RIR | 0 | 1 | 2 | 3 | 4 | 5 | 6+ |
|----------|---|---|---|---|---|---|----|
| Reps + exact RIR | 4.6 | 4.6 | 4.5 | 4.5 | 4.8 | 5.1 | 6.0 |
| Reps + RIR off by ±1 at random | 4.7 | 4.8 | 4.9 | 4.9 | 5.1 | 5.2 | 6.2 |
| Reps + RIR from the velocity RPE model | 4.4 | 4.5 | 4.5 | 4.4 | 4.6 | 5.1 | 9.2 |
| Velocity alone | 5.6 | 5.6 | 5.6 | 5.7 | 5.8 | 5.7 | 6.2 |
| Average of the two | 3.8 | 3.7 | 3.9 | 4.0 | 4.2 | 4.3 | 6.7 |

Near failure the source of the RIR barely matters. Past 5 in reserve the reps formula
falls apart, which is why it is skipped there.

### Blend weight

Squat, shipped constants, share of the reps estimate in the blend:

| Reps share | 0 | 0.5 | 0.6 | 0.67 | 1.0 |
|------------|---|-----|-----|------|-----|
| One set, no history | 7.0 % | 4.5 % | 4.2 % | 4.1 % | 4.4 % |
| One set, after one day | 5.1 % | 3.8 % | 3.6 % | 3.6 % | 3.9 % |

### Why personalization works

A lifter's error is mostly a stable trait. The same lifter's error on day 1 and day 2
correlates 0.67 for the reps formula and 0.85 for velocity. In the deadlift data the
spread between lifters is 5.5 %, against 3.9 % from set to set. Personalization was
tested with one day of history; further gains with more days are expected but not
measured.

## Limits

- Bench has no open dataset with per-rep velocity and a measured 1RM, so its constants
  are untested.
- Jukic's sets were done to failure, heaviest first, which inflates the velocity bias
  somewhat. Deadlift is tested for velocity only, at 60 and 80 %.
- Not done: smoothed trend line, per-lifter slope, a field for a tested 1RM (a single
  logged at RPE 10 acts as one), a script in this repo that re-runs the validation.

## Sources

- [Greig et al. 2023, paper](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10432349/)
- [Nuzzo et al. 2023, paper](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10933212/)
- [Lake et al. 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5968962/)
- [Breakpoint load-velocity model, 2025 preprint](https://sportrxiv.org/index.php/server/preprint/view/675)
- [LeSuer et al. 1997](https://journals.lww.com/nsca-jscr/abstract/1997/11000/the_accuracy_of_prediction_equations_for.1.aspx)
