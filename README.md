# Algorytm wzajemnego wykluczania Lamporta – wizualizacja

Projekt z przedmiotu **Systemy Rozproszone** (WAT, Wydział Cybernetyki).
Symulacja rozproszonego algorytmu wzajemnego wykluczania Lamporta z wizualizacją
w przeglądarce: procesy, komunikaty REQUEST / REPLY / RELEASE, zegary logiczne,
kolejki żądań oraz awarie procesów.

- **Backend:** Python 3 (tylko biblioteka standardowa) – `lamport.py`, `server.py`
- **Frontend:** HTML / CSS / JavaScript – folder `web/`

## Uruchomienie

```bash
python server.py        # Linux / macOS: python3 server.py
```

Następnie otwórz **http://localhost:8000**. Zatrzymanie: `Ctrl+C`.
Inny port: `python server.py 8001`.

Wymagania: Python 3.8+ i nowoczesna przeglądarka. Nie trzeba niczego instalować.

## Obsługa w skrócie

1. Wybierz liczbę procesów i kliknij **↻** (albo **Losuj 5–50**).
2. Kliknij kółko procesu i w jego okienku **„Chcę wejść do CS”**.
3. **Krok** (spacja) doręcza jeden komunikat, **Odtwarzaj** robi to automatycznie.
4. **Awaria** w okienku procesu pokazuje główny punkt załamania algorytmu.

## Dokumentacja

Pełny opis teorii, kodu (plik po pliku), przepływu danych, scenariuszy do pokazania
i punktów załamania: **[DOKUMENTACJA.md](DOKUMENTACJA.md)**.

## Struktura

```
lamport.py        algorytm i symulacja
server.py         serwer HTTP i API
web/index.html    układ strony
web/style.css     wygląd
web/animation.js  rysunek i panele
web/api.js        komunikacja z serwerem i przyciski
```
