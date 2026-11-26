"""Run: python test_app.py"""

import io
import tempfile
import threading
import time
from pathlib import Path

import numpy as np

import app as server

server.DATA = Path(tempfile.mkdtemp())
server.store.migrate(server.DATA, log=lambda m: None)  # an empty folder: nothing to move, marks the database migrated
client = server.app.test_client()


def send(rows):
    assert client.post("/api/samples", json={"samples": rows}).status_code == 200


def lift(t0_ms):
    """A 0.5 m lift over 1 s, as [device ms, mm] rows every 10 ms for 1.5 s."""
    return [[t0_ms + i * 10, min(i, 100) * 5.0] for i in range(150)]


send([[1000, 0.0]])
sid = client.post("/api/sessions/start").get_json()["id"]
start_ms = 1000 + (time.time() - server.device["offset"] - 1) * 1000
rows = lift(int(start_ms) + 1)
time.sleep(0.6)
send(rows[:50])
send(rows[:50])  # resent after a lost reply
assert len(server.samples) == 51
time.sleep(1.0)  # the ESP32 has now sampled the whole lift but the rest is still on its way

threading.Timer(0.5, send, [rows[50:]]).start()
reps = client.post(f"/api/sessions/{sid}/stop").get_json()["reps"]
assert len(reps) == 1 and 0.48 < reps[0]["rom"] < 0.5, reps  # the late half was waited for

video = {"video": (io.BytesIO(b"x"), "video.webm")}
assert client.post(f"/api/sessions/{sid}/video", data=video).get_json()["reps"] == reps

# listing, detail, video, PATCH
S = f"/api/sessions/{sid}"
listed = client.get("/api/sessions").get_json()
assert [x["id"] for x in listed] == [sid] and "samples" not in listed[0], listed
assert listed[0]["has_video"] and not listed[0]["has_render"]
full = client.get(S).get_json()
assert full["samples"] and full["render_state"] is None
assert full["video_size"] is None  # not a real video
assert client.get("/api/sessions/20000101-000000").status_code == 404
assert client.get("/api/sessions/..%2Fx").status_code == 404
assert client.get(S + "/video", headers={"Range": "bytes=0-0"}).status_code == 206
patch = {"exercise": "Squat", "load_kg": 100.5, "notes": "ok", "offset": -0.5, "excluded": [0], "rpe": 7.75, "learn": False}
assert client.patch(S, json=patch).status_code == 200
assert client.get(S).get_json()["exercise"] == "Squat"
assert client.get(S).get_json()["learn"] is False
for bad in [{"exercise": 1}, {"exercise": "x" * 41}, {"load_kg": -1}, {"load_kg": True}, {"load_kg": "5"}, {"notes": "x" * 501}, {"rpe": 11}, {"rpe": "8"},
            {"offset": 600.1}, {"offset": None}, {"excluded": [1.5]}, {"excluded": [True]}, {"excluded": 1}, {"learn": 1}, {"learn": None}, {"samples": []}, {"id": "x"}]:
    assert client.patch(S, json=bad).status_code == 400, bad
assert client.patch(S, data="nope").status_code == 400
assert client.patch(S, json={"load_kg": None}).status_code == 200
assert client.patch("/api/sessions/20000101-000000", json={}).status_code == 404

# chunked upload: the pieces rebuild the file byte for byte, a piece out of step says where to resume
U = S + "/video/upload"
blob = bytes(range(256)) * 40
put = lambda o, b, ext=".mp4": client.put(f"{U}?offset={o}&total={len(blob)}&ext={ext}", data=b, content_type="application/octet-stream")
assert client.get(U).get_json() == {"received": 0, "total": None}
assert put(0, blob[:4000]).get_json() == {"received": 4000}
assert client.get(U).get_json() == {"received": 4000, "total": len(blob)}
r = put(5000, blob[5000:6000])
assert r.status_code == 409 and r.get_json()["received"] == 4000
assert put(4000, blob[4000:] + b"x").status_code == 400  # more than total
assert client.get(U).get_json()["received"] == 4000
assert put(4000, blob[4000:9000]).get_json() == {"received": 9000}
done = put(9000, blob[9000:]).get_json()
assert done["done"] and done["reps"] == reps
name = client.get(S).get_json()["video"]
assert name.endswith(".mp4") and (server.session_dir(sid) / name).read_bytes() == blob
assert client.get(S + "/video").data == blob
assert client.get(U).get_json()["received"] == 0
assert [f.name for f in server.session_dir(sid).glob("*.webm")] == []  # the replaced video is swept
assert put(0, b"x", ext=".exe").status_code == 400
assert client.put(f"{U}?offset=0", data=b"x").status_code == 400

