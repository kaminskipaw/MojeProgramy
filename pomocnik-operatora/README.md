# Pomocnik operatora

Polskojęzyczne narzędzie do szacowania kubatury i wywozu, obliczania wymiarów hałdy oraz przygotowania danych do odprawy BHP.

## Uruchomienie

Otwórz `index.html` w przeglądarce. Kalkulatory i schematy działają bez instalacji i zaplecza serwerowego. Aby przetestować działanie offline, udostępnij katalog przez HTTPS lub uruchom na własnym komputerze:

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

Otwórz `http://localhost:3000` i poczekaj na komunikat „Gotowa do pracy offline”. Od tej chwili można zamknąć kartę i wrócić na ten sam adres bez połączenia. Pamięć offline pozostaje dostępna, dopóki przeglądarka przechowuje dane witryny. Dostęp do zewnętrznych źródeł wymaga sieci. Notatka o kablu jest przechowywana w przeglądarce w obrębie tego samego adresu. Początkowe liczby w kalkulatorach są przykładowe.

## Testy

W katalogu aplikacji uruchom `node calculations.test.js`. Testy obejmują wykop, obydwa limity wywrotki, obydwa tryby hałdy, granice napięć i komunikaty BHP.

Podstawa prawna: [Dz.U. 2003 nr 47 poz. 401](https://eli.gov.pl/eli/DU/2003/401/ogl), w szczególności § 55, § 143–144 i § 158. Wyniki badań kątów dla konkretnych próbek: [USBR HYD-299](https://www.usbr.gov/tsc/techreferences/hydraulics_lab/pubs/HYD/HYD-299.pdf#page=19).
