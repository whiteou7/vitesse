"""Flask server: receives encoder samples from the ESP32 and videos from the app, and serves the web app."""

import json
import os
import re
import shutil
import subprocess
import threading
import time
from collections import deque
from contextlib import closing
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory
from flask_cors import CORS
from werkzeug.exceptions import ClientDisconnected

from analysis import find_reps, velocity
import store
from render import NO_WINDOW, render

DATA = Path(os.environ.get("VBT_DATA", Path(__file__).parent / "data"))  # vbt.db and a folder of videos per session
WEB = Path(os.environ.get("VBT_WEB", Path(__file__).parent.parent / "client" / "dist"))  # the app's web build (cd client && npm run build:web), served at /
STOP_WAIT = 3  # s, how long Stop waits for samples still on their way from the ESP32
LIVE_SETTLE = 0.3  # s, the bar must stay below a rep's top this long before /api/status reports the rep
CHUNK_MAX = 95_000_000  # bytes per upload request, Cloudflare refuses request bodies over 100 MB
UPLOAD_STALL = 20  # s without a byte before a chunk upload is dropped, so it stops holding the lock its retry waits on
TRIM_PAD = 10  # s of video kept before the first rep and after the last
RETRIM_PAD = 5  # s, a sync change that leaves a rep closer than this to the trimmed video's edge trims again
VIDEO_EXTS = (".mp4", ".mov", ".m4v", ".webm")
MAX_SET = 15 * 60  # s, a set still recording after this stops by itself; the sample buffer holds ~16 min

app = Flask(__name__, static_folder=str(WEB), static_url_path="")
CORS(app)

# (device ms, cord position m), ~16 min at 100 Hz. Device time, so a late batch lands in the right place.
samples = deque(maxlen=100_000)
lock = threading.Lock()  # Flask is threaded and a deque can't be copied while it is appended to
device = {"offset": None, "last_ms": 0, "last_seen": 0.0, "health": None}
active = None  # the session currently recording
renders = {}  # sid -> "running" or "failed: <msg>" for background renders; absent once done
upload_lock = threading.Lock()  # one chunk written at a time, so two retries can't interleave
FIELDS = {  # editable session fields -> check on the value
    "exercise": lambda v: isinstance(v, str) and len(v) <= 40,
    "load_kg": lambda v: v is None or num(v, 0, 1000),
    "rpe": lambda v: v is None or num(v, 1, 10),
    "notes": lambda v: isinstance(v, str) and len(v) <= 500,
    "offset": lambda v: num(v, -600, 600),  # a phone's own camera can start well before the set
    "excluded": lambda v: isinstance(v, list) and all(type(i) is int for i in v),
    "learn": lambda v: type(v) is bool,  # false: the set stays out of the lifter's learned constants
    "rotate": lambda v: v in (0, 90, 180, 270) and type(v) is int,  # degrees counterclockwise to turn an in-app recording
}


def num(v, lo, hi):
    return type(v) in (int, float) and lo <= v <= hi  # not bool, and NaN fails the comparison


def session_dir(sid):
    if not re.fullmatch(r"\d{8}-\d{6}", sid):  # ids come from URLs, keep them out of other folders
        abort(404)
    return DATA / sid


class db:
    """`with db() as con:` commits at the end and closes the connection."""
    def __enter__(self):
        self.con = store.connect(DATA)
        return self.con.__enter__()

    def __exit__(self, *exc):
        with closing(self.con):
            return self.con.__exit__(*exc)


def load_session(sid):
    session_dir(sid)  # checks the id
    with db() as con:
        return store.load(con, sid)


def save_session(s):
    session_dir(s["id"]).mkdir(parents=True, exist_ok=True)  # its videos go here
    with db() as con:
        store.save(con, s)


def window(start, stop):
    """Samples between start and stop (server time), with time relative to start."""
    offset = device["offset"]
    if offset is None:
        return []
    with lock:
        rows = list(samples)
    return [[ms / 1000 + offset - start, p] for ms, p in rows if start <= ms / 1000 + offset <= stop]


