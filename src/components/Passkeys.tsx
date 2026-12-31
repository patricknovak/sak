// Passkeys (src/lib/passkeys.ts, docs/DEVELOPMENT.md §9.85): the sign-in page's "Sign in with a passkey" and the
// profile's card to add one on this device and remove old ones. Both are nothing at all until passkeys are switched
// on for the project. Never a submit inside a <form>: each is a plain button.
import { useEffect, useState } from 'react';
import { Fingerprint, Trash2 } from 'lucide-react';
import { useLeague } from '../lib/store';
import { isGuestEmail } from '../lib/guest';
import { passkeyAdd, passkeyList, passkeyRemove, passkeySignIn, passkeysOn, type Passkey } from '../lib/passkeys';
import { Spinner, useToast } from './ui';
import { thisDevice } from '../lib/platform';
import { useHolding } from './Held';

// null until the project has said whether it has passkeys on
function useOn() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => { let live = true; passkeysOn().then((v) => { if (live) setOn(v); }, () => { if (live) setOn(false); }); return () => { live = false; }; }, []);
  return on;
}

export function PasskeyButton({ onError, className = '' }: { onError?: (m: string) => void; className?: string }) {
  const on = useOn();
  const [busy, setBusy] = useState(false);
  if (!on) return null;
  const go = async () => {
    setBusy(true);
    try { await passkeySignIn(); } catch (e) { onError?.((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <button type="button" disabled={busy} onClick={go} className={`relative flex w-full items-center justify-center gap-2.5 rounded-2xl bg-white/[.08] px-4 py-3 text-[15px] font-semibold text-white ring-1 ring-white/15 transition hover:bg-white/[.12] active:scale-[.99] disabled:opacity-70 ${className}`}>
      {busy ? <Spinner /> : <Fingerprint className="h-[18px] w-[18px] text-gold" />}Sign in with a passkey
    </button>
  );
}

const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');

export function PasskeyCard() {
  const { session } = useLeague();
  const toast = useToast();
  const on = useOn();
  const [list, setList] = useState<Passkey[] | null>(null);
  const [listed, setListed] = useState(false);   // asked, whether or not it came back
  const [busy, setBusy] = useState('');
  const guest = isGuestEmail(session?.user?.email);
  useEffect(() => {
    if (!on || guest) return;
    let live = true;
    passkeyList().then((l) => { if (live) { setList(l); setListed(true); } }, () => { if (live) { setList(null); setListed(true); } });
    return () => { live = false; };
  }, [on, guest]);
  // whether there is a card, and how many passkeys it lists, are both asked: the page waits for them (§9.192)
  useHolding(on === null || (on && !guest && !listed));
  // a seat joined with just a name has no email to fall back on: it adds one first (KeepSeat), then a passkey
  if (!on || guest || list === null) return null;
  const add = async () => {
    if (busy) return;
    setBusy('add');
    try {
      const made = await passkeyAdd();
      if (made) { setList(await passkeyList().catch(() => [...list, made])); toast('Passkey added. Next time, sign in with it.'); }
    } catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(''); }
  };
  const remove = async (p: Passkey) => {
    if (busy) return;
    setBusy(p.id);
    try { await passkeyRemove(p.id); setList(list.filter((x) => x.id !== p.id)); toast('Passkey removed'); }
    catch (e) { toast((e as Error).message, 'err'); } finally { setBusy(''); }
  };
  return (
    <div className="card mt-2 overflow-hidden">
      <div className="flex items-start gap-3 px-3 pb-2 pt-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold"><Fingerprint className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-bold">Passkeys</div>
          <p className="mt-0.5 text-xs leading-snug text-mute">Sign in with Face ID, a fingerprint or your screen lock instead of a password. The key stays on your {thisDevice()} or in your password manager; we keep only its public half.</p>
        </div>
      </div>
      {list.length > 0 && (
        <ul className="divide-y divide-white/[.06] border-t border-white/[.06]">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold">{p.friendly_name || 'Passkey'}</span>
                <span className="mt-0.5 block text-xs text-mute">Added {day(p.created_at)}{p.last_used_at ? ` · last used ${day(p.last_used_at)}` : ''}</span>
              </span>
              <button type="button" aria-label={`Remove ${p.friendly_name || 'passkey'}`} disabled={!!busy} onClick={() => remove(p)} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white/60 hover:bg-white/[.06] hover:text-rose-300 disabled:opacity-50">
                {busy === p.id ? <Spinner /> : <Trash2 className="h-4 w-4" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="border-t border-white/[.06] p-3">
        <button type="button" className="btn-ghost w-full" disabled={!!busy} onClick={add}>{busy === 'add' ? <Spinner /> : list.length ? 'Add a passkey on this device' : 'Set up a passkey on this device'}</button>
      </div>
    </div>
  );
}
