#!/usr/bin/env python3
"""S.T.O.N.I. (Sudbina Te Odabrala, Nema Izgovora) - wheel draws and stats for office foosball.

Standard library only. Run `python server.py [port]` and open the printed
LAN address on any phone connected to the same Wi-Fi.
`python server.py setup` prints a one-time code that lets you (re)claim an admin account.
"""
import base64
import binascii
import copy
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import shutil
import socket
import sys
import threading
import time
import uuid
from datetime import datetime, timedelta
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from logging.handlers import RotatingFileHandler
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data.json"
BACKUP = ROOT / "data.bak.json"
LOG_FILE = ROOT / "server.log"
STATIC = ROOT / "static"
UPLOADS = ROOT / "uploads"
ARGS = sys.argv[1:]
PORT = next((int(a) for a in ARGS if a.isdigit()), int(os.environ.get("PORT", 8765)))
FORCE_SETUP = "setup" in ARGS
TEAM_COUNT, TEAM_SIZE = 4, 2
COOKIE = "stoni_session"
SESSION_DAYS = 365
PBKDF2_ROUNDS = 200_000
MAX_BODY, MAX_PHOTO_BODY, MAX_PHOTO = 100_000, 4_000_000, 2_500_000
MAX_STICKER, MAX_STICKERS = 400_000, 8
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
STATIC_TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
                ".js": "text/javascript; charset=utf-8"}
UPLOAD_NAME = re.compile(r"^[0-9a-f]{10}-[0-9a-f]{8}\.(jpg|png)$")
UPLOAD_TYPES = {"jpg": "image/jpeg", "png": "image/png"}
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
# Card look options are validated by shape only, so new styles/backgrounds need no server change.
SLUG = re.compile(r"^[a-z0-9-]{1,24}$")
CARD_SLUGS = ("style", "shape", "width", "bg", "font", "text", "fx", "kit", "kitShow", "frame", "skin")
CARD_COLORS = ("color", "color2", "k1", "k2", "trim", "numColor", "nameColor")
KIT_NUMBER = re.compile(r"^[0-9]{0,2}$")
VOID_KEYS = {"semi1": "game1", "semi2": "game2", "final": "winners", "third": "losers"}
SAVE_TRIES, SAVE_WAIT = 15, 0.2          # data.json briefly held by another program: retry for ~3 s
CLIENT_REPORTS, CLIENT_REPORT_WINDOW = 30, 600   # phone error reports logged per 10 minutes, at most

lock = threading.Lock()
log = logging.getLogger("stoni")
client_reports = []                      # times of recent phone error reports (rate limit)


class ApiError(Exception):
    def __init__(self, msg, status=400, slow=False):
        super().__init__(msg)
        self.status = status
        self.slow = slow                 # wrong password / setup code: answer after a pause


class SaveError(Exception):
    """data.json couldn't be written; the change is undone so memory and file stay the same."""


def setup_logging():
    """Everything the server prints also goes to server.log, so a crash can be looked into afterwards."""
    log.setLevel(logging.INFO)
    try:                                 # a name with č/ć/đ must never break printing to the window
        sys.stderr.reconfigure(errors="backslashreplace")
    except (AttributeError, ValueError):
        pass
    console = logging.StreamHandler()
    console.setFormatter(logging.Formatter("[%(asctime)s] %(message)s", "%H:%M:%S"))
    file = RotatingFileHandler(LOG_FILE, maxBytes=1_000_000, backupCount=3, encoding="utf-8")
    file.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(message)s", "%Y-%m-%d %H:%M:%S"))
    log.addHandler(console)
    log.addHandler(file)


def load():
    db = json.loads(DATA.read_text("utf-8")) if DATA.exists() else {}
    db.setdefault("players", [])
    db.setdefault("rounds", [])
    db.setdefault("sessions", {})
    db.setdefault("requests", [])     # premium skin unlock requests waiting for an admin
    for p in db["players"]:
        # Admins created via setup chose their own password; anyone else's was set by an admin.
        if p.get("admin") and "pwTemp" not in p:
            p["pwTemp"] = False
    return db


