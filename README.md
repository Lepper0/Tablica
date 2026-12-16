# Tablica

Nowa karta dla przeglądarek Brave / Chrome / Edge: Twoje zakładki jako tablica z kolumnami, folderami, widżetami, motywami i animowanymi efektami. Wszystkie funkcje są dostępne od razu, bez kont i bez serwera – dane zostają w przeglądarce.

## Instalacja

1. Pobierz kod: zielony przycisk **Code → Download ZIP**, a potem rozpakuj plik (albo `git clone`).
2. Otwórz `brave://extensions` (w Chrome: `chrome://extensions`).
3. Włącz **Tryb dewelopera** (prawy górny róg).
4. Kliknij **Załaduj rozpakowane** i wskaż rozpakowany folder – ten, w którym leży plik `manifest.json`.
5. Otwórz nową kartę. Jeśli przeglądarka zapyta o zmianę nowej karty, wybierz **Zachowaj**.

Inne rozszerzenia podmieniające nową kartę trzeba wyłączyć – działać może tylko jedno.

**Aktualizacja:** pobierz nową wersję w to samo miejsce (albo `git pull`) i kliknij ↻ przy Tablicy w `brave://extensions`.

## Co potrafi

- **Tablica z kolumnami** – luźne zakładki i foldery w dowolnej kolumnie, przeciąganie myszką, nazwy, ikony i kolory kolumn (menu ⋯ nad kolumną). Do wyboru także układ „karty folderów”, widok wyśrodkowany i galeria.
- **Okienko zakładki** – edycja nazwy i adresu, różdżka porządkująca nazwę, ulubione, komentarz, przypomnienie, przypięcie, kolor, tagi, przesuwanie strzałkami, ukrywanie.
- **Paleta poleceń** (Ctrl/⌘+K), wklejanie linków (Ctrl/⌘+V), cofanie (Ctrl/⌘+Z), pełna obsługa klawiatury (`?` pokazuje skróty).
- **Wygląd** – motywy jasny/ciemny/czarny, kolor akcentu, tła (wzory, własny obrazek, kolor), zegar z ustawieniami (⋯ w prawym górnym rogu), motywy specjalne z efektami: śnieg, święta, Halloween, jesień, wiosna, kosmos i inne.
- **Panel boczny** – widżety (zegar ze strefami, notatki, lista zadań, przypomnienia, minutnik, kalendarz) i drzewo zakładek.
- **Przestrzenie robocze, sesje kart, porządki** (duplikaty, linki śledzące, puste foldery), **kosz** z przywracaniem i **kopie zapasowe**.

## Co nowego w 2.2

- **Osobna liczba kolumn dla każdej sekcji** – przy kilku folderach w nagłówku każdej sekcji jest „Kolumny − N +”, więc np. pasek może mieć 8 kolumn, a Inne zakładki 3.
- **Zmniejszanie liczby kolumn nie scala już zakładek** – znika pusta kolumna (licząc od prawej). Jeśli żadna kolumna nie jest pusta, zmniejszyć się nie da: Tablica pokaże, którą sekcję trzeba najpierw opróżnić.

## Co nowego w 2.1

- **2.1.1:** folder ma jeden wspólny układ kolumn – zaznaczenie kilku folderów naraz nie przestawia już kafelków paska (sekcja przejmuje układ, który pasek miał sam), a zmiany zrobione w sekcji widać też po powrocie do jednego folderu.

- **Kilka folderów na tablicy naraz** – w *Widok → Foldery na tablicy* zaznaczasz ptaszkami dowolne foldery (np. Pasek zakładek i Inne zakładki). Każdy jest osobną sekcją z nagłówkiem, licznikiem i własnymi kolumnami; nagłówek zwija sekcję. Przeciągnięcie zakładki do innej sekcji przenosi ją do tego folderu (z „Cofnij”).
- **Układ zapamiętany dla każdego folderu** – zmiana folderu głównego i powrót nie przestawia już zakładek w kolumnach (wcześniej wszystkie lądowały w pierwszej kolumnie). Odznaczona i ponownie zaznaczona sekcja też wraca na swoje miejsce.

## Prywatność

Tablica nie wysyła nigdzie żadnych danych. Korzysta z prawdziwych zakładek przeglądarki (synchronizują się jak zwykle), a ustawienia trzyma w pamięci rozszerzenia. Uprawnienia do kart i grup kart są opcjonalne i pytają o zgodę dopiero przy użyciu.
