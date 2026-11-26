"""Run: python test_trim.py (needs ffmpeg). Trimming keeps 10 s around the reps, without re-encoding."""

import subprocess
import tempfile
from pathlib import Path

import app as server

server.DATA = Path(tempfile.mkdtemp())
client = server.app.test_client()
sid = "20260101-120000"
d = server.DATA / sid
d.mkdir()
# 40 s, a keyframe every second
subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30", "-t", "40", "-g", "30",
                "-c:v", "libx264", "-pix_fmt", "yuv420p", str(d / "src.mp4")], check=True)
rep = {"start": 15.0, "end": 16.0, "rom": 0.5, "mean_velocity": 0.5, "peak_velocity": 0.8, "partial": False}
samples = [[i / 10, 0.0] for i in range(400)]  # every 0.1 s of the 40 s set
s = {"id": sid, "start": 0, "stop": 40, "offset": 1.5, "samples": samples, "reps": [rep, {**rep, "start": 18.0, "end": 19.2}]}
server.save_session(s)
real_finish = server.finish
server.finish = lambda s: server.save_session(s)  # no live samples here, keep the reps above

src = (d / "src.mp4").read_bytes()
U = f"/api/sessions/{sid}/video/upload"
half = len(src) // 2
for o, b in ((0, src[:half]), (half, src[half:])):
    r = client.put(f"{U}?offset={o}&total={len(src)}&ext=.mp4", data=b, content_type="application/octet-stream")
    assert r.status_code == 200, r.get_json()
got = client.get(f"/api/sessions/{sid}").get_json()


def duration(name):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(d / name)],
                                capture_output=True, text=True, check=True).stdout)


# reps at 16.5..20.7 in the video: keep from the keyframe at 6 s to 30.7 s
assert got["trim_start"] == 6.0 and abs(got["trim_end"] - 30.7) < 1e-6, got
assert got["video"].startswith("trim-") and (d / got["video_full"]).read_bytes() == src  # the original is untouched
assert abs(duration(got["video"]) - 24.7) < 0.2
assert got["video_offset"] == 1.5 - 6.0
hashes = lambda name: subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_data_hash", "MD5", "-show_entries", "packet=data_hash",
                                     "-of", "csv=p=0", str(d / name)], capture_output=True, text=True, check=True).stdout.split()
cut, orig = hashes(got["video"]), hashes(got["video_full"])
assert cut and cut == orig[orig.index(cut[0]):][:len(cut)]  # the same frames, byte for byte: copied, not re-encoded

# the velocity data is cut to what the video shows: video 6..30.7 s is sample time 4.5..29.2 s
ts = [p[0] for p in got["samples"]]
assert abs(ts[0] - 4.5) < 1e-9 and abs(ts[-1] - 29.2) < 1e-9, (ts[0], ts[-1])
assert "samples_full" not in got and "samples_full" not in client.get("/api/sessions").get_json()[0]
assert len(server.load_session(sid)["samples_full"]) == 400  # kept for re-trims

# a small sync nudge keeps the cut, a big one cuts again from the original
first = got["video"]
assert client.patch(f"/api/sessions/{sid}", json={"offset": 2.0}).status_code == 200
assert client.get(f"/api/sessions/{sid}").get_json()["video"] == first
assert client.patch(f"/api/sessions/{sid}", json={"offset": -10.0}).status_code == 200
got = client.get(f"/api/sessions/{sid}").get_json()
assert got["video"] != first and got["trim_start"] == 0.0 and abs(got["trim_end"] - 19.2) < 1e-6, got
assert not (d / first).exists()  # the old cut is swept
ts = [p[0] for p in got["samples"]]
assert abs(ts[0] - 10.0) < 1e-9 and abs(ts[-1] - 29.2) < 1e-9, (ts[0], ts[-1])  # video 0..19.2 s at offset -10

# removing the video cuts the data like a set recorded without one: 10 s around the reps, 5..29.2 s
assert client.delete(f"/api/sessions/{sid}/video").status_code == 200
ts = [p[0] for p in client.get(f"/api/sessions/{sid}").get_json()["samples"]]
assert abs(ts[0] - 5.0) < 1e-9 and abs(ts[-1] - 29.2) < 0.05, (ts[0], ts[-1])
assert len(server.load_session(sid)["samples_full"]) == 400  # kept for a later video

# a set recorded without video is cut the same way when it stops
server.window = lambda a, b: samples
server.find_reps = lambda t, v: [rep]
s2 = {"id": "20260101-130000", "start": 0, "stop": 40}
real_finish(s2)
ts = [p[0] for p in s2["samples"]]
assert abs(ts[0] - 5.0) < 1e-9 and abs(ts[-1] - 26.0) < 1e-9 and len(s2["samples_full"]) == 400, (ts[0], ts[-1])
# a set filmed in landscape while the app stayed upright: the player turns it, the frames are copied as they are
s3 = {"id": "20260101-140000", "start": 0, "stop": 40, "offset": 1.5, "samples": samples, "reps": [rep], "rotate": 90}
server.save_session(s3)
d3 = server.DATA / s3["id"]
for o, b in ((0, src[:half]), (half, src[half:])):
    assert client.put(f"/api/sessions/{s3['id']}/video/upload?offset={o}&total={len(src)}&ext=.mp4", data=b, content_type="application/octet-stream").status_code == 200
got = client.get(f"/api/sessions/{s3['id']}").get_json()
assert got["video_size"] == [240, 320], got  # shown portrait-turned: 320x240 frames turned 90
assert server.rotation(d3 / got["video_full"]) == 90 and server.rotation(d3 / got["video"]) == 90  # the cut keeps the turn
d = d3
assert hashes(got["video_full"]) == orig  # same frames as uploaded, only the rotation changed
# a phone video already marked as turned (the old clockwise tag) turns on from there
subprocess.run(["ffmpeg", "-v", "error", "-y", "-display_rotation:v:0", "-90", "-i", str(d3 / got["video_full"]),
                "-c", "copy", str(d3 / "tagged.mp4")], check=True)
assert server.rotation(d3 / "tagged.mp4") == -90
assert server.rotation(d3 / server.rotate_video(d3, "tagged.mp4", 90)) == 0
print("ok")
