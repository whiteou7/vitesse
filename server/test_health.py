"""Run: python test_health.py"""

import tempfile
from pathlib import Path

import app as server

server.DATA = Path(tempfile.mkdtemp())
client = server.app.test_client()

# tracker health: kept for /api/status and logged once per report, even when its batch is resent
health = {"reset": "brownout", "uptime_s": 5, "rssi": -70, "vbat": 3.71}
for _ in range(2):
    assert client.post("/api/samples", json={"samples": [[6, 0.0]], "status": health}).status_code == 200
assert client.get("/api/status").get_json()["tracker"]["reset"] == "brownout"
assert len((server.DATA / "tracker.jsonl").read_text().splitlines()) == 1
client.post("/api/samples", json={"samples": [[16, 0.0]], "status": "junk"})  # ignored
assert client.get("/api/status").get_json()["tracker"]["uptime_s"] == 5
print("ok")
