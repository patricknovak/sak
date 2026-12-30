import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLeague, useNow } from '../lib/store';
import { got, rpc, supabase } from '../lib/supabase';
import { ago } from '../lib/format';
import { mayPost, POST_REFUSED } from '../lib/postGuard';
import { FEATURE_GROUPS, type Feature } from '../data/features';
import { moneyShown } from '../lib/features';
import { said } from '../lib/plainWords';
import { CHANGELOG } from '../data/changelog';
import { LoadError, PageHeader, Skeleton, TeamBadge, useAction } from '../components/ui';
import { PromoVideo } from '../components/PromoVideo';
import { Ico, lead } from '../components/Ico';
import { useRead } from '../lib/back';

// the store app shows no dollars, so its tour leaves out what is about them (docs/DEVELOPMENT.md §9.70)
const GROUPS = FEATURE_GROUPS.map((g) => ({ ...g, title: said(g.title), features: g.features.filter((f) => moneyShown() || !f.web).map((f) => ({ ...f, title: said(f.title), blurb: said(f.blurb), points: f.points.map((p) => said(p)) })) }));
const BUILT = GROUPS.reduce((n, g) => n + g.features.length, 0);

interface Comment { id: number; feature_key: string; team_id: number; body: string; created_at: string }
interface Idea { id: number; team_id: number; title: string; body: string | null; status: Status; commish_note: string | null; created_at: string }
interface Vote { idea_id: number; team_id: number }
interface Board { comments: Comment[]; ideas: Idea[]; votes: Vote[] }
const UNREAD: Board = { comments: [], ideas: [], votes: [] };
type Status = 'new' | 'planned' | 'building' | 'done' | 'declined';

const STATUS: Record<Status, { label: string; cls: string }> = {
  new: { label: '🆕 New', cls: 'bg-white/[.06] text-slate-300' },
  planned: { label: '🗓️ Planned', cls: 'bg-sky-500/15 text-sky-200 ring-1 ring-inset ring-sky-400/30' },
  building: { label: '🛠️ Building', cls: 'bg-amber-500/15 text-amber-200 ring-1 ring-inset ring-amber-400/30' },
  done: { label: '✅ Shipped', cls: 'bg-emerald-500/15 text-emerald-200 ring-1 ring-inset ring-emerald-400/30' },
  declined: { label: '🙅 Not now', cls: 'bg-red-500/10 text-red-200/80' },
};

