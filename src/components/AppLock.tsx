import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { PRODUCT } from '../lib/brand';
import { lockAvailable, lockHere, lockOn, lockVerify, lockWord, setLockOn, type LockKind } from '../lib/appLock';
import { useLeague } from '../lib/store';
import { signOut } from '../lib/guest';
import { ProductMark } from './Brand';
import { useToast } from './ui';
import { thisDevice } from '../lib/platform';
import { useLast } from '../lib/keepState';
import { useHolding } from './Held';

// Face ID to open the app (docs/DEVELOPMENT.md §9.88). The cover goes up when the app opens and when it comes back
// after more than a minute away, and comes down when the phone recognises its owner. Signed out there is nothing to
// cover. While the phone is asking, the cover is the opening mark where the launch picture had it (index.html's `launch`),
// and nothing else: the asking is the phone's own. What to do comes under it once the phone has said no.
const AWAY = 60_000;
const QUIET = 8_000; // a phone that says neither yes nor no in this long leaves its owner a button

export function AppLockGate() {
  const { session } = useLeague();
  const [locked, setLocked] = useState(() => lockOn());
  const [no, setNo] = useState(false);
  const asking = useRef(false);
  const ask = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    const ok = await lockVerify(`Open ${PRODUCT.name}`);
    asking.current = false;
    if (ok) { setLocked(false); return; }
    setNo(true);
    // a phone with no passcode left has nothing to check with: the lock comes off rather than shutting its owner out
    if (!(await lockAvailable()).ok) { setLockOn(false); setLocked(false); }
  }, []);
  // opening the app: ask at once
  useEffect(() => { if (locked && session) void ask(); }, [!!session]); // eslint-disable-line react-hooks/exhaustive-deps
  const waits = locked && !!session && !no;
  useEffect(() => {
    if (!waits) return;
    const t = setTimeout(() => setNo(true), QUIET);
    return () => clearTimeout(t);
  }, [waits]);
  useEffect(() => {
    if (!lockHere()) return;
    let left = 0;
    const seen = () => {
      if (document.visibilityState === 'hidden') { left = Date.now(); return; }
      if (left && Date.now() - left > AWAY && lockOn()) { setNo(false); setLocked(true); void ask(); }
      left = 0;
    };
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, [ask]);
  if (!locked || !session) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label={`${PRODUCT.name} is locked`} className="launch" style={{ zIndex: 300 }}>
      <div className={no ? 'before:hidden' : ''}>
        <ProductMark own />
        {no && (
          <section className="animate-slideup">
            <h1 className="mt-4 text-lg font-bold">{PRODUCT.name} is locked</h1>
            <p className="mt-1 text-sm text-slate-300">You asked this {thisDevice()} to check it’s you before the app opens.</p>
            <button type="button" className="btn-gold mt-5 inline-flex items-center gap-2" onClick={() => void ask()}><Lock className="h-4 w-4" /> Unlock</button>
            <button type="button" className="reach mx-auto mt-4 block text-xs text-mute underline" onClick={() => void signOut()}>Sign out instead</button>
          </section>
        )}
      </div>
    </div>
  );
}

// the switch, on Profile beside the password: only on a phone that can ask
export function AppLockRow() {
  const toast = useToast();
  // undefined until the phone has said what it can ask for, null when it can't: the page waits to be told (§9.192)
  const [kind, setKind] = useLast<LockKind | null | undefined>('lock.kind', undefined);
  const [on, setOn] = useState(() => lockOn());
  useEffect(() => {
    if (!lockHere()) return;
    let alive = true;
    void lockAvailable().then((a) => { if (alive) setKind(a.ok ? a.kind : null); });
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useHolding(lockHere() && kind === undefined);
  if (!kind) return null;
  const word = lockWord(kind);
  const flip = async () => {
    // either way the phone checks first: nobody else switches this on, or off, for you
    if (!(await lockVerify(on ? 'Switch the lock off' : `Use ${word} to open ${PRODUCT.name}`))) { toast('That didn’t go through. Nothing changed.', 'err'); return; }
    setLockOn(!on); setOn(!on);
    toast(on ? 'The app opens without asking now.' : `Done. ${PRODUCT.name} asks for ${word} when it opens.`);
  };
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={`Ask for ${word} to open the app`} onClick={() => void flip()} className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-white/[.04] px-3 py-2.5 text-left ring-1 ring-white/[.06] hover:bg-white/[.06]">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[.06]"><Lock className="h-4 w-4 text-gold" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">Ask for {word} to open the app</span>
        <span className="mt-0.5 block text-xs leading-snug text-mute">On this {thisDevice()} only. It asks when the app opens and after a minute away.</span>
      </span>
      <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? 'bg-gold' : 'bg-white/15'}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}
