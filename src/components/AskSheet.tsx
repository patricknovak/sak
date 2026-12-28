import { useMemo, useState } from 'react';
import { CircleHelp, Hash, ListOrdered, Repeat, Users } from 'lucide-react';
import { rpc } from '../lib/supabase';
import type { PoolDrop } from '../lib/pool';
import { mayPost, POST_REFUSED } from '../lib/postGuard';
import { Sheet, useAction } from './ui';

// The host's "Ask the pool" sheet: a question from a starting shape (yes or no, who, how many), or the same question
// once for each name on a list (every couple, every finalist) in one go, with its close set in a tap: the next coin
// drop, a day, a week. Each question goes through pool_create, so the chat and the members' alerts hear about it as
// before (a burst of new questions folds into one alert).

type Shape = 'yesno' | 'who' | 'many' | 'each';
// What the pool's questions are about, from the pack they came with (28 December 2026). A couples show asks about each
// couple, another show about who is left, and anything else (a season, an awards night, the office) about what happened.
// Every pool's "One for each" used to offer the altar and the reunion.
export type PoolAbout = 'couples' | 'show' | 'plain';
export const aboutOf = (packs: (string | null | undefined)[]): PoolAbout => (packs.some((p) => /^love-is-blind/.test(p ?? '')) ? 'couples' : packs.some((p) => /^traitors/.test(p ?? '')) ? 'show' : 'plain');
// the questions ready to ask once for each name (a couples show's the moment the cast is known, docs/POOLS.md §6: written
// by the host after each drop); one tap fills the pattern and its rule, the host adds the names
type Ready = { chip: string; title: string; rule: string };
const COUPLES: Ready[] = [
  { chip: 'Make it to the altar', title: 'Will {name} make it to the altar?', rule: 'Yes if {name} stand at the altar at a wedding the show airs, whatever they say there.' },
  { chip: 'Both say I do', title: 'Will {name} both say “I do”?', rule: 'Yes if both of {name} say “I do” at the altar, as aired.' },
  { chip: 'Still engaged next drop', title: 'Will {name} still be engaged when the next drop ends?', rule: 'Yes if {name} are still engaged as the last episode of the next drop ends. A split the show airs by then counts as over.' },
  { chip: 'Together at the reunion', title: 'Will {name} be together at the reunion?', rule: 'Yes if {name} say at the reunion that they are together, married or not.' },
  { chip: 'Meet the family goes badly', title: 'Does a family member of {name} say on camera they are against it?', rule: 'Yes if a parent, sibling or other family member of either of {name} says on camera that they do not support the engagement or the wedding.' },
];
const EACH: Record<PoolAbout, Ready[]> = {
  couples: COUPLES,
  show: [
    { chip: 'Make the final', title: 'Does {name} make the final?', rule: 'Yes if {name} is still in the game as the last episode starts, as aired.' },
    { chip: 'Out this week', title: 'Is {name} out this week?', rule: 'Yes if {name} leaves the game, however it happens, in this week’s episodes, as aired.' },
    { chip: 'Win it', title: 'Does {name} win?', rule: 'Yes if {name} is named a winner in the last episode, alone or with others.' },
  ],
  plain: [
    { chip: 'Win it', title: 'Does {name} win?', rule: 'Yes if {name} wins, by the official result.' },
    { chip: 'Turn up', title: 'Does {name} turn up?', rule: 'Yes if {name} is there by the time it starts.' },
    { chip: 'Beat last time', title: 'Does {name} do better than last time?', rule: 'Yes if the result beats {name}’s last one. The host has both.' },
  ],
};
// the names it asks for, and the group it might go under
const NAMES: Record<PoolAbout, { label: string; eg: string; group: string }> = {
  couples: { label: 'The names, one a line (a couple a line)', eg: 'Kara & Tucker\nMia & Jordan\nAva & Leo', group: 'Drop 2 · Oct 21' },
  show: { label: 'The names, one a line', eg: 'Kara\nJordan\nLeo', group: 'Episode 4' },
  plain: { label: 'The names, one a line (a person, a team, a film)', eg: 'Sam\nJo\nRiley', group: 'The first round' },
};
type ShapeDef = { key: Shape; label: string; icon: typeof CircleHelp; title: string; answers: string; rule: string };
// the examples a show pool sees (what airs is the answer) and the ones any other pool sees (the office, an awards
// night, the family): the shape is the same, the words are not
const SHOW_SHAPES: ShapeDef[] = [
  { key: 'yesno', label: 'Yes or no', icon: CircleHelp, title: 'Does it happen before the finale?', answers: 'Yes\nNo', rule: 'Yes if it happens on screen before the finale, as aired.' },
  { key: 'who', label: 'Who', icon: Users, title: 'Who is first to go home?', answers: '', rule: 'The first one to leave, as aired. Anyone not named counts as Anyone else.' },
  { key: 'many', label: 'How many', icon: Hash, title: 'How many say yes this week?', answers: 'None\nOne\nTwo\nThree or more', rule: 'The number shown in this week’s episodes, as aired.' },
  { key: 'each', label: 'One for each', icon: Repeat, title: 'Will {name} make it to the end?', answers: 'Yes\nNo', rule: 'Yes for {name} if it happens on screen, as aired.' },
];
const PLAIN_SHAPES: ShapeDef[] = [
  { key: 'yesno', label: 'Yes or no', icon: CircleHelp, title: 'Does it happen by Friday?', answers: 'Yes\nNo', rule: 'Yes if it has happened by the time the question closes.' },
  { key: 'who', label: 'Who', icon: Users, title: 'Who wins it?', answers: '', rule: 'Whoever wins, by the official result. Anyone not named counts as Anyone else.' },
  { key: 'many', label: 'How many', icon: Hash, title: 'How many turn up?', answers: 'None\nOne\nTwo\nThree or more', rule: 'The number counted when the question closes.' },
  { key: 'each', label: 'One for each', icon: Repeat, title: 'Does {name} make it to the end?', answers: 'Yes\nNo', rule: 'Yes for {name} if they are still in when it ends.' },
];

