# Tablica – plan (własne rozszerzenie z funkcjami jak w Pikamarku)

Zasada: odtwarzamy **funkcje**. Kod, nazwa, logo, teksty i obrazki tła są nasze.
Wszystko odblokowane, bez „Pro”, bez sprawdzania licencji, bez przycisków Rate/Tip/Share.

---

## Faza 0 – Fundament
- [x] 0.1 Projekt: czysty JavaScript (moduły ES), bez budowania – folder ładuje się wprost w `brave://extensions`
- [x] 0.2 Manifest MV3: nowa karta, service worker, uprawnienia `bookmarks`, `storage`, `alarms`, `notifications`, `favicon`; opcjonalne `tabs`, `tabGroups`, `topSites`
- [x] 0.3 Warstwa danych: owijka na `chrome.bookmarks` + magazyn ustawień (`chrome.storage.local`) z wersjonowaniem i migracjami
- [ ] 0.4 Języki: na razie tylko PL (EN do zrobienia, jeśli będzie potrzebny)
- [x] 0.5 System wyglądu: zmienne CSS, motywy, akcent, animacje on/off, podpowiedzi (tooltips) on/off

## Faza 1 – Główny ekran
- [x] 1.1 Pasek narzędzi: lewo (ulubione, ukryj, wygląd, tagi, sesje, zaznaczanie, dodaj), środek (wyszukiwarka, skrót `F`), prawo (sortowanie, panel boczny, widok, ustawienia)
- [x] 1.2 Pozycja paska: wyłączony / góra / dół / pływający
- [x] 1.3 Duży zegar i data (włączany osobno dla każdego widoku)
- [x] 1.4 Pływający pasek w prawym dolnym rogu: Sesje, Kosz, ⋯
- [x] 1.5 Wyszukiwarka: filtrowanie zakładek na żywo, Enter otwiera, skróty klawiszowe
- [x] 1.6 Sortowanie: ręczne / nazwa / data, A→Z i Z→A

## Faza 2 – Widoki
- [x] 2.1 **Tablica**: foldery jako kolumny, liczba kolumn (−/+), szerokość (wąska/średnia/szeroka), styl wierszy (kompaktowy/standardowy/rozszerzony), podpisy (domena lub liczba elementów)
- [x] 2.2 **Wyśrodkowany**: kafelki, szerokość auto/wąska/średnia/szeroka, kafelki w rzędzie auto/2–6
- [x] 2.3 **Galeria**: kafelki z ikoną, nazwą i menu ⋮; foldery z podglądem ikon w środku; ścieżka (Home › …); siatka/lista; liczba kolumn osobno dla siatki i listy
- [x] 2.4 Menu „Widok” (popover) z szybkimi ustawieniami
- [x] 2.5 Auto-ułożenie kolumn według kolejności zakładek w przeglądarce
- [x] 2.6 Wybór folderu głównego (bez przenoszenia zakładek)
- [x] 2.7 Dodatkowe foldery: ostatnio dodane, najczęściej odwiedzane, pokazywanie pustych folderów

## Faza 3 – Edycja i przeciąganie
- [x] 3.1 Przeciąganie zakładek, folderów i kolumn (zmienia prawdziwe zakładki)
- [x] 3.2 Upuszczanie linków z innych kart lub paska adresu
- [x] 3.3 Menu kolumny: nazwa, ikona (emoji), otwórz wszystkie, nowy folder, nowa zakładka, kolor (11 kolorów), przesuń ←/→, dodaj kolumnę po lewej/prawej, usuń (`Del`)
- [x] 3.4 Menu zakładki: otwórz (karta, tło, okno, incognito), edytuj, kopiuj link, przypomnienie, tag, komentarz, ikona, usuń
- [x] 3.5 Tryb zaznaczania wielu elementów + akcje zbiorcze
- [x] 3.6 Otwieranie w nowej karcie (opcja) oraz grupowanie otwartych kart (`tabGroups`)

