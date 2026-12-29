// "What did I miss?" (docs/DEVELOPMENT.md §9.72): a member who opens the chat a good few messages behind gets one
// card over the feed. A tap has the main room since they last read it written up in a few lines (garry?task=catchup),
// each line opening the message it came from. Nothing is sent anywhere until they tap, and the card goes with a tap.
// In the iPhone app on a phone with Apple Intelligence the phone's own model writes it instead (src/lib/catchLocal.ts,
// §9.102), and the server is asked only when the phone can't.
import { useState } from 'react';
import { ChevronRight, Sparkles, X } from 'lucide-react';
import { refusal, supabase } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { useBrand } from '../lib/brand';
import { catchUpOnPhone } from '../lib/catchLocal';
import { askAi } from '../lib/aiAllowed';
import { haptic } from '../lib/native';
import { CATCH_MIN, type CatchUp as Caught, type CatchPoint } from '../../supabase/functions/garry/catchup';
import { keptWords } from '../../supabase/functions/garry/heard';
import { Spinner } from './ui';
import { thisDevice } from '../lib/platform';

async function catchUp(league: number, since: number): Promise<{ result: Caught | null; kept?: number[] }> {
  const { data, error } = await supabase.functions.invoke(`garry?task=catchup&league=${league}`, { method: 'POST', body: { since } });
  if (error) {
    const said = (await refusal(error))?.error;
    throw new Error(said || 'The catch-up didn’t come back. Try again in a moment.');
  }
  if (!data?.ok) throw new Error(data?.error ?? 'The catch-up didn’t come back. Try again in a moment.');
  return data;
}

export const worthCatchingUp = (missed: number) => missed >= CATCH_MIN;

export function CatchUpCard({ league, since, missed, onOpen, onClose }: { league: number; since: number; missed: number; onOpen: (id: number) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<Caught | null>(null);
  // the ones whose writers keep them from the AI (heard.ts): said to be missing, and a tap opens the first. Without them
  // there can be too few left to write up
  const [kept, setKept] = useState<number[]>([]);
  const [few, setFew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // written on this phone, when its own model did the writing
  const [onPhone, setOnPhone] = useState(false);
  const { me, team, kind } = useLeague();
  const brand = useBrand();
  const go = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      // the phone first where it can; anything short of a checked answer and the server is asked as before
      const local = me ? await catchUpOnPhone({ since, me: me.id, reader: me.gm_name || me.name, room: kind === 'predict' ? 'pool’s chat' : 'league’s chat', bot: brand.bot.name,
        name: (id) => { const t = team(id); return t ? t.gm_name || t.name : undefined; } }).catch(() => null) : null;
      if (!local && !(await askAi())) return;
      const r: { result: Caught | null; kept?: number[] } = local ?? await catchUp(league, since);
      // too few to be worth it: they just read them
      if (!r.result) { if (r.kept?.length) setFew(true); else onClose(); return; }
      setOnPhone(!!local); setKept(r.kept ?? []); setGot(r.result); haptic('success');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const line = (p: CatchPoint, i: number, mine: boolean) => (
    <button key={`${mine ? 'y' : 'p'}${i}`} type="button" onClick={() => onOpen(p.ids[0])}
      className={`flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left text-sm leading-snug transition hover:bg-white/[.06] ${mine ? 'bg-gold/[.10] ring-1 ring-gold/25' : ''}`}>
      <span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${mine ? 'bg-gold' : 'bg-white/40'}`} />
      <span className="min-w-0 flex-1 break-words text-slate-100">{p.text}</span>
      <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-white/35" />
    </button>
  );
  return (
    <div className="mx-auto w-full max-w-md overflow-hidden rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/[.12] via-white/[.03] to-transparent">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold ring-1 ring-gold/25"><Sparkles className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-black uppercase tracking-[.16em] text-gold">{got ? 'While you were away' : 'What did I miss?'}</div>
          <div className="text-balance text-sm font-semibold leading-snug text-white">{got ? got.headline || `${missed} messages, in short` : `${missed}${missed >= 150 ? '+' : ''} messages since you were last here`}</div>
        </div>
        {!got && !few && <button type="button" className="btn-gold btn-sm shrink-0" disabled={busy} onClick={go}>{busy ? <Spinner /> : 'Catch me up'}</button>}
        <button type="button" aria-label="Close" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/50 hover:bg-white/10" onClick={onClose}><X className="h-4 w-4" /></button>
      </div>
      {error && <div className="px-3 pb-2.5 text-xs text-red-200">{error}</div>}
      {few && <p role="status" className="text-pretty px-3 pb-2.5 text-xs leading-relaxed text-mute">Some of these are kept from the AI by whoever wrote them, and there is too little left to write up. They are all below.</p>}
      {got && (
        <div className="space-y-1 px-1.5 pb-2">
          {got.forYou.length > 0 && <div className="px-2 pt-0.5 text-[10px] font-bold uppercase tracking-[.14em] text-gold">For you</div>}
          {got.forYou.map((p, i) => line(p, i, true))}
          {got.forYou.length > 0 && got.points.length > 0 && <div className="px-2 pt-1 text-[10px] font-bold uppercase tracking-[.14em] text-mute">The rest</div>}
          {got.points.map((p, i) => line(p, i, false))}
          {kept.length > 0 && (
            <button type="button" onClick={() => onOpen(kept[0])} className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs leading-snug text-mute transition hover:bg-white/[.06]">
              <span className="min-w-0 flex-1 text-pretty">{keptWords(kept.length)}</span><ChevronRight className="h-4 w-4 shrink-0 text-white/35" />
            </button>
          )}
          <p className="px-2 pt-1 text-[11px] text-mute">{onPhone ? `Written on your ${thisDevice()} from the messages, which went nowhere.` : 'Written from the messages by the league’s voice.'} Tap a line to read it yourself.</p>
        </div>
      )}
    </div>
  );
}