const pad = (n: number) => String(n).padStart(2, '0');
// a time as the datetime-local input wants it, in the phone's own time zone
const toInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const shortWhen = (d: Date) => d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function AskSheet({ open, onClose, drops, onAsked, about }: { open: boolean; onClose: () => void; drops: PoolDrop[]; onAsked: () => void; about: PoolAbout }) {
  const { busy, run } = useAction();
  const show = about !== 'plain';
  const SHAPES = show ? SHOW_SHAPES : PLAIN_SHAPES;
  const [shape, setShape] = useState<Shape>('yesno');
  const now = Date.now();
  const nextDrop = drops.find((d) => new Date(d.at).getTime() > now + 10 * 60e3);
  // the close starts set (the next drop, or a week out) so the Ask button is live as soon as the question is written;
  // the host changes it with one tap below
  const [f, setF] = useState({ title: '', answers: 'Yes\nNo', rule: '', category: '', closes: toInput(nextDrop ? new Date(nextDrop.at) : new Date(now + 7 * 864e5)), names: '' });
  const pick = (k: Shape) => {
    const s = SHAPES.find((x) => x.key === k)!;
    setShape(k);
    setF((v) => ({ ...v, answers: s.answers, title: '', rule: '' }));
  };
  const cur = SHAPES.find((x) => x.key === shape)!;
  const answers = f.answers.split('\n').map((s) => s.trim()).filter(Boolean);
  const names = f.names.split('\n').map((s) => s.trim()).filter(Boolean);
  const pattern = f.title || cur.title;
  const rulePattern = f.rule || (shape === 'each' ? cur.rule : '');
  // the questions this will ask: one, or one for each name
  const asks = useMemo(() => (shape === 'each'
    ? names.map((n) => ({ title: pattern.replaceAll('{name}', n), rule: rulePattern.replaceAll('{name}', n) }))
    : [{ title: f.title, rule: f.rule }]), [shape, names.join('|'), pattern, rulePattern, f.title, f.rule]); // eslint-disable-line react-hooks/exhaustive-deps
  const closes = f.closes ? new Date(f.closes) : null;
  const problem = !closes ? 'Pick when it closes'
    : closes.getTime() <= now ? 'Close it in the future'
    : answers.length < 2 || answers.length > 12 ? 'Two to twelve answers'
    : new Set(answers.map((a) => a.toLowerCase())).size < answers.length ? 'Two answers say the same thing'
    : shape === 'each' && !pattern.includes('{name}') ? 'Put {name} in the question where each name goes'
    : shape === 'each' && names.length < 1 ? 'Add the names, one a line'
    : asks.some((a) => a.title.trim().length < 3) ? 'Write the question' : null;
  const ask = () => run(async () => {
    // read before the first is asked, so a list goes whole or not at all
    if (!mayPost(...asks.flatMap((a) => [a.title, a.rule]))) throw new Error(POST_REFUSED);
    for (const a of asks) {
      await rpc('pool_create', { p: { title: a.title.trim(), rule: a.rule.trim(), category: f.category.trim() || null, outcomes: answers, closes_at: closes!.toISOString() } });
    }
    setF({ title: '', answers: cur.answers, rule: '', category: f.category, closes: f.closes, names: '' });
    onClose(); onAsked();
  }, asks.length === 1 ? 'Question asked' : `${asks.length} questions asked`);
  const quick = [
    ...(nextDrop ? [{ label: `At the next drop`, sub: shortWhen(new Date(nextDrop.at)), at: new Date(nextDrop.at) }] : []),
    { label: 'In a day', sub: shortWhen(new Date(now + 864e5)), at: new Date(now + 864e5) },
    { label: 'In a week', sub: shortWhen(new Date(now + 7 * 864e5)), at: new Date(now + 7 * 864e5) },
  ];

  return (
    <Sheet open={open} onClose={onClose} title="Ask the pool">
      <div className="space-y-4">
        <div>
          <span className="label">Start from</span>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {SHAPES.map((s) => (
              <button aria-pressed={shape === s.key} key={s.key} type="button" onClick={() => pick(s.key)}
                className={`flex items-center gap-2 rounded-2xl border px-3 py-2.5 text-left text-sm font-semibold transition ${shape === s.key ? 'border-gold/60 bg-gold/15 text-white' : 'border-white/10 bg-white/[.03] text-slate-200 hover:bg-white/[.06]'}`}>
                <s.icon className={`h-4 w-4 shrink-0 ${shape === s.key ? 'text-gold' : 'text-mute'}`} /> {s.label}
              </button>
            ))}
          </div>
        </div>

        <label className="block"><span className="label">{shape === 'each' ? 'The question, with {name} where each name goes' : 'The question, the way you’d ask the group chat'}</span>
          <input className="input mt-1 w-full" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={cur.title} maxLength={160} /></label>

        <div>
          <span className="label">Closes</span>
          <div className="mt-2 grid gap-2">
            {quick.map((q) => {
              const on = f.closes === toInput(q.at);
              return (
                <button aria-pressed={on} key={q.label} type="button" onClick={() => setF({ ...f, closes: toInput(q.at) })}
                  className={`flex items-center justify-between gap-3 rounded-2xl border px-3 py-2 text-left text-sm transition ${on ? 'border-gold/60 bg-gold/15' : 'border-white/10 bg-white/[.03] hover:bg-white/[.06]'}`}>
                  <span className="font-semibold text-white">{q.label}</span><span className="text-xs text-mute">{q.sub}</span>
                </button>
              );
            })}
            <input className="input w-full" type="datetime-local" value={f.closes} onChange={(e) => setF({ ...f, closes: e.target.value })} aria-label="Or pick a time" />
          </div>
        </div>


        {shape === 'each' && (
          <div>
            <span className="label">{about === 'couples' ? 'Ready to ask, once the cast is known' : 'Ready to ask'}</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {EACH[about].map((q) => (
                <button aria-pressed={f.title === q.title} key={q.title} type="button" onClick={() => setF({ ...f, title: q.title, rule: q.rule, answers: 'Yes\nNo' })}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${f.title === q.title ? 'border-gold/60 bg-gold/15 text-white' : 'border-white/10 bg-white/[.04] text-slate-200 hover:bg-white/[.08]'}`}>{q.chip}</button>
              ))}
            </div>
          </div>
        )}
        {shape === 'each' && (
          <label className="block"><span className="label">{NAMES[about].label}</span>
            <textarea className="input mt-1 w-full" rows={4} value={f.names} onChange={(e) => setF({ ...f, names: e.target.value })} placeholder={NAMES[about].eg} /></label>
        )}

        <label className="block"><span className="label">Answers, one a line (2 to 12)</span>
          <textarea className="input mt-1 w-full" rows={shape === 'who' ? 5 : 3} value={f.answers} onChange={(e) => setF({ ...f, answers: e.target.value })}
            placeholder={shape === 'who' ? 'One name a line\nAnyone else' : 'Yes\nNo'} /></label>

        <label className="block"><span className="label">How it settles (locked once anyone calls it)</span>
          <textarea className="input mt-1 w-full" rows={2} value={f.rule} onChange={(e) => setF({ ...f, rule: e.target.value })} placeholder={cur.rule} /></label>

        <label className="block"><span className="label">Group (optional)</span>
          <input className="input mt-1 w-full" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} placeholder={NAMES[about].group} maxLength={40} /></label>

        {shape === 'each' && names.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/[.03] p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-mute"><ListOrdered className="h-3.5 w-3.5" /> {names.length} question{names.length === 1 ? '' : 's'}</div>
            <ul className="space-y-1 text-sm text-slate-200">
              {asks.slice(0, 4).map((a, i) => <li key={i} className="break-words">{a.title}</li>)}
              {asks.length > 4 && <li className="text-mute">and {asks.length - 4} more</li>}
            </ul>
          </div>
        )}

        <button type="button" className="btn-gold w-full py-3" disabled={busy || !!problem} onClick={ask}>
          {busy ? 'Asking…' : problem ?? (asks.length > 1 ? `Ask all ${asks.length}` : 'Ask it')}
        </button>
        <p className="text-xs text-mute">{show ? 'Close it before the episode that answers it drops.' : 'Close it before the answer is known.'} The pool hears about it in the chat.</p>
      </div>
    </Sheet>
  );
}