## Faza 4 – Organizacja
- [x] 4.1 Tagi: dodawanie i filtrowanie po tagach
- [x] 4.2 Komentarze do zakładek i folderów
- [x] 4.3 Własne ikony elementów (emoji lub obrazek)
- [x] 4.4 Przypięte linki w pasku
- [x] 4.5 Przestrzenie robocze, każda z własnym motywem, kolumnami i notatkami, plus przełącznik w pasku
- [x] 4.6 Narzędzia zbiorcze: kopiuj jako Markdown/HTML/CSV, zmień nazwy wielu naraz

## Faza 5 – Widżety (panel boczny)
- [x] 5.1 Panel boczny: zakładki „widżety” i „drzewo”, zwijanie, „+ Dodaj widżet”
- [x] 5.2 Widżety: zegar ze strefami czasowymi, notatki, przypomnienia, minutnik, lista zadań
- [x] 5.3 Przypomnienia i minutniki: alarmy i powiadomienia systemowe (także przy zamkniętej karcie), dźwięk przy otwartej karcie

## Faza 6 – Sesje kart
- [x] 6.1 Zapis otwartych kart jako sesji, ponowne otwieranie, usuwanie (`tabs`)
- [x] 6.2 Zaznaczanie zakładek, które są obecnie otwarte

## Faza 7 – Porządki (Tidy up)
- [x] 7.1 Przy zapisie: skracanie tytułów, czyszczenie linków z `utm_*` itd.
- [x] 7.2 Istniejące zakładki: duplikaty, czyszczenie linków, skracanie tytułów, puste foldery – każde z podglądem przed zmianą
- [x] 7.3 Grupowanie według strony (do wybranego folderu)
- [x] 7.4 Sortowanie folderu: nazwa / strona / data (zmienia też kolejność w przeglądarce)

## Faza 8 – Kosz i kopie zapasowe
- [x] 8.1 Kosz: usunięte zakładki, foldery i notatki trzymane 7 dni (limit do ustawienia), przywracanie
- [x] 8.2 Eksport i import pliku z danymi (z potwierdzeniem)
- [x] 8.3 Codzienna automatyczna kopia w przeglądarce
- [x] 8.4 Kopia do wybranego folderu na dysku (File System Access API)
- [x] 8.5 Instrukcja „przenosiny na nowy komputer”

## Faza 9 – Wygląd
- [x] 9.1 Motywy: systemowy / jasny / ciemny / czarny (OLED)
- [x] 9.2 Kolor akcentu: gotowe kolory + własny
- [x] 9.3 Tło: włącz/wyłącz, własne presety (siatka, gradienty, szum), własny obrazek, kolor
- [x] 9.4 Intensywność, odcień, styl siatki (linie/kropki/krzyżyki), przezroczystość folderów, paralaksa

## Faza 10 – Ustawienia i reszta
- [x] 10.1 Okno ustawień z menu bocznym i wyszukiwarką ustawień (`/`)
- [x] 10.2 Strona uprawnień: włączanie opcjonalnych uprawnień, gdy funkcja ich potrzebuje
- [x] 10.3 Skróty klawiszowe + ściągawka (`?`)
- [x] 10.4 Pomoc i wskazówki
- [x] 10.5 Testy: automatyczny przegląd w przeglądarce z atrapą API (do sprawdzenia jeszcze w prawdziwym Brave)

---

Kolejność pracy: 0 → 1 → 2.1 → 3 → 10.1 → 9 → 2.2–2.7 → 8 → 4 → 5 → 7 → 6 → reszta.
Prototyp w tym folderze (`newtab.*`, `background.js`) to szkic. Część logiki (przeciąganie, przypomnienia) przejdzie do fazy 0–3.

## Faza 11 – Szlif (zrobione)

