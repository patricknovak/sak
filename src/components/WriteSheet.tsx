import { useEffect, useRef, useState } from 'react';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { Camera, Check, Clock, RefreshCw, Sparkles, X } from 'lucide-react';
import { sheetPhoto } from '../lib/sheetPhoto';
import { rpc, supabase } from '../lib/supabase';
import { useLeague } from '../lib/store';
import { askAi } from '../lib/aiAllowed';
import { mayPost, POST_REFUSED } from '../lib/postGuard';
import { haptic } from '../lib/native';
import { Sheet, Spinner, useAction } from './ui';

// "Write it for me" (20 December 2026, docs/DEVELOPMENT.md §9.69): the host says what the pool is about in a sentence
// and the pool's voice drafts the questions, each with its answers, the rule that settles it and when it closes
// (garry?task=write, hosts only). The draft is the host's to read: untick one, fix a question's words, set a close.
// Nothing is asked until they tap Ask, and each then goes through pool_create like a question written by hand, so the
// chat and the members' alerts hear about it the same way.

type Q = { title: string; outcomes: string[]; rule: string; category: string | null; closes_at: string | null };
type Row = Q & { on: boolean; closes: string };
type Draft = { name: string | null; note: string | null; questions: Q[] };

const IDEAS = ['Oscars night with my family', 'Our office and the Super Bowl', 'The finale of the show we all watch', 'Thanksgiving dinner with the cousins', 'My hockey team’s playoff run'];
const ABOUT = 'sp-pool-about';
// what the pool is about, carried from the start page to the pool's first screen (this tab only)
export function keepPoolAbout(text: string) { try { if (text.trim()) sessionStorage.setItem(ABOUT, text.trim().slice(0, 600)); else sessionStorage.removeItem(ABOUT); } catch { /* private window */ } }
export function takePoolAbout(): string { try { return sessionStorage.getItem(ABOUT) ?? ''; } catch { return ''; } }
// and the photo of their sheet, if they attached one there (this tab only; a tab that can't hold it starts without)
const PHOTO = 'sp-pool-photo';
export function keepPoolPhoto(url: string | null) { try { if (url) sessionStorage.setItem(PHOTO, url); else sessionStorage.removeItem(PHOTO); } catch { /* private window, or no room */ } }
export function takePoolPhoto(): string | null { try { return sessionStorage.getItem(PHOTO); } catch { return null; } }

