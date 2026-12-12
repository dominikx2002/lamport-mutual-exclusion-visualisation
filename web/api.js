// MOST MIĘDZY STRONĄ A PYTHONEM
// Tylko ten plik rozmawia z serwerem. Każda funkcja wysyła zapytanie
// i zwraca pełny stan symulacji (to, co w Pythonie zwróci to_json()).

// Wysyła zapytanie pod podany adres i zwraca odpowiedź zamienioną z JSON na obiekt.
async function callApi(path) {
  const response = await fetch(path);
  return await response.json();
}

// Nowa symulacja z n procesami (gotowy przykład, pozostałe zrób podobnie)
async function apiStart(n) {
  return await callApi("/api/start?n=" + n);
}

// Jeden krok symulacji. auto i fifo to 1 albo 0 (przełączniki z panelu "Opcje")
async function apiStep(auto, fifo) {
  return await callApi("/api/step?auto=" + auto + "&fifo=" + fifo);
}

// Proces pid chce wejść do sekcji krytycznej
async function apiRequest(pid) {
  return await callApi("/api/request?pid=" + pid);
}

// Awaria procesu pid
async function apiKill(pid) {
  return await callApi("/api/kill?pid=" + pid);
}