- [x] 11.1 Kaskadowe wejście kolumn i kart przy zmianie widoku, folderu lub przestrzeni
- [x] 11.2 Błysk przy zakładkach dodanych, przeniesionych i przywróconych z kosza
- [x] 11.3 Animowane rozwijanie kolumn, podfolderów i widżetów
- [x] 11.4 Zegar: przewijające się cyfry, migający dwukropek, poświata, powitanie zależne od pory dnia (z opcjonalnym imieniem)
- [x] 11.5 Mikrointerakcje: sprężynujące przełączniki, ikony w nagłówku z gestami, wciskanie przycisków, unoszenie kart
- [x] 11.6 Płynna zmiana motywu i akcentu, wygładzona paralaksa tła
- [x] 11.7 Toasty z paskiem czasu (pauza po najechaniu), maks. 4 naraz, zamykanie z animacją
- [x] 11.8 Podpowiedzi ze skrótem na chipie, pojawiające się od razu przy przesuwaniu po przyciskach
- [x] 11.9 Paleta poleceń Ctrl/⌘+K: rozmyte szukanie zakładek, folderów, akcji, przestrzeni i ustawień
- [x] 11.10 Wklejanie linków Ctrl/⌘+V prosto na tablicę
- [x] 11.11 Cofanie Ctrl/⌘+Z (usuwanie i przenoszenie) + „Cofnij” po przeciągnięciu
- [x] 11.12 Nawigacja strzałkami, E – edycja, M – menu elementu, menu obsługiwane klawiaturą
- [x] 11.13 Podświetlanie dopasowań i licznik wyników w wyszukiwarce
- [x] 11.14 Ilustracje pustych stanów (tablica, wyszukiwanie, folder, kosz, sesje, widżety, porządki)
- [x] 11.15 Własny obrazek przeciągania z licznikiem i przewijanie przy krawędzi ekranu
- [x] 11.16 Minutnik z pierścieniem postępu, kalendarz z datą dla przypomnienia, przeciąganie widżetów, licznik zadań
- [x] 11.17 Nowa ikona rozszerzenia (16/32/48/128)
- [x] 11.18 Zastępcza ikona z literą, gdy favikona się nie wczyta; dwulinijkowe nazwy na kartach
- [x] 11.19 Szanowanie systemowego „ogranicz ruch”

## Faza 12 – Okienko elementu i miejsca pasków (zrobione)

- [x] 12.1 Okienko zakładki/folderu zamiast zwykłego menu: edycja nazwy i adresu na miejscu, ikona, kopiuj (⌘/Ctrl+C), menu „więcej”
- [x] 12.2 Różdżka – porządkuje nazwę jednym kliknięciem
- [x] 12.3 Ulubione (F) + kolumna/kafelek „Ulubione” + gwiazdka przy zakładce
- [x] 12.4 Kolor pojedynczej zakładki, tagi dodawane od ręki w okienku
- [x] 12.5 Układanie strzałkami ↑↓←→ (w okienku i Alt+strzałki na tablicy), „Przenieś do…” (M)
- [x] 12.6 Ukrywanie (H) z cofnięciem, lista ukrytych i „Pokazuj ukryte” w Ustawienia → Zawartość
- [x] 12.7 Przestrzenie i przypięte linki: wyłączone / w pasku / w nagłówku
- [x] 12.8 Szybkie okienko „Pasek i nagłówek” (⋯ w pasku albo prawy klik na pasku)

## Faza 13 – Zegar i motywy specjalne (zrobione)

- [x] 13.1 Przycisk „⋯” w prawym górnym rogu: strefa czasowa, 24h, godzina/data/sekundy, skrócona data, powitanie, rozmiar, kolor, data w kolorze akcentu, „Zegar i data” w tym widoku
- [x] 13.2 Silnik efektów tła (canvas pod kartami, pauza w ukrytej karcie, reakcja na kursor, gęstość)
- [x] 13.3 Efekty: śnieg, lampki ze śniegiem, liście, płatki wiśni, gwiazdy z meteorami, bańki, deszcz, świetliki, nietoperze z pajęczyną, konfetti
- [x] 13.4 Motywy specjalne (11): Śnieżny, Święta, Halloween, Jesień, Wiosna, Ocean, Kosmos, Nocny las, Deszczowy, Synthwave, Impreza – z oznaczeniem „na teraz” wg pory roku i powrotem do poprzedniego wyglądu