def video_size(path):
    """[width, height] as the video is shown (rotation applied), or None if ffprobe can't read it."""
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-of", "json",
             "-show_entries", "stream=width,height:stream_tags=rotate:stream_side_data=rotation", str(path)],
            capture_output=True, text=True, timeout=30, check=True, **NO_WINDOW).stdout
        st = json.loads(out)["streams"][0]
        rot = [d["rotation"] for d in st.get("side_data_list", []) if "rotation" in d] or [st.get("tags", {}).get("rotate", 0)]
        w, h = st["width"], st["height"]
        return [h, w] if abs(int(float(rot[0]))) % 180 == 90 else [w, h]
    except Exception:  # no ffprobe, or not a video
        return None


def probe_keyframes(path):
    """(keyframe times from the video's start, duration) in seconds, or None if ffprobe can't read it."""
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=pts_time,flags", "-of", "csv=p=0", str(path)],
            capture_output=True, text=True, timeout=120, check=True, **NO_WINDOW).stdout
        packets = [(float(t), f) for t, f, *_ in (line.split(",") for line in out.splitlines()) if t not in ("", "N/A")]
        first = min(t for t, _ in packets)
        return [t - first for t, f in packets if "K" in f], max(t for t, _ in packets) - first
    except Exception:
        return None


def rep_span(s):
    """(first rep start, last rep end) in sample time, or None without reps."""
    reps = [r for r in s.get("reps", []) if not r.get("partial")] or s.get("reps", [])
    return (reps[0]["start"], reps[-1]["end"]) if reps else None


def video_offset(s):
    """Sample time + this = time in the served video. The user's offset is against the untrimmed video."""
    return s.get("offset", 0) - s.get("trim_start", 0)


def trim(s):
    """Cuts the served video to TRIM_PAD s around the reps, from the untrimmed original. Stream copy, so no
    quality is lost: the cut starts on the keyframe before the wanted start, and that keyframe becomes trim_start."""
    d, full = session_dir(s["id"]), s.get("video_full")
    span, probed = rep_span(s), full and probe_keyframes(d / full)
    if not span or not probed:
        return
    keys, duration = probed
    s["full_duration"] = duration
    a, b = span[0] + s.get("offset", 0) - TRIM_PAD, span[1] + s.get("offset", 0) + TRIM_PAD
    start = max([k for k in keys if k <= a] or [0.0])
    end = min(b, duration)
    if end <= start:  # the reps aren't in this video at that offset, keep all of it
        start, end = 0.0, duration
    if start <= 0.5 and end >= duration - 0.5:  # nothing to cut
        s.update(video=full, trim_start=0.0, trim_end=duration)
        crop_samples(s)
        return
    name = f"trim-{time.time_ns()}{Path(full).suffix}"
    try:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-ss", f"{start + 0.001:.3f}", "-i", str(d / full), "-t", f"{end - start:.3f}",
             "-map", "0:v", "-map", "0:a?", "-map_metadata", "0", "-c", "copy", "-avoid_negative_ts", "make_zero",
             *(["-movflags", "+faststart"] if name.endswith((".mp4", ".mov", ".m4v")) else []), str(d / name)],
            capture_output=True, timeout=600, check=True, **NO_WINDOW)
    except Exception:
        (d / name).unlink(missing_ok=True)
        return
    s.update(video=name, trim_start=start, trim_end=end)
    crop_samples(s)


def crop_samples(s):
    """Keeps the velocity samples the served video covers, or TRIM_PAD s around the reps when the set has
    no trimmed video. The whole set's samples stay in samples_full, so a later re-trim or a removed video
    gets them back. Rep times are not shifted."""
    full = s.setdefault("samples_full", s.get("samples", []))
    span = rep_span(s)
    if "trim_end" in s:
        a, b = s["trim_start"] - s.get("offset", 0), s["trim_end"] - s.get("offset", 0)
    elif span:
        a, b = span[0] - TRIM_PAD, span[1] + TRIM_PAD
    else:
        s["samples"] = full
        return
    s["samples"] = [p for p in full if a <= p[0] <= b]


