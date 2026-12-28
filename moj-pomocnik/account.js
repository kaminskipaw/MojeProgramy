import { createClient } from './vendor/supabase.js';
import { newProfile, restoreProfile } from './core.js';
import { url, publishableKey } from './account-config.js';

const clone = value => JSON.parse(JSON.stringify(value));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const redirectTo = location.origin + location.pathname;
// The session is tab-specific. Only the PKCE verifier needs to survive
// opening a confirmation/recovery link from an email in a different tab.
const authStorage = {
  getItem(key) { return (key.endsWith('-code-verifier') ? localStorage : sessionStorage).getItem(key); },
  setItem(key, value) { (key.endsWith('-code-verifier') ? localStorage : sessionStorage).setItem(key,value); },
  removeItem(key) { (key.endsWith('-code-verifier') ? localStorage : sessionStorage).removeItem(key); }
};
const client = createClient(url, publishableKey, { auth: {
  flowType: 'pkce', persistSession: true, autoRefreshToken: true,
  detectSessionInUrl: true, storage: authStorage,
  storageKey: 'moj-pomocnik-auth-v1'
} });

const validProfile = data => data && typeof data === 'object' &&
  Array.isArray(data.lists) && data.lists.every(l => l && typeof l.id === 'string' &&
    typeof l.title === 'string' && Array.isArray(l.items) && l.items.every(i => i && typeof i.id === 'string' && typeof i.text === 'string') &&
    l.reminder && typeof l.reminder === 'object') &&
  data.quote && typeof data.quote === 'object' && data.filters && typeof data.filters === 'object' &&
  Array.isArray(data.favorites) && typeof data.name === 'string';
const safe = data => {
  if (!validProfile(data)) throw Error('Nieprawidłowy format danych.');
  return restoreProfile(clone(data), null);
};
const message = error => {
  if (error?.code === 'invalid_credentials') return 'Nieprawidłowy e-mail lub hasło.';
  if (error?.code === 'email_not_confirmed') return 'Najpierw potwierdź adres e-mail.';
  if (error?.code === 'over_email_send_rate_limit') return 'Za dużo prób wysłania wiadomości. Spróbuj później.';
  if (error?.code === 'weak_password') return 'Użyj silniejszego hasła.';
  return 'Operacja nie powiodła się. Sprawdź połączenie i spróbuj ponownie.';
};