## Faza 14 – Tablica w stylu „kolumny” (zrobione)

- [x] 14.1 Luźne zakładki i foldery w dowolnej kolumnie; każda zakładka jako osobny kafelek
- [x] 14.2 Folder w kolumnie: nagłówek (zwijany) + zawartość pod spodem; ⊞ otwiera w galerii, ⋮ – okienko folderu
- [x] 14.3 Pigułka „⋯” nad kolumną: nazwa, ikona, Otwórz wszystkie, Nowy folder, Nowa zakładka, kolor, przesuwanie ‹ ›, dodawanie Lewo/Prawo, usuwanie (z przeniesieniem zawartości albo do kosza) – z cofnięciem
- [x] 14.4 Przeciąganie: między kolumnami, w przerwy, do folderu, z folderu do kolumny, całe kolumny za pigułkę, linki z innych kart
- [x] 14.5 Strzałki/Alt+strzałki: ↑↓ w kolumnie, ←→ do sąsiedniej kolumny (także z folderu)
- [x] 14.6 Nowe zakładki stają obok sąsiada; Ulubione/Ostatnie/Najczęstsze jako bloki w kolumnach
- [x] 14.7 Przełącznik „Kolumny / Karty folderów” w Widoku i w Ustawieniach

## Faza 15 – Kilka folderów na tablicy (wersja 2.1, zrobione)

- [x] 15.1 Wybór folderów ptaszkami (Widok / Ustawienia → Zawartość / nowa przestrzeń): jeden folder albo kilka
- [x] 15.2 Kilka folderów = sekcje jedna pod drugą: nagłówek z licznikiem, zwijanie, własne kolumny w każdej sekcji
- [x] 15.3 Przeciąganie i Alt+strzałki między sekcjami przenoszą zakładkę do folderu sekcji (z cofnięciem); w sekcji – tylko układ
- [x] 15.4 Dodawanie/usuwanie/przesuwanie kolumn w obrębie sekcji; „Kolumny” ustawia liczbę kolumn każdej sekcji
- [x] 15.5 Wyszukiwanie chowa sekcje bez wyników; nowe zakładki bez wskazanego miejsca trafiają do pierwszej sekcji

## Faza 16 – Liczba kolumn (wersja 2.2, zrobione)

- [x] 16.1 Każda sekcja ma własną liczbę kolumn (stepper „Kolumny” w nagłówku sekcji)
- [x] 16.2 Zmniejszanie usuwa tylko puste kolumny (od prawej); bez pustej kolumny zmiana jest blokowana z komunikatem – nic się nie scala

## Faza 17 – Aktualizacje (wersja 2.3, zrobione)

- [x] 17.1 Ustawienia → Aktualizacje: sprawdzanie najnowszego wydania na GitHubie (opcjonalne uprawnienie api.github.com + codeload.github.com)
- [x] 17.2 „Aktualizuj”: pobranie paczki, rozpakowanie w przeglądarce, pełne sprawdzenie przed zapisem, zapis do wskazanego folderu Tablicy (File System Access), usunięcie starych plików z src/css/icons, przeładowanie
- [x] 17.3 Ochrona: folder musi mieć ten sam manifest co działająca Tablica; repozytorium Git → komunikat o git pull; wersja ze sklepu – bez aktualizatora
- [x] 17.4 Okienko „Co nowego” po aktualizacji, codzienne sprawdzanie z powiadomieniem (do wyłączenia)
- [x] 17.6 2.3.1: wykrywanie nieprzeładowanej wersji (przycisk „Przeładuj”), instrukcja flagi Brave dla wyboru folderu, czytelne błędy dostępu do GitHuba, jedna prośba o zgodę na kliknięcie
- [x] 17.7 2.3.3: zapis plików równolegle (12 naraz) z licznikiem postępu – Brave skanuje każdy zapisany .js/.html
- [x] 17.8 2.4.1: najpierw sprawdzenie manifestu, folder z .git – pytanie „Aktualizuj mimo to” zamiast blokady
- [ ] 17.5 Stały identyfikator rozszerzenia (`key` w manifeście) – wymaga jednorazowego eksportu/importu kopii u użytkowników

