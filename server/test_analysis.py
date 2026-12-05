"""Run: python test_analysis.py"""

import numpy as np
from analysis import find_reps

# 3 squats: 1.5 s down, 1 s up over 0.5 m, 1 s pause at the top, 100 Hz.
t = np.arange(0, 12, 0.01)
pos = np.zeros_like(t)
for k in range(3):
    start = 1 + k * 3.5
    down = (t >= start) & (t < start + 1.5)
    up = (t >= start + 1.5) & (t < start + 2.5)
    pos[down] = -0.5 * (1 - np.cos(np.pi * (t[down] - start) / 1.5)) / 2
    pos[up] = -0.5 + 0.5 * (1 - np.cos(np.pi * (t[up] - start - 1.5))) / 2
pos += np.random.default_rng(0).normal(0, 0.0005, len(t))  # encoder noise

reps = find_reps(t, pos)
assert len(reps) == 3, reps
for rep in reps:
    assert 0.45 < rep["rom"] < 0.52, rep
    assert 0.45 < rep["mean_velocity"] < 0.65, rep  # ~0.5 m over ~1 s
    assert 0.7 < rep["peak_velocity"] < 0.85, rep  # cosine peak = pi/4 * 0.5 / 0.5 = 0.785
assert find_reps(t, np.zeros_like(t)) == []

# Deadlift: starts low, pulls 0.5 m in 1 s, held at the top, set ends there.
t2 = np.arange(0, 3, 0.01)
pos2 = 0.5 * np.clip(t2 - 1, 0, 1)
reps = find_reps(t2, pos2)
assert len(reps) == 1 and 0.48 < reps[0]["mean_velocity"] < 0.52, reps

# Grinder: up 0.3 m, slips down 3 cm, 1 s fight, then up to 0.6 m. One rep, slow part counted.
t3 = np.arange(0, 6, 0.01)
pos3 = np.interp(t3, [0, 1, 2, 2.3, 3.3, 4.3, 6], [0, 0, 0.3, 0.27, 0.27, 0.6, 0.6])
reps = find_reps(t3, pos3)
assert len(reps) == 1, reps
assert 0.58 < reps[0]["rom"] < 0.61 and 0.17 < reps[0]["mean_velocity"] < 0.2, reps

# Unrack (12 cm) before 3 full reps, then a half rep: all kept, short ones flagged.
points, level = [(0, 0.5), (1, 0.62), (2, 0.62), (3, 0.5)], 0.5
for top in [0.5, 0.5, 0.5, 0.2]:
    start = points[-1][0]
    points += [(start + 1, level - top), (start + 2, level), (start + 3, level)]
t4 = np.arange(0, points[-1][0], 0.01)
pos4 = np.interp(t4, *zip(*points))
reps = find_reps(t4, pos4)
assert [r["partial"] for r in reps] == [True, False, False, False, True], reps
assert not find_reps(t2, pos2)[0]["partial"]  # a one-rep set has nothing to compare against

# Bench, reracking right after the last rep: lockout at 76.7 cm by 48.5 s, then drifts up to
# 78.5 cm and drops onto the hooks. Shape taken from a real 110 kg set.
t5 = np.arange(46, 52, 0.01)
pos5 = np.interp(t5, [46, 47.4, 48.4, 48.5, 49, 49.4, 52], [0.77, 0.564, 0.758, 0.767, 0.785, 0.735, 0.733])
reps = find_reps(t5, pos5)
assert len(reps) == 1 and reps[0]["end"] < 48.6 and reps[0]["rom"] < 0.21, reps

# Squat, walked back into the rack: lockout at 115.6 cm, a 2 cm bounce, still for 0.4 s, then up 7 cm into the
# hooks and down onto them. Shape taken from a real 165 kg set.
t6 = np.arange(54, 61, 0.01)
pos6 = np.interp(t6, [54, 54.92, 55.92, 56.12, 56.33, 56.4, 56.8, 57.5, 58, 61],
                 [1.11, 0.654, 1.156, 1.132, 1.156, 1.158, 1.16, 1.227, 1.16, 1.16])
reps = find_reps(t6, pos6)
assert len(reps) == 1 and reps[0]["end"] < 56 and 0.45 < reps[0]["mean_velocity"] < 0.6, reps

# Squat, lockout at 114.3 cm, wobbles down 2 cm and back, then creeps up 1 cm without going
# still. Shape taken from a real 185 kg set: the rep ends at the first lockout.
t7 = np.arange(47.5, 51, 0.01)
pos7 = np.interp(t7, [47.5, 47.93, 48.8, 49.18, 49.38, 49.53, 49.7, 50.2, 51],
                 [0.70, 0.614, 0.90, 1.143, 1.124, 1.143, 1.139, 1.154, 1.112])
reps = find_reps(t7, pos7)
assert len(reps) == 1 and reps[0]["end"] < 49.2, reps

# Deadlift, touch and go off a bounce: lands at 17.9 cm, bounces 3 cm and settles at 18.7 cm, takes the
# slack out (2.4 cm at under 0.05 m/s), then pulls to 57.4 cm. Shape taken from a real 160 kg set:
# the rep starts at the pull, not at the landing.
t8 = np.arange(36, 39.3, 0.01)
pos8 = np.interp(t8, [36, 36.5, 36.6, 36.75, 36.85, 37, 37.4, 37.9, 38.5, 38.85, 39.3],
                 [0.48, 0.1786, 0.2083, 0.1793, 0.19, 0.187, 0.188, 0.211, 0.4237, 0.5744, 0.465])
