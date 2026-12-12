// WYŚWIETLANIE: rysunek, animacja i panele z tekstem
// Ten plik nie łączy się z serwerem. Stan symulacji dostaje z api.js.

const COLORS = {IDLE: "#ccc", WANTED: "gold", IN_CS: "limegreen", DEAD: "red"};
const MSG_COLORS = {REQUEST: "blue", REPLY: "green", RELEASE: "orange"};
const R = 270;            // promień okręgu, na którym stoją procesy

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

let state = null;         // ostatni stan otrzymany z Pythona
let selected = null;      // pid wybranego procesu albo null
let effects = [];         // strzałki na rysunku: {msg, lines, start, arrive, end}

// ---------- pomocnicze ----------

const el = id => document.getElementById(id);
const setText = (id, text) => el(id).textContent = text;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const clamp01 = x => Math.min(1, Math.max(0, x));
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

  ctx.fillStyle = "black";
  ctx.textAlign = "center";
  ctx.font = "12px sans-serif";
  ctx.fillText("P" + p.pid, x, y);
  const out = position(p.pid, n, R + radius + 22);   // zegar na zewnątrz okręgu
  ctx.fillText("C=" + p.clock, out.x, out.y);
}

// strzałka od nadawcy; t = jaka jej część już widać (1 = sięga odbiorcy)
function drawArrow(msg, n, t) {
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
  ctx.fillRect(radius, -2, tip - head - radius, 4);  // linia
  ctx.beginPath();                                   // grot
  ctx.moveTo(tip, 0);
  ctx.lineTo(tip - head, head / 2);
  ctx.lineTo(tip - head, -head / 2);
  ctx.fill();
  ctx.restore();
}

// dymek z tekstem obok środka strzałki
function drawBubble(msg, lines, n) {
  ctx.font = "bold 14px sans-serif";
  const width = Math.max(...lines.map(line => ctx.measureText(line).width)) + 28;
  const height = lines.length * 20 + 14;

  // odsuwam dymek od strzałki w stronę środka okręgu
  const a = position(msg.from, n);
  const b = position(msg.to, n);
  const angle = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  const x = (a.x + b.x) / 2;
  const y = (a.y + b.y) / 2;
  const side = x * Math.cos(angle) + y * Math.sin(angle) > 0 ? -1 : 1;
  const dx = side * Math.cos(angle);
  const dy = side * Math.sin(angle);
  let d = 14 + Math.abs(dx) * width / 2 + Math.abs(dy) * height / 2;
  // i jeszcze dalej, dopóki róg dymka wchodzi na kółka
  while (d < R && Math.hypot(Math.abs(x + dx * d) + width / 2,
                             Math.abs(y + dy * d) + height / 2) > R - 33) d += 4;
  const left = x + dx * d - width / 2;
  const top = y + dy * d - height / 2;

  ctx.beginPath();
  ctx.roundRect(left, top, width, height, 10);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = MSG_COLORS[msg.type];
  ctx.stroke();
  ctx.fillStyle = "black";
  ctx.textAlign = "left";
  lines.forEach((line, i) => {
    ctx.font = (i === 0 ? "bold " : "") + "14px sans-serif";   // pierwsza linijka gruba
    ctx.fillText(line, left + 14, top + 17 + i * 20);
  });
}

// jedna klatka animacji; przeglądarka wywołuje ją ok. 60 razy na sekundę
function frame() {
  requestAnimationFrame(frame);
  if (!state) return;
  const now = performance.now();
  const n = state.procs.length;
  effects = effects.filter(e => now < e.end);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.textBaseline = "middle";
  for (const e of effects) {
    const t = clamp01((now - e.start) / (e.arrive - e.start));
    ctx.globalAlpha = clamp01((e.end - now) / 350);             // znikanie
    drawArrow(e.msg, n, t * t * (3 - 2 * t));                   // łagodny start i koniec
  }
  ctx.globalAlpha = 1;
  for (const p of state.procs) drawProcess(p, n);
  for (const e of effects) {
    if (now < e.arrive || !e.lines) continue;
    ctx.globalAlpha = Math.min(clamp01((now - e.arrive) / 180), clamp01((e.end - now) / 350));
    drawBubble(e.msg, e.lines, n);
  }
  ctx.restore();
}
frame();

// ---------- pokazywanie stanu z Pythona ----------

// krok: najpierw leci strzałka, a po dolocie widać nowy stan i dymek
async function showStep(newState, ms) {
  // gdy nic nie było w drodze, doręczony komunikat podaje Python ("delivered")
  const msg = state.in_flight[0] || newState.delivered;
  if (msg) {
    const slow = ms >= 450;            // szybciej nie da się przeczytać dymka
    const start = performance.now();
    const arrive = start + (slow ? ms * 0.6 : 350);
    for (const e of effects) e.end = Math.min(e.end, arrive + 350);   // stare znikają
    effects.push({msg, start, arrive,
                  end: arrive + (slow ? 2500 : 350),
                  lines: slow ? describe(msg, newState) : null});
    if (slow) await sleep(ms * 0.6);
  }
  showState(newState);
}

// treść dymka: co odbiorca zrobił z komunikatem
function describe(msg, newState) {
  const p = newState.procs[msg.to];
  const title = msg.type + " od P" + msg.from + ", ts=" + msg.ts;
  if (p.state === "DEAD") return [title, "przepada, bo P" + p.pid + " nie działa"];

  const isRequest = msg.type === "REQUEST";
  const clock = isRequest ? p.clock - 1 : p.clock;   // wysłanie REPLY dodało jeszcze 1
  const lines = [title, "zegar: max(C, " + msg.ts + ") + 1 = " + clock];
  if (isRequest) lines.push("żądanie do kolejki, odsyła REPLY ts=" + p.clock);
  if (msg.type === "REPLY") lines.push("ma już " + p.replies.length + " z " + (newState.procs.length - 1) + " REPLY");
  if (msg.type === "RELEASE") lines.push("usuwa żądanie P" + msg.from + " z kolejki");
  if (p.state === "IN_CS" && state.procs[p.pid].state !== "IN_CS") lines.push("WCHODZI DO CS");
  return lines;
}

// pokazuje cały stan: liczniki, log, ostrzeżenie i wybrany proces
function showState(newState) {
  state = newState;
  if (state.step === 0) effects = [];
  const inCs = state.procs.filter(p => p.state === "IN_CS");
  const wanted = state.procs.filter(p => p.state === "WANTED");

  setText("statStep", state.step);
  setText("statCs", names(inCs) || "–");
  setText("statSent", state.sent);
  setText("statEntries", state.entries);

  setText("log", state.log.join("\n"));
  el("log").scrollTop = el("log").scrollHeight;

  const blocked = wanted.length > 0 && inCs.length === 0 && state.in_flight.length === 0;
  setText("status", blocked ? "Zablokowanie: czekają " + names(wanted) + ", a nic nie jest w drodze." : "");
  showDetails();
}

// panel "Wybrany proces"
function showDetails() {
  const p = state.procs[selected];     // undefined, gdy nic nie wybrano
  setText("selText", p ? "P" + p.pid : "brak");
  el("requestBtn").disabled = !p || p.state !== "IDLE";
  el("killBtn").disabled = !p || p.state === "DEAD";
  if (!p) return setText("details", "");

  const queue = p.queue.map(([ts, pid]) => "(" + ts + ", P" + pid + ")").join(" ");
  const lines = ["stan: " + p.state, "zegar: " + p.clock, "kolejka: " + (queue || "pusta")];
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
