import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Ico } from './Ico';

// "Future Considerations" (migration 390): terms of a trade nobody can pin down on the day it's made, in the GMs' own
// words. A note on the record, never something the site enforces or settles; the commish reads it when the time comes.
export const FC_MAX = 500;

// whether the database has the line yet: the site can deploy before its migration is applied, and an offer must never
// fail for asking about a column that isn't there
let known: boolean | null = null;
export function useFutureConsiderationsOn() {
  const [on, setOn] = useState(known ?? false);
  useEffect(() => {
    if (known != null) return;
    let live = true;
    Promise.resolve(supabase.from('trades').select('future_considerations').limit(1)).then(({ error }) => { known = !error; if (live) setOn(known); });
    return () => { live = false; };
  }, []);
  return on;
}

// on a trade: the offer, the card in chat, the record after approval
export function FutureConsiderations({ text, className = '' }: { text?: string | null; className?: string }) {
  if (!text) return null;
  return (
    <div className={`rounded-lg border border-gold/25 bg-gold/[.06] px-2.5 py-1.5 ${className}`}>
      <div className="text-[10px] font-bold uppercase tracking-[.14em] text-gold">Future Considerations</div>
      <p className="mt-0.5 whitespace-pre-line break-words text-sm leading-snug text-slate-100">{text}</p>
    </div>
  );
}

// in the trade builder
export function FutureConsiderationsField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(!!value);
  useEffect(() => { if (value) setOpen(true); }, [value]);
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 rounded-xl border border-dashed border-gold/30 px-3 py-2 text-left text-sm font-semibold text-gold transition hover:bg-gold/[.06]">
      <Ico e="➕" /> Add Future Considerations<span className="ml-auto text-[11px] font-normal text-mute">optional</span>
    </button>
  );
  return (
    <label className="block rounded-xl border border-gold/25 bg-gold/[.05] p-2.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[.14em] text-gold">Future Considerations</span>
        <span className={`text-[11px] ${value.length > FC_MAX - 50 ? 'text-amber-200' : 'text-mute'}`}>{value.length}/{FC_MAX}</span>
      </span>
      <textarea className="input mt-1.5 min-h-[4.5rem] resize-y text-sm" maxLength={FC_MAX} value={value} onChange={(e) => onChange(e.target.value)}
        placeholder="Terms you can't settle today, e.g. a 3rd-round pick next year if I miss the playoffs" />
      <span className="mt-1 block text-[11px] leading-snug text-mute">Kept on the trade for the commish and the league to see. The site doesn't settle it: the GMs and the commish do, when the time comes.</span>
    </label>
  );
}