reps = find_reps(t8, pos8, from_floor=True)  # a crop: the set itself starts on the floor
assert len(reps) == 1 and reps[0]["start"] > 37.8 and 0.35 < reps[0]["mean_velocity"] < 0.5, reps

# Bench, last rep: lockout at 77.3 cm, settles 6 mm lower, then rises 2 cm at about 0.1 m/s onto
# the hooks and drops into them. Shape taken from a real 100 kg set: the rep ends at the lockout.
t9 = np.arange(55.5, 61, 0.01)
pos9 = np.interp(t9, [55.5, 56.35, 56.45, 56.75, 57.1, 57.27, 57.43, 57.6, 57.9, 61],
                 [0.757, 0.538, 0.538, 0.589, 0.726, 0.7726, 0.7664, 0.786, 0.706, 0.71])
reps = find_reps(t9, pos9)
assert len(reps) == 1 and reps[0]["end"] < 57.3 and reps[0]["rom"] < 0.24, reps

# Squat, last rep of 5: lockout at 113.6 cm, bounces 3 cm, back up, then walked 7 cm up into the
# hooks without a pause. Shape taken from a real 180 kg set, after two plain 50 cm reps: the rep
# ends at the lockout, since going on to the hooks would make it 10 cm longer than the others.
t10 = np.arange(64, 78, 0.01)
pos10 = np.interp(t10, [64, 65, 66, 67, 68, 69, 71, 72, 72.8, 73.4, 73.8, 74, 74.16, 74.48, 74.72, 75.04, 75.48, 76.04, 78],
                  [1.13, 0.63, 1.13, 1.13, 0.63, 1.13, 1.13, 0.938, 0.6059, 0.7962, 1.0254, 1.1363, 1.1047,
                   1.1433, 1.131, 1.1639, 1.2135, 1.148, 1.1476])
reps = find_reps(t10, pos10)
assert len(reps) == 3 and reps[-1]["end"] < 74.1 and 0.4 < reps[-1]["mean_velocity"] < 0.5, reps

# Spoto bench, last rep of a heavy set: paused 2 cm off the chest at 57.4 cm, then grinds up
# 5 cm at under 0.1 m/s for most of a second before speeding up to lockout at 79.1 cm. Shape
# taken from a real 115 kg set: the rep starts off the pause, not where it speeds up.
t10 = np.arange(46, 50, 0.01)
pos10 = np.interp(t10, [46, 46.5, 46.75, 47, 47.25, 47.45, 47.55, 47.75, 48, 48.4, 48.7, 49, 49.13, 50],
                  [0.725, 0.713, 0.659, 0.605, 0.579, 0.574, 0.575, 0.587, 0.613, 0.647, 0.689, 0.768, 0.791, 0.789])
reps = find_reps(t10, pos10)
assert len(reps) == 1 and reps[0]["start"] < 47.7 and reps[0]["rom"] > 0.2, reps

# Deadlift, 245 kg single: main pull to 35.4 cm, slows under 0.1 m/s, then creeps 2.6 cm on to
# lockout over 0.36 s. Shape taken from a real set: the creep stays in the rep (end, ROM) but
# not in the mean velocity.
t11 = np.arange(61, 66.5, 0.01)
pos11 = np.interp(t11, [61, 62.04, 62.55, 63, 63.69, 63.99, 64.08, 64.23, 64.35, 64.6, 65, 65.5, 66.5],
                  [0.046, 0.046, 0.0635, 0.095, 0.2641, 0.3537, 0.3582, 0.374, 0.3796, 0.3729, 0.37, 0.05, 0.045])
reps = find_reps(t11, pos11)
assert len(reps) == 1 and reps[0]["end"] > 64.15 and reps[0]["rom"] > 0.27, reps
assert 0.24 < reps[0]["mean_velocity"] < 0.3, reps  # 0.227 when the creep counts

# Squat, last rep of 5: lockout at 110.2 cm, bounces 3 cm, then walked up in steps (111, 116 cm)
# into hooks at 121.8 cm and down onto them at 115 cm. Shape taken from a real 170 kg set: the rep
# ends at the lockout, however far above it the hooks are.
t12 = np.arange(67, 72, 0.01)
pos12 = np.interp(t12, [67, 67.6, 68.775, 68.955, 69.255, 69.405, 69.795, 70.305, 70.755, 72],
                  [1.13, 0.675, 1.1021, 1.0728, 1.1105, 1.1037, 1.1602, 1.2178, 1.1489, 1.15])
reps = find_reps(t12, pos12)
assert len(reps) == 1 and reps[0]["end"] < 68.8 and reps[0]["rom"] < 0.44, reps

# Paused bench: touches the chest at 54.6 cm, comes back up 8 mm as the chest takes the bar, sinks
# 3 mm and holds, then presses to lockout at 75.3 cm. Shape taken from a real 95 kg set: the rep
# starts off the pause, not at the touch, so the pause is not in the mean velocity.
t13 = np.arange(29.5, 33, 0.01)
pos13 = np.interp(t13, [29.5, 30.1, 30.94, 31.24, 31.44, 31.49, 31.74, 31.99, 32.19, 33],
                  [0.7243, 0.709, 0.5455, 0.5538, 0.5504, 0.5505, 0.5958, 0.6997, 0.7527, 0.7503])
reps = find_reps(t13, pos13)
assert len(reps) == 1 and reps[0]["start"] > 31.4 and reps[0]["mean_velocity"] > 0.25, reps

print("ok")