def save(db):
    """Write data.json (the previous version goes to data.bak.json). On Windows the swap fails while
    another program has the file open for a moment (antivirus scan, backup, an editor), so retry."""
    text = json.dumps(db, ensure_ascii=False, indent=1)
    tmp = DATA.with_suffix(".tmp")
    for attempt in range(1, SAVE_TRIES + 1):
        try:
            if DATA.exists():
                shutil.copyfile(DATA, BACKUP)
            tmp.write_text(text, "utf-8")
            os.replace(tmp, DATA)
            if attempt > 1:
                log.warning("data.json was busy - saved on try %d", attempt)
            return
        except OSError as e:
            if attempt == SAVE_TRIES:
                raise SaveError(f"Couldn't write data.json after {SAVE_TRIES} tries: {e}") from e
            time.sleep(SAVE_WAIT)


def lan_ips():
    ips = set()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("10.255.255.255", 1))
            ips.add(s.getsockname()[0])
    except OSError:
        pass
    try:
        ips.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


def now():
    return datetime.now().isoformat(timespec="seconds")


def new_id():
    return uuid.uuid4().hex[:10]


def is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


# ---------------------------------------------------------------- auth

def hash_pw(pw):
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, PBKDF2_ROUNDS)
    return {"salt": salt.hex(), "hash": digest.hex()}


def check_pw(auth, pw):
    if not auth:
        return False
    digest = hashlib.pbkdf2_hmac("sha256", pw.encode(), bytes.fromhex(auth["salt"]), PBKDF2_ROUNDS)
    return hmac.compare_digest(digest.hex(), auth["hash"])


def clean_pw(pw):
    pw = str(pw or "")
    if not 4 <= len(pw) <= 100:
        raise ApiError("Password must be at least 4 characters")
    return pw


def needs_setup(db):
    return FORCE_SETUP or not any(p.get("admin") and p.get("auth") for p in db["players"])


def new_session(db, pid):
    cutoff = (datetime.now() - timedelta(days=SESSION_DAYS)).isoformat()
    db["sessions"] = {t: s for t, s in db["sessions"].items() if s["created"] > cutoff}
    token = secrets.token_urlsafe(32)
    db["sessions"][token] = {"pid": pid, "created": now()}
    return token


def drop_sessions(db, pid, keep=None):
    db["sessions"] = {t: s for t, s in db["sessions"].items() if s["pid"] != pid or t == keep}


# ---------------------------------------------------------------- players & cards

def find(items, item_id, what):
    for item in items:
        if item["id"] == item_id:
            return item
    raise ApiError(f"{what} not found", 404)


def find_by_name(db, name):
    name = " ".join(str(name or "").split()).lower()
    return next((p for p in db["players"] if p["name"].lower() == name), None)


def clean_name(db, name, except_id=None):
    name = " ".join(str(name or "").split())
    if not 1 <= len(name) <= 30:
        raise ApiError("Name must be 1-30 characters")
    for p in db["players"]:
        if p["id"] != except_id and p["name"].lower() == name.lower():
            raise ApiError(f'"{name}" already exists')
    return name


def add_player(db, body):
    p = {"id": new_id(), "name": clean_name(db, body.get("name")), "active": True, "created": now()}
    if body.get("password"):
        p["auth"] = hash_pw(clean_pw(body["password"]))
        p["pwTemp"] = True
    db["players"].append(p)


def update_player(db, pid, body, user):
    p = find(db["players"], pid, "Player")
    name = clean_name(db, body["name"], pid) if "name" in body else p["name"]
    if "admin" in body and pid == user["id"] and not body["admin"]:
        raise ApiError("You can't remove your own admin rights")
    p["name"] = name
    if "active" in body:
        p["active"] = bool(body["active"])
    if "admin" in body:
        p["admin"] = bool(body["admin"])


def set_password(db, pid, body):
    p = find(db["players"], pid, "Player")
    p["auth"] = hash_pw(clean_pw(body.get("password")))
    p["pwTemp"] = True
    drop_sessions(db, pid)


def revoke_login(db, pid, user):
    if pid == user["id"]:
        raise ApiError("You can't remove your own login")
    p = find(db["players"], pid, "Player")
    p.pop("auth", None)
    p.pop("pwTemp", None)
    p["admin"] = False
    drop_sessions(db, pid)


def delete_player(db, pid, user):
    if pid == user["id"]:
        raise ApiError("You can't delete yourself")
    p = find(db["players"], pid, "Player")
    for r in db["rounds"]:
        if any(pid in t for t in r["teams"]) or pid in r.get("sitOut", []):
            raise ApiError("Player has rounds on record - archive them instead")
    remove_photo_file(p)
    for path in p.get("stickers", []):
        remove_upload(path)
    drop_sessions(db, pid)
    db["players"] = [x for x in db["players"] if x["id"] != pid]


