// WYŚWIETLANIE: rysunek i panele z tekstem.
// Ten plik nie łączy się z serwerem. Stan symulacji (JSON z to_json()) dostaje z api.js.
//
// Zasada: na rysunku jest tylko to, co stało się w OSTATNIM kroku –
// jedna strzałka = komunikat doręczony w tym kroku, podpisany tak jak w logu.
// Reszta (komunikaty w drodze, historia) jest w panelach z tekstem.

const STATE_COLORS = {IDLE: "#d1d5db", WANTED: "#facc15", IN_CS: "#22c55e", DEAD: "#ef4444"};
const MSG_COLORS = {REQUEST: "#2563eb", REPLY: "#7c3aed", RELEASE: "#ea580c"};

const el = id => document.getElementById(id);
const setText = (id, text) => el(id).textContent = text;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const names = procs => procs.map(p => "P" + p.pid).join(", ");
const fmtReq = r => r ? "(" + r[0] + ", P" + r[1] + ")" : "-";

const canvas = el("canvas");
const ctx = canvas.getContext("2d");

let state = null;      // ostatni stan otrzymany z Pythona
const pinned = new Set();   // procesy dodane kliknięciem (mają okienko na stałe)

// ---------- geometria ----------

const R = 270;         // promień okręgu, na którym stoją procesy

// miejsce procesu nr i z n; P0 na górze, dalej zgodnie z ruchem wskazówek zegara
function position(i, n) {
  const angle = i * 2 * Math.PI / n - Math.PI / 2;
  return {x: R * Math.cos(angle), y: R * Math.sin(angle)};
}

const circleRadius = n => Math.min(28, 0.75 * Math.PI * R / n);

// ---------- rysowanie ----------

function drawArrow(from, to, rad, color, dashed) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const x1 = from.x + cos * (rad + 4), y1 = from.y + sin * (rad + 4);
  const x2 = to.x - cos * (rad + 4), y2 = to.y - sin * (rad + 4);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 5;
  ctx.setLineDash(dashed ? [10, 8] : []);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - cos * 16, y2 - sin * 16);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();                                   // grot
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - 22 * Math.cos(angle - 0.4), y2 - 22 * Math.sin(angle - 0.4));
  ctx.lineTo(x2 - 22 * Math.cos(angle + 0.4), y2 - 22 * Math.sin(angle + 0.4));
  ctx.fill();
}

// biała ramka z napisem; nie wychodzi poza rysunek i nie zasłania pola w środku
function drawLabel(text, x, y, color) {
  ctx.font = "bold 14px Segoe UI, sans-serif";
  const w = ctx.measureText(text).width + 20;
  const half = canvas.width / 2 - 6;
  x = clamp(x, -half + w / 2, half - w / 2);
  if (Math.abs(x) < 85 + w / 2 && Math.abs(y) < 60) y = y < 0 ? -62 : 62;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 15, w, 30, 8);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.fillStyle = "#1b2433";
  ctx.textAlign = "center";
  ctx.fillText(text, x, y + 1);
}

// środek: kto jest w sekcji krytycznej
function drawCenter() {
  const inCs = state.procs.filter(p => p.state === "IN_CS");
  ctx.beginPath();
  ctx.roundRect(-85, -38, 170, 76, 14);
  ctx.fillStyle = inCs.length ? "#dcfce7" : "#f3f5f9";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = inCs.length ? STATE_COLORS.IN_CS : "#d6dce6";
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#5c6880";
  ctx.font = "13px Segoe UI, sans-serif";
  ctx.fillText("sekcja krytyczna", 0, -15);
  ctx.fillStyle = "#1b2433";
  ctx.font = "bold 22px Segoe UI, sans-serif";
  ctx.fillText(inCs.length ? names(inCs) : "wolna", 0, 13);

}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!state) return;
  const n = state.procs.length;
  const rad = circleRadius(n);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.textBaseline = "middle";

  // procesy
  for (const p of state.procs) {
    const {x, y} = position(p.pid, n);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, 2 * Math.PI);
    ctx.fillStyle = STATE_COLORS[p.state];
    ctx.fill();
    ctx.lineWidth = pinned.has(p.pid) ? 5 : 1.5;
    ctx.strokeStyle = pinned.has(p.pid) ? "#2563eb" : "#1b2433";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = p.state === "DEAD" ? "white" : "#1b2433";
    ctx.font = `bold ${rad >= 18 ? 14 : 10}px Segoe UI, sans-serif`;
    ctx.fillText("P" + p.pid, x, y + 1);

    if (n <= 20) {                                   // zegar: nad kółkiem (góra) albo pod (dół)
      ctx.fillStyle = "#5c6880";
      ctx.font = "13px Segoe UI, sans-serif";
      ctx.fillText("C=" + p.clock, x, y > -10 ? y + rad + 15 : y - rad - 14);
    }
  }

  // jedna strzałka: komunikat doręczony w tym kroku, podpis = linijka z logu
  const m = state.last;
  if (m) {
    const a = position(m.from, n), b = position(m.to, n);
    const color = m.lost ? STATE_COLORS.DEAD : MSG_COLORS[m.type];
    drawArrow(a, b, rad, color, m.lost);
    drawCenter();                                    // pole w środku przykrywa strzałkę, nie odwrotnie
    const line = lastStepLines().find(l => l.includes(" odbiera ") || l.includes(" nie działa "))
                 || `P${m.to} odbiera ${m.type} od P${m.from} (ts=${m.ts})`;
    drawLabel(line, (a.x + b.x) / 2, (a.y + b.y) / 2, color);
  }
  if (!m) drawCenter();
  ctx.restore();
}

