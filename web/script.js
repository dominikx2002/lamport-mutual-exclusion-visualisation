// WYGLĄD I OBSŁUGA STRONY
// Ten plik nie zna algorytmu. Dostaje stan z Pythona (przez api.js) i go pokazuje.

const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const COLORS = {
  IDLE: "#ccc",
  WANTED: "gold",
  IN_CS: "limegreen",
  DEAD: "red"
};

const MSG_COLORS = {
  REQUEST: "blue",
  REPLY: "green",
  RELEASE: "orange"
};

const CENTER = 350;       // środek canvasa
const R = 270;            // promień dużego okręgu, na którym stoją procesy
const MAX_LABELS = 12;    // przy większej liczbie strzałek opisy by się zlewały

let state = null;         // ostatni stan otrzymany z Pythona
let selected = null;      // pid wybranego procesu albo null

// co jest teraz animowane na rysunku
let flying = null;        // komunikat, który właśnie leci do odbiorcy
let flyProgress = 0;      // gdzie jest: 0 = u nadawcy, 1 = u odbiorcy
let newCount = 0;         // ile ostatnich komunikatów na liście jest nowych
let newProgress = 1;      // jak bardzo "wyrosły" nowe strzałki (0–1)
let bubble = null;        // dymek przy odbiorcy ostatniego komunikatu


// ---------- małe pomocnicze ----------

function el(id) {
  return document.getElementById(id);
}

function setText(id, text) {
  el(id).textContent = text;
}

// losowa liczba całkowita od a do b włącznie
function randomInt(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

// pidy wszystkich procesów w danym stanie, np. pidsIn("WANTED") -> [0, 2]
function pidsIn(stateName) {
  return state.procs.filter(p => p.state === stateName).map(p => p.pid);
}

// [0, 2] -> "P0, P2"
function names(pids) {
  return pids.map(pid => "P" + pid).join(", ");
}


// ---------- rysowanie ----------

// środek procesu nr i; P0 jest na górze, kolejne zgodnie z ruchem wskazówek zegara
function position(i, n, r) {
  const angle = i * 2 * Math.PI / n - Math.PI / 2;
  return {
    x: CENTER + r * Math.cos(angle),
    y: CENTER + r * Math.sin(angle)
  };
}

// promień kółka: 25, a przy wielu procesach mniej, żeby się nie stykały
function circleRadius(n) {
  return Math.min(25, 0.8 * Math.PI * R / n);
}

function drawProcess(p, n) {
  const radius = circleRadius(n);
  const pos = position(p.pid, n, R);

  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius, 0, 2 * Math.PI);
  ctx.fillStyle = COLORS[p.state];
  ctx.fill();
  ctx.lineWidth = p.pid === selected ? 5 : 1;
  ctx.strokeStyle = p.pid === selected ? "blue" : "black";
  ctx.stroke();

  ctx.fillStyle = "black";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = (radius < 18 ? 11 : 14) + "px sans-serif";
  ctx.fillText("P" + p.pid, pos.x, pos.y);

  // zegar na zewnątrz okręgu, żeby nie zasłaniał sąsiadów ani strzałek
  const text = "C=" + p.clock;
  ctx.font = (radius < 18 ? 11 : 12) + "px sans-serif";
  const out = position(p.pid, n, R + radius + 12);
  // po bokach odsuwam jeszcze o pół szerokości napisu (na górze i dole o 0)
  const side = (out.x - CENTER) / (R + radius + 12);
  ctx.fillText(text, out.x + side * ctx.measureText(text).width / 2, out.y);
}