def change_own_password(db, user, body, token):
    if not check_pw(user.get("auth"), str(body.get("old") or "")):
        raise ApiError("Current password is wrong", 403)
    user["auth"] = hash_pw(clean_pw(body.get("new")))
    user["pwTemp"] = False
    drop_sessions(db, user["id"], keep=token)


def clean_card(old, body, stickers=()):
    card = dict(old or {})
    if "emojiImg" in body:
        if body["emojiImg"] not in ("", *stickers):
            raise ApiError("Unknown sticker")
        card["emojiImg"] = body["emojiImg"]
    for key in CARD_SLUGS:
        if key in body:
            if not isinstance(body[key], str) or not SLUG.match(body[key]):
                raise ApiError(f"Invalid {key}")
            card[key] = body[key]
    for key in CARD_COLORS:
        if key in body:
            if not isinstance(body[key], str) or not COLOR.match(body[key]):
                raise ApiError("Invalid color")
            card[key] = body[key].lower()
    for key in ("dim", "pos"):
        if key in body:
            v = body[key]
            if not isinstance(v, (int, float)) or isinstance(v, bool) or not 0 <= v <= 100:
                raise ApiError(f"Invalid {key}")
            card[key] = round(v)
    if "num" in body:
        num = str(body["num"] if body["num"] is not None else "").strip()
        if not KIT_NUMBER.match(num):
            raise ApiError("Shirt number must be 0-99")
        card["num"] = num
    if "emoji" in body:
        card["emoji"] = str(body["emoji"] or "").strip()[:8]
    if "tagline" in body:
        card["tagline"] = " ".join(str(body["tagline"] or "").split())[:28]
    if "badges" in body:
        b = body["badges"]
        if not isinstance(b, list) or len(b) > 3 or any(not isinstance(x, str) or len(x) > 30 for x in b):
            raise ApiError("Pick up to 3 badges")
        card["badges"] = list(dict.fromkeys(b))
    if card.get("bg") == "image" and not card.get("image"):
        card["bg"] = "default"
    return card


def remove_upload(path):
    name = str(path or "").rsplit("/", 1)[-1]
    if UPLOAD_NAME.match(name):
        (UPLOADS / name).unlink(missing_ok=True)


def remove_photo_file(p):
    remove_upload((p.get("card") or {}).get("image", ""))


def decode_upload(body):
    data = str(body.get("data") or "")
    if data.startswith("data:"):
        data = data.split(",", 1)[-1]
    try:
        return base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError):
        raise ApiError("Invalid image")


def save_photo(user, body):
    raw = decode_upload(body)
    if not raw.startswith(b"\xff\xd8\xff") or len(raw) > MAX_PHOTO:
        raise ApiError("Image must be a JPEG under 2.5 MB")
    UPLOADS.mkdir(exist_ok=True)
    name = f"{user['id']}-{secrets.token_hex(4)}.jpg"
    (UPLOADS / name).write_bytes(raw)
    remove_photo_file(user)
    card = user.setdefault("card", {})
    card.update(image=f"/uploads/{name}", bg="image")


def save_sticker(user, body):
    """Add a PNG to the player's sticker library and wear it as the card icon."""
    raw = decode_upload(body)
    if not raw.startswith(PNG_MAGIC) or len(raw) > MAX_STICKER:
        raise ApiError("Sticker must be a PNG under 400 KB")
    stickers = user.setdefault("stickers", [])
    if len(stickers) >= MAX_STICKERS:
        raise ApiError(f"You already have {MAX_STICKERS} stickers - delete one first")
    UPLOADS.mkdir(exist_ok=True)
    name = f"{user['id']}-{secrets.token_hex(4)}.png"
    (UPLOADS / name).write_bytes(raw)
    path = f"/uploads/{name}"
    stickers.append(path)
    user.setdefault("card", {})["emojiImg"] = path


def delete_sticker(user, body):
    path = str(body.get("path") or "")
    if path not in user.get("stickers", []):
        raise ApiError("Sticker not found", 404)
    user["stickers"].remove(path)
    remove_upload(path)
    card = user.get("card") or {}
    if card.get("emojiImg") == path:
        card["emojiImg"] = ""