def restore_samples(s):
    if "samples_full" in s:
        s["samples"] = s.pop("samples_full")


def needs_trim(s):
    """Whether a sync change moved a rep near (or past) an edge of the trimmed video."""
    span = rep_span(s)
    if not span or not s.get("video_full"):
        return False
    if "trim_end" not in s:  # not trimmed yet, there were no reps or no ffmpeg at upload
        return True
    a, b = span[0] + s.get("offset", 0), span[1] + s.get("offset", 0)
    return (s["trim_start"] > 0 and a - RETRIM_PAD < s["trim_start"]) or (s["trim_end"] < s["full_duration"] - 0.5 and b + RETRIM_PAD > s["trim_end"])


def finish(s):
    """Fills in the session's samples and reps. Safe to call again when late samples arrive."""
    data = window(s["start"], s["stop"])
    if len(data) >= len(s.get("samples_full", s.get("samples", []))):  # after a server restart the buffer is empty
        s.pop("samples_full", None)
        s["samples"] = data
        s["reps"] = find_reps([p[0] for p in data], [p[1] for p in data])
    crop_samples(s)
    save_session(s)


def web_app():
    if not (WEB / "index.html").exists():
        return "The web app is not built yet. Run: cd client && npm install && npm run build:web", 404
    res = app.send_static_file("index.html")
    res.headers["Cache-Control"] = "no-cache"  # a new build shows on the next load; the bundles it names are hashed
    return res


@app.get("/")
def index():
    return web_app()


@app.errorhandler(404)
def not_found(e):
    """The web app's own pages (/set/<id>, /history, ...) load index.html, which then routes on the phone."""
    if request.method == "GET" and not request.path.startswith("/api/") and "." not in request.path.rsplit("/", 1)[-1]:
        return web_app()
    return (jsonify({"error": "Not found"}), 404) if request.path.startswith("/api/") else e


def auto_stop(now):
    """Stops a set that was left recording (the phone went away). The set is kept like any other; the
    phone's Stop finds it stopped and opens it."""
    global active
    if active is not None and now - active["start"] > MAX_SET:
        s, active = active, None
        s["stop"] = now
        finish(s)


def log_health(st, now):
    """Keeps the tracker's latest health report and appends it to tracker.jsonl, for telling a failing supply
    from a weak signal after the fact. A resent batch repeats a report, so one with the same uptime is skipped."""
    if not isinstance(st, dict) or len(st) > 20:
        return
    old = device["health"]
    device["health"] = {**st, "at": now}
    if old and old.get("uptime_s") == st.get("uptime_s"):
        return
    # shortcut: the log grows ~2 MB per 10 h the tracker is on and is never pruned, delete it by hand if it gets big
    with (DATA / "tracker.jsonl").open("a") as f:
        f.write(json.dumps({"at": round(now, 1), **st}) + "\n")


@app.post("/api/samples")
def receive_samples():
    """Called by the ESP32 every 200 ms. Replies with the text it shows on the OLED."""
    body = request.get_json(silent=True) or {}
    rows = body.get("samples", [])
    now = time.time()
    log_health(body.get("status"), now)
    if rows:
        last_ms = rows[-1][0]
        with lock:
            if last_ms < device["last_ms"]:  # device rebooted, millis() restarted
                device["offset"] = None
                samples.clear()
            # Device clock -> server clock. The smallest offset seen is the one with the least network delay.
            offset = now - last_ms / 1000
            device["offset"] = offset if device["offset"] is None else min(device["offset"], offset)
            device["last_ms"] = last_ms
            for ms, mm in rows:
                if not samples or ms > samples[-1][0]:  # a resent batch is ignored
                    samples.append((ms, mm / 1000))
    device["last_seen"] = now
    auto_stop(now)

    if active is None:
        return "ready"
    data = window(active["start"], now)
    reps = find_reps([s[0] for s in data], [s[1] for s in data])
    last = f"{reps[-1]['mean_velocity']:.2f}m/s" if reps else ""
    return f"REC {sum(not r['partial'] for r in reps)}\n{last}"


