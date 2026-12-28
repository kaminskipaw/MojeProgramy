# Mój pomocnik

[▶ Uruchom aplikację](https://programy.kaminskipawel.pl/moj-pomocnik/)

Polska aplikacja PWA z trybem gościa i opcjonalnym kontem Google. Działa na statycznym hostingu HTTPS. Tryb lokalny nie wymaga konta, API AI ani serwera aplikacji. Pseudonimy, ulubione, opcje i odhaczenia zapisuje w przeglądarce. Wyczyszczenie danych witryny usuwa profil. Profile gościa na różnych urządzeniach są niezależne; konto Google pozwala synchronizować własny profil. Po aktualizacji z poprzedniej wersji aplikacja przenosi ostatnio używany profil razem z jego historią, listą i ulubionymi. Stary zapis obu profili pozostaje w przeglądarce.

Otwarcia aplikacji online są zliczane w [panelu GoatCounter](https://skrzydlaty.goatcounter.com/) pod ścieżką `/moj-pomocnik/`. Przejścia między zakładkami nie są osobnymi odsłonami. Licznik nie dostaje treści notatek, pseudonimów ani parametrów adresu.

## Konto Google (test)

Przycisk korzysta z oficjalnej biblioteki Google Identity Services, ładowanej dopiero po otwarciu okna logowania. Google wydaje token ID; Supabase sprawdza jego podpis, odbiorcę, ważność i jednorazową wartość nonce (SHA-256). Nie następuje wymiana kodu OAuth przez callback Supabase. Publiczny identyfikator klienta Google i klucz publishable są w account-config.js; żaden sekret nie trafia do repozytorium. W Google Cloud dopuszczona musi być domena https://programy.kaminskipawel.pl jako Authorized JavaScript origin. W Supabase dostawca Google musi być aktywny z tym samym Client ID. Nie należy wyłączać kontroli nonce.

Dane konta są oddzielone od profilu lokalnego przez polityki RLS. Sesja jest przechowywana w obrębie karty, dlatego zamknięcie karty może wymagać ponownego logowania. Profil gościa można przenieść wyłącznie na wyraźne polecenie. Wersja kont jest testowa; przed użyciem prawdziwych danych sprawdź logowanie i synchronizację na dwóch urządzeniach.

## Uruchomienie lokalne i iPhone

W katalogu nadrzędnym uruchom `python3 -m http.server 3000` i otwórz `http://localhost:3000/moj-pomocnik/`. Service worker wymaga HTTPS lub localhost. Otwarcie samego pliku HTML z dysku nie obsługuje instalacji.

Na iPhonie otwórz adres HTTPS w Safari. Wybierz **Udostępnij → Do ekranu początkowego**. Jeśli widzisz przełącznik **Otwórz jako aplikację internetową**, włącz go. Stuknij **Dodaj**, otwórz ikonę i zaczekaj na załadowanie aplikacji przy połączeniu z internetem. Potem ekran dnia, profile, drużyny i zapisany terminarz można otwierać offline. Oficjalne linki wymagają połączenia. iOS może usunąć dane witryny, np. przy niedoborze miejsca.

## Notatka i pogoda

Notatka i miasto zapisują się w profilu w tej przeglądarce. Prognoza jest pobierana na nowo po otwarciu, zmianie miasta i powrocie po ponad 15 minutach w tle. Dostęp offline obejmuje ostatnią poprawną prognozę dla aktualnego miasta i jego dzisiejszej daty, z godziną zapisu. Dane godzinowe pochodzą z [Open-Meteo](https://open-meteo.com/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), a wyniki wyszukiwania miast z [GeoNames](https://www.geonames.org/) przez geokodowanie Open-Meteo. [Bezpłatny endpoint](https://open-meteo.com/en/terms) jest przeznaczony do użytku niekomercyjnego. Zapytania zawierają wpisaną nazwę miasta przy wyszukiwaniu oraz współrzędne wybranego miasta przy prognozie. Rady są obliczane w przeglądarce dla godzin 06:00–10:59 oraz 12:00–17:59 miejscowego czasu miasta.

## Edycja zdań dnia

Edytuj [moj-pomocnik/data/hasla.json](data/hasla.json). To plik publikowany przez GitHub Pages pod ścieżką `/moj-pomocnik/data/hasla.json`. Dodaj obiekt do tablicy przed nawiasem kwadratowym zamykającym plik. Pamiętaj o przecinku między sąsiednimi obiektami.

```json
{
  "id": "h361",
  "text": "Dobre podanie może zacząć się od chwili ciszy.",
  "topic": "sport",
  "explanation": "Zanim podasz, popatrz, gdzie kolega będzie mógł odebrać piłkę."
}
```

Użyj nowego, unikalnego `id` dla nowego zdania i zachowaj dotychczasowe identyfikatory przy poprawianiu literówek. Wpisz prostą nazwę tematu, np. `przyjazn`, `pomoc`, `granice` lub `ciekawosc`. Zachowaj przynajmniej 365 wpisów, unikalne teksty i wyjaśnienie w każdym wpisie. Do zweryfikowanego cytatu możesz dodać obiekt `source` z polami `author` (autor), `title` (tytuł utworu), `url` (adres HTTPS potwierdzający cytat) i opcjonalnie `biography` (osobny adres HTTPS biografii). Podczas cytowania zachowaj brzmienie źródła i sprawdź prawa do użycia.

Aplikacja sprawdza aktualny plik w tle i zapisuje tylko poprawną pulę. Przed pierwszym udanym pobraniem oraz w razie utraty zapisanej kopii używa puli startowej w `data/hasla-start.json`, buforowanej przez service workera. Do zwykłej edycji wystarczy zmienić `hasla.json`. Zdanie już pokazane tego dnia i jego wyjaśnienie pozostają zapisane. Kolejne losowania korzystają z odświeżonej puli i tej samej historii obejrzanych identyfikatorów.

## Listy i przypomnienia

Na ekranie **Dzisiaj** wybierz **Dodaj listę +**. Podaj nazwę, dodaj pozycje i zapisz. Każda lista ma własne odhaczenia oraz przycisk **Przypomnij mi**. Ustaw treść, termin i nazwę docelowej listy w Apple Przypomnieniach, a następnie wybierz **Zapisz ustawienia**. To zapamiętuje formularz. Zadanie tworzy się po uruchomieniu skonfigurowanego Skrótu Apple. Dotychczasowa lista, odhaczenia i ustawiony wcześniej cel w Apple Przypomnieniach przenoszą się do nowej wersji. Nazwa zainstalowanego Skrótu pozostaje wspólna dla list i nie zmienia się przy zmianie nazwy aplikacji.

## Skrót Apple

1. W aplikacji **Przypomnienia** utwórz lub wybierz listę. Może być prywatna albo wspólna. Osoba uruchamiająca skrót potrzebuje prawa dopisywania zadań do tej listy.
2. W aplikacji **Skróty** utwórz skrót, np. **Mój pomocnik**. Dodaj akcję **Pobierz słownik z wejścia** (ang. *Get Dictionary from Input*) i wskaż **Wejście skrótu**.
3. Dla tego samego słownika dodaj odczyt wartości kluczy `title`, `due` i opcjonalnie `list`. Pole `due` zawiera datę ISO 8601 w UTC. Przekształć tę wartość akcją odczytu daty z wejścia (ang. *Get Dates from Input*) i użyj odczytanej daty.
4. Dodaj akcję **Dodaj nowe przypomnienie**. Jako tytuł użyj `title`, w opcjach alertu ustaw datę z `due`, a jako listę wybierz konkretną listę z Przypomnień. Gdy używasz kilku list, dodaj w Skrótach menu lub warunek według pola `list` z osobną akcją dodania dla każdej listy. Pole tekstowe w PWA jest przekazywaną wskazówką i samo nie zmienia listy w Skrótach.
5. W aplikacji wybierz **Przypomnij mi**, wpisz dokładną nazwę skrótu, treść i termin, potem **Uruchom Skrót**. Przy pierwszym uruchomieniu zaakceptuj dostęp do Przypomnień, a wynik sprawdź w wybranej liście. Bez skrótu możesz użyć przycisku **Kopiuj treść**.

## Mapa NBA

Mapa obejmuje 48 kontynentalnych stanów USA i południową Kanadę. Kropki oznaczają okolice hal domowych. Kolory odpowiadają dywizjom, które sprawdzono 11 grudnia 2026 r. na [oficjalnej liście NBA](https://www.nba.com/teams) dla sezonu 2026/27. Mapa podaje istniejące identyfikatory w `data/nba-map.json`, a nazwy i miasta pobiera z kart klubów. Współrzędne punktów w pliku podano w układzie SVG. Kontury państw, granice administracyjne i jeziora opracowano na podstawie [Natural Earth 1:50 mln, domena publiczna](https://www.naturalearthdata.com/about/terms-of-use/). Kolory punktów nie oznaczają granic terytorialnych.

Na małym ekranie sąsiadujące punkty łączą się w znacznik z liczbą drużyn. Dotknięcie go pokazuje listę klubów pod mapą. Przyciski + i − pozwalają zmienić skalę, a powiększoną mapę można przesuwać w jej obrębie. Aplikacja przechowuje pliki mapy offline.

## Terminarze i odświeżanie

Mecze i wyniki obu lig aplikacja pobiera z [udokumentowanego API SportScore](https://sportscore.com/developers/) bez klucza. Łączy odpowiedzi drużyn, usuwa powtórki i wyświetla zakończone spotkania z wynikiem podanym przez dostawcę. Wskazuje ostatnią aktualizację i korzysta z ostatniej kopii offline lub przy awarii. Dane mogą być niekompletne lub opóźnione. Widok zawiera wymagany link „Powered by SportScore”.

[Oficjalny terminarz NBA](https://www.nba.com/schedule), [subskrypcja NBA do prywatnego kalendarza](https://www.nba.com/calendar) i [terminarz PLK](https://plk.pl/terminarz) są nadal dostępne jako linki. Mecze z podaną godziną są przeliczane na strefę Europe/Warsaw. „Najbliższe 7 dni” obejmuje dziś i sześć następnych dni, a wyniki z ostatnich 7 dni obejmują dziś i sześć poprzednich.

### Alternatywne źródła

- **NBA:** [BALLDONTLIE](https://nba.balldontlie.io/) dokumentuje endpoint z zakończonymi i planowanymi meczami. Jego [warunki](https://www.balldontlie.io/terms) zezwalają na prezentację pobranych danych z zastrzeżeniem praw osób trzecich. Żądanie bez klucza zwróciło HTTP 401. Importer ogranicza zakres do około dwóch tygodni wokół bieżącej daty i zapisuje tylko informacje potrzebne do wyświetlenia meczów. Nie używa kursów ani innych danych bukmacherskich. Zachowuje wyniki tylko dla meczów oznaczonych jako zakończone. Test importera korzystał z próbki zgodnej z dokumentacją. Nie pobrano autoryzowanych danych produkcyjnych.
- **PGE Basket Liga:** [API-Sports](https://api-sports.io/terms) nie daje licencji na publikację pobranych danych. [TheSportsDB](https://www.thesportsdb.com/docs_terms_of_use.php) opisuje plany publikacji, ale nie udało się potwierdzić kompletnego terminarza obecnego sezonu PLK. [Sportradar](https://developer.sportradar.com/basketball/reference/global-basketball-overview) udostępnia komercyjny pakiet Global Basketball, którego dostęp i warunki zależą od umowy. W aplikacji jest bezpośredni link do wyników i terminarza PLK.

### Jak włączyć aktualizację po uzyskaniu dostępu

1. **NBA przez BALLDONTLIE:** w repozytorium wejdź w **Settings → Secrets and variables → Actions → Secrets** i dodaj `PSS_NBA_API_KEY` z własnym kluczem. Wpisz go wyłącznie jako sekret. Strona i publiczne pliki go nie odczytują.
2. **Alternatywny feed NBA albo PLK:** jeśli dostawca wyrazi zgodę na publikację, w **Variables** możesz podać `PSS_NBA_FEED_URL` albo `PSS_PLK_FEED_URL` z adresem statycznego JSON opisanego niżej. W NBA dedykowany klucz ma pierwszeństwo przed tą zmienną.
3. Umieść kopię `moj-pomocnik/scripts/pss-schedule.yml` jako `.github/workflows/pss-schedule.yml`. W **Actions** uruchom **Mój pomocnik - terminarze** przez **Run workflow**. Szablon przewiduje trzy uruchomienia dziennie. Każda liga odświeża się niezależnie. Nieudana próba zachowuje poprzedni plik i datę. Workflow potrzebuje uprawnień do zapisu danych i rozpoczęcia publikacji GitHub Pages w bieżącym trybie tego repozytorium.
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