// Rysuje strzałkę. progress = jaka jej część jest narysowana (0–1, 1 = cała).
// shift = odsunięcie w bok, żeby strzałki między tą samą parą się nie nakładały.
// Zwraca punkt na opis (label) i czubek grotu (tip).
function drawArrow(msg, n, shift, bold, progress) {
  const a = position(msg.from, n, R);
  const b = position(msg.to, n, R);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const dx = (b.x - a.x) / length;      // kierunek strzałki (wektor długości 1)
  const dy = (b.y - a.y) / length;
  const gap = circleRadius(n) + 4;      // zaczynamy i kończymy przy brzegu kółka
  const full = length - 2 * gap;        // długość całej strzałki
  const now = full * progress;          // długość narysowanej części
  const head = Math.min(bold ? 16 : 10, now);   // długość grotu

  const x1 = a.x + dx * gap - dy * shift;
  const y1 = a.y + dy * gap + dx * shift;
  const x2 = x1 + dx * now;
  const y2 = y1 + dy * now;

  ctx.strokeStyle = MSG_COLORS[msg.type];
  ctx.fillStyle = MSG_COLORS[msg.type];
  ctx.lineWidth = bold ? 5 : 1.5;

  // linia
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - dx * head, y2 - dy * head);
  ctx.stroke();

  // grot (trójkąt)
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - dx * head - dy * head / 2, y2 - dy * head + dx * head / 2);
  ctx.lineTo(x2 - dx * head + dy * head / 2, y2 - dy * head - dx * head / 2);
  ctx.fill();

  return {
    label: {x: x1 + dx * full * 0.35, y: y1 + dy * full * 0.35},
    tip: {x: x2, y: y2}
  };
}

// opis strzałki: typ i zawartość komunikatu na białym tle
function drawLabel(msg, pos, bold) {
  const text = msg.type + " ts=" + msg.ts;
  ctx.font = (bold ? "bold " : "") + "12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(text).width + 8;
  ctx.fillStyle = "white";
  ctx.fillRect(pos.x - width / 2, pos.y - 8, width, 16);
  ctx.fillStyle = "black";
  ctx.fillText(text, pos.x, pos.y);
}

// kolorowa etykieta, która leci razem z grotem
function drawFlyingLabel(msg, pos) {
  const text = msg.type + " ts=" + msg.ts;
  ctx.font = "bold 13px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(text).width + 18;
  ctx.beginPath();
  ctx.roundRect(pos.x - width / 2, pos.y - 12, width, 24, 12);
  ctx.fillStyle = MSG_COLORS[msg.type];
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "white";
  ctx.stroke();
  ctx.fillStyle = msg.type === "RELEASE" ? "black" : "white";   // biały na pomarańczowym ginie
  ctx.fillText(text, pos.x, pos.y);
}

// dymek przy odbiorcy: co przyszło i co z tym zrobił
function drawBubble(n) {
  const radius = circleRadius(n);
  const color = MSG_COLORS[bubble.type];

  // kolorowy pierścień wokół odbiorcy
  const p = position(bubble.pid, n, R);
  ctx.beginPath();
  ctx.arc(p.x, p.y, radius + 6, 0, 2 * Math.PI);
  ctx.lineWidth = 3;
  ctx.strokeStyle = color;
  ctx.stroke();

  // rozmiar zależy od najdłuższej linijki
  let textWidth = 0;
  bubble.lines.forEach((line, i) => {
    ctx.font = (i === 0 ? "bold " : "") + "13px sans-serif";
    textWidth = Math.max(textWidth, ctx.measureText(line).width);
  });
  const width = textWidth + 24;
  const height = bubble.lines.length * 18 + 14;

  // dymek stoi po wewnętrznej stronie okręgu, tuż obok kółka
  const cos = Math.abs(p.x - CENTER) / R;
  const sin = Math.abs(p.y - CENTER) / R;
  const distance = radius + 14 + cos * width / 2 + sin * height / 2;
  const middle = position(bubble.pid, n, R - distance);
  const left = middle.x - width / 2;
  const top = middle.y - height / 2;

  ctx.beginPath();
  ctx.roundRect(left, top, width, height, 8);
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  ctx.stroke();

  ctx.fillStyle = "black";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  bubble.lines.forEach((line, i) => {
    ctx.font = (i === 0 ? "bold " : "") + "13px sans-serif";
    ctx.fillText(line, left + 12, top + 16 + i * 18);
  });
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const n = state.procs.length;

  const messages = [...state.in_flight];
  if (flying && !messages.includes(flying)) {
    messages.unshift(flying);     // wysłany i doręczony w tym samym kroku
  }

  const toLabel = [];     // opisy rysujemy po strzałkach, żeby linie ich nie przekreślały
  const count = {};       // ile strzałek narysowano już dla danej pary, np. "0-2"
  let flyingShift = 0;

  // od końca, żeby następny komunikat był narysowany na wierzchu
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const pair = msg.from + "-" + msg.to;
    count[pair] = (count[pair] || 0) + 1;
    const shift = count[pair] * 8 - 2;
    if (msg === flying) {
      flyingShift = shift;        // lecący rysujemy na samym końcu
      continue;
    }
    const isNew = i >= messages.length - newCount;
    const progress = isNew ? newProgress : 1;
    const isNext = i === 0;       // ten dotrze w następnym kroku
    const arrow = drawArrow(msg, n, shift, isNext, progress);
    if (progress === 1 && (isNext || messages.length <= MAX_LABELS)) {
      toLabel.push({msg: msg, pos: arrow.label, bold: isNext});
    }
  }

  for (const item of toLabel) {
    drawLabel(item.msg, item.pos, item.bold);
  }
  for (const p of state.procs) {
    drawProcess(p, n);
  }
  if (bubble) {
    drawBubble(n);
  }
  if (flying) {
    const arrow = drawArrow(flying, n, flyingShift, true, flyProgress);
    drawFlyingLabel(flying, arrow.tip);
  }
}


