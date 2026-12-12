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

let state = null;         // ostatni stan otrzymany z Pythona
let selected = null;      // pid wybranego procesu albo null

// Komunikaty animowane na rysunku. Każdy najpierw leci, a po dolocie pokazuje dymek:
// {msg, lines, start, arrive, end}, gdzie start/arrive/end to czasy w milisekundach
let effects = [];
let frameRunning = false; // czy trwa rysowanie klatka po klatce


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

// ogranicza liczbę do przedziału 0–1
function clamp01(x) {
  return Math.min(1, Math.max(0, x));
}

// Strzałka zaczepiona u nadawcy, która rozciąga się do odbiorcy.
// t = 0: dopiero wychodzi, t = 1: sięga odbiorcy. alpha = widoczność od 0 do 1.
function drawArrow(msg, n, t, alpha) {
  const a = position(msg.from, n, R);
  const b = position(msg.to, n, R);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const dx = (b.x - a.x) / length;      // kierunek strzałki (wektor długości 1)
  const dy = (b.y - a.y) / length;
  const radius = circleRadius(n);
  const now = (length - 2 * radius) * t;    // długość od brzegu kółka do brzegu kółka
  const head = Math.min(18, now);           // długość grotu

  const x1 = a.x + dx * radius;
  const y1 = a.y + dy * radius;
  const x2 = x1 + dx * now;
  const y2 = y1 + dy * now;

  ctx.globalAlpha = alpha;
  ctx.strokeStyle = MSG_COLORS[msg.type];
  ctx.fillStyle = MSG_COLORS[msg.type];
  ctx.lineWidth = 4;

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
  ctx.globalAlpha = 1;
}

// pierścień rozchodzący się od odbiorcy zaraz po dolocie, t od 0 do 1
function drawRing(msg, n, t) {
  const p = position(msg.to, n, R);
  ctx.globalAlpha = 1 - t;
  ctx.beginPath();
  ctx.arc(p.x, p.y, circleRadius(n) + 3 + 16 * t, 0, 2 * Math.PI);
  ctx.lineWidth = 4;
  ctx.strokeStyle = MSG_COLORS[msg.type];
  ctx.stroke();
  ctx.globalAlpha = 1;
}

// dymek obok środka strzałki; alpha = widoczność od 0 do 1
function drawBubble(msg, lines, n, alpha) {
  function setFont(i) {
    ctx.font = (i === 0 ? "bold " : "") + "14px sans-serif";
  }

  // rozmiar zależy od najdłuższej linijki
  let textWidth = 0;
  lines.forEach((line, i) => {
    setFont(i);
    textWidth = Math.max(textWidth, ctx.measureText(line).width);
  });
  const width = textWidth + 28;
  const height = lines.length * 20 + 14;

  // środek strzałki i kierunek prostopadły do niej
  const a = position(msg.from, n, R);
  const b = position(msg.to, n, R);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const midX = (a.x + b.x) / 2;
  const midY = (a.y + b.y) / 2;
  let sideX = -(b.y - a.y) / length;
  let sideY = (b.x - a.x) / length;
  // z dwóch stron wybieram tę bliżej środka rysunku, bo tam jest miejsce
  if (sideX * (CENTER - midX) + sideY * (CENTER - midY) < 0) {
    sideX = -sideX;
    sideY = -sideY;
  }
  // odsuwam tyle, żeby dymek nie dotykał linii
  let distance = 14 + Math.abs(sideX) * width / 2 + Math.abs(sideY) * height / 2;
  let x = midX + sideX * distance;
  let y = midY + sideY * distance;
  // i dalej do środka, dopóki róg dymka wchodzi na kółka procesów
  const free = R - circleRadius(n) - 8;
  while (distance < R &&
         Math.hypot(Math.abs(x - CENTER) + width / 2, Math.abs(y - CENTER) + height / 2) > free) {
    distance += 4;
    x = midX + sideX * distance;
    y = midY + sideY * distance;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);      // od teraz (0, 0) to środek dymka
  ctx.scale(0.85 + 0.15 * alpha, 0.85 + 0.15 * alpha);

  ctx.beginPath();
  ctx.roundRect(-width / 2, -height / 2, width, height, 10);
  ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = "white";
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = MSG_COLORS[msg.type];
  ctx.stroke();

  ctx.fillStyle = "black";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  lines.forEach((line, i) => {
    setFont(i);
    ctx.fillText(line, -width / 2 + 14, -height / 2 + 17 + i * 20);
  });
  ctx.restore();
}