@app.get("/api/status")
def status():
    with lock:
        recent = list(samples)[-10:]
    live = 0.0
    if len(recent) > 1:
        live = float(velocity([s[0] / 1000 for s in recent], [s[1] for s in recent])[-3])
    reps = []
    if active:
        data = window(active["start"], time.time())
        reps = find_reps([s[0] for s in data], [s[1] for s in data])
        # A bar still rising looks like a rep already, so only report ones it has stopped extending.
        reps = [r for r in reps if r["end"] < data[-1][0] - LIVE_SETTLE]
    return jsonify({
        "reps": reps,
        "session": active and active["id"],
        "device_online": time.time() - device["last_seen"] < 2,
        "tracker": device["health"],
        "position": recent[-1][1] if recent else None,
        "velocity": live,
        "recording": active is not None,
        "now": time.time(),
    })


@app.post("/api/sessions/start")
def start_session():
    global active
    now = time.time()
    body = request.get_json(silent=True)
    body = body if isinstance(body, dict) else {}
    bad = [k for k, v in body.items() if k not in FIELDS or k == "excluded" or not FIELDS[k](v)]
    if bad:
        return jsonify({"error": f"Bad field: {', '.join(bad)}"}), 400
    active = {"id": time.strftime("%Y%m%d-%H%M%S", time.localtime(now)), "start": now, **body}
    return jsonify(active)


@app.post("/api/sessions/<sid>/stop")
def stop_session(sid):
    global active
    if active is None or active["id"] != sid:
        s = load_session(sid)
        if s is not None and "stop" in s:  # stopped already: by the server after MAX_SET, or a retried Stop
            return jsonify({"id": s["id"], "reps": s["reps"]})
        return jsonify({"error": "That session is not recording"}), 400
    s, active = active, None
    s["stop"] = time.time()
    while device["offset"] is None or device["last_ms"] / 1000 + device["offset"] < s["stop"]:
        if time.time() > s["stop"] + STOP_WAIT:
            break
        time.sleep(0.05)
    finish(s)
    return jsonify({"id": s["id"], "reps": s["reps"]})


VIDEO_KEYS = ("video", "video_full", "video_size", "trim_start", "trim_end", "full_duration")


def sweep_files(s):
    """Deletes videos the session no longer points at. A file still streaming to a player is locked on
    Windows, so it may only go on a later sweep."""
    keep = {s.get("video"), s.get("video_full"), "rendered.mp4" if "video" in s else None}
    for f in session_dir(s["id"]).glob("*"):
        if f.suffix.lower() in VIDEO_EXTS and f.name not in keep:
            try:
                f.unlink()
            except OSError:
                pass


def rotation(path):
    """How far the player turns the video now, degrees counterclockwise."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-of", "json",
         "-show_entries", "stream_tags=rotate:stream_side_data=rotation", str(path)],
        capture_output=True, text=True, timeout=30, check=True, **NO_WINDOW).stdout
    st = json.loads(out)["streams"][0]
    side = [d["rotation"] for d in st.get("side_data_list", []) if "rotation" in d]
    return int(float(side[0])) if side else -int(float(st.get("tags", {}).get("rotate", 0)))  # the old tag counts clockwise


def rotate_video(d, name, by):
    """A copy of video `name` turned `by` degrees counterclockwise, for a set filmed in landscape while the app
    stayed upright. MP4/MOV only change the rotation the player applies (no re-encode); WebM has no such field,
    so it is re-encoded to MP4. Returns the new file's name, or `name` when it can't be turned."""
    src = d / name
    mp4 = src.suffix.lower() in (".mp4", ".mov", ".m4v")
    out = d / f"full-{time.time_ns()}{src.suffix if mp4 else '.mp4'}"
    try:
        if mp4:
            cmd = ["ffmpeg", "-v", "error", "-y", "-display_rotation:v:0", str((rotation(src) + by) % 360), "-i", str(src),
                   "-map", "0", "-map_metadata", "0", "-c", "copy", "-movflags", "+faststart", str(out)]
        else:
            turn = {90: "transpose=2", 180: "hflip,vflip", 270: "transpose=1"}[by]
            cmd = ["ffmpeg", "-v", "error", "-y", "-i", str(src), "-vf", turn, "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                   "-c:a", "aac", "-movflags", "+faststart", str(out)]
        subprocess.run(cmd, capture_output=True, timeout=1800, check=True, **NO_WINDOW)
    except Exception:
        out.unlink(missing_ok=True)
        return name
    return out.name


def attach_video(s, name):
    """The untrimmed original `name` is in the session's folder: point the session at it and trim."""
    for k in VIDEO_KEYS:
        s.pop(k, None)
    try:
        (session_dir(s["id"]) / "rendered.mp4").unlink(missing_ok=True)  # it was made from the old video
    except OSError:
        pass
    restore_samples(s)
    if s.get("rotate"):
        name = rotate_video(session_dir(s["id"]), name, s["rotate"])
    s["video"] = s["video_full"] = name
    finish(s)  # anything that arrived after Stop during a long dropout gets counted here
    trim(s)
    s["video_size"] = video_size(session_dir(s["id"]) / s["video"])  # portrait or landscape, for the app's player
    save_session(s)
    sweep_files(s)


