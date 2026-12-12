# Algorytm wzajemnego wykluczania Lamporta – dokumentacja projektu

**Przedmiot:** Systemy Rozproszone, WAT, Wydział Cybernetyki
**Temat:** symulacja i wizualizacja algorytmu wzajemnego wykluczania Lamporta
**Technologie:** Python 3 (biblioteka standardowa) + HTML / CSS / JavaScript

Ten dokument opisuje cały projekt: teorię algorytmu, budowę programu plik po pliku,
sposób użycia oraz punkty załamania algorytmu. Jest napisany tak, żeby osoba, która
nie pisała kodu, mogła go w całości zrozumieć i obronić.

---

## Spis treści

1. [Cel projektu i wymagania](#1-cel-projektu-i-wymagania)
2. [Szybki start](#2-szybki-start)
3. [Algorytm Lamporta – teoria](#3-algorytm-lamporta--teoria)
4. [Architektura programu](#4-architektura-programu)
5. [Backend: `lamport.py` – algorytm i symulacja](#5-backend-lamportpy--algorytm-i-symulacja)
6. [Backend: `server.py` – serwer HTTP i API](#6-backend-serverpy--serwer-http-i-api)
7. [Frontend: `web/`](#7-frontend-web)
8. [Przepływ danych – co się dzieje po kliknięciu „Krok”](#8-przepływ-danych--co-się-dzieje-po-kliknięciu-krok)
9. [Instrukcja obsługi i scenariusze do pokazania](#9-instrukcja-obsługi-i-scenariusze-do-pokazania)
10. [Punkty załamania algorytmu i możliwe usprawnienia](#10-punkty-załamania-algorytmu-i-możliwe-usprawnienia)
11. [Porównanie z innymi algorytmami](#11-porównanie-z-innymi-algorytmami)
12. [Jak powstawał projekt – ścieżka nauki](#12-jak-powstawał-projekt--ścieżka-nauki)
13. [Pytania kontrolne z odpowiedziami](#13-pytania-kontrolne-z-odpowiedziami)
14. [Słowniczek](#14-słowniczek)

---

## 1. Cel projektu i wymagania

Celem jest **zobaczenie na żywo**, jak działa rozproszony algorytm wzajemnego wykluczania:
jakie komunikaty są wysyłane, w jakiej kolejności, dlaczego proces wchodzi albo czeka
i gdzie algorytm przestaje działać.

Wymagania prowadzącego i ich realizacja:

| Wymaganie | Realizacja w projekcie |
|---|---|
| Backend realizujący symulację dla zadanych parametrów | `lamport.py` – klasy `Process` i `Simulation` |
| Backend udostępnia API | `server.py` – adresy `/api/start`, `/api/step`, `/api/request`, `/api/kill` |
| Frontend: wprowadzanie parametrów symulacji | pole „Procesy”, przyciski restartu i „Losuj 5–50” |
| Domyślnie losowanie liczby węzłów z przedziału 5–50 | po otwarciu strony liczba procesów jest losowana |
| Wizualizacja procesów i komunikatów (od kogo, do kogo, jaka treść) | okrąg z procesami, strzałka z pełnym opisem komunikatu |
| Widoczność wszystkich wymienianych komunikatów | kolorowy log zdarzeń |
| Możliwość obserwowania kolejnych faz (tempo / kroki) | przycisk „Krok”, „Odtwarzaj” i suwak tempa |
| Pokazanie punktów załamania | przycisk „Awaria” i czerwony komunikat o zablokowaniu |

---

## 2. Szybki start

Wymagany jest tylko **Python 3.8+** i przeglądarka (Chrome, Edge, Firefox).
Nie trzeba nic instalować przez `pip`.

```bash
cd lamport-mutual-exclusion-visualisation
python server.py          # Windows   (Linux / macOS: python3 server.py)
```

Następnie w przeglądarce: **http://localhost:8000**. Zatrzymanie serwera: `Ctrl+C`.

Gdy port 8000 jest zajęty: `python server.py 8001` i adres `http://localhost:8001`.

Sam algorytm (bez strony) można uruchomić w konsoli – wypisze przykładowy przebieg:

```bash
python lamport.py
```

---

## 3. Algorytm Lamporta – teoria

### 3.1. Problem

Mamy **N procesów** działających na różnych maszynach. Nie mają wspólnej pamięci
ani wspólnego zegara – komunikują się **wyłącznie komunikatami**. Chcemy, żeby
**najwyżej jeden proces naraz** przebywał w **sekcji krytycznej** (CS), czyli
korzystał ze wspólnego zasobu (np. pisał do wspólnego pliku).

Jest to problem **wzajemnego wykluczania** (ang. *mutual exclusion*, w skrócie *mutex*).
Algorytm Lamporta rozwiązuje go **bez koordynatora** – wszystkie procesy są równorzędne.

### 3.2. Zegar logiczny Lamporta

Zegary fizyczne na różnych maszynach się rozjeżdżają, więc nie można na nich polegać.
Każdy proces ma zamiast tego licznik `C` (zegar logiczny), zmieniany według dwóch reguł:

| Zdarzenie | Reguła |
|---|---|
| wysłanie komunikatu | `C = C + 1`, komunikat dostaje znacznik `ts = C` |
| odbiór komunikatu ze znacznikiem `ts` | `C = max(C, ts) + 1` |

Dzięki temu, jeśli zdarzenie A spowodowało zdarzenie B, to `C(A) < C(B)`
(zegar jest zgodny z przyczynowością).

**`clock` a `ts`:** `clock` to bieżący zegar procesu (ciągle rośnie). `ts` to
„pieczątka” na komunikacie – kopia zegara nadawcy z chwili wysłania, która już się nie zmienia.

### 3.3. Jednoznaczna kolejność żądań

Żądanie wejścia do CS to para **`(ts, pid)`**. Żądania porównuje się najpierw po `ts`,
a przy remisie po numerze procesu: `(1, P0) < (1, P2) < (2, P0)`.
Każdy proces trzyma **kolejkę żądań** posortowaną w tym porządku. Ponieważ wszyscy
sortują tak samo, **wszyscy zgadzają się, czyje żądanie jest pierwsze**.

### 3.4. Komunikaty i reguły

| Komunikat | Kto wysyła | Kiedy | Do kogo | Znaczenie |
|---|---|---|---|---|
| **REQUEST** | proces, który chce wejść | gdy zechce wejść do CS | do wszystkich (N−1) | „chcę wejść, moje żądanie to (ts, pid)” |
| **REPLY** | każdy, kto dostał REQUEST | natychmiast po odbiorze | do nadawcy REQUEST | „wiem o twoim żądaniu” (**to NIE jest zgoda**) |
| **RELEASE** | proces wychodzący z CS | przy wyjściu z CS | do wszystkich (N−1) | „wyszedłem, usuńcie moje żądanie” |

Pięć reguł algorytmu:

1. **Chcę wejść:** `C += 1`, wstawiam `(C, mój_pid)` do swojej kolejki, wysyłam REQUEST do wszystkich.
2. **Odbieram REQUEST:** wstawiam żądanie nadawcy do swojej kolejki i odsyłam REPLY
   (także wtedy, gdy sam jestem w CS).
3. **Wchodzę do CS**, gdy jednocześnie:
   - moje żądanie jest **pierwsze w mojej kolejce**,
   - mam **REPLY od wszystkich** pozostałych procesów (N−1).
4. **Wychodzę z CS:** usuwam swoje żądanie z kolejki, wysyłam RELEASE do wszystkich.
5. **Odbieram RELEASE:** usuwam żądanie nadawcy ze swojej kolejki (teraz moje może być pierwsze).

### 3.5. Założenia

- **Kanały FIFO** – komunikaty między parą procesów docierają w kolejności wysłania.
- Komunikaty **nie giną**, procesy **nie ulegają awarii**.
- Każdy proces **zna wszystkich** uczestników.

### 3.6. Dlaczego algorytm jest poprawny

Gdy proces ma REPLY od procesu X, to (dzięki FIFO) wszystkie REQUEST wysłane przez X
wcześniej już do niego dotarły. Mając REPLY od **wszystkich**, proces wie o każdym
wcześniejszym żądaniu. Jeśli jego żądanie jest pierwsze w kolejce, nikt nie ma mniejszego
`(ts, pid)`. Ponieważ porządek jest wszędzie ten sam, **tylko jeden proces naraz** może
uznać się za pierwszego.

- **Brak zakleszczenia** (bez awarii): zawsze istnieje jedno najmniejsze żądanie; jego właściciel wejdzie.
- **Sprawiedliwość:** procesy wchodzą w kolejności znaczników `(ts, pid)` – kto pierwszy się zgłosił, ten pierwszy wchodzi.

### 3.7. Koszt

Jedno wejście do CS kosztuje **3(N−1)** komunikatów:
(N−1) REQUEST + (N−1) REPLY + (N−1) RELEASE. Dla N = 5 to 12, dla N = 50 to 147.

### 3.8. Przykład – 3 procesy (wynik działania programu)

P0 i P2 chcą wejść jednocześnie, P1 nie. Wszystkie zegary startują od 0.
Poniżej fragment prawdziwego logu (`python lamport.py`) z komentarzem:

```
P0 chce wejść do CS, żądanie (1, P0)         ← reguła 1: C(P0) = 1
P0 wysyła REQUEST do P1, ts=1
P0 wysyła REQUEST do P2, ts=1
P2 chce wejść do CS, żądanie (1, P2)         ← ten sam ts = 1 – remis
P2 wysyła REQUEST do P0, ts=1
P2 wysyła REQUEST do P1, ts=1
--- krok 1 ---
P1 odbiera REQUEST od P0 (ts=1) zegar = 2    ← max(0, 1) + 1 = 2
P1 wysyła REPLY do P0, ts=3                  ← wysłanie: 2 + 1 = 3
...
--- krok 6 ---
P0 odbiera REPLY od P2 (ts=3) zegar = 5
>>> P0 WCHODZI do CRITICAL SECTION           ← (1, P0) pierwsze + 2 z 2 REPLY
--- krok 8 ---
P2 odbiera REPLY od P1 (ts=5) zegar = 6      ← P2 ma komplet REPLY, ale czeka:
                                               pierwsze w kolejce jest (1, P0)
--- krok 9 ---
P0 wysyła RELEASE do P1, ts=6
P0 wysyła RELEASE do P2, ts=6
P0 WYCHODZI z CRITICAL SECTION >>>
--- krok 10 ---
P2 odbiera RELEASE od P0 (ts=6) zegar = 7
>>> P2 WCHODZI do CRITICAL SECTION           ← (1, P0) usunięte, teraz (1, P2) pierwsze
```

Remis `ts = 1` rozstrzygnął numer procesu (0 < 2). P0 zużył 2 REQUEST + 2 REPLY + 2 RELEASE
= 6 = 3(N−1) komunikatów.

---

## 4. Architektura programu

### 4.1. Struktura katalogów

```
lamport-mutual-exclusion-visualisation/
├── lamport.py        ← BACKEND: algorytm i symulacja (czysty Python, bez sieci)
├── server.py         ← BACKEND: serwer HTTP + API (łączy algorytm z przeglądarką)
├── web/              ← FRONTEND: wszystko, co wykonuje przeglądarka
│   ├── index.html    ← struktura strony
│   ├── style.css     ← wygląd
│   ├── animation.js  ← rysowanie i panele z tekstem
│   └── api.js        ← komunikacja z serwerem i obsługa przycisków
├── README.md         ← krótki opis i uruchomienie
└── DOKUMENTACJA.md   ← ten dokument
```

### 4.2. Warstwy

```
┌──────────────────────── PRZEGLĄDARKA ────────────────────────┐
│  index.html + style.css   – układ i wygląd                    │
│  api.js                   – przyciski → zapytania HTTP        │
│  animation.js             – rysunek, okienka procesów, log    │
└───────────────▲───────────────────────────┬───────────────────┘
        JSON ze stanem                 GET /api/...
┌───────────────┴───────────────────────────▼───────────────────┐
│  server.py  – serwer HTTP: pliki strony + API                 │
└───────────────▲───────────────────────────┬───────────────────┘
          sim.to_json()           sim.step() / request() / kill()
┌───────────────┴───────────────────────────▼───────────────────┐
│  lamport.py – klasy Process i Simulation (cała logika)        │
└────────────────────────────────────────────────────────────────┘
```

**Zasada projektu:** cała logika algorytmu jest w Pythonie. Frontend niczego nie liczy –
wysyła polecenia i wyświetla stan, który dostaje z serwera.

Między `lamport.py` a `server.py` **nie ma API** – to jeden program: `server.py` robi
`from lamport import Simulation` i woła metody jak zwykłe funkcje. **API to adresy
`/api/...` w `server.py`**, przez które rozmawiają serwer i przeglądarka.

---

## 5. Backend: `lamport.py` – algorytm i symulacja

Plik nie ma żadnych zależności poza `json` (tylko do testu na dole). Nie wie nic
o sieci ani o stronie – to „czysty” model algorytmu.

### 5.1. Stała

| Nazwa | Wartość | Znaczenie |
|---|---|---|
| `CS_STEP` | 3 | ile kroków symulacji proces przebywa w sekcji krytycznej |

### 5.2. Klasa `Process` – jeden proces

| Pole | Typ | Znaczenie |
|---|---|---|
| `pid` | int | numer procesu (0 … N−1) |
| `clock` | int | zegar logiczny Lamporta, na start 0 |
| `queue` | lista krotek `(ts, pid)` | kolejka żądań, zawsze posortowana |
| `state` | str | `"IDLE"` (nic nie chce), `"WANTED"` (czeka), `"IN_CS"` (w sekcji), `"DEAD"` (awaria) |
| `my_request` | krotka albo `None` | moje aktualne żądanie |
| `replies` | zbiór (`set`) | numery procesów, od których mam REPLY |
| `cs_left` | int | ile kroków zostało mi w CS |

Metoda **`can_enter_cs(n)`** – warunek wejścia (reguła 3):

```python
def can_enter_cs(self, n):
    return (self.state == "WANTED"                  # chcę wejść
            and self.my_request == self.queue[0]    # moje żądanie jest pierwsze
            and len(self.replies) == n - 1)         # mam REPLY od wszystkich innych
```

Kolejność warunków ma znaczenie: `and` przerywa na pierwszym fałszu, więc dla procesu,
który nic nie chce (pusta kolejka), nie dochodzi do `queue[0]`, które dałoby błąd.

### 5.3. Klasa `Simulation` – cały system

**Pola:**

| Pole | Znaczenie |
|---|---|
| `procs` | lista obiektów `Process` |
| `in_flight` | **sieć** – lista komunikatów w drodze; doręczany jest zawsze pierwszy (FIFO) |
| `step_nr` | numer bieżącego kroku |
| `sent` | licznik wysłanych komunikatów |
| `entries` | licznik wejść do CS |
| `log` | lista linijek tekstu opisujących zdarzenia |
| `last` | komunikat doręczony w ostatnim kroku (frontend rysuje go jako strzałkę) |

**Komunikat** to słownik:

```python
{"from": 0, "to": 1, "type": "REQUEST", "ts": 1}
# + "lost": True, jeśli odbiorca nie działał i komunikat zginął
```

**Metody** (w kolejności, w jakiej najlepiej je czytać):

| Metoda | Reguła | Co robi |
|---|---|---|
| `__init__(n)` | – | tworzy N procesów, pustą sieć, liczniki i log |
| `write(text)` | – | dopisuje linijkę do logu (i wypisuje ją w konsoli) |
| `send(sender, receiver, type_, ts)` | – | tworzy komunikat i wrzuca go **na koniec** `in_flight`; **nie zmienia zegara** – robi to wywołujący |
| `request(pid)` | 1 | proces chce wejść: `clock += 1`, żądanie do własnej kolejki, `state = "WANTED"`, REQUEST do wszystkich z **tym samym** `ts` |
| `deliver_next()` | 2, 5 | zdejmuje **pierwszy** komunikat z `in_flight`, stosuje `clock = max(clock, ts) + 1`, potem: REQUEST → do kolejki + `clock += 1` + REPLY; REPLY → dopisanie nadawcy do `replies`; RELEASE → usunięcie żądania nadawcy z kolejki. Komunikat do procesu `DEAD` ginie |
| `check_entries()` | 3 | każdy proces spełniający `can_enter_cs` przechodzi w `IN_CS` na `CS_STEP` kroków |
| `release(pid)` | 4 | usuwa swoje żądanie, `clock += 1`, RELEASE do wszystkich, `state = "IDLE"` |
| `kill(pid)` | – | awaria: `state = "DEAD"`; proces nic nie wysyła i nic nie odbiera |
| `step()` | – | **jeden krok symulacji** (patrz 5.4) |
| `to_json()` | – | „zdjęcie” całego stanu jako słownik Pythona (patrz 5.5) |

Dlaczego `send` nie podbija zegara? Bo REQUEST do wszystkich to **jedno zdarzenie**
z jednym znacznikiem. Gdyby każde wysłanie zwiększało zegar, P1 dostałby `(1, P0)`,
a P2 `(2, P0)` – i kolejki przestałyby być identyczne.

Dlaczego odbiór REQUEST zwiększa zegar dwa razy? Odbiór (`max(C, ts) + 1`)
i wysłanie REPLY (`C + 1`) to **dwa osobne zdarzenia**.

### 5.4. Model czasu – jeden krok

Symulacja działa w krokach. Metoda `step()` robi kolejno:

1. procesy w `IN_CS` odliczają `cs_left`; gdy dojdzie do 0 → `release()`,
2. **doręczenie jednego komunikatu** – pierwszego z `in_flight` (`deliver_next()`),
3. sprawdzenie, kto może wejść do CS (`check_entries()`).

Jeden krok = jeden doręczony komunikat – dzięki temu na ekranie widać każdy komunikat
osobno. W prawdziwym systemie komunikaty lecą równolegle; na poprawność algorytmu nie
ma to wpływu, dopóki zachowane jest FIFO.

`request()` i `kill()` nie są częścią kroku – wywołuje je użytkownik przyciskami.

### 5.5. Format `to_json()`

```json
{
  "step": 6,
  "procs": [
    {"pid": 0, "clock": 5, "state": "IN_CS", "queue": [[1, 0], [1, 2]],
     "my_request": [1, 0], "replies": [1, 2], "cs_left": 3},
    "..."
  ],
  "sent": 8,
  "entries": 1,
  "in_flight": [{"from": 2, "to": 0, "type": "REPLY", "ts": 3}, "..."],
  "last": {"from": 2, "to": 0, "type": "REPLY", "ts": 3},
  "log": ["P0 chce wejść do CS, żądanie (1, P0)", "..."]
}
```

Metoda zwraca **słownik Pythona**, a nie tekst. Na tekst JSON zamienia go `json.dumps()`
w `server.py`. Log jest przycinany do ostatnich 300 linijek, żeby odpowiedź nie rosła
w nieskończoność.

---

## 6. Backend: `server.py` – serwer HTTP i API

Serwer korzysta wyłącznie z biblioteki standardowej (`http.server`, `json`, `threading`).

### 6.1. Co robi

- Przechowuje w pamięci bieżącą symulację: `sim = Simulation(5)`.
- Każde zapytanie przeglądarki trafia do metody `do_GET`:
  - adres **bez** `/api/` → wysyła plik z folderu `web/` (`index.html`, `style.css`, `*.js`),
  - adres **z** `/api/` → wykonuje akcję na symulacji i odsyła **cały stan** w JSON.

### 6.2. API

| Adres | Parametr | Wywołuje | Opis |
|---|---|---|---|
| `GET /api/start?n=10` | `n` – liczba procesów | `Simulation(n)` | nowa symulacja; `n` jest ograniczane do 2–50 |
| `GET /api/step` | – | `sim.step()` | jeden krok symulacji |
| `GET /api/request?pid=3` | `pid` | `sim.request(3)` | proces chce wejść do CS |
| `GET /api/kill?pid=3` | `pid` | `sim.kill(3)` | awaria procesu |

Każda odpowiedź ma postać opisaną w punkcie 5.5.

### 6.3. Ważne szczegóły

| Element | Po co |
|---|---|
| `send_json(data)` | `json.dumps(data)` → nagłówek `Content-Type: application/json` → wysłanie |
| `pid(params)` | sprawdza, czy `pid` jest w zakresie 0 … N−1 |
| obsługa błędów | zły lub brakujący parametr (`n=abc`, `pid=99`) → odpowiedź **400** zamiast awarii serwera |
| `lock` | `ThreadingHTTPServer` obsługuje zapytania w wątkach; blokada pilnuje, żeby tylko jedno naraz zmieniało symulację |
| `Cache-Control: no-store` | przeglądarka zawsze pobiera aktualne pliki (wygodne przy zmianach w kodzie) |
| `log_message` | wyciszone, żeby konsola nie była zaśmiecona każdym zapytaniem |
| `WEB = Path(__file__).parent / "web"` | serwer znajduje folder `web/` niezależnie od tego, skąd został uruchomiony |

---

## 7. Frontend: `web/`

Skrypty są dołączone na końcu `<body>` w kolejności: najpierw `animation.js`, potem
`api.js`. Dzięki temu wszystkie elementy strony już istnieją, gdy skrypty się uruchamiają.

### 7.1. `index.html` – układ strony

```
┌──────────────────────────── górny pasek ─────────────────────────────┐
│ Procesy [n] [↻] [Losuj 5–50]   [Krok] [Odtwarzaj]   Tempo ──o──      │
├──────────────┬──────────────────────────────────┬────────────────────┤
│ Procesy      │  (czerwony baner przy blokadzie) │ liczniki           │
│ okienka      │                                  │                    │
│ procesów     │        RYSUNEK (canvas)          │ log zdarzeń        │
│ legenda      │                                  │                    │
└──────────────┴──────────────────────────────────┴────────────────────┘
```

| Element (`id`) | Rola |
|---|---|
| `n`, `startBtn` (ikona ↻), `randomBtn` | liczba procesów, restart symulacji, losowanie 5–50 |
| `stepBtn`, `playBtn`, `speed` | krok, odtwarzanie, tempo (0,5–20 kroków/s) |
| `cards` | okienka procesów (wypełnia JavaScript) |
| `status` | czerwony komunikat o zablokowaniu |
| `canvas` | rysunek 700×700 |
| `statStep`, `statCs`, `statSent`, `statEntries`, `statFlight`, `statCost` | liczniki |
| `log` | log zdarzeń |

### 7.2. `style.css` – wygląd

- Kolory zdefiniowane raz jako zmienne CSS (`--idle`, `--wanted`, `--incs`, `--dead`,
  `--request`, `--reply`, `--release`) – **te same** wartości są w `animation.js`.
- Układ trzech kolumn (`display: grid`); przy wąskim oknie log przechodzi pod lewą kolumnę.
- Okienka procesów mają kolorowy lewy pasek zależny od stanu.
- Linijki logu są kolorowane klasami `l-request`, `l-reply`, `l-release`, `l-cs`, `l-dead`, `l-step`.

Kolory:

| Stan procesu | Kolor | Komunikat | Kolor |
|---|---|---|---|
| IDLE | szary | REQUEST | niebieski |
| WANTED | żółty | REPLY | fioletowy |
| IN_CS | zielony | RELEASE | pomarańczowy |
| DEAD | czerwony | wejście / wyjście z CS (log) | zielony |

### 7.3. `animation.js` – wyświetlanie

Plik **nie łączy się z serwerem**. Dostaje gotowy stan (JSON) i go pokazuje.

| Element | Co robi |
|---|---|
| `STATE_COLORS`, `MSG_COLORS` | kolory stanów i komunikatów |
| `state` | ostatni stan otrzymany z serwera |
| `pinned` | zbiór procesów dodanych kliknięciem (mają okienko na stałe) |
| `position(i, n)` | współrzędne procesu nr i na okręgu (P0 na górze, dalej zgodnie z ruchem wskazówek zegara) |
| `circleRadius(n)` | wielkość kółka – mniejsza przy wielu procesach |
| `drawArrow`, `drawLabel` | strzałka i biała ramka z podpisem |
| `draw()` | rysuje kółka w kolorze stanu, zegar `C=` oraz **jedną strzałkę** – komunikat doręczony w tym kroku – podpisaną pełną linijką z logu |
| `showState(state)` | **główna funkcja**: zapisuje stan, odświeża liczniki, log, czerwony baner, okienka i rysunek |
| `logClass`, `showLog` | kolorowanie linijek logu |
| `lastStepLines()` | linijki logu z ostatniego kroku (do podpisu strzałki) |
| `detailsLines(p)` | opis procesu: zegar, żądanie, kolejka, liczba REPLY i **dlaczego czeka** |
| `showCards()` | buduje okienka procesów (patrz niżej) |
| `canvas.onclick` | kliknięcie kółka dodaje lub usuwa okienko procesu |

**Okienka procesów.** Automatycznie dostaje je każdy proces, który chce wejść do CS,
jest w niej albo uległ awarii; dodatkowo procesy kliknięte na rysunku. Kolejność:
proces w CS, potem czekające w kolejności `(ts, pid)` (czyli w kolejności, w jakiej
wejdą), potem pozostałe. Każde okienko pokazuje stan, zegar, żądanie, kolejkę oraz
wyjaśnienie, np. *„ma komplet REPLY, ale pierwsze w kolejce jest (1, P0), czeka na RELEASE od P0”*,
i ma przyciski **„Chcę wejść do CS”** oraz **„Awaria”**.

**Czerwony baner.** Pojawia się, gdy jakiś proces czeka, nikt nie jest w CS i nic nie
jest w drodze – system jest zablokowany. Jeśli przyczyną jest awaria, baner ją wskazuje.

### 7.4. `api.js` – komunikacja z serwerem i przyciski

| Element | Co robi |
|---|---|
| `call(path)` | **wywołanie API**: `fetch(path)` → `response.json()` → `showState(...)`. Zapytania są ustawiane w kolejkę (`queue`), więc nigdy nie idą dwa naraz. Przy błędzie wyświetla komunikat w banerze |
| `step()` | `call("/api/step")` |
| `start(n)` | ogranicza n do 2–50, czyści okienka, `call("/api/start?n=...")` |
| `play()` / `stop()` | „Odtwarzaj”: krok co `1000 / tempo` ms; zatrzymuje się samo, gdy nic nie jest w drodze i nikt nie jest w CS (`nothingWillHappen()`) |
| obsługa przycisków | restart, „Losuj 5–50”, „Krok”, „Odtwarzaj” |
| `cards.onclick` | przyciski w okienkach: `request`, `kill`, zamknięcie okienka |
| spacja | skrót klawiszowy do „Krok” |
| ostatnia linijka | po otwarciu strony losuje liczbę procesów 5–50 i startuje symulację |

---

## 8. Przepływ danych – co się dzieje po kliknięciu „Krok”

```
1. api.js        użytkownik klika „Krok” → step() → call("/api/step")
2. przeglądarka  fetch("/api/step")  ── HTTP GET ──►  serwer
3. server.py     do_GET rozpoznaje /api/step → sim.step()
4. lamport.py    krok algorytmu: wyjścia z CS, doręczenie 1 komunikatu, wejścia do CS
5. server.py     sim.to_json() → słownik → json.dumps() → odpowiedź HTTP
6. api.js        response.json() → obiekt JavaScript
7. animation.js  showState(): rysunek, okienka, liczniki, log, baner
```

Kliknięcie „Chcę wejść do CS” działa tak samo, tylko w punkcie 3 wywoływane jest
`sim.request(pid)`, a „Awaria” – `sim.kill(pid)`.

---

## 9. Instrukcja obsługi i scenariusze do pokazania

### 9.1. Obsługa

1. Wpisz liczbę procesów (2–50) i kliknij **↻** – albo **Losuj 5–50**.
2. Kliknij kółko procesu – pojawi się jego okienko. Kliknij **„Chcę wejść do CS”**.
   Można tak zgłosić kilka procesów.
3. **Krok** (albo spacja) – doręcza jeden komunikat. **Odtwarzaj** – kroki wykonują się
   same w tempie z suwaka.
4. Obserwuj: strzałka = komunikat doręczony w tym kroku, okienka = stan i powód czekania,
   log = pełna historia komunikatów.
5. **Awaria** w okienku procesu – proces przestaje działać.

### 9.2. Scenariusze

**A. Rywalizacja i remis znaczników.** 3–5 procesów; zgłoś P0 i P2 przed pierwszym krokiem.
Oba żądania mają `ts = 1`. Wejdzie P0 (mniejszy pid). Zwróć uwagę na okienko P2:
*„ma komplet REPLY, ale pierwsze w kolejce jest (1, P0)”* – REPLY to nie zgoda.

**B. Awaria procesu w sekcji krytycznej.** Zgłoś dwa procesy, poczekaj, aż pierwszy
wejdzie do CS, i kliknij u niego „Awaria”. Nie wyśle RELEASE, jego żądanie zostaje
na czele kolejek – drugi proces czeka w nieskończoność (czerwony baner).

**C. Awaria procesu bezczynnego.** Kliknij „Awaria” u procesu, który nic nie chce,
a potem zgłoś inny proces. Komunikaty do martwego procesu giną (czerwone linijki w logu),
nikt nie zbierze N−1 REPLY – system też staje.

**D. Koszt komunikatów.** Zgłoś jeden proces i doprowadź do jego wyjścia z CS.
Licznik „wysłane komunikaty” wzrośnie o 3(N−1) – porównaj z polem „teoria: 3(n−1)”.

---

## 10. Punkty załamania algorytmu i możliwe usprawnienia

### 10.1. Awaria procesu (pokazana w programie)

Algorytm wymaga REPLY od **wszystkich** i RELEASE od procesu wychodzącego z CS.

| Kiedy proces pada | Skutek |
|---|---|
| w sekcji krytycznej | nigdy nie wyśle RELEASE → jego żądanie na zawsze pierwsze w kolejkach |
| czekając na wejście (WANTED) | jego żądanie blokuje czoło kolejek tak samo |
| będąc bezczynny (IDLE) | nie odpowie REPLY → nikt nie zbierze N−1 odpowiedzi |

**Jedna awaria zatrzymuje cały system.** Algorytm ma **N punktów awarii**
(wersja scentralizowana – jeden).

*Usprawnienie:* wykrywanie awarii (timeouty, heartbeat) i usunięcie martwego procesu
z grupy oraz z kolejek. Problem: w systemie rozproszonym nie da się odróżnić procesu
martwego od bardzo wolnego – błędne uznanie wolnego procesu za martwy może doprowadzić
do dwóch procesów w CS.

### 10.2. Brak kanałów FIFO (opis)

Program zawsze doręcza komunikaty w kolejności wysłania. Bez tej gwarancji:

1. P1 wysyła REQUEST(ts=1) do P0, ale komunikat się opóźnia.
2. P0 wysyła REQUEST(ts=5); P1 odpowiada REPLY, które dociera **przed** REQUEST(ts=1).
3. P0 ma REPLY od wszystkich, nie wie o żądaniu (1, P1) → wchodzi do CS.
4. Dociera REQUEST(ts=1); P1 ma (1, P1) na czele i komplet REPLY → też wchodzi.
5. **Dwa procesy w CS naraz** – złamane wzajemne wykluczanie.

*Usprawnienie:* TCP (niezawodny i FIFO) albo numery sekwencyjne komunikatów
i wstrzymywanie tych, które przyszły za wcześnie.

### 10.3. Liczba komunikatów

3(N−1) na każde wejście – dla N = 50 to 147 komunikatów, nawet gdy nikt inny nie chce wejść.

*Usprawnienia:* algorytm Ricarta–Agrawali (2(N−1), REPLY pełni rolę zgody, bez RELEASE);
pominięcie REPLY, gdy własne późniejsze żądanie już poszło do nadawcy; algorytmy kworum
(Maekawa, ok. √N).

### 10.4. Nieznana lub zmienna grupa

Każdy proces musi znać wszystkich uczestników. Dołączenie lub odejście procesu wymaga
dodatkowego protokołu członkostwa.

---

## 11. Porównanie z innymi algorytmami

| Algorytm | Komunikaty na wejście | Słaby punkt |
|---|---|---|
| **Lamport** | 3(N−1) | awaria dowolnego procesu blokuje wszystkich; wymaga FIFO |
| **Scentralizowany** (koordynator) | 3 (prośba, zgoda, zwolnienie) | koordynator to pojedynczy punkt awarii i wąskie gardło |
| **Ricart–Agrawala** | 2(N−1) | REPLY = zgoda wysyłana dopiero po wyjściu z CS; awaria nadal blokuje |
| **Token Ring** | od 1 do ∞ (żeton krąży) | utrata żetonu lub awaria przerywa pierścień; czekanie do N−1 przekazań |

---

## 12. Jak powstawał projekt – ścieżka nauki

Najlepiej poznawać projekt w tej samej kolejności, w jakiej powstawał:

1. **Teoria** (rozdział 3) – zrozumieć zegar, `(ts, pid)`, trzy komunikaty i pięć reguł.
   Przejść ręcznie przykład z punktu 3.8.
2. **Model procesu** – klasa `Process`: pola i `can_enter_cs`.
3. **Sieć i zegary** – `Simulation.__init__`, `send`, `deliver_next` tylko z regułą zegara.
   Test: jeden REQUEST, sprawdzenie, że odbiorca ma `max(C, ts) + 1`.
4. **Reguły 1–2** – `request` i obsługa REQUEST w `deliver_next` (wstawienie do kolejki + REPLY).
   Test: wszyscy mają w kolejce to samo żądanie.
5. **Reguła 3** – zbieranie REPLY, `can_enter_cs`, `check_entries`.
   Test: `can_enter_cs` zmienia się na `True` dopiero po ostatnim REPLY.
6. **Reguły 4–5** – `release` i obsługa RELEASE.
   Test: dwa procesy wchodzą po kolei, nigdy razem.
7. **Symulacja krokowa** – `step` z odliczaniem czasu w CS; potem `kill` i `to_json`.
8. **Serwer** – `server.py`: pliki strony + adresy `/api/...`.
9. **Strona** – `index.html` (układ), `style.css` (wygląd).
10. **JavaScript** – `api.js` (wywołania API, przyciski), `animation.js` (rysunek, okienka, log).

Na każdym etapie warto uruchomić `python lamport.py` i porównać log z ręcznymi obliczeniami.

---

## 13. Pytania kontrolne z odpowiedziami

**Po co zegar logiczny, skoro jest zegar systemowy?**
Zegary fizyczne na różnych maszynach się rozjeżdżają. Zegar Lamporta daje kolejność zgodną
z przyczynowością: jeśli A wydarzyło się przed B, to C(A) < C(B).

**Czym różni się `ts` od `clock`?**
`clock` to bieżący zegar procesu. `ts` to kopia zegara nadawcy z chwili wysłania,
zapisana w komunikacie i niezmienna.

**Co, gdy dwa żądania mają ten sam znacznik?**
Decyduje numer procesu (mniejszy wygrywa). Porządek `(ts, pid)` jest całkowity, więc
wszyscy ustawiają żądania identycznie.

**Czy REPLY to zgoda na wejście?**
Nie. REPLY oznacza tylko „wiem o twoim żądaniu”. O wejściu decyduje własna kolejka –
moje żądanie musi być pierwsze.

**Dlaczego trzeba czekać na REPLY od wszystkich?**
Dopiero wtedy proces wie, że nigdzie w sieci nie ma wcześniejszego żądania, o którym
nie wie (przy FIFO REQUEST nadawcy dotarłby przed jego REPLY).

**Po co RELEASE?**
Żeby inni usunęli żądanie wychodzącego z czoła swoich kolejek. Bez RELEASE następny
proces nigdy by nie wszedł.

**Czy proces w sekcji krytycznej odpowiada REPLY?**
Tak, od razu. W tym różni się od algorytmu Ricarta–Agrawali.

**Ile komunikatów na jedno wejście?**
3(N−1).

**Co się stanie, gdy proces padnie?**
Pozostali czekają w nieskończoność (scenariusze B i C). Naprawa: timeouty i wykluczenie
procesu z grupy.

**Czy algorytm jest sprawiedliwy? Czy może dojść do zakleszczenia?**
Jest sprawiedliwy – procesy wchodzą w kolejności `(ts, pid)`. Bez awarii nie ma
zakleszczenia – zawsze istnieje jedno najmniejsze żądanie i jego właściciel wejdzie.

**Dlaczego REQUEST do wszystkich ma ten sam `ts`?**
To jedno zdarzenie „chcę wejść”. Różne znaczniki u różnych odbiorców sprawiłyby,
że procesy ułożyłyby kolejki inaczej.

**Dlaczego w symulacji jeden krok = jeden komunikat?**
Żeby każdy komunikat był widoczny osobno. Lista `in_flight` zdejmowana od początku
zapewnia FIFO, które jest założeniem algorytmu.

**Jak frontend dostaje dane?**
Przez `fetch` wywołuje adres API w `server.py`; serwer wykonuje akcję na symulacji,
pobiera stan metodą `to_json()`, zamienia na JSON (`json.dumps`) i odsyła. Frontend
tylko rysuje otrzymany stan.

---

## 14. Słowniczek

| Pojęcie | Znaczenie |
|---|---|
| **Sekcja krytyczna (CS)** | fragment pracy ze wspólnym zasobem, w którym może być tylko jeden proces naraz |
| **Wzajemne wykluczanie (mutex)** | zasada „najwyżej jeden proces w CS” |
| **Zegar logiczny** | licznik zdarzeń zgodny z przyczynowością, niezależny od czasu fizycznego |
| **Znacznik czasu (`ts`)** | wartość zegara nadawcy zapisana w komunikacie |
| **Kolejka żądań** | lista `(ts, pid)` posortowana rosnąco, przechowywana przez każdy proces |
| **FIFO** | *first in, first out* – komunikaty dochodzą w kolejności wysłania |
| **API** | adresy `/api/...` serwera, przez które przeglądarka steruje symulacją |
| **JSON** | tekstowy format danych, w którym serwer przesyła stan symulacji |
| **Canvas** | element HTML, na którym JavaScript rysuje procesy i strzałki |
