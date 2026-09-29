import json
import os
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse


HOST = os.getenv("MOCK_HOST", "0.0.0.0")
PORT = int(os.getenv("MOCK_PORT", "8080"))
MODE = os.getenv("MOCK_MODE", "fast").lower()
FAST_DELAY = int(os.getenv("MOCK_FAST_DELAY_MS", "50")) / 1000
SLOW_DELAY = int(os.getenv("MOCK_SLOW_DELAY_MS", "3000")) / 1000

lock = threading.Lock()
stats = Counter()
tickets = {}
request_number = 0


def response_profile():
    global request_number
    with lock:
        request_number += 1
        current = request_number

    if MODE == "slow":
        return 200, SLOW_DELAY
    if MODE == "mixed":
        bucket = current % 100
        if bucket < 5:
            return 503, FAST_DELAY
        if bucket < 15:
            return 429, FAST_DELAY
        if bucket < 30:
            return 200, SLOW_DELAY
    return 200, FAST_DELAY


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        return

    def body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length == 0:
            return {}
        try:
            return json.loads(self.rfile.read(length))
        except json.JSONDecodeError:
            return {}

    def send_json(self, status, payload, extra_headers=None):
        encoded = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        for name, value in (extra_headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/__health":
            self.send_json(200, {"status": "ok", "mode": MODE})
            return
        if parsed.path == "/__stats":
            with lock:
                snapshot = dict(stats)
                snapshot["tickets"] = len(tickets)
                snapshot["requests"] = request_number
            self.send_json(200, snapshot)
            return
        if parsed.path == "/api/v2/ticket_fields":
            self.respond(200, [{"name": "group", "choices": {"L1 Performance": 900001}}])
            return
        if parsed.path == "/api/v2/search/tickets":
            self.respond(200, {"results": []})
            return
        if parsed.path.startswith("/api/v2/tickets/"):
            ticket_id = parsed.path.split("/")[4]
            with lock:
                ticket = tickets.setdefault(ticket_id, {
                    "id": int(ticket_id),
                    "status": 2,
                    "priority": 3,
                    "tags": [],
                    "custom_fields": {},
                })
            self.respond(200, ticket)
            return
        self.send_json(404, {"message": "not found"})

    def do_POST(self):
        parsed = urlparse(self.path)
        payload = self.body()
        if parsed.path == "/__reset":
            global request_number
            with lock:
                stats.clear()
                tickets.clear()
                request_number = 0
            self.send_json(200, {"reset": True})
            return
        if parsed.path == "/api/v2/tickets":
            with lock:
                new_id = 9900000000 + len(tickets) + 1
                tickets[str(new_id)] = {"id": new_id, **payload}
            self.respond(201, tickets[str(new_id)])
            return
        if parsed.path.endswith("/notes"):
            self.respond(201, {"id": int(time.time() * 1000), **payload})
            return
        self.send_json(404, {"message": "not found"})

    def do_PUT(self):
        parsed = urlparse(self.path)
        payload = self.body()
        if parsed.path.startswith("/api/v2/tickets/"):
            ticket_id = parsed.path.split("/")[4]
            with lock:
                ticket = tickets.setdefault(ticket_id, {"id": int(ticket_id), "tags": [], "custom_fields": {}})
                if isinstance(payload.get("custom_fields"), dict):
                    ticket.setdefault("custom_fields", {}).update(payload["custom_fields"])
                    payload = {key: value for key, value in payload.items() if key != "custom_fields"}
                ticket.update(payload)
            self.respond(200, ticket)
            return
        self.send_json(404, {"message": "not found"})

    def respond(self, success_status, payload):
        status, delay = response_profile()
        time.sleep(delay)
        route = f"{self.command} {urlparse(self.path).path}"
        final_status = status if status != 200 else success_status
        with lock:
            stats[route] += 1
            stats[f"status_{final_status}"] += 1
            current_request = request_number
        print(json.dumps({
            "event": "freshdesk_mock_request",
            "request": current_request,
            "route": route,
            "status": final_status,
            "delay_ms": int(delay * 1000),
        }), flush=True)
        if status == 429:
            self.send_json(429, {"message": "rate limited"}, {"Retry-After": "2"})
        elif status == 503:
            self.send_json(503, {"message": "temporarily unavailable"})
        else:
            self.send_json(success_status, payload)


if __name__ == "__main__":
    print(json.dumps({"event": "mock_started", "host": HOST, "port": PORT, "mode": MODE}), flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