// ---------- animacja ----------

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Przez ms milisekund wywołuje onFrame(t), gdzie t rośnie płynnie od 0 do 1.
// Gdy czeka następne zadanie (ktoś kliknął), od razu przeskakuje na koniec.
function animate(ms, onFrame) {
  return new Promise(resolve => {
    const begin = performance.now();
    function frame() {
      const t = pending > 0 ? 1 : Math.min(1, (performance.now() - begin) / ms);
      onFrame(t * t * (3 - 2 * t));     // łagodny start i hamowanie
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    }
    frame();
  });
}

// pokazuje nowy stan, a ostatnie count komunikatów "wyrasta" z nadawcy
async function showWithNew(newState, count, ms) {
  newCount = count;
  newProgress = count > 0 ? 0 : 1;
  showState(newState);
  if (count > 0) {
    await animate(ms, t => { newProgress = t; draw(); });
  }
  newCount = 0;
}

// cały krok: komunikat leci do odbiorcy, pojawia się dymek i nowe komunikaty
async function showStep(newState, ms) {
  const old = state;
  const wasInFlight = old.in_flight.length > 0;
  // Gdy nic nie leciało, komunikat mógł zostać wysłany i doręczony w jednym kroku
  // (np. RELEASE przy wyjściu z CS). Wtedy Python podaje go w polu "delivered".
  const msg = wasInFlight ? old.in_flight[0] : newState.delivered;
  const fast = ms < 120;          // za szybko, żeby coś zobaczyć

  if (msg && !fast) {
    flying = msg;
    await animate(ms * 0.6, t => { flyProgress = t; draw(); });
    flying = null;
  }
  bubble = msg && !fast ? describe(msg, old, newState) : null;

  const left = old.in_flight.length - (wasInFlight ? 1 : 0);   // zostało ze starych
  await showWithNew(newState, newState.in_flight.length - left, fast ? 1 : ms * 0.2);
}

// treść dymka: co odbiorca zrobił z komunikatem
function describe(msg, old, newState) {
  const before = old.procs[msg.to];
  const after = newState.procs[msg.to];
  const lines = ["P" + msg.to + " odbiera " + msg.type + " od P" + msg.from + ", ts=" + msg.ts];

  if (before.state === "DEAD") {
    lines.push("Komunikat przepada, bo P" + msg.to + " nie działa");
    return {pid: msg.to, type: msg.type, lines: lines};
  }

  // zegar po odbiorze; przy REQUEST wysłanie REPLY dodało jeszcze 1
  const clock = after.clock - (msg.type === "REQUEST" ? 1 : 0);
  // proces mógł w tym samym kroku sam coś wysłać (REQUEST albo RELEASE), to też +1
  const sentFirst = (before.state === "IN_CS" && after.state === "IDLE") ||
                    (before.state === "IDLE" && after.state !== "IDLE");
  const clockBefore = before.clock + (sentFirst ? 1 : 0);
  lines.push("zegar: max(" + clockBefore + ", " + msg.ts + ") + 1 = " + clock);

  if (msg.type === "REQUEST") {
    lines.push("żądanie do kolejki, odsyła REPLY ts=" + after.clock);
  } else if (msg.type === "REPLY") {
    lines.push("ma już " + after.replies.length + " z " + (newState.procs.length - 1) + " REPLY");
  } else {
    lines.push("usuwa żądanie P" + msg.from + " z kolejki");
  }
  if (before.state !== "IN_CS" && after.state === "IN_CS") {
    lines.push("WCHODZI DO CS");
  }
  return {pid: msg.to, type: msg.type, lines: lines};
}


