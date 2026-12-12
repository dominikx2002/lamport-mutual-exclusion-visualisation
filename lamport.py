import json

CS_STEP = 3

class Process:
    def __init__(self, pid):
        self.pid = pid
        self.clock = 0
        self.queue = []

        self.state = "IDLE"
        self.my_request = None
        self.replies = set()

        self.cs_left = 0


    def can_enter_cs(self, n):
        return (self.state == "WANTED" 
                and self.my_request == self.queue[0] 
                and len(self.replies) == n - 1)


class Simulation:
    def __init__(self, n):
        self.procs = [Process(i) for i in range(n)]
        self.in_flight = []
        self.step_nr = 0
        self.sent = 0
        self.entries = 0
        self.log = []

    def write(self, text):
        self.write(text)
        self.log.append(text)

    def send(self, sender, receiver, type_, ts):
        msg = {"from": sender, "to": receiver, "type": type_, "ts": ts}
        self.in_flight.append(msg)
        self.sent += 1
        self.write(f"P{sender} wysyła {type_} do P{receiver}, ts={ts}")

    def deliver_next(self):
        if not self.in_flight:
            self.write("Brak komunikatów w drodze.")
            return
        msg = self.in_flight.pop(0)
        p = self.procs[msg["to"]]
        p.clock = max(p.clock, msg["ts"]) + 1
        self.write(f"P{p.pid} odbiera {msg['type']} od P{msg['from']} (ts={msg['ts']}) zegar = {p.clock}")
        if msg["type"] == "REQUEST":
            p.queue.append((msg["ts"], msg["from"]))
            p.queue.sort()
            p.clock += 1
            self.send(p.pid, msg["from"], "REPLY", p.clock)
        elif msg["type"] == "REPLY":
            p.replies.add(msg["from"])
        elif msg["type"] == "RELEASE":
            for r in p.queue:
                if r[1] == msg["from"]:
                    p.queue.remove(r)
                    break

    def request(self, pid):
        p = self.procs[pid]
        p.clock += 1
        my_req = (p.clock, pid)
        p.my_request = my_req
        p.replies = set()
        p.state = "WANTED"
        p.queue.append(my_req)
        p.queue.sort()
        for q in self.procs:
            if q.pid != pid:
                self.send(pid, q.pid, "REQUEST", p.clock)

    def check_entries(self):
        n = len(self.procs)
        for p in self.procs:
            if p.can_enter_cs(n):
                p.state = "IN_CS"
                p.cs_left = CS_STEP
                self.entries += 1
                self.write(f">>> P{p.pid} WCHODZI do CRITICAL SECTION")

    def release(self, pid):
        p = self.procs[pid]
        p.queue.remove(p.my_request)
        p.clock += 1
        for q in self.procs:
            if q.pid != pid:
                self.send(pid, q.pid, "RELEASE", p.clock)
        p.state = "IDLE"
        p.my_request = None
        self.write(f"P{p.pid} WYCHODZI z CRITICAL SECTION >>>")

    def step(self):
        self.step_nr += 1
        self.write(f"--- krok {i} ---")
        for p in self.procs:
            if p.state == "IN_CS":
                p.cs_left -= 1
                if p.cs_left == 0:
                    self.release(p.pid)
        if self.in_flight:
            self.deliver_next()
        self.check_entries()

    def to_json(self):
        procs_json = []
        for p in self.procs:
            procs_json.append({
                "pid": p.pid,
                "clock": p.clock,
                "state": p.state,
                "queue": p.queue,
                "replies": list(p.replies),
            })
        return {
            "step": self.step_nr,
            "procs": procs_json,
            "sent": self.sent,
            "entries": self.entries,
            "in_flight": self.in_flight,
            "log": self.log,
        }


if __name__ == "__main__":
    sim = Simulation(3)
    sim.request(0)
    sim.request(2)
    for i in range(1, 25):
        sim.step()
    self.write(sim.step_nr, sim.sent, sim.entries)
    self.write(json.dumps(sim.to_json()))