// The photo of the sheet, attached or asked for: one piece for the start page and the writer's sheet
export function SheetPhoto({ photo, onPhoto, onError }: { photo: string | null; onPhoto: (url: string | null) => void; onError: (m: string | null) => void }) {
  const [reading, setReading] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    setReading(true); onError(null);
    try { onPhoto(await sheetPhoto(file)); haptic('light'); }
    catch (e) { onError((e as Error).message); }
    finally { setReading(false); }
  };
  return (
    <>
      <input ref={pick} type="file" accept="image/*" className="hidden" aria-label="A photo of your sheet"
        onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
      {photo ? (
        <div className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-2.5">
          <img src={photo} alt="Your sheet" className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-white/15" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-white">Your sheet is attached</div>
            <div className="text-xs text-slate-300">Its questions and names are read from the photo. It’s sent to the writer and not kept.</div>
          </div>
          <button type="button" aria-label="Remove the photo" onClick={() => onPhoto(null)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 text-slate-200 hover:bg-white/20"><X className="h-4 w-4" /></button>
        </div>
      ) : (
        <button type="button" onClick={() => pick.current?.click()} disabled={reading}
          className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-white/20 bg-white/[.03] p-3 text-left transition hover:bg-white/[.06]">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold">{reading ? <Spinner /> : <Camera className="h-5 w-5" />}</span>
          <span className="min-w-0"><span className="block text-sm font-semibold text-white">Or snap the sheet you already use</span>
            <span className="block text-xs text-slate-300">The bracket on the fridge, the office grid, last year’s ballot: its questions are read from the photo.</span></span>
        </button>
      )}
    </>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');
const toInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

async function draftFor(league: number | undefined, about: string, image: string | null): Promise<Draft> {
  const { data, error } = await supabase.functions.invoke(`garry?task=write${league ? `&league=${league}` : ''}`, { method: 'POST', body: image ? { about, image } : { about } });
  if (error) {
    // the function's own words (the limit for today, hosts only) ride in the body of a refused call
    const said = error instanceof FunctionsHttpError ? await error.context.json().then((j: { error?: string }) => j?.error, () => null) : null;
    throw new Error(said || 'The writer didn’t answer. Try again in a moment.');
  }
  if (!data?.ok) throw new Error(data?.error ?? 'The writer didn’t answer. Try again in a moment.');
  return data.result as Draft;
}

export function WriteSheet({ open, onClose, onAsked, start = '', startPhoto = null }: { open: boolean; onClose: () => void; onAsked: () => void; start?: string; startPhoto?: string | null }) {
  const { league } = useLeague();
  const { busy, run } = useAction();
  const [about, setAbout] = useState(start);
  const [writing, setWriting] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const began = useRef(false);
  // a photo of the sheet the group already uses, read with the words or in place of them (src/lib/sheetPhoto.ts)
  const [photo, setPhoto] = useState<string | null>(startPhoto);

  const write = async (text = about) => {
    const t = text.trim();
    if ((t.length < 8 && !photo) || writing || !(await askAi())) return;
    setWriting(true); setError(null);
    try {
      const d = await draftFor(league?.id, t, photo);
      const week = toInput(new Date(Date.now() + 7 * 864e5));
      setRows(d.questions.map((q) => ({ ...q, on: true, closes: q.closes_at ? toInput(new Date(q.closes_at)) : week })));
      setNote(d.questions.length ? d.note : d.note ?? (photo ? 'Nothing could be read from that photo. Try a closer, brighter one, or say what the pool is about.' : 'Nothing came back for that. Say a little more about who is playing and what happens.'));
      haptic('success');
    } catch (e) { setError((e as Error).message); }
    finally { setWriting(false); }
  };

  // opened from the start page with the pool already described: write straight away, once
  useEffect(() => {
    if (!open || began.current || (start.trim().length < 8 && !startPhoto)) return;
    began.current = true;
    setAbout(start);
    void write(start);
  }, [open, start]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r && r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const chosen = (rows ?? []).filter((r) => r.on);
  const problem = !chosen.length ? 'Tick at least one'
    : chosen.some((r) => r.title.trim().length < 3) ? 'A question is empty'
    : chosen.some((r) => !r.closes || new Date(r.closes).getTime() <= now) ? 'Set when each one closes' : null;
  const ask = () => run(async () => {
    if (!mayPost(...chosen.flatMap((r) => [r.title, r.rule]))) throw new Error(POST_REFUSED);
    for (const r of chosen) {
      await rpc('pool_create', { p: { title: r.title.trim(), rule: r.rule.trim(), category: r.category, outcomes: r.outcomes, closes_at: new Date(r.closes).toISOString() } });
    }
    setRows(null); setNote(null); setAbout(''); setPhoto(null);
    onClose(); onAsked();
  }, chosen.length === 1 ? 'Question asked' : `${chosen.length} questions asked`);

  return (
    <Sheet open={open} onClose={onClose} title={<span className="inline-flex items-center gap-2"><Sparkles className="h-4 w-4 text-gold" /> Write it for me</span>}>
      <div className="space-y-4">
        {!rows && (
          <>
            <label className="block"><span className="label">What’s the pool about?</span>
              <textarea className="input mt-1 w-full" rows={3} value={about} maxLength={600} onChange={(e) => setAbout(e.target.value)}
                placeholder="Who’s playing and what’s happening: “Oscars night with my family, eight of us, we argue about Best Picture every year.”" /></label>
            <div className="flex flex-wrap gap-1.5">
              {IDEAS.map((i) => (
                <button aria-pressed={about === i} key={i} type="button" onClick={() => setAbout(i)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${about === i ? 'border-gold/60 bg-gold/15 text-white' : 'border-white/10 bg-white/[.04] text-slate-200 hover:bg-white/[.08]'}`}>{i}</button>
              ))}
            </div>
            <SheetPhoto photo={photo} onPhoto={setPhoto} onError={setError} />
            {error && <div className="rounded-2xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</div>}
            <button type="button" className="btn-gold inline-flex w-full items-center justify-center gap-2 py-3" disabled={writing || (about.trim().length < 8 && !photo)} onClick={() => write()}>
              {writing ? <><Spinner /> Writing your questions…</> : <><Sparkles className="h-4 w-4" /> Write my questions</>}
            </button>
            <p className="text-xs text-mute">An AI model drafts them. You read every question before the pool sees it. Nothing is asked until you say so.</p>
          </>
        )}

        {rows && (
          <>
            {note && <div className="rounded-2xl border border-gold/30 bg-gold/10 px-3 py-2 text-sm text-white/90">{note}</div>}
            {rows.length > 0 && <p className="text-sm text-slate-300">Untick what you don’t want, fix any words, and check when each one closes.</p>}
            <div className="space-y-3">
              {rows.map((r, i) => {
                const late = !r.closes || new Date(r.closes).getTime() <= now;
                return (
                  <div key={i} className={`rounded-2xl border p-3 transition ${r.on ? 'border-white/15 bg-white/[.04]' : 'border-white/5 bg-transparent opacity-55'}`}>
                    <div className="flex items-start gap-2.5">
                      <button type="button" role="checkbox" aria-checked={r.on} aria-label={r.on ? 'Leave this one out' : 'Ask this one'} onClick={() => set(i, { on: !r.on })}
                        className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border transition ${r.on ? 'border-gold bg-gold text-[#0b1220]' : 'border-white/25 text-transparent'}`}><Check className="h-4 w-4" strokeWidth={3} /></button>
                      <div className="min-w-0 flex-1">
                        {r.category && <div className="text-[10px] font-bold uppercase tracking-[.14em] text-mute">{r.category}</div>}
                        {/* as tall as its words; a browser that can't size a box to them goes by the count */}
                        <textarea className="field-sizing-content w-full resize-none border-0 bg-transparent p-0 text-[15px] font-semibold leading-snug text-white outline-none focus:ring-0" rows={Math.min(4, Math.max(1, Math.ceil(r.title.length / 30)))}
                          value={r.title} maxLength={160} onChange={(e) => set(i, { title: e.target.value })} aria-label="The question" />
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {r.outcomes.map((o) => <span key={o} className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold text-slate-100">{o}</span>)}
                        </div>
                        {r.rule && <p className="mt-2 break-words text-xs leading-relaxed text-mute">{r.rule}</p>}
                        {r.on && (
                          <label className="mt-2 block space-y-1 text-xs">
                            <span className={`inline-flex items-center gap-1 font-semibold ${late ? 'text-red-300' : r.closes_at ? 'text-mute' : 'text-gold'}`}><Clock className="h-3.5 w-3.5" /> {late ? 'Set when it closes' : r.closes_at ? 'Closes' : 'Closes in a week unless you change it'}</span>
                            <input className="input block w-full py-1.5 text-xs" type="datetime-local" value={r.closes} onChange={(e) => set(i, { closes: e.target.value })} aria-label="When it closes" />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {rows.length > 0 && (
              <button type="button" className="btn-gold w-full py-3" disabled={busy || !!problem} onClick={ask}>
                {busy ? 'Asking…' : problem ?? (chosen.length === 1 ? 'Ask this one' : `Ask these ${chosen.length}`)}
              </button>
            )}
            <button type="button" className="btn-ghost inline-flex w-full items-center justify-center gap-2 py-2.5" disabled={busy} onClick={() => { setRows(null); setNote(null); }}>
              <RefreshCw className="h-4 w-4" /> Describe it again
            </button>
            <p className="text-xs text-mute">Close each one before its answer is known. You settle them by the rule shown, and the pool hears about new questions in the chat.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