def remove_photo(user):
    remove_photo_file(user)
    card = user.setdefault("card", {})
    card.pop("image", None)
    if card.get("bg") == "image":
        card["bg"] = "default"


# ---------------------------------------------------------------- rounds

def clean_lineup(db, body):
    """4 teams of 2 known players (+ who sat out), nobody twice."""
    teams, sit_out = body.get("teams"), body.get("sitOut") or []
    known = {p["id"] for p in db["players"]}
    if (not isinstance(teams, list) or len(teams) != TEAM_COUNT
            or any(not isinstance(t, list) or len(t) != TEAM_SIZE for t in teams)
            or not isinstance(sit_out, list)):
        raise ApiError("Need 4 teams of 2")
    everyone = [pid for t in teams for pid in t] + sit_out
    if any(not isinstance(pid, str) for pid in everyone) or len(set(everyone)) != len(everyone) \
            or not set(everyone) <= known:
        raise ApiError("Invalid or duplicate players")
    return teams, sit_out


def clean_roles(body):
    """Forced roles: in each team the first player attacks and the second defends (a side Elo per role)."""
    roles = body.get("roles", False)
    if not isinstance(roles, bool):
        raise ApiError("Invalid roles setting")
    return roles


def clean_void(keys):
    """Games marked "doesn't count" (not played, no-show) as stage names."""
    if not isinstance(keys, list) or any(not isinstance(k, str) or k not in VOID_KEYS for k in keys):
        raise ApiError("Invalid list of games that don't count")
    return {VOID_KEYS[k] for k in keys}


def round_result(body, void):
    """Game 1 = team 0 vs 1, game 2 = team 2 vs 3; then winners vs winners, losers vs losers.
    Returns (places, matches) from the winner of each game."""
    w1, w2, fin, third = (body.get(k) for k in ("semi1", "semi2", "final", "third"))
    if not all(is_int(v) for v in (w1, w2, fin, third)) or w1 not in (0, 1) or w2 not in (2, 3):
        raise ApiError("Pick a winner for every game")
    l1, l2 = 1 - w1, 5 - w2
    if fin not in (w1, w2) or third not in (l1, l2):
        raise ApiError("Invalid winners/losers match result")
    places = [0] * TEAM_COUNT
    places[fin], places[w2 if fin == w1 else w1] = 1, 2
    places[third], places[l2 if third == l1 else l1] = 3, 4
    matches = [
        {"stage": "game1", "a": 0, "b": 1, "winner": w1},
        {"stage": "game2", "a": 2, "b": 3, "winner": w2},
        {"stage": "winners", "a": w1, "b": w2, "winner": fin},
        {"stage": "losers", "a": l1, "b": l2, "winner": third},
    ]
    for m in matches:
        if m["stage"] in void:
            m["void"] = True
    return places, matches


def create_round(db, body, user):
    """Lock in the teams of a new round. Mode "manual" = an admin typed the teams in instead of spinning
    (e.g. the app went down mid-tournament after the draw)."""
    if any(r["status"] == "pending" for r in db["rounds"]):
        raise ApiError("Finish or discard the current round first", 409)
    teams, sit_out = clean_lineup(db, body)
    r = {"id": new_id(), "date": now(), "mode": str(body.get("mode", ""))[:20],
         "teams": teams, "sitOut": sit_out, "status": "pending"}
    if clean_roles(body):
        r["roles"] = True
    if r["mode"] == "manual":
        if not user.get("admin"):
            raise ApiError("Only an admin can enter teams by hand", 403)
        r["startedBy"] = user["id"]
    db["rounds"].append(r)


def set_result(db, rid, body, user):
    """Anyone can save the result of the round in progress; changing a finished one is admin-only."""
    r = find(db["rounds"], rid, "Round")
    if r["status"] == "done" and not user.get("admin"):
        raise ApiError("This round is already saved - only an admin can change it", 403)
    # Only an admin can change which games don't count; otherwise the marks already on the round are kept.
    void = {m["stage"] for m in r.get("matches", []) if m.get("void")}
    if user.get("admin") and "void" in body:
        void = clean_void(body["void"])
    places, matches = round_result(body, void)
    r.update(status="done", places=places, finished=r.get("finished") or now(), matches=matches)


def clean_past_date(body):
    """When a past round was played, as the server's local time (no time zone, like now())."""
    try:
        when = datetime.fromisoformat(str(body.get("date") or "").strip())
    except ValueError:
        raise ApiError("Pick the date and time the round was played")
    if when.tzinfo is not None:
        when = when.astimezone().replace(tzinfo=None)
    if when > datetime.now() + timedelta(minutes=1):
        raise ApiError("That time is in the future")
    return when.isoformat(timespec="seconds")


