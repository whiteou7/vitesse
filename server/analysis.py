"""Turns a cord position trace into reps."""

import numpy as np

MIN_ROM = 0.10  # m, shorter upward moves are not reps (walkouts, bar settling)
PARTIAL = 0.7  # a rep under this share of the set's median ROM is flagged, not removed
REVERSAL = 0.10  # m, the bar must drop this far from its high point to end a rep
EDGE = 0.005  # m, near the bottom/top this counts as not moving yet (skips pauses)
CREEP = 0.10  # m/s, slower than this at the very top is not the lift any more
TAIL = 0.04  # m, at most this much slow rise is cut from a rep's end (longer is a slow lockout)
LOCKOUT = 0.75  # share of the rep's ROM above which a pause counts as the lockout
PAUSE = 0.2  # s the bar must hold still (under STILL) at the top for the rep to end there
STILL = 0.05  # m/s
DIP = 0.003  # m, a drop this big after the bar first reaches lockout means it got there
HELD = 0.01  # m/s, slower than this the bar is stopped (a pause), not being pressed
BOTTOM = 0.02  # m, a pause this close to the lowest point is a pause at the bottom
FLOOR = 0.25  # share of the rep's ROM: the slow setup before a pull happens below this
FINISH_ROM = 0.04  # m, a slow finish at most this long is left out of the mean velocity...
FINISH_TIME = 0.4  # s, ...if it also takes at most this long
SMOOTHING = 5  # samples in the moving average (5 = 50 ms at 100 Hz)


def velocity(t, pos):
    """t in s, pos in m -> smoothed velocity in m/s at each sample."""
    v = np.gradient(pos, t)
    return np.convolve(v, np.ones(SMOOTHING) / SMOOTHING, mode="same")


def find_reps(t, pos, from_floor=None):
    """Each rep is one rise of the bar from a low point to a high point.

    Works from position, not velocity, so a stall or a dip smaller than REVERSAL
    stays inside the rep. Lift order doesn't matter (squat or deadlift).

    from_floor: the set starts with the bar at the bottom (a deadlift). None works it out from
    where the bar rests at the start of the trace.
    """
    t, pos = np.asarray(t, float), np.asarray(pos, float)
    if len(t) < SMOOTHING * 2:
        return []
    v = velocity(t, pos)
    reps = []
    if from_floor is None:  # a deadlift rests on the floor, a bench or squat in the rack up top
        from_floor = pos[0] < (pos.min() + pos.max()) / 2

    def add_rep(low, high):
        if pos[high] - pos[low] < MIN_ROM:
            return
        # A paused rep (bench on the chest, pause squat) often comes back up a few mm off the
        # lowest point before the pause, as the chest or the lifter takes the weight, so the first
        # EDGE of rise can be well before the press. Start from the last moment the bar was
        # stopped (under HELD) near the bottom instead. A touch and go rep only stops at its
        # lowest point, so it starts where it did. A grind off the bottom keeps moving up, so it
        # stays in the rep.
        held = low + np.flatnonzero((v[low:high + 1] < HELD) & (pos[low:high + 1] < pos[low] + BOTTOM))
        base = held[-1] if held.size else low
        start = base + np.argmax(pos[base:high + 1] > pos[base] + EDGE) - 1
        # A deadlift lands, bounces and settles, then the lifter sets up and takes the slack out
        # before the pull, so the lowest point can be well before the rep. Start at the last
        # moment the bar was still slow (under CREEP) in the bottom part of the rise. A stall
        # higher up (a grinder) stays inside the rep. Only for a lift off the floor: a bench or
        # squat has no setup at the bottom, and a heavy one can rise slowly off it for most of a
        # second, which is part of the rep.
        floor = pos[low] + FLOOR * (pos[high] - pos[low])
        slow = low + np.flatnonzero((v[low:high + 1] < CREEP) & (pos[low:high + 1] < floor))
        if from_floor and slow.size:
            start = max(start, slow[-1])
        end = low + np.argmax(pos[low:high + 1] >= pos[high] - EDGE)
        # Walking a squat back into the rack lifts the bar again after a pause at lockout, so the
        # rep ends at the first pause high up in it.
        # shortcut: a grinder stalling above LOCKOUT of its ROM for PAUSE gets cut there; raise
        # LOCKOUT if that shows up.
        for k in range(start, end):
            if pos[k] - pos[start] >= LOCKOUT * (pos[end] - pos[start]):
                j = np.searchsorted(t, t[k] + PAUSE)
                if j <= end and np.all(np.abs(v[k:j]) < STILL):
                    end = k
                    break
        # Reracking drifts the bar a little higher with no drop first, so it would extend the rep.
        moving = low + np.flatnonzero(v[low:high + 1] >= CREEP)
        if moving.size and pos[high] - pos[moving[-1]] <= TAIL:
            end = min(end, moving[-1])
        # The bar can bounce or wobble at lockout before settling: end where it first got there.
        first = start + np.argmax(pos[start:end + 1] >= pos[end] - EDGE)
        if np.any(pos[first:end + 1] < pos[first] - EDGE):
            end = first
        # Reracking can also come after a small drop at lockout: the bar settles, then rises again
        # at more than CREEP onto the hooks, often in steps as the lifter walks it in, however far
        # above the lockout the hooks are. End at the first top above LOCKOUT the bar came back
        # down DIP from.
        # shortcut: a grinder that slips back DIP above LOCKOUT of its ROM and then finishes gets
        # cut at the slip; none in the recorded sets, revisit if one shows up.
        lock = pos[start] + LOCKOUT * (pos[end] - pos[start])
        top = np.maximum.accumulate(pos[start:end + 1])
        dipped = np.flatnonzero((top >= lock) & (top - pos[start:end + 1] >= DIP))
        if dipped.size:
            end = start + np.argmax(pos[start:start + dipped[0] + 1])
        reps.append(rep(start, end))

    def rep(start, end):
        rom = pos[end] - pos[start]
        # A slow finish (the bar slowing under CREEP after its fastest point, then creeping on to
        # lockout) stays in the rep but is left out of the mean when it is short in both distance
        # and time. A grinder's sticking point has far more than FINISH_ROM still to go.
        fast = start + np.argmax(v[start:end + 1])
        finish = fast + np.argmax(v[fast:end + 1] < CREEP)
        if v[finish] >= CREEP or pos[end] - pos[finish] > FINISH_ROM or t[end] - t[finish] > FINISH_TIME:
            finish = end
        return {
            "start": float(t[start]),
            "end": float(t[end]),
            "rom": float(rom),
            "mean_velocity": float((pos[finish] - pos[start]) / (t[finish] - t[start])),
            "peak_velocity": float(v[start:end + 1].max()),
        }

    low = high = 0
    for i in range(len(pos)):
        if pos[i] < pos[low]:
            low = high = i
        elif pos[i] > pos[high]:
            high = i
        elif pos[high] - pos[i] >= REVERSAL:
            add_rep(low, high)
            low = high = i
    add_rep(low, high)  # the last rep has no drop after it if the set ends at the top

    # Median, so one unrack or half rep can't drag the bar down for the rest of the set.
    if reps:
        typical = np.median([r["rom"] for r in reps])
        for r in reps:
            r["partial"] = bool(r["rom"] < PARTIAL * typical)
    return reps
