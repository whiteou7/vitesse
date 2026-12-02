"""Run: python test_attach.py. An upload's slow processing doesn't overwrite edits or undo a delete made meanwhile."""

import io
import tempfile
import time
from pathlib import Path

import app as server

server.DATA = Path(tempfile.mkdtemp())
client = server.app.test_client()


def new_set():
    time.sleep(1.1)  # ids are per second
    sid = client.post("/api/sessions/start").get_json()["id"]
    client.post(f"/api/sessions/{sid}/stop")
    return sid


def upload(sid):
    return client.post(f"/api/sessions/{sid}/video", data={"video": (io.BytesIO(b"x"), "v.mp4")})


def edit_meanwhile(s):
    m = server.load_session(s["id"])
    m["notes"] = "mid"
    server.save_session(m)


server.trim = edit_meanwhile  # runs while the video is processed
sid = new_set()
assert upload(sid).status_code == 200
got = client.get(f"/api/sessions/{sid}").get_json()
assert got["notes"] == "mid" and got["has_video"], got

server.trim = lambda s: client.delete(f"/api/sessions/{s['id']}")
gone = new_set()
upload(gone)
assert client.get(f"/api/sessions/{gone}").status_code == 404 and not server.session_dir(gone).exists()
print("ok")