def add_past_round(db, body, user):
    """Admin: record a round that was played but never saved (e.g. the app went down mid-game), dated
    when it was really played. Rounds are kept in date order, so Elo, streaks and titles replay with it
    in the right place."""
    date = clean_past_date(body)
    teams, sit_out = clean_lineup(db, body)
    places, matches = round_result(body, clean_void(body.get("void") or []))
    r = {"id": new_id(), "date": date, "mode": "manual", "teams": teams, "sitOut": sit_out, "status": "done",
         "places": places, "finished": date, "matches": matches, "addedBy": user["id"], "added": now()}
    if clean_roles(body):
        r["roles"] = True
    at = next((i for i, x in enumerate(db["rounds"]) if x["date"] > date), len(db["rounds"]))
    db["rounds"].insert(at, r)


def delete_round(db, rid, user):
    r = find(db["rounds"], rid, "Round")
    if r["status"] == "done" and not user.get("admin"):
        raise ApiError("Only an admin can delete a finished round", 403)
    db["rounds"] = [x for x in db["rounds"] if x["id"] != rid]


def clean_skin(body):
    skin = body.get("skin")
    if not isinstance(skin, str) or not SLUG.match(skin):
        raise ApiError("Unknown skin")
    return skin


def request_skin(db, user, body):
    """A player says they paid (in Code3Bank) for a premium skin; an admin unlocks it from the Admin tab."""
    skin = clean_skin(body)
    if skin in user.get("premium", []):
        raise ApiError("You already own that skin")
    if not any(r["player"] == user["id"] and r["skin"] == skin for r in db["requests"]):
        db["requests"].append({"id": new_id(), "player": user["id"], "skin": skin, "at": now()})


def set_premium(db, pid, body):
    p = find(db["players"], pid, "Player")
    skin = clean_skin(body)
    owned = [s for s in p.get("premium", []) if s != skin]
    if body.get("on"):
        owned.append(skin)
        db["requests"] = [r for r in db["requests"] if not (r["player"] == pid and r["skin"] == skin)]
    p["premium"] = owned


def route(db, parts, body, user, token):
    match parts:
        case ["api", "me", "password"]:
            change_own_password(db, user, body, token)
        case ["api", "me", "welcomed"]:
            user["welcomed"] = True
        case ["api", "me", "card"]:
            user["card"] = clean_card(user.get("card"), body, user.get("stickers", []))
        case ["api", "me", "photo"]:
            save_photo(user, body)
        case ["api", "me", "sticker"]:
            save_sticker(user, body)
        case ["api", "me", "sticker", "delete"]:
            delete_sticker(user, body)
        case ["api", "me", "photo", "delete"]:
            remove_photo(user)
        case ["api", "me", "premium", "request"]:
            request_skin(db, user, body)
        case ["api", "rounds"]:
            create_round(db, body, user)
        case ["api", "rounds", rid, "result"]:
            set_result(db, rid, body, user)
        case ["api", "rounds", rid, "delete"]:
            delete_round(db, rid, user)
        case ["api", "players", *_] | ["api", "requests", *_] | ["api", "rounds", "past"] if not user.get("admin"):
            raise ApiError("Admins only", 403)
        case ["api", "rounds", "past"]:
            add_past_round(db, body, user)
        case ["api", "requests", rid, "delete"]:
            db["requests"] = [r for r in db["requests"] if r["id"] != rid]
        case ["api", "players", pid, "premium"]:
            set_premium(db, pid, body)
        case ["api", "players"]:
            add_player(db, body)
        case ["api", "players", pid]:
            update_player(db, pid, body, user)
        case ["api", "players", pid, "password"]:
            set_password(db, pid, body)
        case ["api", "players", pid, "revoke"]:
            revoke_login(db, pid, user)
        case ["api", "players", pid, "delete"]:
            delete_player(db, pid, user)
        case _:
            raise ApiError("Not found", 404)


# ---------------------------------------------------------------- http

DB = load()
URLS = [f"http://{ip}:{PORT}" for ip in lan_ips()] or [f"http://127.0.0.1:{PORT}"]
SETUP_CODE = f"{secrets.randbelow(1_000_000):06d}"


