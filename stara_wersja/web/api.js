// POŁĄCZENIE Z SERWEREM
// Kliknięcie przycisku wysyła zapytanie do Pythona (server.py),
// a otrzymany stan symulacji przekazuje do wyświetlenia (animation.js).

let queue = Promise.resolve();   // zapytania czekają tu na swoją kolej
let playing = null;              // nie-null, gdy trwa odtwarzanie

// Wysyła zapytanie, a odpowiedź (JSON z to_json()) przekazuje do funkcji show.
function send(path, show = showState) {
  queue = queue.then(async () => {
    try {
      const response = await fetch(path);
      await show(await response.json());
    } catch (error) {
      stop();
      setText("status", "Błąd połączenia z serwerem: " + error.message);
    }
  });
  return queue;
}

function start(n) {
  stop();
  selected = null;
  wishes.clear();
  el("n").value = n;
  send("/api/start?n=" + n);
}

// Jeśli ktoś chce wejść do CS, najpierw wysyła REQUEST. Inaczej: zwykły krok,
// czyli odbiór jednego komunikatu. ms = ile trwa pokazanie jednego zdarzenia.
async function step(ms) {
  const show = state => showEvents(state, ms);
  if (wishes.size === 0) return send("/api/step", show);

  const pids = [...wishes];
  wishes.clear();
  for (const pid of pids) await send("/api/request?pid=" + pid, show);
}

// robi krok za krokiem, aż ktoś zatrzyma
async function play() {
  const me = playing = {};       // znacznik tej pętli
  setText("playBtn", "Pauza");
  while (playing === me) {
    const ms = 1000 / el("speed").value;
    await Promise.all([step(ms / 2), sleep(ms)]);   // zwykle 2 zdarzenia na krok
  }
}

function stop() {
  playing = null;
  setText("playBtn", "Odtwarzaj");
}

// ---------- przyciski ----------

el("startBtn").onclick = () => start(Math.min(50, Math.max(2, parseInt(el("n").value) || 5)));
el("randomBtn").onclick = () => start(5 + Math.floor(Math.random() * 46));   // 5–50
el("playBtn").onclick = () => playing ? stop() : play();

el("stepBtn").onclick = async () => {
  stop();
  el("stepBtn").disabled = true;       // do końca animacji tego kroku
  await step(1300);
  el("stepBtn").disabled = false;
};

el("step10Btn").onclick = async () => {
  stop();
  for (let i = 0; i < 10; i++) await step(250);
};

// tylko zapamiętujemy; REQUEST wyjdzie przy najbliższym kroku
el("requestBtn").onclick = () => {
  wishes.add(selected);
  showDetails();
};

el("killBtn").onclick = () => {
  wishes.delete(selected);
  send("/api/kill?pid=" + selected);
};

el("randomBtn").click();   // po otwarciu strony: losowa liczba procesów
