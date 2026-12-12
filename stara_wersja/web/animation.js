// WYŚWIETLANIE: rysunek, animacja i panele z tekstem
// Ten plik nie łączy się z serwerem. Stan symulacji dostaje z api.js.

const COLORS = {IDLE: "#ccc", WANTED: "gold", IN_CS: "limegreen", DEAD: "red"};
const MSG_COLORS = {REQUEST: "orange", REPLY: "blue", RELEASE: "limegreen"};
const R = 270;            // promień okręgu, na którym stoją procesy

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

let state = null;         // ostatni stan otrzymany z Pythona
let selected = null;      // pid wybranego procesu albo null


let wishes = new Set();   // pidy, które kliknęły "Chcę wejść", a jeszcze nie wysłały REQUEST
let waiting = [];         // wysłane, ale jeszcze nieodebrane komunikaty (groty przy odbiorcach)
let arrows = [];          // strzałki: {msg, start, arrive, end}
let label = null;         // aktualny napis: {text, color, pid, other, start, end}

// ---------- pomocnicze ----------

const el = id => document.getElementById(id);
const setText = (id, text) => el(id).textContent = text;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const clamp01 = x => Math.min(1, Math.max(0, x));
const ease = x => clamp01(x) ** 2 * (3 - 2 * clamp01(x));    // łagodny start i koniec
const names = procs => procs.map(p => "P" + p.pid).join(", ");

// ---------- rysunek: punkt (0, 0) to środek canvasa ----------

// miejsce procesu nr i z n; P0 na górze, dalej zgodnie z ruchem wskazówek zegara
function position(i, n, r = R) {
  const angle = i * 2 * Math.PI / n - Math.PI / 2;
  return {x: r * Math.cos(angle), y: r * Math.sin(angle)};
}

// promień kółka: 25, a przy wielu procesach mniej, żeby się nie stykały
const circleRadius = n => Math.min(25, 0.8 * Math.PI * R / n);

function drawProcess(p, n) {
  const radius = circleRadius(n);
  const {x, y} = position(p.pid, n);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = COLORS[p.state];
  ctx.fill();
  ctx.lineWidth = p.pid === selected ? 5 : 1;
  ctx.strokeStyle = p.pid === selected ? "blue" : "black";
  ctx.stroke();

  if (wishes.has(p.pid)) {               // chce wejść, ale jeszcze nic nie wysłał
    ctx.beginPath();
    ctx.arc(x, y, radius + 6, 0, 2 * Math.PI);
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "orange";
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = "black";
  ctx.textAlign = "center";
  ctx.font = "12px sans-serif";
  ctx.fillText("P" + p.pid, x, y);
  const out = position(p.pid, n, R + radius + 22);   // zegar na zewnątrz okręgu
  ctx.fillText("C=" + p.clock, out.x, out.y);
}

// strzałka od nadawcy; t = jaka jej część już widać (1 = sięga odbiorcy)
function drawArrow(msg, n, t, withLine = true) {
  const a = position(msg.from, n);
  const b = position(msg.to, n);
  const radius = circleRadius(n);
  const length = Math.hypot(b.x - a.x, b.y - a.y) - 2 * radius;
  const tip = radius + length * t;
  const head = Math.min(18, length * t);

  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));      // teraz oś x prowadzi do odbiorcy
  ctx.fillStyle = MSG_COLORS[msg.type];
  if (withLine) ctx.fillRect(radius, -2, tip - head - radius, 4);
  ctx.beginPath();                                   // grot
  ctx.moveTo(tip, 0);
  ctx.lineTo(tip - head, head / 2);
  ctx.lineTo(tip - head, -head / 2);
  ctx.fill();
  ctx.restore();
}