export default function Features() {
  const { me, team, can, league, kind } = useLeague();
  // a prediction pool has no hockey features to show: its page is the ideas board alone, in the pool's words
  const pool = kind === 'predict';
  const now = useNow(60_000);
  const { busy, run } = useAction();
  const [params, setParams] = useSearchParams();
  // What's built is the founding league's own tour: its prizes, its voice, its money and its eight teams by name. In
  // any other league those are someone else's words, so its page is what's new in the product and its own ideas board
  // (22 December 2026, docs/DEVELOPMENT.md §9.121). Before the league has loaded the page is drawn as it always was
  const tour = !league || league.league_id === 1;
  const tab = pool || params.get('t') === 'ideas' || params.get('idea') ? 'ideas' : params.get('t') === 'new' || !tour ? 'new' : 'built';
  // the newest change this phone has seen, so the tab can say there's something new
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem('whatsnew-seen') ?? ''; } catch { return ''; } });
  // the newest date and how many changes it has, so one more on the same day lights the dot again (zero-padded so
  // the marker still sorts as text)
  const newest = CHANGELOG[0] ? `${CHANGELOG[0].date}#${String(CHANGELOG.filter((c) => c.date === CHANGELOG[0].date).length).padStart(3, '0')}` : '';
  useEffect(() => {
    if (tab !== 'new' || !newest || seen >= newest) return;
    try { localStorage.setItem('whatsnew-seen', newest); } catch { /* private mode: the dot just stays */ }
    setSeen(newest);
  }, [tab, newest, seen]);
  // null until it has been read: an unread board isn't an empty one
  const [board, setBoard] = useState<Board | null>(null);
  const { comments, ideas, votes } = board ?? UNREAD;
  const [open, setOpen] = useState<string | null>(params.get('idea') ? `idea:${params.get('idea')}` : null);
  const [draft, setDraft] = useState('');
  const [idea, setIdea] = useState({ title: '', body: '' });

  const [lost, load] = useRead(() => Promise.all([
    supabase.from('feature_comments').select('*').order('id').then(got),
    supabase.from('feature_ideas').select('*').order('id', { ascending: false }).then(got),
    supabase.from('feature_votes').select('*').then(got),
  ]), ([c, i, v]) => setBoard({ comments: (c ?? []) as Comment[], ideas: (i ?? []) as Idea[], votes: (v ?? []) as Vote[] }));

  const byKey = useMemo(() => {
    const m = new Map<string, Comment[]>();
    for (const c of comments) m.set(c.feature_key, [...(m.get(c.feature_key) ?? []), c]);
    return m;
  }, [comments]);
  const voteCount = (id: number) => votes.filter((v) => v.idea_id === id).length;
  const iVoted = (id: number) => votes.some((v) => v.idea_id === id && v.team_id === me?.id);
  const ranked = [...ideas].sort((a, b) =>
    Number(a.status === 'done' || a.status === 'declined') - Number(b.status === 'done' || b.status === 'declined')
    || voteCount(b.id) - voteCount(a.id) || b.id - a.id);

  const post = (key: string) => run(async () => {
    const body = draft.trim();
    if (!body || !me) return;
    if (!mayPost(body)) throw new Error(POST_REFUSED);
    const { error } = await supabase.from('feature_comments').insert({ feature_key: key, team_id: me.id, body });
    if (error) throw error;
    setDraft(''); await load();
  });
  const removeComment = (c: Comment) => run(async () => {
    if (!confirm('Delete this comment?')) return;
    const { error } = await supabase.from('feature_comments').delete().eq('id', c.id);
    if (error) throw error;
    await load();
  });
  const suggest = () => run(async () => {
    if (!me || idea.title.trim().length < 3) throw new Error('Give it a title (3+ characters)');
    if (!mayPost(idea.title, idea.body)) throw new Error(POST_REFUSED);
    const { data, error } = await supabase.from('feature_ideas').insert({ team_id: me.id, title: idea.title.trim(), body: idea.body.trim() || null }).select().single();
    if (error) throw error;
    await supabase.from('feature_votes').insert({ idea_id: data.id, team_id: me.id });
    setIdea({ title: '', body: '' }); await load();
  }, `Idea posted. The ${pool ? 'pool' : 'league'}’s been told to vote 🗳️`);
  const toggleVote = (id: number) => run(async () => {
    if (!me) return;
    const { error } = iVoted(id)
      ? await supabase.from('feature_votes').delete().match({ idea_id: id, team_id: me.id })
      : await supabase.from('feature_votes').insert({ idea_id: id, team_id: me.id });
    if (error) throw error;
    await load();
  });
  const setStatus = (i: Idea, status: Status) => run(async () => {
    const note = status === i.status ? i.commish_note : prompt('Note for the league (optional)', i.commish_note ?? '') ?? i.commish_note;
    await rpc('set_idea_status', { p_id: i.id, p_status: status, p_note: note });
    await load();
  }, 'Status updated');
  const removeIdea = (i: Idea) => run(async () => {
    if (!confirm(`Delete “${i.title}”?`)) return;
    const { error } = await supabase.from('feature_ideas').delete().eq('id', i.id);
    if (error) throw error;
    await load();
  });

  // called as plain functions (not <Thread />) so the comment box keeps focus while typing
  const Thread = ({ k }: { k: string }) => {
    const list = byKey.get(k) ?? [];
    return (
      <div className="mt-3 space-y-2 border-t border-white/[.07] pt-3">
        {list.length === 0 && <div className="text-xs text-mute">{board ? 'No comments yet. Be the first.' : lost ? 'The comments couldn’t be loaded just now.' : 'Loading…'}</div>}
        {list.map((c) => {
          const t = team(c.team_id);
          return (
            <div key={c.id} className="flex gap-2 text-sm">
              {t && <TeamBadge team={t} size={22} />}
              <div className="min-w-0 flex-1">
                <div className="text-[11px] text-mute"><span className="font-semibold text-slate-200">{t?.gm_name}</span> · {ago(c.created_at, now)}
                  {(c.team_id === me?.id || me?.is_commish) && <button className="ml-2 text-red-300/70 hover:text-red-300" onClick={() => removeComment(c)}>delete</button>}</div>
                <div className="whitespace-pre-wrap break-words">{c.body}</div>
              </div>
            </div>
          );
        })}
        {can('ideas') && <form className="flex gap-1.5 pt-1" onSubmit={(e) => { e.preventDefault(); post(k); }}>
          <input className="input py-1.5 text-sm" placeholder="Add a comment…" maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <button className="btn-primary btn-sm shrink-0" disabled={busy || !draft.trim()}>Post</button>
        </form>}
      </div>
    );
  };

  const toggle = (k: string) => { setDraft(''); setOpen(open === k ? null : k); };

  const FeatureCard = ({ f }: { f: Feature }) => {
    const n = byKey.get(f.key)?.length ?? 0;
    return (
      <div className="card p-3.5">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/[.05] text-2xl ring-1 ring-white/10">{lead(f.icon)}</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-bold">{f.title}</h3>
              {f.isNew && <span className="rounded-full bg-goal/90 px-1.5 py-px text-[10px] font-extrabold uppercase tracking-wide text-white">New</span>}
            </div>
            <p className="text-sm text-slate-300">{f.blurb}</p>
          </div>
        </div>
        <ul className="mt-2 space-y-0.5 pl-14 text-[13px] text-mute">
          {f.points.map((p) => <li key={p} className="relative before:absolute before:-left-3 before:top-2 before:h-1 before:w-1 before:rounded-full before:bg-sky-400/70">{p}</li>)}
        </ul>
        <div className="mt-2.5 flex items-center gap-2 pl-14">
          <button className="btn-ghost btn-sm" onClick={() => toggle(f.key)}><Ico e="💬" /> {n ? `${n} comment${n > 1 ? 's' : ''}` : 'Comment'}</button>
          {f.to && <Link to={f.to} className="btn-ghost btn-sm">Open →</Link>}
        </div>
        {open === f.key && Thread({ k: f.key })}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {pool
        ? <PageHeader icon="💡" title="Ideas" sub="Tell us what would make the pool better, and vote on what others ask for. We read every one." />
        : <PageHeader icon="💡" title="League features" sub={tour ? `${BUILT} features built so far. Tell us what you think and what to build next.` : 'What’s new in the app, and your league’s ideas board: tell us what to build next.'} />}

      {!pool && <div className="flex flex-wrap gap-1">
        {tour && <button aria-pressed={tab === 'built'} className={`tab ${tab === 'built' ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setParams({})}><Ico e="🧰" /> What’s built</button>}
        {!tour && <button aria-pressed={tab === 'new'} className={`tab relative ${tab === 'new' ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setParams({})}><Ico e="🆕" /> What’s new</button>}
        <button aria-pressed={tab === 'ideas'} className={`tab ${tab === 'ideas' ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setParams({ t: 'ideas' })}><Ico e="🗳️" /> Ideas{ideas.length ? ` (${ideas.length})` : ''}</button>
        {tour && <button aria-pressed={tab === 'new'} className={`tab relative ${tab === 'new' ? 'tab-on' : 'bg-white/[.05]'}`} onClick={() => setParams({ t: 'new' })}>
          <Ico e="🆕" /> What’s new{seen < newest && tab !== 'new' && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-gold shadow-[0_0_8px_rgb(var(--gold-rgb)/.9)]" />}
        </button>}
      </div>}

      {tab === 'new' && (
        <div className="space-y-5">
          {[...new Set(CHANGELOG.map((c) => c.date))].map((d) => (
            <section key={d}>
              <div className="mb-2 px-1 text-[11px] font-bold uppercase tracking-[.18em] text-gold">{new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
              <ol className="relative space-y-2 border-l border-white/10 pl-4">
                {CHANGELOG.filter((c) => c.date === d).map((c) => (
                  <li key={c.title} className="relative">
                    <span className="absolute -left-[21px] top-4 h-2.5 w-2.5 rounded-full bg-gold ring-4 ring-ice" />
                    <div className="card flex items-start gap-3 p-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.06] text-xl">{lead(c.icon)}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-100">{said(c.title)}</div>
                        <p className="mt-0.5 text-sm text-mute">{said(c.body)}</p>
                        {c.to && <Link to={c.to} className="mt-1.5 inline-block text-xs font-semibold text-sky-300">Take a look ›</Link>}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}

      {tab === 'built' && (
        <>
          {/* SaK's own promo film: another league's page doesn't show it */}
          {league?.league_id === 1 && <PromoVideo only="promo" />}
          <div className="card-hero flex flex-wrap items-center gap-3 p-4" style={{ '--tc': '#ef2a4f' } as React.CSSProperties}>
            <div className="relative min-w-[13rem] flex-1 text-sm">
              <div className="h-display text-xl">Got an idea?</div>
              <div className="text-white/70">Suggest a feature and the league votes on it. The most-wanted ideas get built first.</div>
            </div>
            <button className="btn-primary relative w-full sm:w-auto" onClick={() => setParams({ t: 'ideas' })}><Ico e="💡" /> Suggest a feature</button>
          </div>
          {GROUPS.map((g) => (
            <section key={g.key}>
              <div className="mb-2.5 px-1">
                <h2 className="h-display flex items-center gap-2 text-lg"><span>{lead(g.icon)}</span>{g.title}</h2>
                <div className="text-xs text-mute">{g.tagline}</div>
              </div>
              <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">{g.features.map((f) => <Fragment key={f.key}>{FeatureCard({ f })}</Fragment>)}</div>
            </section>
          ))}
        </>
      )}

      {tab === 'ideas' && (
        <>
          {!can('ideas') && <div className="card p-4 text-sm text-mute"><Ico e="🔇" /> Suggesting and voting is switched off for your spectator pass. You can still read everything.</div>}
          {can('ideas') && <form className="card space-y-2 p-3.5" onSubmit={(e) => { e.preventDefault(); suggest(); }}>
            <div className="font-bold"><Ico e="💡" /> {pool ? 'Suggest an idea' : 'Suggest a feature'}</div>
            <input className="input" placeholder={pool ? 'What would make the pool better?' : 'What should we build?'} maxLength={120} value={idea.title} onChange={(e) => setIdea({ ...idea, title: e.target.value })} />
            <textarea className="input min-h-20" placeholder="Details (optional): how would it work, why would it be fun?" maxLength={2000} value={idea.body} onChange={(e) => setIdea({ ...idea, body: e.target.value })} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-mute">Posting it tells the {pool ? 'pool' : 'league'} chat so people can vote.</span>
              <button className="btn-primary shrink-0 whitespace-nowrap" disabled={busy || idea.title.trim().length < 3}>Post idea</button>
            </div>
          </form>}

          {!board ? lost ? <LoadError what="the ideas" onRetry={load} /> : <Skeleton className="h-24" />
            : ranked.length === 0 && <div className="card p-6 text-center text-sm text-mute">No ideas yet. Yours could be the first one we build.</div>}
          <div className="space-y-3">
            {ranked.map((i) => {
              const t = team(i.team_id);
              const k = `idea:${i.id}`;
              const n = byKey.get(k)?.length ?? 0;
              const voted = iVoted(i.id);
              return (
                <div key={i.id} className="card flex gap-3 p-3.5">
                  <button onClick={() => toggleVote(i.id)} disabled={busy || !can('ideas')} aria-label={voted ? 'Remove vote' : 'Vote'}
                    className={`flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-xl text-sm font-extrabold transition ${voted ? 'bg-gradient-to-b from-sky-400 to-sky-600 text-ice shadow-[0_6px_18px_-8px_rgba(56,189,248,.8)]' : 'bg-white/[.05] text-slate-300 ring-1 ring-white/10 hover:bg-white/[.1]'}`}>
                    <span className="text-xs">▲</span>{voteCount(i.id)}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-bold">{i.title}</h3>
                      <span className={`rounded-full px-2 py-px text-[11px] font-semibold ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</span>
                    </div>
                    <div className="text-[11px] text-mute">{t && <>{t.emoji} {t.gm_name} · </>}{ago(i.created_at, now)}</div>
                    {i.body && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{i.body}</p>}
                    {i.commish_note && <div className="mt-2 rounded-lg border-l-2 border-amber-400/60 bg-amber-400/[.06] px-2 py-1 text-xs text-amber-100"><Ico e="🛠️" /> Commish: {i.commish_note}</div>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button className="btn-ghost btn-sm" onClick={() => toggle(k)}><Ico e="💬" /> {n ? `${n} comment${n > 1 ? 's' : ''}` : 'Comment'}</button>
                      {me?.is_commish && (
                        <select aria-label="Set status" className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs" value={i.status} onChange={(e) => setStatus(i, e.target.value as Status)}>
                          {(Object.keys(STATUS) as Status[]).map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
                        </select>
                      )}
                      {(i.team_id === me?.id || me?.is_commish) && <button className="text-xs text-red-300/70 hover:text-red-300" onClick={() => removeIdea(i)}>delete</button>}
                    </div>
                    {open === k && Thread({ k })}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
