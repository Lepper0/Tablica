# Tablica

Nowa karta dla przeglądarek Brave / Chrome / Edge: Twoje zakładki jako tablica z kolumnami, folderami, widżetami, motywami i animowanymi efektami. Wszystkie funkcje są dostępne od razu, bez kont i bez serwera – dane zostają w przeglądarce.

## Instalacja

1. Pobierz kod: zielony przycisk **Code → Download ZIP**, a potem rozpakuj plik (albo `git clone`).
2. Otwórz `brave://extensions` (w Chrome: `chrome://extensions`).
3. Włącz **Tryb dewelopera** (prawy górny róg).
4. Kliknij **Załaduj rozpakowane** i wskaż rozpakowany folder – ten, w którym leży plik `manifest.json`.
5. Otwórz nową kartę. Jeśli przeglądarka zapyta o zmianę nowej karty, wybierz **Zachowaj**.

Inne rozszerzenia podmieniające nową kartę trzeba wyłączyć – działać może tylko jedno.

Rozpakuj Tablicę do **stałego folderu** (np. `C:\Wtyczka\Tablica`) – przeglądarka wiąże dane Tablicy z tym folderem.

## Aktualizacja

**Ustawienia → Aktualizacje → Sprawdź → Aktualizuj.** Za pierwszym razem przeglądarka poprosi o dostęp do GitHuba i o wskazanie folderu Tablicy (tego z punktu 4 instalacji). Tablica pobierze nową wersję, sprawdzi ją, podmieni pliki w folderze i sama się przeładuje – ustawienia, układ i notatki zostają. Nowe wersje sprawdza też sama raz dziennie.

**Brave:** wybór folderu jest tam domyślnie wyłączony. Wpisz w pasku adresu `brave://flags/#file-system-access-api`, ustaw **File System Access API** na **Enabled** i uruchom Brave ponownie (to samo włącza też kopię zapasową do folderu). W Chrome i Edge działa od razu.

Ręcznie: pobierz nową wersję w to samo miejsce (albo `git pull`) i kliknij ↻ przy Tablicy w `brave://extensions`.

## Co potrafi

- **Tablica z kolumnami** – luźne zakładki i foldery w dowolnej kolumnie, przeciąganie myszką, nazwy, ikony i kolory kolumn (menu ⋯ nad kolumną). Do wyboru także układ „karty folderów”, widok wyśrodkowany i galeria.
- **Okienko zakładki** – edycja nazwy i adresu, różdżka porządkująca nazwę, ulubione, komentarz, przypomnienie, przypięcie, kolor, tagi, przesuwanie strzałkami, ukrywanie.
- **Paleta poleceń** (Ctrl/⌘+K), wklejanie linków (Ctrl/⌘+V), cofanie (Ctrl/⌘+Z), pełna obsługa klawiatury (`?` pokazuje skróty).
- **Wygląd** – motywy jasny/ciemny/czarny, kolor akcentu, tła (wzory, własny obrazek, kolor), zegar z ustawieniami (⋯ w prawym górnym rogu), motywy specjalne z efektami: śnieg, święta, Halloween, jesień, wiosna, kosmos i inne.
- **Panel boczny** – widżety (zegar ze strefami, notatki, lista zadań, przypomnienia, minutnik, kalendarz z wydarzeniami z plików .ics) i drzewo zakładek.
- **Przestrzenie robocze, sesje kart, porządki** (duplikaty, linki śledzące, puste foldery), **kosz** z przywracaniem i **kopie zapasowe**.

## Co nowego w 2.8.1 – przenosiny na inny komputer

- **Kolumny zostają takie jak na dużym ekranie.** Na mniejszym ekranie (np. laptop) Tablica nie przestawia już kolumn do kolejnych rzędów – zwęża je, a gdy brakuje miejsca, przewiniesz je w bok (strzałki ‹ › i zanikanie przy krawędzi pokazują, że są dalej). Dawne zawijanie: **Ustawienia → Tablica i galeria → Na mniejszym ekranie → Zawijaj**.
- **Kod przenosin zabiera obrazek tła** (zmniejszony do Full HD), więc motyw z własnym tłem wygląda na drugim komputerze tak samo. Ikonki-obrazki też są domyślnie w kodzie.

## Co nowego w 2.8.0 – kalendarze z plików .ics

