#!/usr/bin/env python3
"""Local stand-in for the Apps Script lucky-draw backend (apps-script/Code.gs).

Same JSON actions, same rules: unique seats per round, PIN for instructor
actions, stores only round, seat, timestamp, organization.

Usage: python3 tools/mock_backend.py [port] [--pin 0000] [--delay 0.05]
Then set BACKEND_URL in js/config.js to http://127.0.0.1:<port>/exec
(or open any page with ?backend=http://127.0.0.1:<port>/exec).
"""
import argparse
import json
import random
import threading
import time
from datetime import datetime, timezone, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "J", "K"]
ROWS = 60
BKK = timezone(timedelta(hours=7))

lock = threading.Lock()
db = {"round": None, "seats": [], "draws": []}
args = None


def new_round():
    stamp = datetime.now(BKK).strftime("%Y%m%d-%H%M%S")
    return f"R{stamp}-{random.randint(100, 999)}"


def valid_seat(seat):
    s = str(seat or "")
    if len(s) < 2 or s[-1] not in LETTERS or not s[:-1].isdigit():
        return False
    n = int(s[:-1])
    return 1 <= n <= ROWS and str(n) == s[:-1]


def in_round(table):
    return [r for r in db[table] if r["round"] == db["round"]]


def route(action, p):
    if db["round"] is None:
        db["round"] = new_round()
    admin = {"auth", "seats", "draw", "absent", "reset"}
    if action in admin and str(p.get("pin", "")) != args.pin:
        return {"ok": False, "error": "pin"}
    with lock:
        # Delay only write-like actions so a short status probe can still
        # discover features during tests of a slow claim.
        if action in {"claim", "org", "draw", "absent", "reset"}:
            time.sleep(args.delay)
        rnd = db["round"]
        if action == "status":
            return {"ok": True, "round": rnd, "count": len(in_round("seats")), "features": {"clientId": True}}
        if action == "auth":
            return {"ok": True, "round": rnd}
        if action == "claim":
            rows = in_round("seats")
            taken = {r["seat"] for r in rows}
            cid = "".join(ch for ch in str(p.get("clientId") or "") if ch.isalnum() or ch in "_-")[:80]
            if cid:
                for r in rows:
                    if r.get("clientId") == cid:
                        return {"ok": True, "round": rnd, "seat": r["seat"], "count": len(rows), "reused": True}
            if p.get("prevRound") == rnd and p.get("prevSeat") in taken:
                return {"ok": True, "round": rnd, "seat": p["prevSeat"], "count": len(rows), "reused": True}
            free = [f"{n}{l}" for n in range(1, ROWS + 1) for l in LETTERS if f"{n}{l}" not in taken]
            if not free:
                return {"ok": False, "error": "full", "round": rnd}
            seat = random.choice(free)
            db["seats"].append({"round": rnd, "seat": seat, "ts": datetime.now(timezone.utc).isoformat(),
                                "org": str(p.get("org") or "").strip()[:80], "clientId": cid})
            return {"ok": True, "round": rnd, "seat": seat, "count": len(rows) + 1}
        if action == "org":
            if p.get("round") != rnd or not valid_seat(p.get("seat")):
                return {"ok": False, "error": "round"}
            for r in in_round("seats"):
                if r["seat"] == p["seat"]:
                    r["org"] = str(p.get("org") or "").strip()[:80]
                    return {"ok": True}
            return {"ok": False, "error": "not found"}
        if action == "seats":
            seats = [{"seat": r["seat"], "ts": r["ts"], "org": r["org"]} for r in in_round("seats")]
            draws = [{"seat": r["seat"], "ts": r["ts"], "result": r["result"]} for r in in_round("draws")]
            return {"ok": True, "round": rnd, "count": len(seats), "seats": seats, "draws": draws}
        if action == "draw":
            drawn = {r["seat"] for r in in_round("draws")}
            pool = [r["seat"] for r in in_round("seats") if r["seat"] not in drawn]
            if not pool:
                return {"ok": False, "error": "empty", "round": rnd}
            seat = random.choice(pool)
            db["draws"].append({"round": rnd, "seat": seat, "ts": datetime.now(timezone.utc).isoformat(), "result": "win"})
            return {"ok": True, "round": rnd, "seat": seat, "pool": len(pool)}
        if action == "absent":
            for r in reversed(in_round("draws")):
                if r["seat"] == p.get("seat"):
                    r["result"] = "absent"
                    return {"ok": True}
            return {"ok": False, "error": "not found"}
        if action == "reset":
            db["round"] = new_round()
            return {"ok": True, "round": db["round"], "count": 0}
    return {"ok": False, "error": "unknown action"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send_json(self, obj, callback=None):
        body = json.dumps(obj).encode()
        ctype = "application/json"
        if callback:
            body = f"{callback}(".encode() + body + b")"
            ctype = "application/javascript"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        p = {k: v[0] for k, v in parse_qs(url.query).items()}
        if url.path == "/__dump":  # test helper: everything stored
            return self.send_json(db)
        self.send_json(route(p.get("action", "status"), p), p.get("callback"))

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        try:
            p = json.loads(self.rfile.read(n) or b"{}")
        except ValueError:
            return self.send_json({"ok": False, "error": "bad json"})
        self.send_json(route(p.get("action", "status"), p))


def main():
    global args
    ap = argparse.ArgumentParser()
    ap.add_argument("port", nargs="?", type=int, default=8790)
    ap.add_argument("--pin", default="0000")
    ap.add_argument("--delay", type=float, default=0.02)
    args = ap.parse_args()
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    print(f"mock backend on http://127.0.0.1:{args.port}/exec  pin={args.pin}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