## Faza 18 – Kod przenosin (wersja 2.4, zrobione)

- [x] 18.1 „Utwórz kod”: dane Tablicy + drzewo zakładek, gzip (suma kontrolna), opcjonalnie hasło (PBKDF2 250k + AES-GCM), tekst TABLICA1-…; bez obrazków tła (za duże)
- [x] 18.2 „Wklej kod”: podgląd, tryby „Dołącz do moich zakładek” / „Zrób dokładnie tak samo” / „Tylko ustawienia”
- [x] 18.3 Dopasowanie zakładek po folderze i adresie, tworzenie brakujących, przepisanie wszystkich numerów zakładek (układ, sekcje, tagi, kolory, przypięte, przypomnienia, odwiedziny)
- [x] 18.4 Zrzut przed wczytaniem (cofnięcie w „Automatyczne zrzuty”)

## Faza 19 – Pomysły z porównania z Pikamarkiem (wersja 2.5, zrobione)

- [x] 19.1 Okienko pod ikoną: szukanie, „Zapisz tę kartę” z folderem, „Zapisana w …” (przenieś / kopia), wszystkie karty, 8 ostatnich
- [x] 19.2 Skrót „Otwórz Tablicę” (commands) i zwykła nowa karta (tylko Chrome)
- [x] 19.3 Notatki i widżety w kolumnach tablicy (przeciąganie, sekcje, kolor, lista w notatce)
- [x] 19.4 Widżety: odliczanie, licznik, podręczne teksty, ramka na zdjęcia, daty roczne; Pomodoro w minutniku
- [x] 19.5 Paleta: zakresy #, @, /, „Pokaż wszystkie pasujące na tablicy”
- [x] 19.6 Filtr koloru i ulubionych, chipy aktywnych filtrów
- [x] 19.7 Przeciąganie: nowa kolumna z krawędzi, otwieranie folderów po przytrzymaniu, kilka linków → nowy folder
- [x] 19.8 Szukanie w folderze galerii, kopiowanie jako drzewo
- [x] 19.9 Czcionka, gradient z dwóch kolorów, ziarno
- [ ] 19.10 Samouczek, przypominajka o kopii, kopie wielu urządzeń w folderze, dymek przypomnienia, języki, Firefox

## Faza 20 – Nowy wygląd (wersja 2.6, zrobione)

- [x] 20.1 Warstwa stylów css/ui.css: kolory warstw, krawędzie z podświetleniem, cienie, skala zaokrągleń i tekstu, fokus z klawiatury
- [x] 20.2 Tablica w kartach: folder = karta, zakładki = wiersze, podfolder = karta w karcie, zakładki luzem = jedna karta
- [x] 20.3 Widżety, nagłówek, pasek, menu, okna, dymki, paleta, formularze, ustawienia, galeria, panel boczny
- [x] 20.5 2.6.1: większe pola upuszczania – kolumny do dołu, pasek nad kolumną, strefa „do folderu” 64% nagłówka (było 50%)
- [ ] 20.4 Dalsze szlify wg uwag (tła, zegar, puste stany, animacje wejścia)

## Poprawki

- [x] 2.1.1: sekcja przejmuje układ folderu (i odwrotnie) – zaznaczenie kilku folderów nie przestawia kafelków
- [x] Zmiana folderu głównego nie gubi układu kolumn – każdy folder (i każda sekcja) ma zapamiętany własny układ
- [x] Kolor zakładki: całe tło kafelka w kolorze (półprzezroczyste, czytelne) zamiast paska z boku
- [x] Zawieszanie przy zmianie motywu: karta ignoruje teraz echo własnych zapisów (wcześniej spóźnione echo cofało zmiany i „odpinało” otwarte okienka); obrazki tła trzymane osobno, więc zapisy są szybkie; bez rozmycia pod każdym kafelkiem