// ---------- panele z tekstem ----------

// dlaczego proces jeszcze nie wszedł do CS
function waitingReason(p) {
  const missing = state.procs
    .map(q => q.pid)
    .filter(pid => pid !== p.pid && !p.replies.includes(pid));
  if (missing.length > 0) {
    return "Czeka na REPLY od: " + names(missing);
  }
  return "Ma komplet REPLY, ale pierwsze w kolejce jest żądanie P" + p.queue[0][1];
}

function showDetails() {
  const p = selected === null ? null : state.procs[selected];
  setText("selText", p ? "P" + p.pid : "brak");
  el("requestBtn").disabled = !p || p.state !== "IDLE";
  el("killBtn").disabled = !p || p.state === "DEAD";
  if (!p) {
    setText("details", "");
    return;
  }

  // para (ts, pid) przychodzi z Pythona jako lista [ts, pid]
  const queue = p.queue.map(r => "(" + r[0] + ", P" + r[1] + ")").join(" ");
  const lines = [
    "stan: " + p.state + ", zegar: " + p.clock,
    "kolejka: " + (queue || "pusta")
  ];
  if (p.state === "WANTED" || p.state === "IN_CS") {
    lines.push("REPLY: " + p.replies.length + " z " + (state.procs.length - 1));
  }
  if (p.state === "WANTED") {
    lines.push(waitingReason(p));
  }
  setText("details", lines.join("\n"));
}

function showStatus() {
  const inCs = pidsIn("IN_CS");
  const wanted = pidsIn("WANTED");
  let text = "";
  if (inCs.length > 1) {
    text = "Błąd wykluczania: " + names(inCs) + " są w CS jednocześnie!";
  } else if (wanted.length > 0 && inCs.length === 0 && state.in_flight.length === 0) {
    text = "Zablokowanie: czekają " + names(wanted) + ", a nic nie jest w drodze.";
  }
  setText("status", text);
}

// pokazuje cały stan; wywoływane po każdej odpowiedzi z Pythona
function showState(newState) {
  state = newState;
  if (selected !== null && selected >= state.procs.length) {
    selected = null;
  }

  setText("statStep", state.step);
  setText("statCs", names(pidsIn("IN_CS")) || "–");
  setText("statSent", state.sent);
  setText("statEntries", state.entries);

  setText("flight", state.in_flight
    .map(m => "P" + m.from + " → P" + m.to + "  " + m.type + "  ts=" + m.ts)
    .join("\n"));
  setText("log", state.log.slice(-300).reverse().join("\n"));

  showStatus();
  showDetails();
  draw();
}


// ---------- wywoływanie API ----------

// Zadania wykonują się po kolei, żeby dwie animacje się nie pomieszały.
let lastTask = Promise.resolve();
let pending = 0;          // ile zadań czeka na swoją kolej

// Wykonuje funkcję z api.js, a otrzymany stan przekazuje do funkcji show.
// Przykład: await run(() => apiStart(5), showState);
// Zwraca true, gdy się udało.
function run(action, show) {
  pending++;
  lastTask = lastTask.then(async () => {
    pending--;
    try {
      const newState = await action();
      if (!newState) {
        throw new Error("funkcja w api.js nic nie zwróciła");
      }
      await show(newState);
      return true;
    } catch (error) {
      stopPlaying();
      setText("status", "Brak danych z serwera: " + error.message);
      return false;
    }
  });
  return lastTask;
}

function startNew(n) {
  stopPlaying();
  el("n").value = n;
  return run(() => apiStart(n), newState => {
    selected = null;
    bubble = null;
    showState(newState);
  });
}