def public_player(p, user):
    # Whether someone still uses an admin-given password is only shown to them and to admins.
    hidden = {"auth"} if user.get("admin") or p is user else {"auth", "pwTemp"}
    return {**{k: v for k, v in p.items() if k not in hidden}, "hasLogin": bool(p.get("auth"))}


def public_state(user):
    players = [public_player(p, user) for p in DB["players"]]
    # admins see every unlock request, players only their own
    requests = DB["requests"] if user.get("admin") else [r for r in DB["requests"] if r["player"] == user["id"]]
    return {"players": players, "rounds": DB["rounds"], "me": user["id"], "urls": URLS, "requests": requests}


def encode(obj):
    return json.dumps(obj, ensure_ascii=False).encode()


def restore(snapshot):
    """Undo a request's changes in memory (used when it fails), keeping the same DB object."""
    DB.clear()
    DB.update(snapshot)


def one_line(value, limit):
    """Text from a phone, flattened so it can't fake extra lines in server.log."""
    return " ⏎ ".join(str(value or "").splitlines()).strip()[:limit]


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        if isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            return                       # a phone dropped the connection (left the app, lost Wi-Fi): harmless
        log.exception("Unexpected error while serving %s", client_address[0])


class Handler(BaseHTTPRequestHandler):
    server_version = "STONI/2.0"
    timeout = 30                         # a phone that vanishes mid-request can't tie up a thread forever

    def log_request(self, code="-", size="-"):
        pass                             # POSTs are logged by do_POST, with who sent them

    def log_message(self, fmt, *args):   # only errors get here: bad requests, timeouts
        msg = fmt % args
        if not msg.startswith("Request timed out"):   # browsers open spare connections and never use them
            log.warning("%s %s", self.client_address[0], msg)

    def send(self, status, body, ctype, headers=()):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in headers:
            self.send_header(k, v)
        if not any(k == "Cache-Control" for k, _ in headers):
            self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def reply(self, status, payload, cookie=None):
        """Send JSON that was already encoded (inside the lock, so it's a consistent snapshot)."""
        headers = []
        if cookie is not None:
            age = SESSION_DAYS * 86400 if cookie else 0
            headers.append(("Set-Cookie", f"{COOKIE}={cookie}; Max-Age={age}; Path=/; HttpOnly; SameSite=Lax"))
        self.send(status, payload, "application/json; charset=utf-8", headers)

    def send_json(self, obj, status=200):
        self.reply(status, encode(obj))

    def session(self):
        """Return (token, player) for a valid session cookie, else (None, None)."""
        try:
            morsel = SimpleCookie(self.headers.get("Cookie") or "").get(COOKIE)
        except CookieError:
            return None, None
        token = morsel.value if morsel else None
        s = DB["sessions"].get(token) if token else None
        if not s or s["created"] < (datetime.now() - timedelta(days=SESSION_DAYS)).isoformat():
            return None, None
        p = next((p for p in DB["players"] if p["id"] == s["pid"]), None)
        return (token, p) if p and p.get("auth") else (None, None)

    # The lock is held only while reading/changing the data; sending to the phone happens after it's
    # released, so one slow or vanished phone can't freeze the app for everybody else.

    def do_GET(self):
        path = self.path.split("?")[0]
        name = "index.html" if path == "/" else path.lstrip("/")
        if "/" not in name and Path(name).suffix in STATIC_TYPES and (STATIC / name).is_file():
            return self.send(200, (STATIC / name).read_bytes(), STATIC_TYPES[Path(name).suffix])
        with lock:
            _, user = self.session()
            if path == "/api/state":
                state = encode(public_state(user) if user else {"error": "Please log in", "setup": needs_setup(DB)})
        if path == "/api/state":
            return self.reply(200 if user else 401, state)
        if path.startswith("/uploads/") and UPLOAD_NAME.match(path[9:]) and user:
            try:
                data = (UPLOADS / path[9:]).read_bytes()
            except OSError:
                data = None
            if data is not None:
                return self.send(200, data, UPLOAD_TYPES[path.rsplit(".", 1)[-1]],
                                 [("Cache-Control", "private, max-age=31536000, immutable"),
                                  ("X-Content-Type-Options", "nosniff")])
        self.send_json({"error": "Not found"}, 404)

    def do_POST(self):
        global FORCE_SETUP
        parts = self.path.split("?")[0].strip("/").split("/")
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if length > (MAX_PHOTO_BODY if parts in (["api", "me", "photo"], ["api", "me", "sticker"]) else MAX_BODY):
                return self.send_json({"error": "Too large"}, 413)
            body = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self.send_json({"error": "Bad JSON"}, 400)
        if parts == ["api", "log"]:
            return self.api_log(body)
        slow, cookie = False, None
        with lock:
            snapshot = copy.deepcopy(DB)
            token, user = self.session()
            try:
                status, out = 200, None
                if parts == ["api", "login"]:
                    user, cookie = self.api_login(body)
                elif parts == ["api", "setup"]:
                    user, cookie = self.api_setup(body)
                elif not user:
                    raise ApiError("Please log in", 401)
                elif parts == ["api", "logout"]:
                    DB["sessions"].pop(token, None)
                    out, cookie = {"ok": True}, ""
                else:
                    route(DB, parts, body, user, token)
                save(DB)
                if parts == ["api", "setup"]:
                    FORCE_SETUP = False
                payload = encode(public_state(user) if out is None else out)
            except Exception as e:
                # Whatever went wrong, undo the request's changes so memory always matches data.json -
                # otherwise a restart would silently lose them.
                restore(snapshot)
                cookie = None
                if isinstance(e, ApiError):
                    status, slow, msg = e.status, e.slow, str(e)
                elif isinstance(e, SaveError):
                    log.exception("Save failed for POST %s - change undone", self.path)
                    status, msg = 503, "Couldn't save just now (data.json is busy) - please try again"
                else:
                    log.exception("Bug while handling POST %s - change undone", self.path)
                    status, msg = 500, "Server error - the details are in server.log"
                payload = encode({"error": msg})
            who = user["name"] if user else "-"
        if slow:
            time.sleep(0.5)              # slows down password guessing without blocking anyone else
        self.reply(status, payload, cookie)
        log.info("%s %s POST %s -> %s", self.client_address[0], who, self.path, status)

    def api_login(self, body):
        p = find_by_name(DB, body.get("name"))
        if not p or not check_pw(p.get("auth"), str(body.get("password") or "")):
            raise ApiError("Wrong name or password", 401, slow=True)
        return p, new_session(DB, p["id"])

    def api_setup(self, body):
        if not needs_setup(DB):
            raise ApiError("Setup is already done - log in instead", 403)
        if str(body.get("code") or "").strip() != SETUP_CODE:
            raise ApiError("Wrong setup code (see the server window)", 403, slow=True)
        password = clean_pw(body.get("password"))
        p = find_by_name(DB, body.get("name"))
        if not p:
            p = {"id": new_id(), "name": clean_name(DB, body.get("name")), "active": True, "created": now()}
            DB["players"].append(p)
        p.update(admin=True, auth=hash_pw(password), pwTemp=False)
        return p, new_session(DB, p["id"])

    def api_log(self, body):
        """Phones report JavaScript errors here, so a crash on someone's phone shows up in server.log."""
        with lock:
            _, user = self.session()
            t = time.monotonic()
            client_reports[:] = [x for x in client_reports if t - x < CLIENT_REPORT_WINDOW]
            ok = len(client_reports) < CLIENT_REPORTS
            if ok:
                client_reports.append(t)
        if ok:
            log.warning("Phone error - %s %s, view %s: %s | %s", self.client_address[0],
                        user["name"] if user else "(not logged in)", one_line(body.get("view"), 40),
                        one_line(body.get("msg"), 1500), one_line(body.get("ua"), 200))
        self.send_json({"ok": True})


def main():
    setup_logging()
    server = Server(("0.0.0.0", PORT), Handler)
    print("S.T.O.N.I. - Sudbina Te Odabrala, Nema Izgovora\n")
    print("Server is running. Open on your phone (same Wi-Fi):")
    for url in URLS:
        print("   ", url)
    print(f"    http://127.0.0.1:{PORT}  (this PC)")
    if needs_setup(DB):
        print(f"\n*** Admin setup code: {SETUP_CODE} ***")
        print("Open the app, choose 'First-time setup' and enter your name, this code and a password.")
    print(f"\nCtrl+C to stop. Log: {LOG_FILE.name}\n")
    log.info("Server started on port %s (pid %s)", PORT, os.getpid())
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log.info("Server stopped (Ctrl+C)")
    except BaseException:
        log.exception("Server crashed")
        raise


if __name__ == "__main__":
    main()