// ---------- panele z tekstem ----------

// linijki logu z ostatniego kroku (po ostatnim „--- krok N ---”)
function lastStepLines() {
  const log = state.log;
  let i = log.length - 1;
  while (i >= 0 && !log[i].startsWith("---")) i--;
  return log.slice(i + 1);
}

function showState(newState) {
  state = newState;
  const procs = state.procs;
  const n = procs.length;
  const inCs = procs.filter(p => p.state === "IN_CS");
  const wanted = procs.filter(p => p.state === "WANTED");
  const dead = procs.filter(p => p.state === "DEAD");
  for (const pid of pinned) if (pid >= n) pinned.delete(pid);

  setText("statStep", state.step);
  setText("statCs", names(inCs) || "–");
  setText("statSent", state.sent);
  setText("statEntries", state.entries);
  setText("statFlight", state.in_flight.length);
  setText("statCost", 3 * (n - 1));

  // log
  setText("log", state.log.join("\n"));
  el("log").scrollTop = el("log").scrollHeight;

  // ostrzeżenie o zablokowaniu (punkt załamania: awaria procesu)
  let warn = "";
  if (wanted.length && !inCs.length && !state.in_flight.length) {
    warn = `Zablokowanie: ${names(wanted)} czeka w nieskończoność – nic nie jest już w drodze.`;
    if (dead.length) warn += ` Powód: awaria ${names(dead)} (brak REPLY albo RELEASE).`;
  }
  setText("status", warn);

  showCards();
  draw();
}

// opis procesu: stan, zegar, kolejka i dlaczego czeka
function detailsLines(p) {
  const n = state.procs.length;
  const lines = [
    "zegar:         " + p.clock,
    "moje żądanie:  " + fmtReq(p.my_request),
    "kolejka:       " + (p.queue.map(fmtReq).join(" ") || "pusta"),
  ];
  if (p.state === "WANTED") {
    lines.push(`REPLY:         ${p.replies.length} z ${n - 1}`);
    const missing = state.procs.filter(q => q.pid !== p.pid && !p.replies.includes(q.pid));
    if (missing.length) {
      lines.push("→ czeka na REPLY od: " + names(missing));
    } else if (p.queue[0] && p.queue[0][1] !== p.pid) {
      lines.push("→ ma komplet REPLY, ale pierwsze w kolejce", "  jest " + fmtReq(p.queue[0]) +
                 ", czeka na RELEASE od P" + p.queue[0][1]);
    } else {
      lines.push("→ spełnia warunek, wejdzie do CS");
    }
  } else if (p.state === "IN_CS") {
    lines.push(`→ w CS, wyjdzie za ${p.cs_left} krok(i)`, "  i wyśle RELEASE do wszystkich");
  } else if (p.state === "DEAD") {
    lines.push("→ awaria: nie odbiera, nie odpowie REPLY,", "  nie wyśle RELEASE");
  } else {
    lines.push("→ nic nie chce, na REQUEST odpowiada REPLY");
  }
  return lines;
}

// okienka: procesy w CS, czekające (w kolejności (ts, pid)) i dodane kliknięciem
function showCards() {
  const order = p => p.state === "IN_CS" ? [0, 0, 0]
    : p.state === "WANTED" && p.my_request ? [1, p.my_request[0], p.my_request[1]]
    : p.state === "DEAD" ? [2, p.pid, 0]
    : [3, p.pid, 0];
  const cmp = (a, b) => { const x = order(a), y = order(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
  const shown = state.procs
    .filter(p => p.state !== "IDLE" || pinned.has(p.pid))
    .sort(cmp);

  el("cards").innerHTML = shown.map(p => `
    <div class="pcard ${p.state}">
      <header>
        <b>P${p.pid}</b><span class="state">${p.state}</span>
        ${pinned.has(p.pid) ? `<button class="close" data-act="unpin" data-pid="${p.pid}" title="Usuń okienko">✕</button>` : ""}
      </header>
      <pre>${detailsLines(p).join("\n")}</pre>
      <div class="buttons">
        <button class="primary" data-act="request" data-pid="${p.pid}" ${p.state !== "IDLE" ? "disabled" : ""}>Chcę wejść do CS</button>
        <button class="danger" data-act="kill" data-pid="${p.pid}" ${p.state === "DEAD" ? "disabled" : ""}>Awaria</button>
      </div>
    </div>`).join("");
}

// ---------- mysz i suwak ----------

canvas.onclick = event => {
  if (!state) return;
  const scale = canvas.width / canvas.clientWidth;   // rysunek bywa pomniejszony
  const x = event.offsetX * scale - canvas.width / 2;
  const y = event.offsetY * scale - canvas.height / 2;
  const n = state.procs.length;
  const hit = state.procs.find(p => {
    const pos = position(p.pid, n);
    return Math.hypot(x - pos.x, y - pos.y) <= circleRadius(n) + 4;
  });
  if (!hit) return;
  if (pinned.has(hit.pid)) pinned.delete(hit.pid);   // drugie kliknięcie zdejmuje okienko
  else pinned.add(hit.pid);
  showCards();
  draw();
};

const showSpeed = () => setText("speedText", el("speed").value + " kroków/s");
el("speed").addEventListener("input", showSpeed);
showSpeed();
