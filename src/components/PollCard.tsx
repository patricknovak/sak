// A poll in the chat stream: tap an option to vote (or change your vote), live tallies, the starter or the
// commissioner can close it, and what the room settled on stays lit. Also the sheet that starts one.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { BarChart3, Check, Plus, X } from 'lucide-react';
import { useLeague, useNow } from '../lib/store';
import { useRead } from '../lib/back';
import { dated } from '../lib/format';
import { mayPost, POST_REFUSED } from '../lib/postGuard';
import { got, supabase } from '../lib/supabase';
import { Grow } from './Grow';
import { Facts, Sheet, useAction, useToast } from './ui';

interface Poll { id: number; channel: string; team_id: number | null;   // null: a poll the league starts (a trade's "Who won?", migration 351)
  question: string; options: string[]; closes_at: string | null; closed: boolean; created_at: string }
interface Vote { poll_id: number; team_id: number; choice: number }

const ends = dated({ weekday: 'short', hour: 'numeric', minute: '2-digit' });

// `children` is the league's line that says it was started, which stands in for it until it has been read; `tag` says where in
// the chat it was asked, in the one feed
export function PollCard({ id, tag, children }: { id: number; tag?: ReactNode; children?: ReactNode }) {
  const { me, team, can } = useLeague();
  const now = useNow(15_000);
  const toast = useToast();
  const [poll, setPoll] = useState<Poll | null>(null);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [lost, load] = useRead(() => Promise.all([
    supabase.from('polls').select('*').eq('id', id).maybeSingle().then(got),
    supabase.from('poll_votes').select('poll_id,team_id,choice').eq('poll_id', id).then(got),
  ]), ([p, v]) => { setPoll(p as Poll | null); setVotes((v ?? []) as Vote[]); }, [id]);
  const open = !!poll && !poll.closed && (!poll.closes_at || new Date(poll.closes_at).getTime() > now);
  // realtime isn't guaranteed for these tables, so an open poll refreshes itself
  useEffect(() => {
    if (!open) return;
    const i = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 15_000);
    return () => window.clearInterval(i);
  }, [open, id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!poll) return <>{children}{lost && <button type="button" className="chip mx-auto my-1 py-1" onClick={() => void load()}>The votes couldn’t be read. Try again</button>}</>;
  const mine = votes.find((v) => v.team_id === me?.id)?.choice;
  const total = votes.length;
  const vote = async (choice: number) => {
    if (!me || !open || !can('chat')) return;
    setVotes((v) => [...v.filter((x) => x.team_id !== me.id), { poll_id: id, team_id: me.id, choice }]);
    const { error } = await supabase.from('poll_votes').upsert({ poll_id: id, team_id: me.id, choice });
    if (error) { toast(error.message, 'err'); void load(); }
  };
  const close = async () => {
    if (!confirm('Close this poll?')) return;
    const { error } = await supabase.from('polls').update({ closed: true }).eq('id', id);
    if (error) toast(error.message, 'err'); else void load();
  };
  const canClose = open && (poll.team_id === me?.id || me?.is_commish);
  const tally = poll.options.map((_, i) => votes.filter((v) => v.choice === i)), most = Math.max(...tally.map((t) => t.length));
  return (
    <div className="mx-auto my-1 w-full max-w-md rounded-2xl border border-sky-400/25 bg-gradient-to-br from-sky-500/15 to-sky-900/20 p-3 text-left shadow-[0_8px_24px_-14px_rgba(76,195,255,.8)]">
      <div className="mb-2.5 flex items-start gap-2.5">
        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-sky-400/15 text-sky-200 ring-1 ring-sky-300/25"><BarChart3 size={16} /></span>
        <div className="min-w-0 flex-1">
          <div className="mb-0.5 empty:hidden">{tag}</div>
          <div className="break-words font-semibold leading-snug">{poll.question}</div>
          <div className="mt-0.5 text-[11px] text-slate-300"><Facts of={[poll.team_id == null ? 'League poll' : `${team(poll.team_id)?.gm_name}’s poll`, `${total} vote${total === 1 ? '' : 's'}`, !open ? 'closed' : poll.closes_at && `closes ${ends(new Date(poll.closes_at))}`]} /></div>
        </div>
        {canClose && <button type="button" className="reach text-[11px] font-semibold text-slate-300 hover:text-white" onClick={close}>Close</button>}
      </div>
      <div className="space-y-1.5">
        {poll.options.map((o, i) => {
          const n = tally[i].length, pct = total ? Math.round((100 * n) / total) : 0, my = mine === i;
          const who = tally[i].map((v) => team(v.team_id)?.gm_name).filter((x): x is string => !!x);
          // ahead, or once it has closed what the room settled on
          const top = n > 0 && n === most;
          return (
            <button type="button" aria-pressed={my} key={i} disabled={!open || !can('chat')} onClick={() => vote(i)}
              className={`relative flex min-h-11 w-full items-center gap-2.5 overflow-hidden rounded-xl border px-2.5 py-1.5 text-left transition disabled:cursor-default ${!open && top ? 'border-gold/50' : my ? 'border-sky-300/60' : 'border-white/10'} ${open ? 'hover:border-sky-300/40 active:scale-[.99]' : ''}`}>
              <span aria-hidden className={`absolute inset-y-0 left-0 transition-[width] duration-500 ${!open && top ? 'bg-gold/20' : top ? 'bg-sky-400/30' : 'bg-sky-400/15'}`} style={{ width: `${pct}%` }} />
              <span aria-hidden className={`relative grid h-5 w-5 shrink-0 place-items-center rounded-full ${my ? 'bg-sky-300 text-[#071225]' : open ? 'ring-[1.5px] ring-inset ring-white/35' : ''}`}>{my && <Check size={13} strokeWidth={3.5} />}</span>
              <span className="relative min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold leading-snug text-white">{o}</span>
                {who.length > 0 && <span className="block break-words text-[11px] leading-snug text-slate-300">{who.slice(0, who.length > 9 ? 7 : 9).join(', ')}{who.length > 9 && ` and ${who.length - 7} more`}</span>}
              </span>
              <span className={`num relative shrink-0 text-sm font-bold ${!open && top ? 'text-gold' : top ? 'text-white' : 'text-slate-300'}`}>{pct}%</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// Starting one, in a sheet of its own (28 December 2026, docs/DEVELOPMENT.md §9.159). It was drawn in the message box's row,
// where a phone's keys left it no room and its question sat under them.
const MOST = 6;
const ENDS = [{ h: 0, label: 'When you close it' }, { h: 1, label: 'In an hour' }, { h: 24, label: 'In a day' }, { h: 72, label: 'In 3 days' }];
export function PollSheet({ open, onClose, channel, onStarted }: { open: boolean; onClose: () => void; channel: string; onStarted?: () => void }) {
  const { me } = useLeague();
  const { busy, run } = useAction();
  // what is typed stays while the chat is open, so a sheet closed by a slip of the thumb opens as it was
  const [q, setQ] = useState('');
  const [answers, setAnswers] = useState(['', '']);
  const [hours, setHours] = useState(0);
  const rows = useRef<HTMLDivElement>(null);
  const said = answers.map((a) => a.trim()).filter(Boolean);
  const problem = q.trim().length < 3 ? 'Write the question' : said.length < 2 ? 'Two answers at least'
    : new Set(said.map((a) => a.toLowerCase())).size < said.length ? 'Two answers say the same thing' : null;
  const set = (i: number, v: string) => setAnswers((a) => a.map((x, j) => (j === i ? v : x)));
  // in the same breath as the tap or the key: a phone keeps its keys up only for a box that takes them there and then
  const go = (i: number) => rows.current?.querySelectorAll('textarea')[i]?.focus();
  const add = () => { flushSync(() => setAnswers((a) => [...a, ''])); go(answers.length); };
  // Return goes to the next answer, and past the last one adds another
  const next = (i: number) => { if (i < answers.length) go(i); else if (answers.length < MOST && answers[answers.length - 1].trim()) add(); };
  const onReturn = (i: number) => (e: KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); next(i); } };
  const start = () => run(async () => {
    if (!mayPost(q, ...said)) throw new Error(POST_REFUSED);
    const { error } = await supabase.from('polls').insert({ channel, team_id: me!.id, question: q.trim(), options: said, closes_at: hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null });
    if (error) throw new Error(error.message);
    setQ(''); setAnswers(['', '']); setHours(0);
    onClose(); onStarted?.();
  }, 'Your poll is in the chat');
  return (
    <Sheet open={open} onClose={onClose} title="📊 Start a poll">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!problem && !busy && me) void start(); }}>
        <label className="block"><span className="label">The question</span>
          <Grow className="input mt-1.5 max-h-40" across={36} value={q} maxLength={200} enterKeyHint="next" autoComplete="off" placeholder="What should the room settle?"
            onChange={(e) => setQ(e.target.value)} onKeyDown={onReturn(0)} /></label>
        <div>
          <span className="label">The answers</span>
          <div ref={rows} className="mt-1.5 space-y-2">
            {answers.map((a, i) => (
              <div key={i} className="flex items-start gap-2">
                <span aria-hidden className={`num mt-[5px] grid h-8 w-8 shrink-0 place-items-center rounded-full text-xs font-bold transition ${a.trim() ? 'bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/40' : 'bg-white/[.06] text-mute'}`}>{i + 1}</span>
                <Grow className="input min-w-0 flex-1" across={26} aria-label={`Answer ${i + 1}`} placeholder={['Yes', 'No'][i] ?? 'Another answer'} value={a} maxLength={60} enterKeyHint="next" autoComplete="off"
                  onChange={(e) => set(i, e.target.value)} onKeyDown={onReturn(i + 1)} />
                {answers.length > 2 && <button type="button" aria-label={`Take out answer ${i + 1}`} className="mt-[3px] grid h-9 w-9 shrink-0 place-items-center rounded-full text-mute transition hover:bg-white/10 hover:text-white" onClick={() => setAnswers((x) => x.filter((_, j) => j !== i))}><X size={17} aria-hidden /></button>}
              </div>
            ))}
          </div>
          {answers.length < MOST && (
            <button type="button" className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-full pr-3 text-sm font-semibold text-sky-200" onClick={add}>
              <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full border border-dashed border-white/25"><Plus size={15} /></span>Another answer
            </button>
          )}
        </div>
        <div role="group" aria-label="When it closes">
          <span className="label">It closes</span>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {ENDS.map((e) => (
              <button key={e.h} type="button" aria-pressed={hours === e.h} onClick={() => setHours(e.h)}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${hours === e.h ? 'border-sky-300/60 bg-sky-400/15 text-white' : 'border-white/10 bg-white/[.03] text-slate-200 hover:bg-white/[.06]'}`}>{e.label}</button>
            ))}
          </div>
        </div>
        <div>
          <button type="submit" className="btn-primary w-full py-3" disabled={!!problem || busy || !me}>{problem ?? 'Start the poll'}</button>
          <p className="mt-2 text-center text-xs text-mute">It goes {channel === 'draft' ? 'in the draft room' : 'to everyone in the chat'}. Names show beside each vote.</p>
        </div>
      </form>
    </Sheet>
  );
}
