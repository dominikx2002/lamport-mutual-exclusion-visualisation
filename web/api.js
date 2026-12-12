// POŁĄCZENIE Z SERWEREM I PRZYCISKI
// Każdy przycisk wysyła zapytanie do Pythona (server.py), a otrzymany stan
// symulacji przekazuje do wyświetlenia (showState w animation.js).

let queue = Promise.resolve();   // zapytania idą po kolei, jedno po drugim
let playing = false;

function call(path) {
  queue = queue.then(async () => {
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error("HTTP " + response.status);
      showState(await response.json());
    } catch (error) {
      stop();
      setText("status", "Błąd połączenia z serwerem (" + error.message + "). Czy działa python server.py?");
    }
  });
  return queue;
}

// jeden krok symulacji
function step() {
  return call("/api/step");
}

function start(n) {
  stop();
  n = clamp(parseInt(n) || 5, 2, 50);
  el("n").value = n;
  pinned.clear();
  call("/api/start?n=" + n);
}

async function play() {
  playing = true;
  setText("playBtn", "Pauza");
  while (playing) {
    const ms = 1000 / el("speed").value;
    await Promise.all([step(), sleep(ms)]);
    if (nothingWillHappen()) stop();   // np. zablokowanie po awarii – nie ma po co dalej klikać
  }
}

// nic nie leci i nikt nie jest w CS – kolejne kroki nic nie zmienią
function nothingWillHappen() {
  if (!state || state.in_flight.length) return false;
  return !state.procs.some(p => p.state === "IN_CS");
}

function stop() {
  playing = false;
  setText("playBtn", "Odtwarzaj");
}

// ---------- przyciski ----------

el("startBtn").onclick = () => start(el("n").value);
el("randomBtn").onclick = () => start(5 + Math.floor(Math.random() * 46));   // 5–50
el("playBtn").onclick = () => playing ? stop() : play();
el("stepBtn").onclick = () => { stop(); step(); };
// przyciski w okienkach procesów
el("cards").onclick = event => {
  const b = event.target.closest("button");
  if (!b) return;
  const pid = Number(b.dataset.pid);
  if (b.dataset.act === "request") call("/api/request?pid=" + pid);
  if (b.dataset.act === "kill") call("/api/kill?pid=" + pid);
  if (b.dataset.act === "unpin") { pinned.delete(pid); showCards(); draw(); }
};

// spacja = krok (gdy nie piszemy w polu tekstowym)
document.addEventListener("keydown", event => {
  if (event.code === "Space" && event.target.tagName !== "INPUT") {
    event.preventDefault();
    el("stepBtn").click();
  }
});

// po otwarciu strony: losowa liczba procesów z przedziału 5–50 (wymaganie prowadzącego)
el("randomBtn").click();