// napis przy procesie pid; leży na strzałce do procesu other, a bez other pod kółkiem
function drawLabel({text, color, pid, other}, n) {
  ctx.font = "bold 12px sans-serif";
  const width = ctx.measureText(text).width + 12;
  const radius = circleRadius(n);
  const p = position(pid, n);

  // domyślnie: od procesu w stronę środka okręgu
  const side = Math.abs(p.x) / R * width / 2 + Math.abs(p.y) / R * 10;
  let {x, y} = position(pid, n, R - radius - 24 - side);

  if (other !== undefined) {
    const q = position(other, n);
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    const dx = (q.x - p.x) / length;     // kierunek wzdłuż strzałki
    const dy = (q.y - p.y) / length;
    // kółko + miejsce na grot + pół napisu
    const d = radius + 24 + Math.min(width / 2 / Math.abs(dx), 10 / Math.abs(dy));
    if (d + radius < length) {           // na krótkiej strzałce się nie zmieści
      x = p.x + dx * d;
      y = p.y + dy * d;
    }
  }

  ctx.beginPath();
  ctx.roundRect(x - width / 2, y - 10, width, 20, 5);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = "black";
  ctx.textAlign = "center";
  ctx.fillText(text, x, y);
}

// jedna klatka animacji; przeglądarka wywołuje ją ok. 60 razy na sekundę
function frame() {
  requestAnimationFrame(frame);
  if (!state) return;
  const now = performance.now();
  const n = state.procs.length;
  arrows = arrows.filter(a => now < a.end);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.textBaseline = "middle";

  for (const a of arrows) {
    ctx.globalAlpha = clamp01((a.end - now) / 250);      // znikanie
    drawArrow(a.msg, n, ease((now - a.start) / (a.arrive - a.start)));
  }
  ctx.globalAlpha = 1;
  for (const msg of waiting) {                           // sam grot czeka przy odbiorcy
    if (!arrows.some(a => a.msg === msg && now < a.arrive)) drawArrow(msg, n, 1, false);
  }
  for (const p of state.procs) drawProcess(p, n);
  if (label && now < label.end) {
    ctx.globalAlpha = Math.min(clamp01((now - label.start) / 150), clamp01((label.end - now) / 250));
    drawLabel(label, n);
  }
  ctx.restore();
}
frame();

// ---------- pokazywanie stanu z Pythona ----------

// Rysunek odtwarza log z Pythona linijka po linijce, dlatego zawsze się z nim zgadza.
// UWAGA: po zmianie tekstów w lamport.py trzeba poprawić wzorce poniżej.
const SENT = /^P(\d+) wysyła (\w+) do P(\d+), ts=(\d+)/;
const RECEIVED = /^P(\d+) odbiera (\w+) od P(\d+) \(ts=(\d+)\) zegar = (\d+)/;
const ENTERS = /P(\d+) WCHODZI/;
const LEAVES = /P(\d+) WYCHODZI/;

// Dzieli nowe linijki logu na zdarzenia. Kolejne "wysyła" od tego samego procesu
// z tym samym ts to jedno zdarzenie: wysłanie do wszystkich.
function readEvents(lines) {
  const events = [];
  for (const line of lines) {
    const last = events[events.length - 1];
    const m = line.match(SENT);
    if (m && last && last.sent && last.sent[1] === m[1] && last.sent[4] === m[4]) {
      last.lines.push(line);
    } else {
      events.push({lines: [line], sent: m, received: line.match(RECEIVED),
                   enters: line.match(ENTERS), leaves: line.match(LEAVES)});
    }
  }
  return events;
}

// Pokazuje nowe zdarzenia po kolei; ms = ile trwa jedno.
async function showEvents(newState, ms) {
  const slow = ms >= 225;              // szybciej nie da się przeczytać napisów
  for (const e of readEvents(newState.log.slice(state.log.length))) {
    state.log.push(...e.lines);
    showLog();
    showEvent(e, ms, slow);
    const visible = e.sent || e.received || e.enters || e.leaves;
    if (slow && visible) await sleep(ms);
  }
  showState(newState);
}