- **Import kalendarzy** z Google Calendar, Apple Kalendarza, Outlooka i innych – plik `.ics` albo cały ZIP z eksportu Google (Tablica sama go rozpakuje). Zaimportuj w **Ustawienia → Kalendarze**, z menu ⋯ widżetu Kalendarz albo po prostu upuść plik na widżet.
- **Widżet Kalendarz** pokazuje kolorowe kropki w dniach z wydarzeniami, listę najbliższych wydarzeń, a po kliknięciu dnia – jego plan z godzinami i miejscem. Obsługuje wydarzenia całodniowe, wielodniowe i powtarzające się oraz strefy czasowe.
- Każdy kalendarz ma własny kolor i można go chwilowo ukryć. Kalendarze nie odświeżają się same – po zmianach w Google/Apple zaimportuj plik ponownie albo kliknij „Zaktualizuj” (wydarzenia zostaną zastąpione, nic się nie zdubluje).

## Co nowego w 2.7.0 – dopasowanie interfejsu

- W **Ustawienia → Pasek i nagłówek** wybierz ikony widoczne na górze. Pozostałe polecenia otworzysz przez **⋯**. Możesz też umieścić pasek narzędzi pod widżetami albo włączyć automatyczne ukrywanie.
- W wąskim oknie **B** wysuwa panel nad zakładkami, a **Esc** go zamyka. Po poszerzeniu okna wraca poprzedni układ. Liczba kolumn na ekranie zależy od miejsca po odjęciu panelu. Zapisany układ pozostaje bez zmian.
- W **Ustawienia → Tablica i galeria** możesz przywrócić wielkie litery w nagłówkach folderów.
- Najedź na motyw w menu **Wygląd**, aby zobaczyć podgląd. Kliknij, aby go wybrać. Dostępne są też cztery motywy bez animacji — Minimalistyczny, Produktywny, AMOLED i Glass.

## Co nowego w 2.6

- **2.6.1:** łatwiej trafić przy przeciąganiu – cała kolumna (także pasek nad nią i pusta przestrzeń pod zawartością) przyjmuje upuszczenie, a strefa „do folderu” na nagłówku folderu jest dwa razy większa.

- **Nowy wygląd całej Tablicy** – foldery to teraz karty z nagłówkiem (ikona w kafelku, licznik w pigułce), zakładki to lekkie wiersze, podfoldery to wcięte karty w karcie, a zakładki luzem łączą się w jedną kartę.
- Spójne warstwy, krawędzie i cienie w motywach jasnym, ciemnym i czarnym; nowe okna, menu, dymki, podpowiedzi, paleta Ctrl+K, pola, przełączniki i ustawienia.
- Widżety w tym samym stylu kart, z większymi liczbami i wyróżnioną najbliższą datą; czytelniejsza galeria i widok wyśrodkowany.
- Mniej bałaganu: przyciski kolumn („⋯”) pokazują się dopiero po najechaniu na kolumnę.

## Co nowego w 2.5

- **Okienko pod ikoną rozszerzenia** – szukaj zakładek z dowolnej strony, **zapisz bieżącą kartę** do wybranego folderu (Tablica pamięta ostatni), zobacz, gdzie strona jest już zapisana, albo zapisz wszystkie karty naraz.
- **Skrót „Otwórz Tablicę”** (domyślnie Alt+Shift+K) z dowolnej strony, a w Google Chrome także **zwykła nowa karta** z Tablicą pod ikoną i skrótem.
- **Notatki i widżety na tablicy** – w kolumnach obok folderów, z kolorem, a notatka także z listą do odhaczania.
- **Nowe widżety:** odliczanie do daty, licznik z celem, podręczne teksty (klik kopiuje), ramka na zdjęcia, daty roczne (urodziny – z dymkiem dziś/jutro) i **Pomodoro** w minutniku.
- **Paleta Ctrl+K:** `#` tagi, kolory i ulubione, `@` przestrzenie, `/` foldery oraz „Pokaż wszystkie pasujące na tablicy”.
- **Filtry:** tylko ulubione i kolor zakładki, aktywne filtry jako chipy w nagłówku (Esc je wyłącza).
- **Przeciąganie:** upuszczenie na krawędź kolumny tworzy nową kolumnę, przytrzymanie nad zwiniętym folderem go otwiera, kilka linków naraz trafia do nowego folderu.
- **Galeria:** szukanie w bieżącym folderze; **kopiowanie jako drzewo** (Markdown z folderami).
- **Wygląd:** czcionka bezszeryfowa, mono albo szeryfowa; tło „Gradient” z dwóch kolorów i kątem; „Ziarno”.

## Co nowego w 2.4

- **2.4.2:** wydanie testowe aktualizatora – bez zmian w działaniu Tablicy.