def busy_rendering(sid):
    return renders.get(sid) == "running"


@app.post("/api/sessions/<sid>/video")
def upload_video(sid):
    """The whole video in one multipart request (the web client). Over the tunnel this is capped at 100 MB,
    the app sends chunks to /video/upload instead."""
    s = load_session(sid)
    file = request.files.get("video")
    if s is None or file is None:
        return jsonify({"error": "Unknown session or missing video"}), 400
    if busy_rendering(sid):
        return jsonify({"error": "That set is rendering, try again once the render is done"}), 409
    ext = Path(file.filename or "video.webm").suffix.lower()
    name = f"full-{time.time_ns()}{ext if ext in VIDEO_EXTS else '.mp4'}"
    file.save(session_dir(sid) / name)
    attach_video(s, name)
    return jsonify({"id": s["id"], "reps": s["reps"]})


def upload_parts(sid):
    d = session_dir(sid)
    part, meta = d / "upload.part", d / "upload.json"
    m = json.loads(meta.read_text()) if meta.exists() else {}
    return part, meta, m, (part.stat().st_size if part.exists() and m else 0)


@app.get("/api/sessions/<sid>/video/upload")
def upload_state(sid):
    """How much of a chunked upload the server has, so the app resumes there."""
    if load_session(sid) is None:
        abort(404)
    _, _, m, have = upload_parts(sid)
    return jsonify({"received": have, "total": m.get("total")})


@app.put("/api/sessions/<sid>/video/upload")
def upload_chunk(sid):
    """One piece of the video, raw bytes at ?offset= of ?total=. The bytes are kept as sent, the
    original file is rebuilt exactly. The last piece attaches the video."""
    s = load_session(sid)
    if s is None:
        return jsonify({"error": "Unknown session"}), 404
    try:
        offset, total = int(request.args["offset"]), int(request.args["total"])
    except (KeyError, ValueError):
        return jsonify({"error": "offset and total are required"}), 400
    ext = request.args.get("ext", ".mp4").lower()
    if ext not in VIDEO_EXTS or not 0 <= offset < total <= 50_000_000_000:
        return jsonify({"error": "Bad offset, total or ext"}), 400
    if (request.content_length or 0) > CHUNK_MAX:
        return jsonify({"error": f"Send at most {CHUNK_MAX} bytes per request"}), 413
    if busy_rendering(sid):
        return jsonify({"error": "That set is rendering, try again once the render is done"}), 409
    with upload_lock:
        part, meta, m, have = upload_parts(sid)
        if offset == 0:
            meta.write_text(json.dumps({"total": total, "ext": ext}))
            part.write_bytes(b"")
        elif not m and s.get("video_full"):
            # a retry after the last piece landed but its reply was lost: the upload is already done
            return jsonify({"id": s["id"], "reps": s["reps"], "received": total, "done": True})
        elif m.get("total") != total or m.get("ext") != ext or have != offset:
            same = m.get("total") == total and m.get("ext") == ext
            return jsonify({"error": "Out of step with the upload on the server", "received": have if same else 0}), 409
        size = offset
        if sock := request.environ.get("werkzeug.socket"):
            sock.settimeout(UPLOAD_STALL)
        with part.open("ab") as f:
            try:
                while chunk := request.stream.read(1 << 20):
                    size += len(chunk)
                    if size > total:
                        f.truncate(offset)
                        return jsonify({"error": "More bytes than total"}), 400
                    f.write(chunk)
            except (OSError, ClientDisconnected):  # stalled or cut off: keep what arrived, the retry resumes from there
                return jsonify({"error": "Upload stalled", "received": size}), 408
        if size < total:
            return jsonify({"received": size})
        name = f"full-{time.time_ns()}{ext}"
        part.rename(session_dir(sid) / name)
        meta.unlink()
    attach_video(s, name)
    return jsonify({"id": s["id"], "reps": s["reps"], "received": size, "done": True})