// ms = ile czasu ma zająć pokazanie tego kroku
function step(ms) {
  return run(apiStep, newState => showStep(newState, ms));
}

// żądanie albo awaria procesu: nowe komunikaty (jeśli są) wylatują z nadawcy
function showAction(newState) {
  bubble = null;
  return showWithNew(newState, newState.in_flight.length - state.in_flight.length, 500);
}

// liczba z pola "Procesy", pilnuje zakresu 2–50
function chosenN() {
  const n = Math.round(Number(el("n").value)) || 5;
  return Math.min(50, Math.max(2, n));
}


// ---------- odtwarzanie ----------

let playing = false;
let playId = 0;           // zmienia się przy każdym starcie i stopie

// wykonuje count kroków; getMs() podaje, ile ma trwać jeden
async function play(count, getMs) {
  playId++;
  const myId = playId;    // gdy playId się zmieni, ta pętla ma się skończyć
  for (let i = 0; i < count && playId === myId; i++) {
    const begin = performance.now();
    const ms = getMs();
    if (!await step(ms)) break;
    await sleep(Math.max(0, ms - (performance.now() - begin)));
  }
}

function startPlaying() {
  playing = true;
  setText("playBtn", "Pauza");
  play(Infinity, () => 1000 / el("speed").value);
}

function stopPlaying() {
  playing = false;
  playId++;
  setText("playBtn", "Odtwarzaj");
}

function showSpeed() {
  setText("speedText", el("speed").value + " na sek.");
}


// ---------- przyciski ----------

el("startBtn").onclick = () => startNew(chosenN());
el("randomBtn").onclick = () => startNew(randomInt(5, 50));

el("stepBtn").onclick = () => {
  stopPlaying();
  step(1100);
};

el("step10Btn").onclick = () => {
  stopPlaying();
  play(10, () => 300);
};

el("playBtn").onclick = () => {
  if (playing) stopPlaying();
  else startPlaying();
};

el("speed").oninput = showSpeed;

el("requestBtn").onclick = () => {
  const pid = selected;
  // sprawdzam stan dopiero, gdy przyjdzie kolej: proces mógł już sam zgłosić żądanie
  run(() => state.procs[pid].state === "IDLE" ? apiRequest(pid) : state, showAction);
};

el("killBtn").onclick = () => {
  const pid = selected;
  run(() => apiKill(pid), showAction);
};

// klik w kółko wybiera proces, klik obok odznacza
canvas.onclick = event => {
  const scale = canvas.width / canvas.clientWidth;   // rysunek bywa pomniejszony
  const x = event.offsetX * scale;
  const y = event.offsetY * scale;
  const n = state.procs.length;
  selected = null;
  for (const p of state.procs) {
    const pos = position(p.pid, n, R);
    if (Math.hypot(x - pos.x, y - pos.y) <= circleRadius(n) + 3) {
      selected = p.pid;
    }
  }
  showDetails();
  draw();
};


// ---------- start strony ----------

// Przykładowy stan: dokładnie w takiej postaci Python ma zwracać dane.
// Pokazujemy go tylko wtedy, gdy serwer nie odpowiada.
const DEMO = {
  step: 8,
  sent: 10,
  entries: 1,
  procs: [
    {pid: 0, clock: 6, state: "IDLE", queue: [[1, 2]], replies: [1, 2]},
    {pid: 1, clock: 5, state: "IDLE", queue: [[1, 0], [1, 2]], replies: []},
    {pid: 2, clock: 6, state: "WANTED", queue: [[1, 0], [1, 2]], replies: [0, 1]}
  ],
  in_flight: [
    {from: 0, to: 1, type: "RELEASE", ts: 6},
    {from: 0, to: 2, type: "RELEASE", ts: 6}
  ],
  log: ["P0 wchodzi do CS", "P0 wychodzi z CS"]
};

async function init() {
  showSpeed();
  if (!await startNew(randomInt(5, 50))) {
    const message = el("status").textContent;
    el("n").value = DEMO.procs.length;
    showState(DEMO);
    setText("status", message + ". Pokazuję dane przykładowe.");
  }
}

init();
