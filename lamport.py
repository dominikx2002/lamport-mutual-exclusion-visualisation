class Process:
    def __init__(self, pid):
        self.pid = pid
        self.clock = 0
        self.queue = []


class Simulation:
    def __init__(self, n):
        self.procs = [Process(i) for i in range(n)]
        self.in_flight = []

    def send(self, sender, receiver, type_, ts):
        msg = {"from": sender, "to": receiver, "type": type_, "ts": ts}
        self.in_flight.append(msg)
        print(f"P{sender} wysyła {type_} do P{receiver}, ts={ts}")

    def deliver_next(self):
        if not self.in_flight:
            print("Brak komunikatów w drodze.")
            return
        msg = self.in_flight.pop(0)
        p = self.procs[msg["to"]]
        p.clock = max(p.clock, msg["ts"]) + 1
        print(f"P{p.pid} odbiera {msg['type']} od P{msg['from']} (ts={msg['ts']}) zegar = {p.clock}")
        if msg["type"] == "REQUEST":
            p.queue.append((msg["ts"], msg["from"]))
            p.queue.sort()
            p.clock += 1
            self.send(p.pid, msg["from"], "REPLY", p.clock)

    def request(self, pid):
        p = self.procs[pid]
        p.clock += 1
        my_req = (p.clock, pid)
        p.queue.append(my_req)
        p.queue.sort()
        for q in self.procs:
            if q.pid != pid:
                self.send(pid, q.pid, "REQUEST", p.clock)


sim = Simulation(3)
sim.request(0)
while sim.in_flight:
    sim.deliver_next()
for p in sim.procs:
    print(f"P{p.pid}: C={p.clock}, kolejka={p.queue}")