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
let timer = null;         // działa, gdy włączone jest odtwarzanie
let waiting = false;      // true = czekamy na odpowiedź na krok z odtwarzania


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

  if (el("clocksChk").checked) {
    // zegar na zewnątrz okręgu, żeby nie zasłaniał sąsiadów ani strzałek
    const text = "C=" + p.clock;
    ctx.font = (radius < 18 ? 11 : 12) + "px sans-serif";
    const out = position(p.pid, n, R + radius + 12);
    // po bokach odsuwam jeszcze o pół szerokości napisu (na górze i dole o 0)
    const side = (out.x - CENTER) / (R + radius + 12);
    ctx.fillText(text, out.x + side * ctx.measureText(text).width / 2, out.y);
  }
}

// Rysuje strzałkę i zwraca punkt, w którym ma stanąć jej opis.
// shift = odsunięcie w bok, żeby strzałki między tą samą parą się nie nakładały
function drawArrow(msg, n, shift, isNext) {
  const a = position(msg.from, n, R);
  const b = position(msg.to, n, R);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const dx = (b.x - a.x) / length;      // kierunek strzałki (wektor długości 1)
  const dy = (b.y - a.y) / length;
  const gap = circleRadius(n) + 4;      // zaczynamy i kończymy przy brzegu kółka

  const x1 = a.x + dx * gap - dy * shift;
  const y1 = a.y + dy * gap + dx * shift;
  const x2 = b.x - dx * gap - dy * shift;
  const y2 = b.y - dy * gap + dx * shift;
  const head = isNext ? 16 : 10;        // długość grotu

  ctx.strokeStyle = MSG_COLORS[msg.type];
  ctx.fillStyle = MSG_COLORS[msg.type];
  ctx.lineWidth = isNext ? 5 : 1.5;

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

  // opis bliżej nadawcy niż odbiorcy
  return {x: x1 + (x2 - x1) * 0.35, y: y1 + (y2 - y1) * 0.35};
}

// opis strzałki: typ i zawartość komunikatu na białym tle
function drawLabel(msg, pos, isNext) {
  const text = msg.type + " ts=" + msg.ts;
  ctx.font = (isNext ? "bold " : "") + "12px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(text).width + 8;
  ctx.fillStyle = "white";
  ctx.fillRect(pos.x - width / 2, pos.y - 8, width, 16);
  ctx.fillStyle = "black";
  ctx.fillText(text, pos.x, pos.y);
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const n = state.procs.length;

  let messages = state.in_flight;
  if (el("onlySelChk").checked && selected !== null) {
    messages = messages.filter(m => m.from === selected || m.to === selected);
  }

  // bez FIFO kolejność jest losowa, więc nie wiadomo, co dotrze następne
  const next = el("fifoChk").checked ? state.in_flight[0] : null;
  const labels = el("labelsChk").checked;
  const toLabel = [];     // opisy rysujemy po strzałkach, żeby linie ich nie przekreślały
  const count = {};       // ile strzałek narysowano już dla danej pary, np. "0-2"

  // od końca, żeby następny komunikat był narysowany na wierzchu
  for (const msg of [...messages].reverse()) {
    const pair = msg.from + "-" + msg.to;
    count[pair] = (count[pair] || 0) + 1;
    const isNext = msg === next;
    const pos = drawArrow(msg, n, count[pair] * 8 - 2, isNext);
    if (labels && (isNext || messages.length <= MAX_LABELS)) {
      toLabel.push({msg: msg, pos: pos, isNext: isNext});
    }
  }

  for (const item of toLabel) {
    drawLabel(item.msg, item.pos, item.isNext);
  }
  for (const p of state.procs) {
    drawProcess(p, n);
  }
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

  el("scenKillCsBtn").disabled = pidsIn("IN_CS").length === 0;
  el("scenKillIdleBtn").disabled = pidsIn("IDLE").length === 0;

  showStatus();
  showDetails();
  draw();
}


// ---------- wywoływanie API ----------

// Wykonuje funkcję z api.js i pokazuje stan, który zwróciła.
// Przykład: await run(() => apiRequest(2));
// Zwraca true, gdy się udało.
async function run(action) {
  try {
    const newState = await action();
    if (!newState) {
      throw new Error("funkcja w api.js nic nie zwróciła");
    }
    showState(newState);
    return true;
  } catch (error) {
    stopPlaying();
    setText("status", "Brak danych z serwera: " + error.message);
    return false;
  }
}

function startNew(n) {
  stopPlaying();
  selected = null;
  el("n").value = n;
  return run(() => apiStart(n));
}

function step() {
  const auto = el("autoChk").checked ? 1 : 0;
  const fifo = el("fifoChk").checked ? 1 : 0;
  return run(() => apiStep(auto, fifo));
}

// liczba z pola "Procesy", pilnuje zakresu 2–50
function chosenN() {
  const n = Math.round(Number(el("n").value)) || 5;
  return Math.min(50, Math.max(2, n));
}


// ---------- odtwarzanie ----------

function startPlaying() {
  timer = setInterval(async () => {
    if (waiting) return;          // poprzedni krok jeszcze trwa
    waiting = true;
    await step();
    waiting = false;
  }, 1000 / el("speed").value);
  setText("playBtn", "Pauza");
}

function stopPlaying() {
  clearInterval(timer);
  timer = null;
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
  step();
};

el("step10Btn").onclick = async () => {
  stopPlaying();
  for (let i = 0; i < 10; i++) {
    if (!await step()) break;
  }
};

el("playBtn").onclick = () => {
  if (timer) stopPlaying();
  else startPlaying();
};

el("speed").oninput = () => {
  showSpeed();
  if (timer) {                    // zmiana tempa w trakcie odtwarzania
    stopPlaying();
    startPlaying();
  }
};

el("requestBtn").onclick = () => run(() => apiRequest(selected));
el("killBtn").onclick = () => run(() => apiKill(selected));

// scenariusze: składają się z tych samych wywołań API co zwykłe przyciski
async function requestAll(pids) {
  for (const pid of pids) {
    if (!await run(() => apiRequest(pid))) break;
  }
}

el("scenTieBtn").onclick = async () => {
  if (await startNew(Math.max(3, chosenN()))) {
    await requestAll([0, 2]);
  }
};

el("scenAllBtn").onclick = () => requestAll(pidsIn("IDLE"));

el("scenRandomBtn").onclick = () => {
  const idle = pidsIn("IDLE").sort(() => Math.random() - 0.5);   // tasowanie
  requestAll(idle.slice(0, randomInt(1, 3)));
};

el("scenKillCsBtn").onclick = () => run(() => apiKill(pidsIn("IN_CS")[0]));

el("scenKillIdleBtn").onclick = () => {
  const idle = pidsIn("IDLE");
  run(() => apiKill(idle[randomInt(0, idle.length - 1)]));
};

// opcje rysunku: wystarczy narysować od nowa
for (const id of ["clocksChk", "labelsChk", "onlySelChk", "fifoChk"]) {
  el(id).onchange = draw;
}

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