function draw() {
  const now = performance.now();
  const n = state.procs.length;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // strzałki pod kółkami, dymki na samym wierzchu
  for (const e of effects) {
    const t = clamp01((now - e.start) / (e.arrive - e.start));
    const smooth = t * t * (3 - 2 * t);                     // łagodny start i hamowanie
    drawArrow(e.msg, n, smooth, clamp01((e.end - now) / 350));
  }
  for (const p of state.procs) {
    drawProcess(p, n);
  }
  for (const e of effects) {
    if (now < e.arrive) continue;                           // jeszcze leci
    const age = now - e.arrive;
    drawRing(e.msg, n, clamp01(age / 600));
    const fadeIn = clamp01(age / 180);
    const fadeOut = clamp01((e.end - now) / 350);
    if (e.lines.length > 0) {
      drawBubble(e.msg, e.lines, n, Math.min(fadeIn, fadeOut));
    }
  }
}


// ---------- animacja ----------

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// jedna klatka animacji; zamawia następną, dopóki jest co animować
function frame() {
  const now = performance.now();

  // gdy dolatuje nowy komunikat, starsze dymki zaczynają znikać
  let newest = null;
  for (const e of effects) {
    if (now >= e.arrive) newest = e;
  }
  for (const e of effects) {
    if (e !== newest && now >= e.arrive) {
      e.end = Math.min(e.end, newest.arrive + 350);
    }
  }

  effects = effects.filter(e => now < e.end);
  draw();
  frameRunning = effects.length > 0;
  if (frameRunning) requestAnimationFrame(frame);
}

// wypuszcza komunikat: leci przez flyMs, a potem dymek widać przez bubbleMs
function launch(msg, lines, flyMs, bubbleMs) {
  const start = performance.now();
  effects.push({
    msg: msg,
    lines: lines,
    start: start,
    arrive: start + flyMs,
    end: start + flyMs + bubbleMs
  });
  if (!frameRunning) {
    frameRunning = true;
    requestAnimationFrame(frame);
  }
}

// czeka ms milisekund albo krócej, gdy ktoś kliknął i czeka następne zadanie
async function waitForFlight(ms) {
  const end = performance.now() + ms;
  while (performance.now() < end && pending === 0) {
    await sleep(10);
  }
}

// cały krok: komunikat leci do odbiorcy, a po dolocie widać nowy stan i dymek
async function showStep(newState, ms) {
  // Gdy nic nie było w drodze, komunikat mógł zostać wysłany i doręczony w jednym
  // kroku (np. RELEASE przy wyjściu z CS). Wtedy Python podaje go w polu "delivered".
  const msg = state.in_flight.length > 0 ? state.in_flight[0] : newState.delivered;

  if (msg) {
    const lines = describe(msg, state, newState);
    if (ms >= 450) {
      const flyMs = Math.min(750, ms * 0.6);
      launch(msg, lines, flyMs, 2500);
      await waitForFlight(flyMs);
    } else {
      // szybkie tempo: nie czekamy na dolot, dymek jest krótki albo nie ma go wcale
      const short = ms >= 200 ? [msg.type + " ts=" + msg.ts] : [];
      launch(msg, short, 350, 600);
    }
  }
  showState(newState);
}

// treść dymka: co odbiorca zrobił z komunikatem
function describe(msg, old, newState) {
  const before = old.procs[msg.to];
  const after = newState.procs[msg.to];
  const lines = [msg.type + " od P" + msg.from + ", ts=" + msg.ts];

  if (before.state === "DEAD") {
    lines.push("przepada, bo P" + msg.to + " nie działa");
    return lines;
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
  return lines;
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

// te same linijki co w terminalu, najnowsze na dole
function showLog() {
  const log = el("log");
  // przewijam na dół tylko wtedy, gdy ktoś nie czyta właśnie starszych linijek
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 30;
  log.textContent = state.log.join("\n");
  if (atBottom) {
    log.scrollTop = log.scrollHeight;
  }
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

  showLog();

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
    effects = [];
    showState(newState);
  });
}

// ms = ile czasu ma zająć pokazanie tego kroku
function step(ms) {
  return run(apiStep, newState => showStep(newState, ms));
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
  play(10, () => 400);
};

el("playBtn").onclick = () => {
  if (playing) stopPlaying();
  else startPlaying();
};

el("speed").oninput = showSpeed;

el("requestBtn").onclick = () => {
  const pid = selected;
  // sprawdzam stan dopiero, gdy przyjdzie kolej: proces mógł już sam zgłosić żądanie
  run(() => state.procs[pid].state === "IDLE" ? apiRequest(pid) : state, showState);
};

el("killBtn").onclick = () => {
  const pid = selected;
  run(() => apiKill(pid), showState);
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
