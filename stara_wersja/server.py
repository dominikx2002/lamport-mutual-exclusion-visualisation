import json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

from lamport import Simulation

sim = Simulation(5)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args):
        super().__init__(*args, directory="web")

    def do_GET(self):
        global sim
        url = urlparse(self.path)
        params = parse_qs(url.query)

        if url.path == "/api/start":
            n = int(params["n"][0])
            sim = Simulation(n)
        elif url.path == "/api/step":
            sim.step()
        elif url.path == "/api/request":
            pid = int(params["pid"][0])
            sim.request(pid)
        else:
            super().do_GET()
            return

        self.send_json(sim.to_json())

    def send_json(self, data):
        text = json.dumps(data)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(text.encode())

if __name__ == "__main__":
    print("Otwórz http://localhost:8000")
    ThreadingHTTPServer(("localhost", 8000), Handler).serve_forever()