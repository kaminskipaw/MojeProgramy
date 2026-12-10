# Po swojej stronie

[▶ Uruchom aplikację](https://programy.kaminskipawel.pl/po-swojej-stronie/)

Polska aplikacja PWA z jednym lokalnym profilem w każdej przeglądarce. Działa na statycznym hostingu HTTPS. Nie potrzebuje kont, API AI, analityki ani serwera aplikacji. Pseudonimy, ulubione, opcje i odhaczenia zapisuje w przeglądarce. Wyczyszczenie danych witryny usuwa profil. Profile w różnych przeglądarkach i na różnych urządzeniach są niezależne. Po aktualizacji z poprzedniej wersji aplikacja przenosi ostatnio używany profil razem z jego historią, listą i ulubionymi. Stary zapis obu profili pozostaje w przeglądarce.

## Uruchomienie lokalne i iPhone

W katalogu nadrzędnym uruchom `python3 -m http.server 3000` i otwórz `http://localhost:3000/po-swojej-stronie/`. Service worker wymaga HTTPS lub localhost. Otwarcie samego pliku HTML z dysku nie obsługuje instalacji.

Na iPhonie otwórz adres HTTPS w Safari. Wybierz **Udostępnij → Do ekranu początkowego**. Jeśli widzisz przełącznik **Otwórz jako aplikację internetową**, włącz go. Stuknij **Dodaj**, otwórz ikonę i zaczekaj na załadowanie aplikacji przy połączeniu z internetem. Potem ekran dnia, profile, drużyny i zapisany terminarz można otwierać offline. Oficjalne linki wymagają połączenia. iOS może usunąć dane witryny, np. przy niedoborze miejsca.

## Edycja zdań

Na GitHubie otwórz `po-swojej-stronie/data/hasla.json` i wybierz **Edit**. Dopisz obiekt przed zamykającym nawiasem kwadratowym. Dodaj przecinek między sąsiednimi obiektami.

```json
{ "id": "h121", "text": "Dobre podanie może zacząć się od chwili ciszy." }
```

Użyj nowego identyfikatora dla nowego zdania i zachowaj dotychczasowe identyfikatory przy poprawianiu literówek. Nie powtarzaj tekstów. Każdy profil pamięta identyfikatory wylosowane w bieżącym obiegu. Nowe pozycje dołączają do tego obiegu. Usunięcie zdania wpływa na następne losowania, a już wyświetlone zdanie pozostaje do północy czasu polskiego lub użycia „Pokaż inne”. Jeśli serwer prześle błędny plik, zainstalowana aplikacja użyje ostatniej poprawnej kopii. Po zmianie wystarczy wejść z internetem i odświeżyć stronę.

## Skrót Apple

1. W aplikacji **Przypomnienia** utwórz lub wybierz listę. Może być prywatna albo wspólna. Osoba uruchamiająca skrót potrzebuje prawa dopisywania zadań do tej listy.
2. W aplikacji **Skróty** utwórz skrót, np. **Po swojej stronie**. Dodaj akcję **Pobierz słownik z wejścia** (ang. *Get Dictionary from Input*) i wskaż **Wejście skrótu**.
3. Dla tego samego słownika dodaj odczyt wartości kluczy `title`, `due` i opcjonalnie `list`. Pole `due` zawiera datę ISO 8601 w UTC. Przekształć tę wartość akcją odczytu daty z wejścia (ang. *Get Dates from Input*) i użyj odczytanej daty.
4. Dodaj akcję **Dodaj nowe przypomnienie**. Jako tytuł użyj `title`, w opcjach alertu ustaw datę z `due`, a jako listę wybierz konkretną listę z Przypomnień. Gdy używasz kilku list, dodaj w Skrótach menu lub warunek według pola `list` z osobną akcją dodania dla każdej listy. Pole tekstowe w PWA jest przekazywaną wskazówką i samo nie zmienia listy w Skrótach.
5. W aplikacji wybierz **Przypomnij mi**, wpisz dokładną nazwę skrótu, treść i termin, potem **Uruchom Skrót**. Przy pierwszym uruchomieniu zaakceptuj dostęp do Przypomnień, a wynik sprawdź w wybranej liście. Bez skrótu możesz użyć przycisku **Kopiuj treść**.

## Terminarze i odświeżanie

Dostęp do oficjalnych stron sprawdzono 10 grudnia 2026 r. Chromium potwierdził blokadę CORS dla obu terminarzy przy próbie pobrania ze strony o innym originie.

| Liga | Oficjalne źródło | Stan integracji |
| --- | --- | --- |
| NBA | [Terminarz](https://www.nba.com/schedule), [kluby](https://www.nba.com/teams), [warunki](https://www.nba.com/termsofuse) | Strony zwróciły HTTP 200. Terminarz bez nagłówka CORS dla testowego zewnętrznego originu. Warunki ograniczają dalsze używanie treści, statystyk i wyników. Brak potwierdzonego źródła do dystrybucji terminarza. |
| PLK | [Terminarz](https://plk.pl/terminarz), [kluby](https://plk.pl/druzyny), [warunki](https://plk.pl/polityka-prywatnosci) | Strony zwróciły HTTP 200. Terminarz bez nagłówka CORS dla testowego zewnętrznego originu. Warunki wymagają uprzedniej pisemnej zgody na pobieranie i przetwarzanie do użycia w aplikacji. Oficjalne strony potwierdzają nazwę PGE Basket Liga i listę sezonu 2026/27. |

NBA udostępnia także [oficjalną subskrypcję kalendarza](https://www.nba.com/calendar), która przekierowuje do ECAL. Można jej użyć we własnym kalendarzu. Nie udało się potwierdzić licencji dla publikowania zawartości subskrypcji w tej aplikacji.

Zapisane pliki terminarzy startują puste i mają `updatedAt: null`. Aplikacja podaje linki do oficjalnych terminarzy i pokazuje datę ostatniej udanej aktualizacji po udanym imporcie. Daty z godziną są obliczane dla strefy `Europe/Warsaw`; dzień przy meczu bez godziny również ma znaczenie polskiej daty. Wyświetlane są wyłącznie wyniki i statusy dostarczone w pliku. Filtr „Najbliższe 7 dni” obejmuje dziś i sześć kolejnych polskich dni kalendarzowych.

Po uzyskaniu zgody lub dostępu do licencjonowanego źródła można włączyć przygotowany import:

1. Uzgodnij statyczny adres HTTPS zwracający JSON w formacie poniżej. Jeśli dostawca używa innego formatu lub wymaga klucza, dopisz adapter zgodny z jego warunkami i użyj sekretu GitHub Actions. Szablon korzysta wyłącznie z adresów feedu bez danych logowania.
2. W repozytorium wejdź w **Settings → Secrets and variables → Actions → Variables** i ustaw `PSS_NBA_FEED_URL` albo `PSS_PLK_FEED_URL`. Dodaj `po-swojej-stronie/scripts/pss-schedule.yml` jako `.github/workflows/pss-schedule.yml` w głównym katalogu repozytorium. To konieczne, żeby GitHub wykrył workflow. Ewentualne reguły ochrony gałęzi muszą pozwalać na zapis przez workflow.
3. W **Actions** uruchom **Po swojej stronie - terminarze** przez **Run workflow**. Harmonogram przewiduje trzy uruchomienia dziennie. Każda liga odświeża się niezależnie. Nieudana próba zachowuje poprzedni plik i datę, a zadanie sygnalizuje błąd. Szablon aktualizuje pliki w repozytorium bez konfigurowania hostingu.
4. Przy zmianie sezonu sprawdź listy klubów i nazwę sponsorską. Zaktualizuj `teams.json` i pole `season` w pliku ligi przed włączeniem importu dla nowego sezonu.

Przykładowy format wejściowy z fikcyjnym meczem. Identyfikatory klubów pochodzą z `data/teams.json`.

```json
{
  "league": "nba",
  "season": "2026/27",
  "games": [
    {
      "id": "test-001",
      "league": "nba",
      "home": "nba-bulls",
      "away": "nba-knicks",
      "day": "2026-12-11",
      "start": "2026-12-10T23:30:00Z",
      "status": "scheduled"
    }
  ]
}
```

Użyj `start: null`, jeśli źródło podało dzień, ale bez godziny. Dozwolone statusy to `scheduled`, `final`, `postponed`, `cancelled`. Dla `final` podaj `homeScore` i `awayScore`. Jeden plik zawiera pełny zestaw, który chcesz wyświetlać dla danej ligi; udany import zastępuje jego poprzednią zawartość.

## Testy

Uruchom `npm test` w katalogu aplikacji. Sprawdzane są cykl zdań, aktualizacja puli, migracja starszego zapisu, strefa Warszawy, dane przekazywane do Skrótów oraz udany zapis i zachowanie danych przy błędzie źródła.

Test przeglądarkowy `node tests/browser.cjs` wymaga Playwrighta i działającego podglądu. Możesz wskazać moduł przez `PSS_PLAYWRIGHT`, plik Chromium przez `PSS_CHROMIUM` i adres przez `PSS_TEST_URL`. Testuje zapis profili, odhaczenia, edycję, Start Lublin, odświeżenie offline i filtrowanie przykładowego meczu NBA po północy. Instalacja PWA w Safari i tworzenie przypomnienia w iOS wymagają sprawdzenia na iPhonie.
