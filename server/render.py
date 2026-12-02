"""Renders the recorded video with velocity on it: a panel on the right side ("panel") or a
box in the bottom-right corner of the video ("box")."""

import json
import os
import subprocess
from pathlib import Path

import numpy as np
import cv2

from analysis import velocity

# On Windows a console program started from the windowless server opens a console window of its own.
NO_WINDOW = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
FPS = 30  # when the source's frame rate can't be read
MAX_FPS = 120
# Colors (BGR) taken from the web client's theme.
BG = (17, 14, 13)
BORDER = (52, 44, 42)
TEXT = (232, 228, 227)
MUTED = (154, 134, 130)
ACCENT = (163, 169, 90)
FONT = cv2.FONT_HERSHEY_DUPLEX
COUNT_UP = 0.4  # s the corner box's velocity takes to count up from 0.00 when a rep ends


def video_stream(src):
    """ffprobe's first video stream of the file: size, frame rates and rotation."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-of", "json",
         "-show_entries", "stream=width,height,avg_frame_rate,r_frame_rate:stream_tags=rotate:stream_side_data=rotation", str(src)],
        capture_output=True, text=True, timeout=60, check=True, **NO_WINDOW).stdout
    return json.loads(out)["streams"][0]


def stream_rotation(st):
    """How far the player turns the stream, degrees counterclockwise."""
    side = [d["rotation"] for d in st.get("side_data_list", []) if "rotation" in d]
    return int(float(side[0])) if side else -int(float(st.get("tags", {}).get("rotate", 0)))  # the old tag counts clockwise


def probe(src):
    """(width, height as shown, rotation applied; frames per second) of the video."""
    st = video_stream(src)
    w, h = st["width"], st["height"]
    if stream_rotation(st) % 180:
        w, h = h, w
    fps = FPS
    for key in ("avg_frame_rate", "r_frame_rate"):  # a phone's variable rate video: the average is the real rate
        num, _, den = st.get(key, "0/0").partition("/")
        if den and float(den) and 1 <= float(num) / float(den) <= MAX_FPS:
            fps = round(float(num) / float(den))
            break
    return w, h, fps


def render(src, dst, samples, reps, load="", layout="panel"):
    """samples: [[t, pos_m], ...] with t in s from video start. reps: from find_reps."""
    dst = Path(dst)
    w, h, fps = probe(src)
    w, h = w // 2 * 2, h // 2 * 2  # x264 needs an even size
    # ffmpeg decodes, so the source's color tags (BT.709, full range on a Pixel) are honored on the way to RGB,
    # and frames come at a constant rate: frame i is at i / fps.
    cap = subprocess.Popen([
        "ffmpeg", "-loglevel", "error", "-i", str(src), "-an",
        "-vf", f"fps={fps},scale={w}:{h}:flags=bicubic", "-pix_fmt", "bgr24", "-f", "rawvideo", "-",
    ], stdout=subprocess.PIPE, **NO_WINDOW)

    t = np.array([s[0] for s in samples])
    v = velocity(t, np.array([s[1] for s in samples])) if len(t) > 1 else np.zeros(len(t))

    panel_w = int(h * 0.45) // 2 * 2 if layout == "panel" else 0
    # BGR back to BT.709 limited range and tagged so, the way players expect HD and 4K video.
    out = subprocess.Popen([
        "ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24",
        "-s", f"{w + panel_w}x{h}", "-r", str(fps), "-i", "-",
        "-vf", "scale=out_color_matrix=bt709:out_range=tv", "-c:v", "libx264", "-preset", "fast", "-crf", "18",
        "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
        "-movflags", "+faststart", str(dst),
    ], stdin=subprocess.PIPE, **NO_WINDOW)

    size = w * h * 3
    i = 0
    try:
        while True:
            buf = cap.stdout.read(size)
            if len(buf) < size:
                break
            frame = np.frombuffer(buf, np.uint8).reshape(h, w, 3).copy()
            now = i / fps
            if panel_w:
                live = float(np.interp(now, t, v)) if len(t) else 0.0
                frame = np.hstack([frame, draw_panel(panel_w, h, now, max(live, 0.0), reps, load)])
            else:
                draw_box(frame, now, reps, load)
            out.stdin.write(frame.tobytes())
            i += 1
    finally:
        cap.stdout.close()
        cap.wait()
        out.stdin.close()
    if out.wait() != 0 or cap.returncode != 0 or i == 0:
        raise RuntimeError("ffmpeg failed to decode or encode the video")


def text(img, s, x, y, scale, color, thickness=1):
    cv2.putText(img, s, (int(x), int(y)), FONT, scale, color, thickness, cv2.LINE_AA)


def draw_panel(w, h, now, live, reps, load):
    img = np.full((h, w, 3), BG, np.uint8)
    cv2.line(img, (0, 0), (0, h), BORDER, 2)
    pad, u = w * 0.08, h / 1000  # u: one unit of scale, so text grows with the video

    done = [r for r in reps if r["end"] <= now]
    current = next((n for n, r in enumerate(reps, 1) if r["start"] <= now <= r["end"]), None)

    y = 80 * u
    text(img, "VELOCITY", pad, y, 0.9 * u, MUTED)
    y += 100 * u
    text(img, f"{live:.2f}", pad, y, 3.2 * u, ACCENT, max(1, round(3 * u)))
    text(img, "m/s", pad + 330 * u, y, 1.0 * u, MUTED)

    y += 90 * u
    text(img, "REP", pad, y, 0.9 * u, MUTED)
    text(img, "LOAD", w / 2, y, 0.9 * u, MUTED)
    y += 60 * u
    text(img, str(current or len(done)), pad, y, 1.6 * u, TEXT, max(1, round(2 * u)))
    text(img, load or "-", w / 2, y, 1.6 * u, TEXT, max(1, round(2 * u)))

    y += 50 * u
    cv2.line(img, (int(pad), int(y)), (int(w - pad), int(y)), BORDER, 1)
    y += 60 * u
    text(img, "MEAN VELOCITY PER REP", pad, y, 0.7 * u, MUTED)

    # One bar per started rep, scaled to the fastest rep. It grows over the rep's lift.
    shown = [r for r in reps if r["start"] <= now]
    top = max((r["mean_velocity"] for r in reps), default=1)
    row = min(70 * u, (h - y - 40 * u) / max(len(reps), 1))
    for n, r in enumerate(shown, 1):
        y += row
        progress = min((now - r["start"]) / (r["end"] - r["start"]), 1)
        bar = (w - 2 * pad - 180 * u) * r["mean_velocity"] / top * progress
        color = BORDER if r.get("partial") else ACCENT if n == len(shown) else MUTED
        text(img, f"{n}", pad, y, 0.8 * u, MUTED)
        cv2.rectangle(img, (int(pad + 50 * u), int(y - row * 0.55)), (int(pad + 50 * u + bar), int(y)), color, -1)
        if progress == 1:
            text(img, f"{r['mean_velocity']:.2f}", w - pad - 120 * u, y, 0.8 * u, TEXT)
    return img


def draw_box(frame, now, reps, load):
    """Draws, onto the frame, a box with the latest rep's load, number and mean velocity."""
    h, w = frame.shape[:2]
    side = min(w, h)
    bw, bh, margin = int(side * 0.42), int(side * 0.26), int(side * 0.04)
    x0, y0 = w - margin - bw, h - margin - bh
    roi = frame[y0:y0 + bh, x0:x0 + bw]
    roi[:] = cv2.addWeighted(roi, 0.2, np.full_like(roi, BG), 0.8, 0)
    u = bw / 300  # one unit of scale: the box is 300 units wide
    pad, bold = 20 * u, max(1, round(2 * u))

    shown = [r for r in reps if r["start"] <= now]
    rep = shown[-1] if shown else None
    progress = min((now - rep["start"]) / (rep["end"] - rep["start"]), 1) if rep else 0

    y = y0 + pad + 16 * u
    text(frame, "REP", x0 + pad, y, 0.5 * u, MUTED)
    text(frame, str(len(shown)) if rep else "-", x0 + pad + 48 * u, y, 0.65 * u, TEXT, bold)
    if rep and rep.get("partial"):
        text(frame, "short", x0 + pad + 85 * u, y, 0.5 * u, MUTED)
    if load:
        width = cv2.getTextSize(load, FONT, 0.65 * u, bold)[0][0]
        text(frame, load, x0 + bw - pad - width, y, 0.65 * u, TEXT, bold)

    y += 62 * u
    value = "-.--"
    if rep and progress == 1:
        k = min((now - rep["end"]) / COUNT_UP, 1)
        value = f"{rep['mean_velocity'] * (1 - (1 - k) ** 3):.2f}"  # eases out, so it slows into the final value
    big = max(1, round(3 * u))
    text(frame, value, x0 + pad, y, 1.7 * u, ACCENT, big)
    width = cv2.getTextSize(value, FONT, 1.7 * u, big)[0][0]
    text(frame, "m/s", x0 + pad + width + 10 * u, y, 0.6 * u, MUTED)

    # The bar fills over the rep's lift, to the rep's share of the set's fastest rep.
    top = max((r["mean_velocity"] for r in reps), default=1)
    by, bar_h = y0 + bh - pad - 12 * u, 12 * u
    cv2.rectangle(frame, (int(x0 + pad), int(by)), (int(x0 + bw - pad), int(by + bar_h)), BORDER, -1)
    if rep:
        fill = (bw - 2 * pad) * rep["mean_velocity"] / top * progress
        color = MUTED if rep.get("partial") else ACCENT
        cv2.rectangle(frame, (int(x0 + pad), int(by)), (int(x0 + pad + fill), int(by + bar_h)), color, -1)