# render: the offset moves the data, excluded reps are dropped, background reports state
calls = []
server.render = lambda *a: calls.append(a)
client.patch(S, json={"offset": 0.25, "excluded": []})
assert client.post(S + "/render", json={"load": "100"}).status_code == 200
_, _, data, rr, _, layout = calls[-1]
assert layout == "panel"
assert abs(data[0][0] - (full["samples"][0][0] + 0.25)) < 1e-9 and abs(rr[0]["start"] - (reps[0]["start"] + 0.25)) < 1e-9
client.patch(S, json={"excluded": [0]})
client.post(S + "/render")
assert calls[-1][3] == []
gate = threading.Event()
server.render = lambda *a: gate.wait()
assert client.post(S + "/render", json={"background": True}).status_code == 202
assert client.get(S).get_json()["render_state"] == "running"
assert client.post(S + "/render", json={"background": True}).status_code == 409
gate.set()
while server.renders.get(sid) == "running":
    time.sleep(0.01)
assert client.get(S).get_json()["render_state"] is None
def boom(*a): raise RuntimeError("no ffmpeg")
server.render = boom
client.post(S + "/render", json={"background": True})
while server.renders.get(sid) == "running":
    time.sleep(0.01)
assert client.get(S).get_json()["render_state"] == "failed: no ffmpeg"

# removing the video
server.render = lambda *a: None
client.post(S + "/render")
(server.session_dir(sid) / "rendered.mp4").write_bytes(b"r")
assert client.get(S).get_json()["has_render"]
assert client.delete(S + "/video").status_code == 200
gone = client.get(S).get_json()
assert not gone["has_video"] and not gone["has_render"] and "video_full" not in gone
assert client.get(S + "/video").status_code == 404
assert list(server.session_dir(sid).glob("*.mp4")) == []
assert client.post(S + "/render").status_code == 400

# start with fields, status while recording, DELETE
assert client.post("/api/sessions/start", json={"exercise": "x" * 41}).status_code == 400
assert client.post("/api/sessions/start", json={"bogus": 1}).status_code == 400
assert client.get("/api/status").get_json()["session"] is None
time.sleep(1.1)  # ids are per second
live = client.post("/api/sessions/start", json={"exercise": "Bench", "load_kg": 60, "offset": 0.1}).get_json()
st = client.get("/api/status").get_json()
assert st["session"] == live["id"] and st["reps"] == []
assert client.delete(f"/api/sessions/{live['id']}").status_code == 400
client.post(f"/api/sessions/{live['id']}/stop")
assert client.get(f"/api/sessions/{live['id']}").get_json()["exercise"] == "Bench"
again = client.post(f"/api/sessions/{live['id']}/stop")  # a retried Stop finds the set already stopped
assert again.status_code == 200 and again.get_json()["id"] == live["id"]
assert client.post("/api/sessions/20000101-000000/stop").status_code == 400
assert client.delete(S).status_code == 200 and client.get(S).status_code == 404
assert not server.session_dir(sid).exists()  # its folder is swept
assert client.delete(S).status_code == 404
assert [x["id"] for x in client.get("/api/sessions").get_json()] == [live["id"]]

# a set left recording (the phone went to the camera app and never came back) stops by itself
time.sleep(1.1)
left = client.post("/api/sessions/start").get_json()["id"]
server.active["start"] -= server.MAX_SET + 1
send([[server.device["last_ms"] + 10, 0.0]])
assert client.get("/api/status").get_json()["recording"] is False
assert "stop" in client.get(f"/api/sessions/{left}").get_json()
assert client.post(f"/api/sessions/{left}/stop").status_code == 200  # the phone's Stop on return still works
client.delete(f"/api/sessions/{left}")

# the web app: its pages load index.html, files and the API stay as they are
server.WEB = Path(tempfile.mkdtemp())
server.app.static_folder = str(server.WEB)
assert client.get("/").status_code == 404  # not built yet
(server.WEB / "index.html").write_text("<html>app</html>")
(server.WEB / "manifest.json").write_text("{}")
for page in ["/", "/history", f"/set/{live['id']}"]:
    r = client.get(page)
    assert r.status_code == 200 and b"app" in r.data and r.headers["Cache-Control"] == "no-cache", page
assert client.get("/manifest.json").data == b"{}"
assert client.get("/_expo/missing.js").status_code == 404
assert client.get("/api/nope").status_code == 404 and client.get("/api/nope").get_json()["error"]

# lifts and variations shared between devices
assert client.get("/api/lifts").get_json() is None
lifts = {"customExercises": ["Front squat"], "variations": {"Bench": [{"name": "Spoto bench", "learn": True}]}}
assert client.put("/api/lifts", json=lifts).get_json() == lifts
assert client.get("/api/lifts").get_json() == lifts
for bad in [{}, {"customExercises": [], "variations": []}, {"customExercises": ["x" * 41], "variations": {}},
            {"customExercises": [], "variations": {"Bench": [{"name": "a", "learn": 1}]}}, {"customExercises": [], "variations": {"Bench": [{"name": "a"}]}}]:
    assert client.put("/api/lifts", json=bad).status_code == 400, bad
assert client.get("/api/lifts").get_json() == lifts

send([[5, 0.0]])  # rebooted device: millis() went backwards
assert len(server.samples) == 1
print("ok")