export function setupAccount({ getGuest, onProfile, onLoading, onStatus }) {
  const button = document.querySelector('#cloud-account');
  const dialog = document.querySelector('#account-dialog');
  const content = dialog.querySelector('#account-content');
  const status = dialog.querySelector('#account-status');
  let user = null, ready = false, revision = null, base = null, current = null, conflict = null;
  let timer, loading = false, inFlight = null, generation = 0, recovery = false, canImport = false;
  const cacheKey = id => 'moj-pomocnik-account-draft-v1:' + id;
  let lastStatus = '';
  function notify(text) {
    lastStatus = text;
    status.textContent = text;
    onStatus(user ? text : '');
  }
  function cache() {
    if (!user || !current || !ready) return;
    try { sessionStorage.setItem(cacheKey(user.id), JSON.stringify({ profile: current, base, revision })); }
    catch { notify('Brak miejsca na lokalną kopię; nie zamykaj aplikacji przed synchronizacją.'); }
  }
  function persist(profile) {
    if (!ready || !user) return;
    current = clone(profile);
    cache();
    if (same(current, base) || conflict) return;
    notify('Zmiany oczekują na synchronizację.');
    clearTimeout(timer);
    timer = setTimeout(() => { void flush(); }, 900);
  }
  async function getRemote(id) {
    const { data, error } = await client.from('helper_profiles').select('profile,revision').eq('user_id', id).maybeSingle();
    if (error) throw error;
    if (data) safe(data.profile);
    return data;
  }
  async function flush() {
    clearTimeout(timer);
    if (!user || !ready || !current || conflict || !navigator.onLine) return false;
    if (inFlight) return inFlight;
    if (same(current, base) && revision !== null) return true;
    const id = user.id, stamp = generation, snapshot = clone(current), expected = revision;
    inFlight = (async () => {
      try {
        const query = expected === null
          ? client.from('helper_profiles').insert({ user_id:id, profile:snapshot, revision:1 }).select('revision').single()
          : client.from('helper_profiles').update({ profile:snapshot, revision:expected+1, updated_at:new Date().toISOString() })
              .eq('user_id',id).eq('revision',expected).select('revision').maybeSingle();
        const { data, error } = await query;
        if (stamp !== generation || user?.id !== id) return false;
        if (error && error.code !== '23505') throw error;
        if (!data) {
          const remote = await getRemote(id);
          if (stamp !== generation || user?.id !== id) return false;
          conflict = remote ?? { profile:newProfile(), revision:null };
          notify('Zmiany z innego urządzenia: wybierz, którą wersję zachować.');
          draw();
          return false;
        }
        revision = data.revision;
        base = snapshot;
        cache();
        notify(same(current, base) ? 'Zsynchronizowano.' : 'Zmiany oczekują na synchronizację.');
        return true;
      } catch {
        if (stamp === generation) notify('Nie udało się zapisać w chmurze. Kopia pozostaje w otwartym oknie.');
        return false;
      }
    })();
    const result = await inFlight;
    if (stamp === generation) {
      inFlight = null;
      if (result && !same(current, base)) void flush();
    }
    return result;
  }
  async function pull() {
    if (!user || !ready || conflict || !navigator.onLine) return;
    if (inFlight || !same(current, base) || revision === null) { await flush(); return; }
    const id=user.id, stamp=generation;
    try {
      const remote = await getRemote(id);
      if (stamp !== generation || user?.id !== id || !same(current,base) || inFlight) return;
      if (remote && remote.revision !== revision) {
        revision=remote.revision; base=safe(remote.profile); current=clone(base);
        cache(); onProfile(current); notify('Pobrano dane z chmury.');
      }
    } catch { notify('Nie udało się sprawdzić nowych danych.'); }
  }
  async function enter(next) {
    const stamp=++generation;
    clearTimeout(timer); inFlight=null; conflict=null; ready=false; user=next; revision=null; base=null; current=null;
    button.textContent = next ? 'Moje konto' : 'Zaloguj / załóż konto';
    if (!next) {
      loading=false;
      onLoading(false); onProfile(getGuest()); notify(''); draw(); return;
    }
    loading=true; onLoading(true); onProfile(newProfile()); notify('Wczytuję profil…'); draw();
    let local=null;
    try { local=JSON.parse(sessionStorage.getItem(cacheKey(next.id))); } catch {}
    try {
      const remote = await getRemote(next.id);
      if (stamp!==generation) return;
      const snapshot=remote ? safe(remote.profile) : newProfile();
      revision=remote?.revision ?? null;
      base=remote ? clone(snapshot) : null;
      current=clone(snapshot);
      canImport=!remote;
      if (local && validProfile(local.profile) && !same(local.profile,local.base)) {
        current=safe(local.profile);
        if (local.revision !== revision) conflict=remote ?? { profile:newProfile(),revision:null };
      }
      ready=true; loading=false; onLoading(false); cache(); onProfile(current);
      notify(conflict ? 'Konflikt synchronizacji: wybierz wersję w Moje konto.' : 'Profil gotowy.');
      if (!conflict) void flush();
    } catch {
      if (stamp!==generation) return;
      if (local && validProfile(local.profile)) {
        try {
          current=safe(local.profile); base=local.base !== null ? safe(local.base) : null; revision=local.revision; ready=true;
          loading=false; onLoading(false); onProfile(current); notify('Offline: używasz kopii z tego okna.');
        } catch { notify('Nie można wczytać lokalnej kopii.'); }
      } else {
        notify('Nie można wczytać danych konta. Sprawdź internet i wybierz Ponów.');
      }
    }
    draw();
  }
  function draw() {
    if (recovery) {
      content.innerHTML='<form id="cloud-form"><label>Nowe hasło<input type="password" name="password" minlength="12" required autocomplete="new-password"></label><button class="button" value="newPassword" type="submit">Zapisz nowe hasło</button></form>';
    } else if (user) {
      content.innerHTML='<p id="account-email" class="muted"></p><p>Twój profil, notatki, listy i ustawienia synchronizują się z chmurą. Na tym urządzeniu profil gościa pozostaje osobno.</p>'+
        (conflict ? '<div class="panel"><h3>Dwie różne wersje profilu</h3><p>Inne urządzenie zapisało zmiany. Pobierz kopię tej wersji, zanim wybierzesz jedną z nich.</p><div class="row"><button type="button" class="button subtle" data-action="export">Pobierz kopię moich danych</button><button type="button" class="button subtle" data-action="remote">Wczytaj chmurę</button><button type="button" class="button" data-action="local">Zachowaj tę wersję</button></div></div>' :
          '<div class="row"><button class="button subtle" type="button" data-action="sync">'+(ready?'Synchronizuj teraz':'Ponów')+'</button>'+
          (ready && canImport ? '<button class="button subtle" type="button" data-action="import">Przenieś dane z tego urządzenia</button>' : '')+'</div>')+
        '<div class="row">'+(ready?'<button class="button subtle" type="button" data-action="export">Pobierz kopię danych</button>':'')+'<button class="button subtle" type="button" data-action="logout">Wyloguj</button></div>';
      content.querySelector('#account-email').textContent=user.email??'';
    } else {
      content.innerHTML='<p>Załóż konto lub zaloguj się, aby korzystać z tych samych danych na różnych urządzeniach. Możesz również dalej używać aplikacji bez konta.</p><form id="cloud-form"><label>E-mail<input type="email" name="email" required autocomplete="email" maxlength="254"></label><label>Hasło<input name="password" type="password" autocomplete="current-password"></label><div class="row"><button type="submit" class="button" value="login">Zaloguj</button><button type="submit" class="button subtle" value="signup">Załóż konto</button><button type="submit" class="text-btn" value="reset">Nie pamiętam hasła</button></div><small>Rejestracja wymaga hasła co najmniej 12 znaków i potwierdzenia adresu e-mail. Konto zapisuje dane profilu w Supabase.</small></form>';
    }
    status.textContent=lastStatus;
  }
  function exportDraft() {
    if (!current) return;
    const objectURL=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));
    const a=document.createElement('a'); a.href=objectURL; a.download='moj-pomocnik-kopia.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(objectURL),1000);
  }
  dialog.addEventListener('submit',async e=>{
    if(e.target.id!=='cloud-form')return;
    e.preventDefault();
    const data=new FormData(e.target), action=e.submitter?.value??'login';
    const email=String(data.get('email')??'').trim(), password=String(data.get('password')??'');
    if ((action==='signup'||action==='newPassword') && password.length<12) { notify('Hasło musi mieć co najmniej 12 znaków.'); return; }
    if (action==='login'&&!password) { notify('Wpisz hasło.'); return; }
    const controls=[...e.target.querySelectorAll('button')]; controls.forEach(x=>x.disabled=true);
    notify('Chwileczkę…');
    try {
      let result;
      if(action==='signup')result=await client.auth.signUp({email,password,options:{emailRedirectTo:redirectTo}});
      else if(action==='reset')result=await client.auth.resetPasswordForEmail(email,{redirectTo});
      else if(action==='newPassword')result=await client.auth.updateUser({password});
      else result=await client.auth.signInWithPassword({email,password});
      if(result.error){ notify(message(result.error)); return; }
      if(action==='signup')notify('Sprawdź pocztę i potwierdź adres e-mail.');
      else if(action==='reset')notify('Jeśli konto istnieje, otrzymasz link do zmiany hasła.');
      else if(action==='newPassword'){ recovery=false; draw(); notify('Hasło zmienione.'); }
      else notify('Logowanie zakończone. Wczytuję profil…');
    }catch{notify('Nie można połączyć się z serwerem.');}
    finally{controls.forEach(x=>x.disabled=false);}
  });
  dialog.addEventListener('click',async e=>{
    const action=e.target.closest('button')?.dataset.action;
    if(!action||!user)return;
    if(action==='export'){exportDraft();return;}
    if(action==='sync'){
      if(!ready){await enter(user);return;}
      if(conflict)return;
      if(same(current,base)&&revision!==null)await pull();else await flush();
      return;
    }
    if(action==='import'&&ready&&canImport&&!conflict){
      if(!confirm('Skopiować obecne notatki, listy i ustawienia gościa na to konto, zastępując nowy profil?'))return;
      canImport=false;
      current=safe(getGuest()); onProfile(current); cache(); draw(); await flush(); return;
    }
    if((action==='remote'||action==='local')&&conflict){
      if(!confirm(action==='remote'?'Zastąpić bieżącą wersję tą zapisaną w chmurze?':'Nadpisać wersję w chmurze bieżącą wersją?'))return;
      const chosen=conflict; conflict=null; revision=chosen.revision; base=revision===null?null:safe(chosen.profile);
      if(action==='remote'){current=safe(chosen.profile);onProfile(current);}
      cache();draw();await flush();return;
    }
    if(action==='logout'){
      const id=user.id;
      if(ready&&(!same(current,base)||revision===null)){
        await flush();
        if(!same(current,base)||conflict){notify('Najpierw zsynchronizuj zmiany albo pobierz ich kopię. Wylogowanie wstrzymane.');return;}
      }
      const result=await client.auth.signOut({scope:'local'});
      if(result.error){notify('Nie udało się wylogować.');return;}
      sessionStorage.removeItem(cacheKey(id)); recovery=false; dialog.close();
    }
  });
  button.addEventListener('click',()=>{draw();dialog.showModal();});
  dialog.querySelector('#account-close').addEventListener('click',()=>dialog.close());
  client.auth.onAuthStateChange((event,session)=>{
    setTimeout(()=>{
      if(event==='PASSWORD_RECOVERY'){recovery=true;draw();if(!dialog.open)dialog.showModal();}
      const next=session?.user??null;
      if(next?.id!==user?.id)void enter(next);
      else if(event==='INITIAL_SESSION'&&!next){draw();}
    },0);
  });
  window.addEventListener('online',()=>{if(user&&!ready)void enter(user);else void pull();});
  window.addEventListener('focus',()=>{if(user&&ready&&!document.activeElement?.matches('input,textarea,select'))void pull();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&user&&ready&&!same(current,base))void flush();});
  window.addEventListener('beforeunload',event=>{
    if(user&&ready&&!same(current,base)){event.preventDefault();event.returnValue='';}
  });
  draw();
  return { get signedIn(){return !!user;}, get loading(){return loading;}, persist, status:()=>lastStatus };
}