@app.delete("/api/sessions/<sid>/video")
def delete_video(sid):
    s = load_session(sid)
    if s is None:
        abort(404)
    if busy_rendering(sid):
        return jsonify({"error": "That set is rendering, remove the video once the render is done"}), 409
    with upload_lock:
        for f in upload_parts(sid)[:2]:
            f.unlink(missing_ok=True)
    for k in VIDEO_KEYS:
        s.pop(k, None)
    crop_samples(s)  # back to the cut around the reps
    try:
        (session_dir(sid) / "rendered.mp4").unlink(missing_ok=True)
    except OSError:  # streaming to a player on Windows; the sweep below and later ones retry
        pass
    save_session(s)
    sweep_files(s)
    return jsonify(public(s))


def public(s):
    """A session without its samples, plus what files it has."""
    d = session_dir(s["id"])
    return {**{k: v for k, v in s.items() if k not in ("samples", "samples_full")},
            "has_video": "video" in s, "has_render": "video" in s and (d / "rendered.mp4").exists(),
            "video_offset": video_offset(s)}


def lifts_ok(v):
    """{"customExercises": [name], "variations": {lift: [{"name": str, "learn": bool}]}}, names up to 40 characters."""
    name = lambda n: isinstance(n, str) and 0 < len(n) <= 40
    return (isinstance(v, dict) and set(v) == {"customExercises", "variations"}
            and isinstance(v["customExercises"], list) and len(v["customExercises"]) <= 100 and all(map(name, v["customExercises"]))
            and isinstance(v["variations"], dict) and len(v["variations"]) <= 100
            and all(name(k) and isinstance(vs, list) and len(vs) <= 100
                    and all(isinstance(x, dict) and set(x) == {"name", "learn"} and name(x["name"]) and type(x["learn"]) is bool for x in vs)
                    for k, vs in v["variations"].items()))


@app.get("/api/lifts")
def get_lifts():
    """The lifter's own lifts and variations, shared by the Android app and the web app. null until one sends them."""
    with db() as con:
        return jsonify(store.get_meta(con, "lifts"))


@app.put("/api/lifts")
def put_lifts():
    body = request.get_json(silent=True)
    if not lifts_ok(body):
        return jsonify({"error": "Bad lifts"}), 400
    with db() as con:
        store.set_meta(con, "lifts", body)
    return jsonify(body)


@app.get("/api/sessions")
def list_sessions():
    with db() as con:
        return jsonify([public(s) for s in store.load_all(con)])


@app.get("/api/sessions/<sid>")
def get_session(sid):
    s = load_session(sid)
    if s is None:
        abort(404)
    return jsonify({**{k: v for k, v in s.items() if k != "samples_full"}, **public(s), "render_state": renders.get(sid) or ("done" if public(s)["has_render"] else None)})


