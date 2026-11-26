"""Sessions in SQLite. Videos stay files in the data folder; the database keeps their paths.

A session is the same dict the app always used. Its samples, video paths and a few columns worth
querying are stored in their own columns, everything else as JSON in `doc`."""

import json
import shutil
import sqlite3
import time
from contextlib import closing
from pathlib import Path

DB_NAME = "vbt.db"
COLUMNS = ("start", "stop", "exercise")  # copied out of the doc so they can be queried
SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,          -- YYYYMMDD-HHMMSS, also the name of the session's video folder
    start REAL,
    stop REAL,
    exercise TEXT,
    video TEXT,                   -- served video, path relative to the data folder
    video_full TEXT,              -- untrimmed original, path relative to the data folder
    doc TEXT NOT NULL,            -- the rest of the session as JSON
    samples TEXT,                 -- JSON [[t, m], ...]
    samples_full TEXT
);
CREATE TABLE IF NOT EXISTS session_history (  -- earlier copies of a session kept by hand (session.before-*.json)
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id TEXT NOT NULL,
    label TEXT NOT NULL,
    doc TEXT NOT NULL,
    UNIQUE (session_id, label)
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
"""


def connect(data):
    data.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(data / DB_NAME, timeout=30)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    return con


def _row(s):
    """Session dict -> column values."""
    rest = {k: v for k, v in s.items() if k not in ("id", "samples", "samples_full", "video", "video_full")}
    path = lambda k: f"{s['id']}/{s[k]}" if k in s else None
    dump = lambda k: json.dumps(s[k]) if k in s else None
    return (s["id"], *(s.get(k) for k in COLUMNS), path("video"), path("video_full"),
            json.dumps(rest), dump("samples"), dump("samples_full"))


def _session(r, samples=True):
    s = {"id": r["id"], **json.loads(r["doc"])}
    for k in ("video", "video_full"):
        if r[k] is not None:
            s[k] = r[k].split("/", 1)[1]
    if samples:
        for k in ("samples", "samples_full"):
            if r[k] is not None:
                s[k] = json.loads(r[k])
    return s


def save(con, s):
    con.execute("INSERT OR REPLACE INTO sessions (id, start, stop, exercise, video, video_full, doc, samples, samples_full) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", _row(s))


def load(con, sid):
    r = con.execute("SELECT * FROM sessions WHERE id = ?", (sid,)).fetchone()
    return r and _session(r)


def load_all(con):
    """Every session without its samples, newest first."""
    rows = con.execute("SELECT id, doc, video, video_full FROM sessions ORDER BY id DESC").fetchall()
    return [_session(r, samples=False) for r in rows]


def ids(con):
    return {r[0] for r in con.execute("SELECT id FROM sessions")}


def delete(con, sid):
    con.execute("DELETE FROM sessions WHERE id = ?", (sid,))


def migrated(con):
    return con.execute("SELECT 1 FROM meta WHERE key = 'migrated'").fetchone() is not None


def migrate(data, log=print):
    try:
        _migrate(data, log)
    except Exception:
        for b in (data / "backup").glob("json-*") if (data / "backup").exists() else []:
            if not _done(data):  # a failed run leaves the originals in place, so its backup isn't needed
                shutil.rmtree(b, ignore_errors=True)
        raise


def _done(data):
    with closing(connect(data)) as con:
        return migrated(con)


def _migrate(data, log):
    """Moves the old <id>/session.json files (and session.before-*.json copies) into the database, once.
    The JSON files are copied to backup/json-<time>/ first, every session is read back and compared
    with its file before the commit, and only then are the originals removed. Videos are not touched."""
    with closing(connect(data)) as c, c as con:
        if migrated(con):
            return
        files = sorted(data.glob("*/session*.json"))
        main = [f for f in files if f.name == "session.json"]
        older = [f for f in files if f.name != "session.json"]
        backup = None
        if files:
            backup = data / "backup" / f"json-{time.strftime('%Y%m%d-%H%M%S')}"
            for f in files:
                dst = backup / f.parent.name / f.name
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dst)
                if dst.read_bytes() != f.read_bytes():
                    raise RuntimeError(f"Backup copy of {f} differs, nothing migrated")
        for f in main:
            s = json.loads(f.read_text())
            if s.get("id") != f.parent.name:
                raise RuntimeError(f"{f} has id {s.get('id')!r}, nothing migrated")
            save(con, s)
        for f in older:
            label = f.name[len("session."):-len(".json")]
            json.loads(f.read_text())  # must be valid JSON
            con.execute("INSERT INTO session_history (session_id, label, doc) VALUES (?, ?, ?)",
                        (f.parent.name, label, f.read_text()))
        # Check before committing: same counts, and every session reads back equal to its file.
        n = con.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
        h = con.execute("SELECT COUNT(*) FROM session_history").fetchone()[0]
        if n != len(main) or h != len(older):
            raise RuntimeError(f"Count mismatch: {n} sessions for {len(main)} files, {h} history for {len(older)}")
        for f in main:
            if load(con, f.parent.name) != json.loads(f.read_text()):
                raise RuntimeError(f"{f} reads back different from the database, nothing migrated")
        reps = sum(len(json.loads(f.read_text()).get("reps", [])) for f in main)
        con.execute("INSERT INTO meta (key, value) VALUES ('migrated', ?)",
                    (json.dumps({"at": time.time(), "sessions": n, "history": h, "reps": reps, "backup": backup and str(backup.relative_to(data))}),))
    for f in files:
        f.unlink()
    log(f"Migrated {n} sessions ({reps} reps) and {h} older copies into {DB_NAME}" + (f", JSON backup in {backup}" if backup else ""))


def check(data):
    """Counts in the database against the JSON backup, and every session against its backed up file."""
    with closing(connect(data)) as c, c as con:
        m = con.execute("SELECT value FROM meta WHERE key = 'migrated'").fetchone()
        if not m:
            return "Not migrated yet"
        m = json.loads(m[0])
        out = [f"Migrated {time.strftime('%Y-%m-%d %H:%M', time.localtime(m['at']))}: {m['sessions']} sessions, {m['reps']} reps, {m['history']} older copies"]
        out.append(f"Now in the database: {len(ids(con))} sessions")
        if m.get("backup"):
            bad = []
            files = sorted((data / m["backup"]).glob("*/session.json"))
            for f in files:
                s = load(con, f.parent.name)
                if s is None:
                    bad.append(f"{f.parent.name}: deleted since")
                elif s != json.loads(f.read_text()):
                    bad.append(f"{f.parent.name}: edited since")
            out.append(f"Backup has {len(files)} sessions; {len(files) - len(bad)} match the database exactly")
            out += bad
        missing = sorted({f"{s['id']}/{s[k]}" for s in load_all(con) for k in ("video", "video_full") if k in s and not (data / s["id"] / s[k]).exists()})
        out.append(f"Sessions with a missing video file: {', '.join(missing) or 'none'}")
        return "\n".join(out)


if __name__ == "__main__":
    import os
    import sys
    data = Path(os.environ.get("VBT_DATA", Path(__file__).parent / "data"))
    if sys.argv[1:] == ["check"]:
        print(check(data))
    else:
        migrate(data)
        print(check(data))


def get_meta(con, key):
    r = con.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return json.loads(r["value"]) if r else None


def set_meta(con, key, value):
    con.execute("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", (key, json.dumps(value)))