function showEvent(e, ms, slow) {
  const now = performance.now();
  const line = e.lines[0];
  const say = (text, color, pid, other) => {
    if (slow) label = {text, color, pid, other, start: now, end: now + Math.max(ms, 2500)};
  };

  if (e.sent) {                        // WYSŁANIE: strzałki lecą do odbiorców
    const [, from, type, , ts] = e.sent;
    const p = state.procs[from];
    p.clock = Number(ts);
    if (type === "REQUEST") p.state = "WANTED";
    for (const l of e.lines) {
      const msg = {from: p.pid, to: Number(l.match(SENT)[3]), type, ts: Number(ts)};
      const arrive = now + (slow ? ms * 0.7 : 300);
      waiting.push(msg);
      arrows.push({msg, start: now, arrive, end: arrive + 400});
    }
    if (e.lines.length > 1) say(line.replace(/do P\d+/, "do wszystkich"), MSG_COLORS[type], p.pid);
    else say(line, MSG_COLORS[type], p.pid, Number(e.sent[3]));
  }

  if (e.received) {                    // ODBIÓR: grot znika, zmienia się zegar odbiorcy
    const [, to, type, from, ts, clock] = e.received.map(x => isNaN(x) ? x : Number(x));
    state.procs[to].clock = clock;
    const i = waiting.findIndex(m => m.from === from && m.to === to && m.type === type && m.ts === ts);
    if (i >= 0) waiting.splice(i, 1);
    say(line, MSG_COLORS[type], to, from);
  }

  if (e.enters) {
    state.procs[e.enters[1]].state = "IN_CS";
    say(line, COLORS.IN_CS, Number(e.enters[1]));
  }
  if (e.leaves) {
    state.procs[e.leaves[1]].state = "IDLE";
    say(line, COLORS.IDLE, Number(e.leaves[1]));
  }
}

function showLog() {
  setText("log", state.log.join("\n"));
  el("log").scrollTop = el("log").scrollHeight;
}

// pokazuje cały stan: liczniki, log, ostrzeżenie i wybrany proces
function showState(newState) {
  state = newState;
  if (state.sent === 0) {                // nowa symulacja
    arrows = [];
    label = null;
  }
  // zostają tylko komunikaty, które naprawdę są jeszcze w drodze
  waiting = waiting.filter(w => state.in_flight.some(m => m.from === w.from && m.to === w.to && m.ts === w.ts));
  const inCs = state.procs.filter(p => p.state === "IN_CS");
  const wanted = state.procs.filter(p => p.state === "WANTED");

  setText("statStep", state.step);
  setText("statCs", names(inCs) || "–");
  setText("statSent", state.sent);
  setText("statEntries", state.entries);

  showLog();

  const blocked = wanted.length > 0 && inCs.length === 0 && state.in_flight.length === 0;
  setText("status", blocked ? "Zablokowanie: czekają " + names(wanted) + ", a nic nie jest w drodze." : "");
  showDetails();
}

// panel "Wybrany proces"
function showDetails() {
  const p = state.procs[selected];     // undefined, gdy nic nie wybrano
  setText("selText", p ? "P" + p.pid : "brak");
  el("requestBtn").disabled = !p || p.state !== "IDLE" || wishes.has(p.pid);
  el("killBtn").disabled = !p || p.state === "DEAD";
  if (!p) return setText("details", "");

  const queue = p.queue.map(([ts, pid]) => "(" + ts + ", P" + pid + ")").join(" ");
  const lines = ["stan: " + p.state, "zegar: " + p.clock, "kolejka: " + (queue || "pusta")];
  if (wishes.has(p.pid)) lines.push("Chce wejść: wyśle REQUEST po kliknięciu Krok lub Odtwarzaj");
  if (p.state === "WANTED") {
    const missing = state.procs.filter(q => q !== p && !p.replies.includes(q.pid));
    lines.push(missing.length > 0
      ? "Czeka na REPLY od: " + names(missing)
      : "Ma komplet REPLY, ale pierwsze w kolejce jest żądanie P" + p.queue[0][1]);
  }
  setText("details", lines.join("\n"));
}

// ---------- mysz i suwak ----------

// klik w kółko wybiera proces, klik obok odznacza
canvas.onclick = event => {
  const scale = canvas.width / canvas.clientWidth;   // rysunek bywa pomniejszony
  const x = event.offsetX * scale - canvas.width / 2;
  const y = event.offsetY * scale - canvas.height / 2;
  const n = state.procs.length;
  const hit = state.procs.find(p => {
    const pos = position(p.pid, n);
    return Math.hypot(x - pos.x, y - pos.y) <= circleRadius(n) + 3;
  });
  selected = hit ? hit.pid : null;
  showDetails();
};

const showSpeed = () => setText("speedText", el("speed").value + " na sek.");
el("speed").oninput = showSpeed;
showSpeed();
