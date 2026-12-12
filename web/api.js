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
  el("n").value = n;
  send("/api/start?n=" + n);
}

// ms = ile czasu ma trwać pokazanie kroku
function step(ms) {
  return send("/api/step", state => showStep(state, ms));
}

// robi krok za krokiem, aż ktoś zatrzyma
async function play() {
  const me = playing = {};       // znacznik tej pętli
  setText("playBtn", "Pauza");
  while (playing === me) {
    const ms = 1000 / el("speed").value;
    await Promise.all([step(ms), sleep(ms)]);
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

el("stepBtn").onclick = () => {
  stop();
  step(1000);
};

el("step10Btn").onclick = () => {
  stop();
  for (let i = 0; i < 10; i++) step(500);
};

el("requestBtn").onclick = () => {
  el("requestBtn").disabled = true;    // żeby podwójny klik nie wysłał dwóch żądań
  send("/api/request?pid=" + selected);
};

el("killBtn").onclick = () => send("/api/kill?pid=" + selected);

el("randomBtn").click();   // po otwarciu strony: losowa liczba procesów