@app.patch("/api/sessions/<sid>")
def edit_session(sid):
    s = load_session(sid)
    if s is None:
        abort(404)
    body = request.get_json(silent=True)
    bad = [k for k, v in body.items() if k not in FIELDS or not FIELDS[k](v)] if isinstance(body, dict) else ["body"]
    if bad:
        return jsonify({"error": f"Bad field: {', '.join(bad)}"}), 400
    old = s.get("offset", 0)
    s.update(body)
    if s.get("offset", 0) != old and needs_trim(s) and not busy_rendering(sid):
        trim(s)  # the reps moved near the cut, cut again from the untrimmed original
        save_session(s)
        sweep_files(s)
    elif s.get("offset", 0) != old and "samples_full" in s:
        crop_samples(s)  # the same cut now covers different samples
    save_session(s)
    return jsonify(public(s))


@app.delete("/api/sessions/<sid>")
def delete_session(sid):
    if active and active["id"] == sid:
        return jsonify({"error": "That session is recording"}), 400
    if renders.get(sid) == "running":
        return jsonify({"error": "That set is rendering, delete it once the render is done"}), 409
    if load_session(sid) is None:
        abort(404)
    with db() as con:
        store.delete(con, sid)  # the set is gone from here on
    sweep_deleted()
    return jsonify({"id": sid})


def sweep_deleted():
    """Removes the video folders of deleted sets. On Windows a video that is still streaming to a
    player is locked, so its folder may only go on a later sweep."""
    with db() as con:
        if not store.migrated(con):  # old session.json files not in the database yet: every folder would look deleted
            return
        keep = store.ids(con)
    for d in DATA.glob("*") if DATA.exists() else []:
        if (d.is_dir() and re.fullmatch(r"\d{8}-\d{6}", d.name) and d.name not in keep and not (d / "session.json").exists()
                and not (active and active["id"] == d.name)):
            shutil.rmtree(d, ignore_errors=True)


@app.get("/api/sessions/<sid>/video")
def session_video(sid):
    s = load_session(sid)
    if s is None or "video" not in s:
        abort(404)
    return send_from_directory(session_dir(sid), s["video"])  # handles Range requests


def render_now(sid, s, load, layout="panel"):
    """Renders with the sync offset applied and excluded reps left out."""
    off, skip = video_offset(s), s.get("excluded", [])
    data = [[t + off, p] for t, p in s["samples"]]
    reps = [{**r, "start": r["start"] + off, "end": r["end"] + off} for n, r in enumerate(s["reps"]) if n not in skip]
    render(session_dir(sid) / s["video"], session_dir(sid) / "rendered.mp4", data, reps, load, layout)


def render_in_background(sid, s, load, layout):
    try:
        render_now(sid, s, load, layout)
        renders.pop(sid, None)
    except Exception as exc:
        renders[sid] = f"failed: {exc}"


@app.post("/api/sessions/<sid>/render")
def render_session(sid):
    s = load_session(sid)
    if s is None or "video" not in s:
        return jsonify({"error": "Upload a video for this session first"}), 400
    body = request.get_json(silent=True) or {}
    load = str(body.get("load", ""))[:20]
    layout = body.get("layout", "panel")
    if layout not in ("panel", "box"):
        return jsonify({"error": "layout must be panel or box"}), 400
    if body.get("background"):  # Cloudflare cuts a request at 100 s, a long render can outlast that
        if renders.get(sid) == "running":
            return jsonify({"error": "Already rendering"}), 409
        renders[sid] = "running"
        threading.Thread(target=render_in_background, args=(sid, s, load, layout), daemon=True).start()
        return jsonify({"state": "running"}), 202
    try:
        render_now(sid, s, load, layout)
    except Exception as exc:
        return jsonify({"error": f"Render failed: {exc}"}), 500
    return jsonify({"url": f"/api/sessions/{sid}/rendered.mp4"})


@app.get("/api/sessions/<sid>/rendered.mp4")
def rendered_video(sid):
    return send_from_directory(session_dir(sid), "rendered.mp4")


if __name__ == "__main__":
    store.migrate(DATA)  # once: the old session.json files into the database
    sweep_deleted()
    print("VBT server -> http://0.0.0.0:5002")
    app.run(host="0.0.0.0", port=5002, threaded=True)