- **2.4.1:** aktualizator najpierw sprawdza, czy wskazany folder to Tablica (czytelniejszy komunikat przy złym folderze), a folder z ukrytym `.git` można zaktualizować po potwierdzeniu zamiast odsyłać do `git pull`.

- **Kod przenosin** – Ustawienia → Kopia zapasowa → „Utwórz kod”: wszystkie zakładki, układ kolumn, przestrzenie, motywy, notatki, tagi i przypomnienia w jednym tekście do skopiowania (opcjonalnie zaszyfrowanym hasłem). Na drugim komputerze „Wklej kod” – Tablica dopasuje zakładki po folderze i adresie, utworzy tylko brakujące i ustawi wszystko tak samo. Bez serwera i bez kont, działa między Brave, Chrome, Edge i Operą.

## Co nowego w 2.3

- **2.3.4:** wydanie testowe szybkiej aktualizacji – bez zmian w działaniu Tablicy.

- **2.3.3:** szybsza aktualizacja – pliki zapisują się równolegle, a ekran pokazuje postęp (np. „Zapisywanie plików… 12/38”). W Brave zapis potrafił trwać kilka minut, bo przeglądarka skanuje każdy zapisany plik .js.

- **2.3.2:** wydanie testowe aktualizatora – bez zmian w działaniu Tablicy. Jeśli widzisz tę wersję po kliknięciu „Aktualizuj”, aktualizacje działają.

- **2.3.1:** Tablica sama wykrywa, że w folderze są nowsze pliki niż działająca wersja, i pokazuje przycisk „Przeładuj”. W Brave podpowiada, jak włączyć wybór folderu, a przy dostępie do GitHuba pokazuje prawdziwą przyczynę błędu zamiast milczeć.

- **Aktualizacje z poziomu Tablicy** – Ustawienia → Aktualizacje: sprawdzanie nowej wersji na GitHubie, lista zmian i przycisk „Aktualizuj”, który sam podmienia pliki i przeładowuje rozszerzenie. Po aktualizacji pokazuje się okienko „Co nowego”.
- Tę jedną wersję (2.3) trzeba jeszcze zainstalować ręcznie – kolejne przyjdą już przyciskiem.

## Co nowego w 2.2

- **Osobna liczba kolumn dla każdej sekcji** – przy kilku folderach w nagłówku każdej sekcji jest „Kolumny − N +”, więc np. pasek może mieć 8 kolumn, a Inne zakładki 3.
- **Zmniejszanie liczby kolumn nie scala już zakładek** – znika pusta kolumna (licząc od prawej). Jeśli żadna kolumna nie jest pusta, zmniejszyć się nie da: Tablica pokaże, którą sekcję trzeba najpierw opróżnić.

## Co nowego w 2.1

- **2.1.1:** folder ma jeden wspólny układ kolumn – zaznaczenie kilku folderów naraz nie przestawia już kafelków paska (sekcja przejmuje układ, który pasek miał sam), a zmiany zrobione w sekcji widać też po powrocie do jednego folderu.

- **Kilka folderów na tablicy naraz** – w *Widok → Foldery na tablicy* zaznaczasz ptaszkami dowolne foldery (np. Pasek zakładek i Inne zakładki). Każdy jest osobną sekcją z nagłówkiem, licznikiem i własnymi kolumnami; nagłówek zwija sekcję. Przeciągnięcie zakładki do innej sekcji przenosi ją do tego folderu (z „Cofnij”).
- **Układ zapamiętany dla każdego folderu** – zmiana folderu głównego i powrót nie przestawia już zakładek w kolumnach (wcześniej wszystkie lądowały w pierwszej kolumnie). Odznaczona i ponownie zaznaczona sekcja też wraca na swoje miejsce.

## Prywatność

Tablica nie wysyła nigdzie żadnych danych. Kod przenosin powstaje i jest odczytywany w przeglądarce – to Ty decydujesz, gdzie go wkleisz; z hasłem jest zaszyfrowany (AES-256). Jedyne połączenie to sprawdzanie aktualizacji: raz dziennie (można wyłączyć) pobiera z GitHuba informację o najnowszej wersji, a przy „Aktualizuj” – samą paczkę. Dostęp do GitHuba to opcjonalne uprawnienie, o które przeglądarka pyta przy pierwszym użyciu. Korzysta z prawdziwych zakładek przeglądarki (synchronizują się jak zwykle), a ustawienia trzyma w pamięci rozszerzenia. Uprawnienia do kart i grup kart są opcjonalne i pytają o zgodę dopiero przy użyciu.
