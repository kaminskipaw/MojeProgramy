# Mój pomocnik — integracja kont (wersja testowa)
- Frontend pozostaje statyczny; klucz publishable celowo jest publiczny. Nie należy dodawać kluczy secret/service_role ani hasła do bazy.
- Baza: osobny projekt Supabase we Frankfurcie, tabela helper_profiles z RLS. Polityki pozwalają tylko właścicielowi wiersza. Migration SQL znajduje się obok.
- Budowanie dołączonej biblioteki: w tym folderze npm ci, następnie npm run build.
- Przed publikacją: skonfiguruj Site URL i Redirect URLs do rzeczywistego adresu aplikacji, włącz weryfikację e-mail, bezpieczne hasła, rate limits, CAPTCHA w razie potrzeby, własny SMTP (potwierdzanie adresu i reset hasła). Nie wyłączaj potwierdzania adresu w produkcji.
- Przetestuj oba konta na różnych urządzeniach, rejestrację, reset hasła, wylogowanie i konflikty wersji. Przetestuj offline. Profil gościa pozostaje na urządzeniu, jego import wymaga decyzji użytkownika.
- Sesja konta i oczekujące zmiany są przechowywane w pamięci danego okna; nie zamykaj okna podczas synchronizacji. Na wspólnym urządzeniu wyloguj się. Dla długiej sesji PWA rozważ odrębną domenę aplikacji, aby odseparować tokeny od innych programów.
- Przed publicznym uruchomieniem potrzebna informacja o prywatności i ścieżka usuwania konta/danych.
