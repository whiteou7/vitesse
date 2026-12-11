# References

Every datasets and studies used to build and test [rpe.md](rpe.md) and [1rm.md](1rm.md).

## Datasets

| Dataset | Contents | Used for |
|---------|----------|----------|
| [Jukic et al. 2024](https://osf.io/5ejcp/) (`Dataset.xlsx`) | Free-weight back squat. 46 trained lifters, measured 1RM, sets to failure at 70/80/90 % on two days (done heaviest first), 2,601 reps with reps in reserve and mean velocity | RPE curve shape and squat starting curve; squat rep constant (33) and speed at max (0.36 m/s); every squat accuracy number; comparing velocity, reps and blended 1RM methods; personalization tests |
| [Robinson et al. 2023](https://osf.io/58hy3/) (`Supplementary File 0.xlsx`) | Squat and bench press. 32 trained men, 8 weeks of training at set RPE targets; per-lifter average self-rated RPE, last-rep velocity, %1RM | Bench starting RPE curve; checking the squat curve against self-rated RPE; why sets rated under RPE 6 are not learned from |
| [Shaw et al. 2022](https://osf.io/z2h3f/) (`Long data.csv`) | Deadlift. 17 lifters, 102 sets at 60 and 80 % of a measured 1RM, stopped at a perceived 20 % velocity loss, per-rep velocity | Deadlift speed lost per rep; deadlift velocity slope (0.82) and speed at max (0.18 m/s); deadlift velocity-to-1RM error |
| [Nuzzo et al. 2023](https://osf.io/s94gf/) (`Data.csv`) | Meta-regression data: 952 study groups, reps to failure at a % of 1RM, by exercise | Rep constant per lift (bench 30, squat 34, deadlift 31 from 7 groups); reps at 80 % by lift |
| [Greig et al. 2023](https://osf.io/6dxp5/) (aggregate `.csv`) | 107 load-velocity 1RM prediction models from 20 studies | Typical velocity-based 1RM error by lift and equipment |


## Studies read

| Study | Read | Used for |
|-------|------|----------|
| [Jukic et al. 2024, Physiol Rep](https://pmc.ncbi.nlm.nih.gov/articles/PMC10901726) | Full text | Individual RIR-velocity models beat group models; one curve pooled across loads works |
| [Paulsen et al. 2025, PeerJ](https://pmc.ncbi.nlm.nih.gov/articles/PMC12360324/) | Full text | Squat and bench need separate curves; last-rep velocity at perceived RIR |
| [Greig et al. 2023, Sports Med](https://pmc.ncbi.nlm.nih.gov/articles/PMC10432349/) | Full text (partly via summary) | Load-velocity models overestimate 1RM by about 3.7 %; moderators |
| [Nuzzo et al. 2023, Sports Med](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10933212/) | Abstract and data | Reps at % of 1RM differ by exercise |
| [Lake et al. 2017, Sports](https://pmc.ncbi.nlm.nih.gov/articles/PMC5968962/) | Full text | Deadlift 1RM velocity 0.16 m/s vs last rep of failure sets 0.28–0.32; last-rep thresholds underestimate 1RM |
| [Helms et al. 2017, JSCR](https://pubmed.ncbi.nlm.nih.gov/27243918/) | Abstract | Velocity at 1RM and RPE by lift in powerlifters |
| [Hex-bar deadlift RIR study, 2026, JSCR](https://www.ovid.com/jnls/nsca-jscr/abstract/10.1519/jsc.0000000000005549~velocity-based-monitoring-lacks-both-accuracy-and) | Abstract | Velocity is too imprecise to read deadlift RIR |
| [Velocity does not accurately assess RIR, 2023, Eur J Sport Sci](https://www.pubmed.gov/37552530/) | Abstract | Caveat for fatigued later sets and recreational lifters |
| [Swinton et al., breakpoint load-velocity models (preprint)](https://sportrxiv.org/index.php/server/preprint/view/675) | Abstract | The load-velocity line bends at 85–95 % of 1RM |
| [Jukic et al., shaping the breakpoint model (preprint)](https://sportrxiv.org/index.php/server/preprint/view/677) | Abstract | Same; strength and experience barely change the bend |
| [Dello Stritto et al. 2025, Sports](https://pmc.ncbi.nlm.nih.gov/articles/PMC12298702/) | Full text | Squat velocity at 1RM (0.25–0.29 m/s) and threshold choice |
| [Caven et al. 2020, IJERPH](https://pmc.ncbi.nlm.nih.gov/articles/PMC7662485/) | Full text | Group vs individual velocity thresholds for squat and bench |
| [LeSuer et al. 1997, JSCR](https://journals.lww.com/nsca-jscr/abstract/1997/11000/the_accuracy_of_prediction_equations_for.1.aspx) | Abstract (via secondary sources) | Rep formulas underestimate deadlift 1RM in untrained lifters |
| Morán-Navarro et al. 2019, JSCR | Abstract | Velocity at a given RIR is stable within an exercise |
