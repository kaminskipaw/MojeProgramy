# Mój pomocnik — integracja kont (wersja testowa)
- Frontend pozostaje statyczny; klucz publishable celowo jest publiczny. Nie należy dodawać kluczy secret/service_role ani hasła do bazy.
- Baza: osobny projekt Supabase we Frankfurcie, tabela helper_profiles z RLS. Polityki pozwalają tylko właścicielowi wiersza. Migration SQL znajduje się obok.
- Budowanie dołączonej biblioteki: w tym folderze npm ci, następnie npm run build.
- Przed publikacją: utwórz OAuth client typu Web application w projekcie Google Cloud, z zakresem tylko openid/email/profile; dodaj callback Supabase i adres aplikacji. W Supabase skonfiguruj Google provider, Site URL i Redirect URLs. Wyłącz dostawcę Email, pozostaw Google; nie potrzeba SMTP ani haseł.
- Przetestuj oba konta na różnych urządzeniach, pierwsze logowanie, ponowne logowanie, wylogowanie i konflikty wersji. Przetestuj offline. Profil gościa pozostaje na urządzeniu, jego import wymaga decyzji użytkownika.
- Sesja konta i oczekujące zmiany są przechowywane w pamięci danego okna; nie zamykaj okna podczas synchronizacji. Na wspólnym urządzeniu wyloguj się. Dla długiej sesji PWA rozważ odrębną domenę aplikacji, aby odseparować tokeny od innych programów.
- Przed publicznym uruchomieniem potrzebna informacja o prywatności i ścieżka usuwania konta/danych.

- Test na wersji hostowanej: logowanie Google jest dostępne również pod zwykłym adresem. Tryb lokalny pozostaje niezależny; przed wpisywaniem rzeczywistych danych potwierdź pełne logowanie i synchronizację.
