# RPE estimate from velocity

The app estimates each set's RPE from the speed of its last full rep. Each lift has its
own starting curve, and the curve adapts to the lifter as they log the RPE they felt.

Code: `RPE_CURVES`, `rpeFit`, `estimateRpe`, `rpeRange` in
[mobile/src/lib/metrics.ts](../../mobile/src/lib/metrics.ts). Shown on the set screen
("RPE est", "RPE felt"), in History, and in Trends ("Rep speed vs RPE": the starting
curve, the lifter's curve, and the reps it learned from).

## Model

RPE = 10 − reps in reserve (RIR). Velocity of a rep against its RIR follows a curve that
flattens away from failure:

```
v(RIR) = v0 + a · (1 − e^(−RIR/5))
RIR    = −5 · ln(1 − (v_last − v0) / a)        clamped to 0..5
RPE    = 10 − RIR
```

`v0` is the speed at failure; `a` is how much faster a rep is when far from failure.

Starting curves:

| Lift | v0 (m/s) | a (m/s) | Source |
|------|----------|---------|--------|
| Squat | 0.28 | 0.31 | Fitted to Jukic 2024 (2,601 reps with known RIR) |
| Bench | 0.17 | 0.24 | Fitted to Robinson 2023 per-lifter averages, scaled down by how much the same fit overshoots squat. Approximate |
| Deadlift | 0.30 | 0.15 | Estimate from Lake 2017 (failure speed) and Shaw 2022 (speed lost per rep). Weakest of the three |

Other exercises get no estimate until one RPE is logged for them, then they start from
the squat curve.

### Learning from logged RPE

- Every set of the same exercise with a felt RPE of 6 or more is used. Lower ratings are
  skipped because they were unreliable in the data (below).
- Rep `j` from the end of a set rated `rpe` gets `RIR = (10 − rpe) + j`. Points with
  RIR above 8 are dropped, because the curve is flat there.
- `v0` and `a` come from a least-squares fit (`regress`) on `x = 1 − e^(−RIR/5)`, with
  three points from the starting curve (RIR 0, 2 and 5) added. Those three keep the
  curve sensible with little data, and the lifter's points outweigh them quickly.
- A fitted `a` under 0.02 falls back to the starting curve.
- A real-number RPE such as 7.75 means "between 7.5 and 8": it trains as 2.25 RIR and
  displays as `7.5–8`.
- The set being viewed is left out of its own training data. Old sets are recomputed with
  the newest curve every time they are shown.

### Error band

`± = scatter / curve slope at the estimate`. Scatter starts at 0.045 m/s (the spread of
reps around a lifter's own curve in the squat data) and moves toward the lifter's own
spread, with the start value counted as 3 points. A flat curve, like the deadlift's,
gives a wide band on its own. At RPE 8 on the starting curves: squat ±1.1, bench ±1.6,
deadlift ±2.2.

## Evidence

Datasets were read in memory from their public repositories; none are stored here.

| Dataset | Contents | Used for |
|---------|----------|----------|
| [Jukic et al. 2024](https://osf.io/5ejcp/) | Back squat. 46 trained lifters, sets to failure at 70/80/90 % 1RM on two days, 2,601 reps with RIR and mean velocity | Curve shape, squat curve, all accuracy numbers |
| [Robinson et al. 2023](https://osf.io/58hy3/) | Squat and bench. 32 men, 8 weeks of training, per-lifter average self-rated RPE and last-rep velocity | Bench curve, check on self-rated RPE |
| [Shaw et al. 2022](https://osf.io/z2h3f/) | Deadlift. 17 lifters, 102 sets at 60/80 %, per-rep velocity, not to failure | Deadlift speed lost per rep |
| [Lake et al. 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5968962/) | Deadlift velocity at 1RM and on the last rep of sets to failure (published numbers) | Deadlift failure speed |
| [Paulsen et al. 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12360324/) | Squat and bench, perceived RIR vs velocity, 2,972 sets (raw data in the supplement) | Evidence that lifts differ |

### The curve bends

Squat group mean velocity by RIR (80 % load, Jukic):

| RIR | 0 | 1 | 2 | 3 | 4 | 5 | 8 | 12 |
|-----|---|---|---|---|---|---|---|----|
| m/s | 0.28 | 0.34 | 0.37 | 0.41 | 0.44 | 0.47 | 0.53 | 0.51 |

The last rep before failure costs 0.06 m/s, a rep five out about 0.02, and beyond 8 the
curve is flat.

Predicting RIR on the other test day with a lifter's own model (mean error in reps, true
RIR 0 to 5):

| Model | Error |
|-------|-------|
| Straight line, trained on all reps | 1.19 |
| Straight line, trained on RIR ≤ 5 only | 1.02 |
| Curve (`e^(−RIR/5)`), trained on all reps | 0.97 |
| Curve with the bend constant learned per lifter | 1.00 |

The bend constant barely matters (1.03 to 1.05 for any value from 3 to 8), so it is
fixed at 5. Using the last 2 or 3 reps instead of only the last gave 0.96 to 0.97, so
the model uses the last rep.

### One curve per lift, not per load

Squat velocity at a given RIR is the same across loads: at RIR 3 it is 0.41, 0.41 and
0.42 m/s at 90, 80 and 70 % 1RM. Jukic et al. also found a single curve pooled across
loads fits about as well as load-specific ones.

### Lifts differ

- **Bench vs squat.** Last-rep velocity at self-rated RPE 5, 7.5 and 10 (Robinson):
  bench 0.34, 0.25, 0.19; squat 0.55, 0.43, 0.31. Bench runs at about 0.6 of squat
  speed. Paulsen et al. report every lifter rated a squat closer to failure than a bench
  at the same speed.
- **Deadlift.** Its 1RM moves at 0.16 m/s, but the last rep of a set to failure at 70 to
  80 % moves at 0.28 to 0.32 (sd 0.11). Speed drops only about 0.02 m/s per rep. The
  curve is flat, so velocity says little about RPE. A 2026 hex-bar deadlift study found
  even individual models too imprecise. Expect ±2 to 3 RPE.

### Accuracy and personalization (squat)

Exact shipped variant, scored on the other test day, true RIR 0 to 5:

| Own sets logged | Mean error (RPE) | Within 1 | Within 2 | Truth inside the band |
|-----------------|------------------|----------|----------|-----------------------|
| 0 | 1.04 | 61 % | 87 % | 61 % |
| 1 | 0.95 | 65 % | 89 % | 61 % |
| 3 | 0.90 | 66 % | 90 % | 69 % |

These use the squat curve fitted on the same lifters, so they flatter it. With the
starting curve fitted on the other lifters only (a fairer test of a close variant), the
error is 1.20 with no own sets and 1.02 with three.

The floor is rep-to-rep scatter (0.044 m/s), about one rep of signal near failure.

**Wrong starting curve.** A badly wrong curve gives 2.7 RPE error. With a light starting
weight, one logged set brings it to 1.19 and two to 0.99. A heavy weight is slower (1.50,
then 1.08), and with a correct curve the weight makes no difference. Hence the light
weight: three starting points.

**Self-rated labels** (simulated on the squat data, error with three logged sets):

| Training labels | Error |
|-----------------|-------|
| Exact, sets to failure | 0.96 |
| Stopped 1 to 3 short, exact | 0.97 |
| Stopped 1 to 3 short, off by ±1 at random | 0.99 |
| Stopped 1 to 3 short, always 1 too hard | 1.02 |
| Stopped 1 to 3 short, always 1 too easy | 1.06 |
| Stopped 3 to 5 short, always 2 too hard | 1.03 |

On real self-ratings (Robinson), the squat curve matched lifters averaging RPE 7 or more
to 1.0 RPE. Sets rated RPE 5 were much faster than a true 5-in-reserve rep (0.55 vs
0.47 m/s), which is why sets rated under 6 are not used for learning.

## Limits

- All rep-level accuracy numbers are squat, rested sets, lab conditions. Bench and
  deadlift curves have no rep-level validation.
- Fatigued later sets read worse in the literature. One study of recreational lifters
  found set-1 velocities predicted later-set RIR correctly for only 31 % of reps
  ([2023](https://www.pubmed.gov/37552530/)).
- Not done: per-load curves, per-lifter bend, recency weighting, a script in this repo
  that re-runs the validation.

## Sources

- [Jukic et al. 2024, paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC10901726)
- [Paulsen et al. 2025](https://pmc.ncbi.nlm.nih.gov/articles/PMC12360324/)
- [Lake et al. 2017](https://pmc.ncbi.nlm.nih.gov/articles/PMC5968962/)
- [Helms et al. 2017, RPE and velocity in powerlifters](https://pubmed.ncbi.nlm.nih.gov/27243918/)
- [Hex-bar deadlift RIR study, 2026](https://www.ovid.com/jnls/nsca-jscr/abstract/10.1519/jsc.0000000000005549~velocity-based-monitoring-lacks-both-accuracy-and)
- [Velocity does not accurately assess RIR, 2023](https://www.pubmed.gov/37552530/)
