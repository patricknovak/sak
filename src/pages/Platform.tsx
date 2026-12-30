// The platform's page (#/platform, platform admins only): every league on Super Pools at a glance, the checklist each
// new league works through, the commissioner's invite, the switch that puts a league live, and the form that opens a
// new one. A league is built whole by create_league (rules from SaK's, its draft, its voice, open seats with their
// opening coins); its commissioner gets in by the invite made here and runs the league from then on.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe2 } from 'lucide-react';
import { rpc, supabase } from '../lib/supabase';
import { brandOf, PRODUCT, type Brand } from '../lib/brand';
import { PageHeader, Section, Spinner, useAction } from '../components/ui';
import { agoSaid } from '../lib/format';
import { BrandPreview, ColourPicker, LEAGUE_COLOURS, starterBrand, themed, type BrandRow } from '../components/LeagueIdentity';
import { Wordmark } from '../components/Brand';
import { Checklist, type Check } from '../components/Readiness';
import { leagueUrl, inviteLink } from '../lib/host';
import { shareOrCopy } from '../lib/share';
import { PoolIdeas, PoolTest } from '../components/PoolTest';
import { PoolGamesPlatform } from '../components/PoolGamesPlatform';
import { GameFix } from '../components/GameFix';
import { DeletePool } from '../components/DeletePool';
import { builtSiteKey, doorSwitches, type DoorSwitches } from '../lib/turnstile';
import { Ico, lead } from '../components/Ico';

interface Row {
  league_id: number; slug: string; name: string; short_name: string; status: 'setup' | 'active' | 'archived'; created_at: string;
  seats: number; filled: number; spectators: number; commish_team: number | null; commish_name: string | null; commish_seated: boolean; brand: BrandRow | null; domain: string | null;
  active_7d?: number; last_seen?: string | null;
  format?: 'season' | 'h2h' | null; categories?: number;   // how the league plays (migration 130)
}

const STATUS = {
  setup: { label: 'Setting up', cls: 'border-amber-300/30 bg-amber-400/15 text-amber-200' },
  active: { label: 'Live', cls: 'border-emerald-300/30 bg-emerald-400/15 text-emerald-200' },
  archived: { label: 'Archived', cls: 'border-white/10 bg-white/[.06] text-mute' },
} as const;

const link = (code: string) => inviteLink(code);
const opened = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
const slugOf = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

export default function Platform() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');
  const load = () => rpc<Row[]>('platform_leagues').then((r) => { setRows(r ?? []); setErr(''); }, (e: Error) => setErr(e.message));
  useEffect(() => { load(); }, []);

  if (err) return <div className="card p-6 text-center text-sm text-mute">{/platform/i.test(err) ? 'This page is for the people who run Super Pools.' : err}</div>;
  if (!rows) return <div className="flex justify-center py-16"><Spinner /></div>;
  const live = rows.filter((r) => r.status === 'active').length;
  const gms = rows.reduce((n, r) => n + r.filled, 0);

  return (
    <div className="space-y-5">
      <PageHeader icon={<Globe2 size={22} className="text-gold" />} title="Platform" sub={`${PRODUCT.name}: every league, and opening the next one`}
        right={<div className="flex shrink-0 flex-col gap-1.5"><Link to="/costs" className="btn-ghost btn-sm"><Ico e="🧾" /> Costs</Link><Link to="/calibration" className="btn-ghost btn-sm"><Ico e="🎯" /> Calibration</Link></div>} />

      <div className="grid grid-cols-3 gap-2">
        {[{ v: rows.length, l: rows.length === 1 ? 'League' : 'Leagues' }, { v: live, l: 'Live' }, { v: gms, l: 'GMs signed in' }].map((x) => (
          <div key={x.l} className="rounded-2xl border border-white/[.07] bg-white/[.04] px-3 py-2.5 text-center">
            <div className="num font-display text-3xl font-extrabold leading-none text-white">{x.v}</div>
            <div className="label mt-1">{x.l}</div>
          </div>
        ))}
      </div>

      <WeekNumbers />
      <FrontDoor />
      <PageUse />
      <Switches />
      <LifecycleEmail />

      <Requests leagues={rows} reload={load} />

      <PoolTest />

      <PoolGamesPlatform />

      <PoolIdeas />

      <GameFix />
      <Tournaments />

      <Section title="Leagues">
        <div className="space-y-3">{rows.map((r) => <LeagueCard key={r.league_id} r={r} reload={load} />)}</div>
      </Section>

      <Section title="Open a new league">
        <NewLeague taken={rows.map((r) => r.slug)} onMade={load} />
      </Section>
    </div>
  );
}

// March Madness (migration 201): the Final Four's pairing of regions, set when the field is announced, so the bracket's
// tree is right from the first round. The first two regions meet in one Final Four game, the last two in the other.
const REGIONS = ['East', 'South', 'West', 'Midwest'];
function Tournaments() {
  const { busy, run } = useAction();
  const [rows, setRows] = useState<{ id: string; name: string; detail: { regions?: string[] } | null }[] | null>(null);
  const [order, setOrder] = useState<Record<string, string[]>>({});
  const load = () => supabase.from('competitions').select('id,name,detail').eq('sport', 'ncaab').eq('active', true).order('id')
    .then(({ data }) => setRows((data ?? []) as { id: string; name: string; detail: { regions?: string[] } | null }[]));
  useEffect(() => { load(); }, []);
  if (!rows?.length) return null;
  return (
    <Section title="Tournaments">
      <div className="space-y-2">
        {rows.map((t) => {
          const cur = order[t.id] ?? t.detail?.regions ?? REGIONS;
          const set = (i: number, v: string) => { const n = [...cur]; const j = n.indexOf(v); if (j >= 0) n[j] = n[i]; n[i] = v; setOrder({ ...order, [t.id]: n }); };
          return (
            <div key={t.id} className="card space-y-3 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-white">{t.name}</span>
                <span className="text-[11px] text-mute">{t.detail?.regions ? 'Final Four pairing set' : 'Pairing not set: the Final Four games will pair them once drawn'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[0, 1].map((g) => (
                  <div key={g} className="rounded-2xl bg-white/[.04] p-2.5 ring-1 ring-white/10">
                    <div className="label mb-1.5">Final Four game {g + 1}</div>
                    <div className="flex flex-col gap-1.5">
                      {[g * 2, g * 2 + 1].map((i) => (
                        <select aria-label={`Final Four game ${g + 1}, region ${(i % 2) + 1}`} key={i} className="input py-1.5 text-sm" value={cur[i]} onChange={(e) => set(i, e.target.value)}>
                          {REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" className="btn-gold w-full" disabled={busy}
                onClick={() => run(async () => { await rpc('platform_set_regions', { p_competition: t.id, p_regions: cur }); await load(); }, 'Pairing saved')}>
                Save the pairing
              </button>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function LeagueCard({ r, reload }: { r: Row; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [open, setOpen] = useState(r.status === 'setup');
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [invite, setInvite] = useState<string | null>(null);
  const [domain, setDomain] = useState(r.domain ?? '');
  const [deleting, setDeleting] = useState(false);
  const brand: Brand = useMemo(() => brandOf(r.brand as Partial<Brand> | null, r.short_name), [r.brand, r.short_name]);
  const model = r.league_id === 1;
  useEffect(() => { if (open && !checks) rpc<Check[]>('league_readiness', { p_league: r.league_id }).then(setChecks, () => setChecks([])); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !!checks && checks.every((c) => !c.required || c.ok);
  const st = STATUS[r.status];
  const pct = r.seats ? Math.round((r.filled / r.seats) * 100) : 0;

  const refresh = async () => { setChecks(await rpc<Check[]>('league_readiness', { p_league: r.league_id })); await reload(); };
  const setStatus = (s: Row['status'], ok: string) => run(async () => { await rpc('platform_set_league_status', { p_league: r.league_id, p_status: s }); await refresh(); }, ok);
  const makeInvite = () => run(async () => {
    const code = await rpc<string>('platform_invite', { p_league: r.league_id, p_team: r.commish_team, p_days: 14 });
    setInvite(code);
    await shareOrCopy({ title: `Run ${r.name} on ${PRODUCT.name}`, text: '', url: link(code) }); // else it's shown below to copy by hand
  }, 'Commissioner invite made and copied');

  return (
    <div className="card-hero overflow-hidden" style={themed(brand.colors.gold)}>
      <button type="button" onClick={() => setOpen(!open)} className="relative block w-full p-4 text-left">
        <div className="flex items-center justify-between gap-2">
          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${st.cls}`}>{r.status === 'active' && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300 align-middle" />}{st.label}</span>
          <span className="truncate text-[11px] text-white/45">{model ? 'The model league · ' : ''}since {opened(r.created_at)}</span>
        </div>
        <Wordmark size="md" mark={brand.wordmark} className="mt-2.5 max-w-full" />
        <div className="mt-1.5 text-sm font-semibold text-slate-100">{r.name} <span className="font-normal text-white/45">· {r.slug}</span></div>
        <div className="mt-3 flex items-center gap-3 text-xs">
          <div className="min-w-0 flex-1">
            <div className="flex justify-between text-white/60"><span>GMs</span><span className="num font-semibold text-white">{r.filled} of {r.seats}</span></div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-black/40"><div className="h-full rounded-full bg-gradient-to-r from-gold to-[var(--gold-hi)]" style={{ width: `${pct}%` }} /></div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-white/60">Commissioner</div>
            <div className={`font-semibold ${r.commish_seated ? 'text-white' : 'text-amber-200'}`}>{r.commish_seated ? r.commish_name : 'Not in yet'}</div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/60">
          {r.format && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[.07] px-2 py-0.5 font-semibold text-white/80">
              {r.format === 'h2h' ? <><Ico e="⚔️" /> {`Head-to-head${r.categories ? ` · ${r.categories} categories` : ' · points'}`}</> : r.categories ? <><Ico e="📊" /> {`Rotisserie · ${r.categories} categories`}</> : <><Ico e="🏒" /> Season points</>}
            </span>
          )}
          {r.filled > 0 && (<>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${(r.active_7d ?? 0) > 0 ? 'bg-emerald-400/15 text-emerald-200' : 'bg-white/[.06] text-white/50'}`}>
              {(r.active_7d ?? 0) > 0 && <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />}{r.active_7d ?? 0} of {r.filled} active this week
            </span>
            {r.last_seen && <span>last seen {agoSaid(r.last_seen)}</span>}
          </>)}
        </div>
      </button>

      {open && (
        <div className="relative border-t border-white/10 bg-black/20 p-4">
          {!checks ? <div className="flex justify-center py-3"><Spinner /></div> : (
            <Checklist checks={checks} />
          )}
          <div className="mt-4 rounded-xl border border-white/10 bg-black/25 p-3">
            <div className="label text-white/50">Its address</div>
            <a href={leagueUrl(r.slug)} target="_blank" rel="noreferrer" className="mt-1 block break-all font-mono text-sm text-sky-200 underline decoration-sky-200/30 underline-offset-2">app.superpoolsai.com/#/p/{r.slug}</a>
            {r.domain && <a href={`https://${r.domain}/`} target="_blank" rel="noreferrer" className="mt-0.5 block break-all font-mono text-sm text-sky-200 underline decoration-sky-200/30 underline-offset-2">{r.domain}</a>}
            <div className="mt-2 flex gap-2">
              <input className="input min-w-0 flex-1 font-mono text-sm" value={domain} placeholder="Its own domain (optional)" inputMode="url" autoCapitalize="none"
                onChange={(e) => setDomain(e.target.value.trim().toLowerCase())} />
              <button className="btn-ghost btn-sm shrink-0" disabled={busy || domain === (r.domain ?? '')}
                onClick={() => run(async () => { await rpc('platform_set_league_domain', { p_league: r.league_id, p_domain: domain || null }); await reload(); }, domain ? 'Domain saved. Point its DNS at the site.' : 'Domain removed')}>Save</button>
            </div>
          </div>
          {!model && (
            <div className="mt-4 space-y-2">
              {!r.commish_seated && r.commish_team && (
                <>
                  <button className="btn-ghost w-full" disabled={busy} onClick={makeInvite}><Ico e="✉️" /> Invite the commissioner</button>
                  {invite && <div className="break-all rounded-lg bg-black/40 px-2.5 py-2 text-xs text-sky-200">{link(invite)}<span className="mt-1 block text-white/50">Good for 14 days. They make their account from it and land in the league as its commissioner.</span></div>}
                </>
              )}
              {r.status === 'setup' && (
                <button className="btn-gold w-full py-3 text-base" disabled={busy || !ready}
                  onClick={() => confirm(`Put ${r.name} live? Its nightly jobs (scores, lineups, ${brand.bot.name}) start tonight.`) && setStatus('active', `${r.name} is live 🏒`)}>
                  {ready ? <><Ico e="🏒" /> Go live</> : 'Go live once every ! is ticked'}
                </button>
              )}
              {r.status === 'active' && <button className="btn-ghost btn-sm w-full" disabled={busy} onClick={() => confirm(`Archive ${r.name}? Its nightly jobs stop; nothing is deleted.`) && setStatus('archived', 'Archived')}>Archive this league</button>}
              {r.status === 'archived' && <button className="btn-ghost btn-sm w-full" disabled={busy} onClick={() => setStatus('setup', 'Back in setup')}>Bring it back to setup</button>}
              {/* for good (migration 242): every row it holds; archiving keeps them */}
              <button className="btn-sm w-full rounded-xl text-red-300 ring-1 ring-red-400/30 hover:bg-red-500/10" disabled={busy} onClick={() => setDeleting(true)}>Delete this league…</button>
              <DeletePool pool={{ league_id: r.league_id, name: r.name }} open={deleting} onClose={() => setDeleting(false)} onDone={() => { setDeleting(false); reload(); }} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NewLeague({ taken, onMade }: { taken: string[]; onMade: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [seats, setSeats] = useState(8);
  const [gold, setGold] = useState(LEAGUE_COLOURS[1].hex);
  const [mark, setMark] = useState<{ a: string; b: string } | null>(null);
  const web = slugTouched ? slug : slugOf(name);
  const start = starterBrand(name || 'New Pool', short || 'NP', gold);
  const wm = mark ?? (start.wordmark as { a: string; b: string });
  const brand = brandOf({ ...start, wordmark: wm } as Partial<Brand>, short || 'NP');
  const slugOk = /^[a-z0-9][a-z0-9-]{1,30}$/.test(web) && !taken.includes(web);
  const ok = name.trim().length >= 2 && short.trim().length >= 1 && slugOk;

  const make = () => run(async () => {
    await rpc<number>('create_league', { p_slug: web, p_name: name.trim(), p_short: short.trim(), p_brand: { ...start, wordmark: wm }, p_seats: seats, p_template: 1 });
    setName(''); setShort(''); setSlug(''); setSlugTouched(false); setMark(null);
    await onMade();
  }, 'League opened. Invite its commissioner from its card.');

  return (
    <div className="space-y-3">
      <BrandPreview name={name || 'Your new league'} brand={brand} compact />
      <div className="card space-y-3 p-3">
        <label className="block"><span className="label">League name</span>
          <input className="input mt-1" maxLength={60} value={name} placeholder="Pond Hockey Pool" onChange={(e) => { setName(e.target.value); setMark(null); }} /></label>
        <div className="grid grid-cols-[6.5rem_1fr] gap-2">
          <label className="block"><span className="label">Short name</span>
            <input className="input mt-1" maxLength={12} value={short} placeholder="PHP" onChange={(e) => setShort(e.target.value)} /></label>
          <label className="block min-w-0"><span className="label">Web name</span>
            <input className={`input mt-1 font-mono text-sm ${web && !slugOk ? 'border-red-400/60' : ''}`} maxLength={31} value={web} placeholder="pond-hockey-pool"
              onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} />
            {web && !slugOk && <span className="mt-1 block text-[11px] text-red-300">{taken.includes(web) ? 'Taken' : 'Lowercase letters, numbers and dashes'}</span>}
          </label>
        </div>
        <div>
          <span className="label">Wordmark</span>
          <div className="mt-1 grid grid-cols-2 gap-2">
            <input aria-label="Wordmark, first line" className="input font-display text-lg font-extrabold uppercase italic text-gold" style={themed(gold)} maxLength={16} value={wm.a} onChange={(e) => setMark({ ...wm, a: e.target.value.toUpperCase() })} />
            <input aria-label="Wordmark, second line" className="input font-display text-lg font-black uppercase" maxLength={16} value={wm.b} onChange={(e) => setMark({ ...wm, b: e.target.value.toUpperCase() })} />
          </div>
        </div>
        <div><span className="label mb-1.5 block">Colour</span><ColourPicker value={gold} onChange={setGold} /></div>
        <div className="flex items-center justify-between gap-3">
          <div><div className="label">GM seats</div><div className="text-xs text-mute">Seat 1 is the commissioner’s. Each starts with 1,000 coins.</div></div>
          <div className="flex shrink-0 items-center gap-1 rounded-full bg-black/30 p-1">
            <button type="button" className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-lg font-bold disabled:opacity-30" disabled={seats <= 2} onClick={() => setSeats(seats - 1)} aria-label="One seat fewer">−</button>
            <span className="num fits-8 text-center font-display text-2xl font-extrabold">{seats}</span>
            <button type="button" className="grid h-9 w-9 place-items-center rounded-full bg-white/10 text-lg font-bold disabled:opacity-30" disabled={seats >= 20} onClick={() => setSeats(seats + 1)} aria-label="One seat more">+</button>
          </div>
        </div>
        <p className="text-xs text-mute">It starts with SaK’s rules, roster and scoring, which its commissioner can change, and stays in setup, off the nightly jobs, until you put it live.</p>
        <button className="btn-gold w-full py-3 text-base" style={themed(gold)} disabled={busy || !ok} onClick={make}>{busy ? <Spinner /> : <><Ico e="✨" /> Open the league</>}</button>
      </div>
    </div>
  );
}

// The inbox from the Start your league page (request_league): who asked, for what. "Open it" builds the league in one
// go (its name, a short name from its initials, a web name, the seats asked for, SaK's rules) and makes the
// commissioner's invite; "Email the invite" opens a ready-written email to the person who asked.
interface Req { id: number; name: string; email: string; league_name: string; teams: number; plays_on: string | null; note: string | null; status: 'new' | 'opened' | 'declined'; league_id: number | null; created_at: string }
const PLAYS_ON: Record<string, string> = { yahoo: 'on Yahoo', espn: 'on ESPN', fantrax: 'on Fantrax', cbs: 'on CBS', sheet: 'on a spreadsheet', new: 'starting fresh', other: 'somewhere else' };
const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((w) => w[0]).join('').toUpperCase().slice(0, 4) || 'NEW';

function Requests({ leagues, reload }: { leagues: Row[]; reload: () => Promise<unknown> }) {
  const { busy, run } = useAction();
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [made, setMade] = useState<Record<number, string>>({});   // request id -> invite link
  const load = () => rpc<Req[]>('platform_league_requests').then(setReqs, () => setReqs([]));
  useEffect(() => { load(); }, []);
  if (!reqs || !reqs.length) return null;
  const fresh = reqs.filter((r) => r.status === 'new');

  const open = (q: Req) => run(async () => {
    const taken = new Set(leagues.map((l) => l.slug));
    const base = (slugOf(q.league_name) || 'league').slice(0, 27); let slug = base; for (let k = 2; taken.has(slug); k++) slug = `${base}-${k}`;
    const short = initials(q.league_name);
    const lid = await rpc<number>('create_league', { p_slug: slug, p_name: q.league_name, p_short: short, p_brand: starterBrand(q.league_name, short, LEAGUE_COLOURS[1].hex), p_seats: q.teams, p_template: 1 });
    await rpc('platform_close_request', { p_id: q.id, p_status: 'opened', p_league: lid });
    const row = (await rpc<Row[]>('platform_leagues')).find((l) => l.league_id === lid);
    if (row?.commish_team) {
      const code = await rpc<string>('platform_invite', { p_league: lid, p_team: row.commish_team, p_days: 14 });
      setMade((m) => ({ ...m, [q.id]: link(code) }));
    }
    await Promise.all([load(), reload()]);
  }, 'League opened, invite ready');

  const mail = (q: Req, url: string) => {
    const first = q.name.split(/\s+/)[0];
    const body = `Hi ${first},\n\n${q.league_name} is ready on ${PRODUCT.name}. This link takes your commissioner's seat (it works once, for 14 days):\n\n${url}\n\nFrom there you can name it, pick its colours, invite your GMs and set your draft. Let me know if you need anything else.\n\nSincerely,\n\nPatrick`;
    return `mailto:${encodeURIComponent(q.email)}?subject=${encodeURIComponent(`${q.league_name} is ready`)}&body=${encodeURIComponent(body)}`;
  };

  return (
    <Section title={<>Requests {fresh.length > 0 && <span className="ml-1 rounded-full bg-gold px-2 py-0.5 align-middle text-xs text-ice">{fresh.length} new</span>}</>}>
      <div className="space-y-2">
        {reqs.slice(0, 12).map((q) => (
          <div key={q.id} className={`card p-3 ${q.status !== 'new' ? 'opacity-60' : ''}`}>
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.06] text-lg">{q.status === 'opened' ? <Ico e="✅" /> : q.status === 'declined' ? '✖️' : <Ico e="📮" />}</span>
              <div className="min-w-0 flex-1">
                <div className="break-words font-semibold text-slate-100">{q.league_name}</div>
                <div className="break-words text-xs text-mute">{q.name} · {q.email}</div>
                <div className="mt-1 text-xs text-slate-300">{q.teams} teams{q.plays_on ? `, ${PLAYS_ON[q.plays_on] ?? q.plays_on}` : ''} · {opened(q.created_at)}</div>
                {q.note && <p className="mt-1.5 break-words rounded-lg bg-black/25 px-2.5 py-1.5 text-xs text-slate-300">{q.note}</p>}
              </div>
            </div>
            {q.status === 'new' && (
              <div className="mt-3 flex gap-2">
                <button className="btn-gold btn-sm flex-1" disabled={busy} onClick={() => confirm(`Open ${q.league_name} with ${q.teams} seats?`) && open(q)}><Ico e="✨" /> Open it</button>
                <button className="btn-ghost btn-sm" disabled={busy} onClick={() => run(async () => { await rpc('platform_close_request', { p_id: q.id, p_status: 'declined' }); await load(); }, 'Declined')}>Decline</button>
              </div>
            )}
            {made[q.id] && (
              <div className="mt-3 space-y-2">
                <div className="break-all rounded-lg bg-black/40 px-2.5 py-2 text-xs text-sky-200">{made[q.id]}</div>
                <a className="btn-primary btn-sm w-full" href={mail(q, made[q.id])}><Ico e="✉️" /> Email the invite to {q.name.split(/\s+/)[0]}</a>
              </div>
            )}
          </div>
        ))}
      </div>
    </Section>
  );
}

// The week's numbers (migration 253): what the product did in the last seven days against all time, and every league by
// when it was last alive, the quietest last. Read every Monday; the numbers decide what's next (docs/DEVELOPMENT.md §8.4).
type Week = { since: string; week: Record<string, number>; all_time: Record<string, number>;
  leagues: { id: number; name: string; kind: 'fantasy' | 'predict'; status: string; members: number; joined_7d: number; calls_7d: number; callers_7d: number; messages_7d: number; last_alive: string | null }[] };
function WeekNumbers() {
  const [w, setW] = useState<Week | null>(null);
  useEffect(() => { rpc<Week>('platform_week').then((r) => setW(r), () => setW(null)); }, []);
  if (!w) return null;
  const ago = (iso: string | null) => {
    if (!iso) return 'never';
    const h = Math.round((Date.now() - new Date(iso).getTime()) / 3600000);
    return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
  };
  const tiles: [string, number, number][] = [
    ['Pools started', w.week.pools_started, w.all_time.pools], ['People joined', w.week.people_joined, w.all_time.people],
    ['First calls', w.week.first_calls ?? 0, w.all_time.first_calls ?? 0],
    ['Calls made', w.week.calls, w.all_time.calls], ['Chat messages', w.week.messages, w.all_time.messages],
    ['Links made', w.week.links_made, w.week.links_made], ['Waitlist', w.week.waitlist, w.all_time.waitlist],
  ];
  return (
    <Section title="This week" right={<span className="text-xs text-mute">since {new Date(w.since).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}>
      <div className="grid grid-cols-3 gap-2">
        {tiles.map(([l, v, all]) => (
          <div key={l} className="rounded-2xl border border-white/[.07] bg-white/[.04] px-2 py-2.5 text-center">
            <div className="num font-display text-2xl font-extrabold leading-none text-white">{v}</div>
            <div className="label mt-1">{lead(l)}</div>
            <div className="num mt-0.5 text-[10px] text-mute">{all} all time</div>
          </div>
        ))}
      </div>
      <ul className="mt-3 divide-y divide-white/[.05] rounded-2xl border border-white/[.07] bg-white/[.03]">
        {w.leagues.map((l) => (
          <li key={l.id} className="px-3 py-2 text-sm">
            <div className="flex items-baseline gap-2">
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-100">{l.name} <span className="font-normal text-[11px] text-mute">{l.kind === 'predict' ? 'pool' : 'league'}</span></span>
              <span className={`num shrink-0 text-xs ${l.last_alive && Date.now() - new Date(l.last_alive).getTime() < 2 * 86400000 ? 'text-emerald-300' : 'text-mute'}`}>{ago(l.last_alive)}</span>
            </div>
            <div className="num mt-0.5 text-xs text-slate-300">{l.members} {l.members === 1 ? 'member' : 'members'}{l.joined_7d ? <span className="text-emerald-300"> +{l.joined_7d}</span> : ''} · {l.calls_7d} calls{l.callers_7d ? ` by ${l.callers_7d}` : ''} · {l.messages_7d} msgs</div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// which pages each league's members open, the last week (migration 270: counts only, no names); the Monday read says how
// many called and talked, this says what they came for
type Use = { league_id: number; name: string; kind: string; pages: { page: string; opens: number; member_days: number }[] };
function PageUse() {
  const [u, setU] = useState<Use[] | null>(null);
  useEffect(() => { rpc<Use[]>('platform_usage', { p_days: 7 }).then((r) => setU(r ?? []), () => setU(null)); }, []);
  if (!u) return null;
  return (
    <Section title="What people open" right={<span className="text-xs text-mute">last 7 days · opens · visits</span>}>
      {u.length === 0 ? <div className="card p-4 text-sm text-mute">Nothing counted yet: pages are counted from 14 October 2026.</div> : (
        <div className="space-y-2">
          {u.map((l) => {
            const top = Math.max(1, ...l.pages.map((p) => p.opens));
            return (
              <div key={l.league_id} className="card p-3">
                <div className="mb-2 flex items-baseline gap-2 text-sm"><span className="min-w-0 flex-1 truncate font-semibold text-white">{l.name}</span><span className="text-[11px] text-mute">{l.kind === 'predict' ? 'pool' : 'league'}</span></div>
                <div className="space-y-1">
                  {l.pages.slice(0, 8).map((p) => (
                    <div key={p.page} className="flex items-center gap-2 text-xs">
                      <span className="w-20 shrink-0 truncate font-semibold text-slate-200">{p.page}</span>
                      <span className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[.06]"><span className="block h-full rounded-full bg-gold/70" style={{ width: `${Math.max(3, (100 * p.opens) / top)}%` }} /></span>
                      <span className="num fits-16 shrink-0 whitespace-nowrap text-right text-mute" title={`${p.opens} opens by ${p.member_days} member-day${p.member_days === 1 ? '' : 's'}`}><b className="text-slate-200">{p.opens}</b> · {p.member_days}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

// the front door, counted (migration 361): marketing pages opened, the start page opened, Start pressed, then what the
// database knows (pools started by real accounts, seats taken), as one path over the last four weeks and by source.
// Counts only: nothing here can follow one visitor from a step to the next, so read it as totals, not as a journey.
type Funnel = { counts: { day: string; step: 'view' | 'start_open' | 'start_go'; page: string; src: string; n: number }[]; started: { day: string; n: number }[]; seats: { day: string; n: number }[] };
// The launch switches (docs/LAUNCH-READINESS-2026-10-28.md): the two the join function can answer for, so whoever sets a
// key sees here that it took, without making a test account to find out. Each is off until its keys are in Supabase's
// function secrets; the line under an unfinished one says what is missing.
type KeyCheck = { state: 'off' | 'ok' | 'refused' | 'unsure'; reason?: string };
function Switches() {
  const [s, setS] = useState<DoorSwitches | null>(null);
  // the store app's alerts (docs/DEVELOPMENT.md §9.122): the push function asks Apple and Google whether they take the
  // keys in its secrets, so a mistyped one shows here the day it is entered. Nothing until the function answers.
  const [app, setApp] = useState<{ apple?: KeyCheck; google?: KeyCheck; cards?: KeyCheck } | null>(null);
  useEffect(() => { doorSwitches().then(setS); }, []);
  useEffect(() => {
    supabase.functions.invoke('push', { body: { status: true } }).then(({ data }) => setApp((data as { apple?: KeyCheck } | null)?.apple ? (data as { apple?: KeyCheck; google?: KeyCheck; cards?: KeyCheck }) : null), () => setApp(null));
  }, []);
  if (!s) return null;
  const key = !!(builtSiteKey() || s.turnstile);
  const apple = app?.apple, google = app?.google, cards = app?.cards;
  const stores = !apple ? [] : [
    {
      k: 'Alerts and Lock Screen cards on iPhone',
      on: apple.state === 'ok', half: apple.state === 'refused' || apple.state === 'unsure',
      label: apple.state === 'refused' ? 'Refused' : apple.state === 'unsure' ? 'Unsure' : undefined,
      note: apple.state === 'ok' ? 'Apple takes the push key. Alerts and Lock Screen cards go through to the app.'
        : apple.state === 'refused' ? `Apple refuses the key (${apple.reason ?? 'no reason given'}), so nothing reaches an iPhone. Check APNS_KEY_ID (the ten characters listed under Keys in the Apple Developer account), APNS_TEAM_ID and that APNS_KEY is that key’s file.`
        : apple.state === 'unsure' ? `Couldn’t tell just now (${apple.reason ?? 'no answer'}). Reload to ask Apple again.`
        : 'Off. Add APNS_KEY_ID, APNS_TEAM_ID and APNS_KEY to the function secrets.',
    },
    ...(cards && apple.state === 'ok' ? [{
      k: 'Lock Screen cards that start by themselves',
      on: cards.state === 'ok', half: cards.state === 'refused' || cards.state === 'unsure',
      label: cards.state === 'refused' ? 'Refused' : cards.state === 'unsure' ? 'Unsure' : undefined,
      note: cards.state === 'ok' ? 'Apple takes broadcasts for the app, so a game night comes up on a member’s Lock Screen with the app closed.'
        : cards.state === 'off' ? 'Off until Broadcast Capability is ticked for the app’s id in the Apple Developer account (Identifiers, com.superpoolsai.app, Push Notifications). Until then a card starts only while the app is open.'
        : `Couldn’t tell just now (${cards.reason ?? 'no answer'}). Reload to ask Apple again.`,
    }] : []),
    ...(google ? [{
      k: 'Alerts on Android',
      on: google.state === 'ok', half: google.state === 'refused' || google.state === 'unsure',
      label: google.state === 'refused' ? 'Refused' : google.state === 'unsure' ? 'Unsure' : undefined,
      note: google.state === 'ok' ? 'Google takes the Firebase service account. Alerts go through to the Android app.'
        : google.state === 'refused' ? `Google refuses the service account (${google.reason ?? 'no reason given'}). Paste the Firebase project’s service account JSON, whole, into FCM_SERVICE_ACCOUNT.`
        : google.state === 'unsure' ? `Couldn’t tell just now (${google.reason ?? 'no answer'}). Reload to ask Google again.`
        : 'Off until the Firebase project’s service account is in FCM_SERVICE_ACCOUNT. Android phones aren’t rung yet.',
    }] : []),
  ];
  const rows: { k: string; on: boolean; half: boolean; note: string; label?: string }[] = [
    {
      k: 'Bot check on the open doors',
      on: key && s.human, half: key !== s.human,
      note: key && s.human ? 'Every door that makes an account, and the waitlist, asks Cloudflare first.'
        : key ? 'The public key is in. Add the secret, TURNSTILE_SECRET, to finish.'
        : s.human ? 'The secret is in without the public key: new accounts are being refused. Add TURNSTILE_SITE_KEY now.'
        : 'Off. Add TURNSTILE_SITE_KEY and TURNSTILE_SECRET to the function secrets, the public key first.',
    },
    {
      k: 'New email confirmed by a code',
      on: s.codes, half: false,
      note: s.codes ? 'A new address gets a 6-digit code before its pool, league or seat opens.'
        : 'Off. Set the two Auth email templates to show the code, then the EMAIL_CODES secret to on.',
    },
    ...stores,
  ];
  return (
    <Section title="Launch switches">
      <div className="card divide-y divide-white/[.06]">
        {!s.known && <p className="p-3 text-xs text-mute">Couldn’t ask the sign-up function just now. Reload to try again.</p>}
        {s.known && rows.map((r) => (
          <div key={r.k} className="flex items-start gap-3 p-3">
            <span className={`mt-0.5 w-[4.25rem] shrink-0 rounded-full px-2 py-0.5 text-center text-[11px] font-bold ${r.on ? 'bg-emerald-400/15 text-emerald-300' : r.half ? 'bg-amber-400/15 text-amber-300' : 'bg-white/[.07] text-slate-300'}`}>{r.on ? 'On' : r.half ? (r.label ?? 'Half set') : 'Off'}</span>
            <span className="min-w-0 flex-1">
              <b className="block text-sm text-slate-100">{r.k}</b>
              <span className="block text-xs leading-snug text-mute">{r.note}</span>
            </span>
          </div>
        ))}
      </div>
    </Section>
  );
}

// Lifecycle email (migration 395): the reminders Super Pools sends because of what someone did or didn't do. The
// switch (off, dry run, on), the steps approved to send, what the last four weeks did, and a button that sends one of
// every step to the admin's own inbox so the real emails are read before they are approved.
interface LcStatus { mode?: string; enabled?: string; holdout_pct?: string; suppressed?: number }
interface LcRow { sequence: string; step: string; status: string; n: number; goal: number }
const LC_STEPS = [
  { step: 'picks_lock', label: 'Picks lock tomorrow', note: 'A member with nothing in, 4 to 30 hours before the lock' },
  { step: 'invite_reminder', label: 'Host: invite reminder', note: 'A day after starting a pool that is under three people' },
  { step: 'invite_last_call', label: 'Host: last reminder', note: 'Around day five, same pool still under three' },
  { step: 'first_call', label: 'First call', note: 'A day after joining with no call made' },
];
function LifecycleEmail() {
  const [st, setSt] = useState<LcStatus | null>(null);
  const [missing, setMissing] = useState<string[] | null>(null);
  const [rows, setRows] = useState<LcRow[]>([]);
  const [note, setNote] = useState('');
  const load = () => {
    rpc<LcStatus>('lifecycle_status').then((r) => setSt(r), () => setSt(null));
    rpc<LcRow[]>('lifecycle_readout', { p_days: 28 }).then((r) => setRows(r ?? []), () => setRows([]));
    supabase.functions.invoke('lifecycle', { body: { status: true } }).then(({ data }) => setMissing((data as { missing?: string[] } | null)?.missing ?? null), () => setMissing(null));
  };
  useEffect(load, []);
  const { run, busy } = useAction();
  if (!st) return null;
  const mode = st.mode ?? 'off';
  const enabled = new Set((st.enabled ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  const set = (m: string, en?: Set<string>) => run(async () => { await rpc('lifecycle_set', { p_mode: m, p_enabled: en ? [...en].join(',') : null }); load(); });
  const n = (step: string, status: string) => rows.filter((r) => r.step === step && r.status === status).reduce((a, r) => a + r.n, 0);
  const goal = (step: string, status: string) => rows.filter((r) => r.step === step && r.status === status).reduce((a, r) => a + r.goal, 0);
  const preview = () => run(async () => {
    const { data, error } = await supabase.functions.invoke('lifecycle', { body: { preview: true } });
    const d = data as { ok?: boolean; preview?: string; error?: string } | null;
    setNote(error || !d?.ok ? (d?.error ?? 'Couldn’t send the previews just now.') : `Sent one of each to ${d.preview}.`);
  });
  return (
    <Section title="Reminder emails">
      <div className="card space-y-3 p-3">
        <p className="text-xs leading-snug text-mute">Short factual emails to people one step short: a host whose pool is under three, a member who hasn’t made a call, picks about to lock. Nobody is emailed until this is On and a step is ticked.</p>
        <div className="flex flex-wrap gap-2">
          {[{ k: 'off', l: 'Off' }, { k: 'dry', l: 'Dry run' }, { k: 'on', l: 'On' }].map((m) => (
            <button aria-pressed={mode === m.k} key={m.k} disabled={busy} onClick={() => set(m.k)} className={`rounded-full border px-3 py-1.5 text-xs font-bold ${mode === m.k ? 'border-gold/60 bg-gold/15 text-gold' : 'border-white/10 bg-white/[.04] text-slate-300'}`}>{m.l}</button>
          ))}
        </div>
        <p className="text-xs leading-snug text-mute">{mode === 'off' ? 'Off: nothing is worked out or written.' : mode === 'dry' ? 'Dry run: every hour it works out who would get what and counts it below. Nothing is sent.' : 'On: the ticked steps are sent, hourly. Unticked steps wait.'}</p>
        {missing && missing.length > 0 && <p className="rounded-lg bg-amber-400/10 p-2 text-xs leading-snug text-amber-200">Before anything can send, set {missing.join(' and ')} in the lifecycle function’s secrets (docs/LIFECYCLE-EMAIL.md).</p>}
        <div className="divide-y divide-white/[.06]">
          {LC_STEPS.map((x) => {
            const sent = n(x.step, 'sent'), dry = n(x.step, 'dry'), held = n(x.step, 'holdout');
            return (
              <label key={x.step} className="flex items-start gap-3 py-2.5">
                <input type="checkbox" className="mt-1" disabled={busy} checked={enabled.has(x.step)}
                  onChange={(e) => { const en = new Set(enabled); if (e.target.checked) en.add(x.step); else en.delete(x.step); set(mode, en); }} />
                <span className="min-w-0 flex-1">
                  <b className="block text-sm text-slate-100">{x.label}</b>
                  <span className="block text-xs leading-snug text-mute">{x.note}</span>
                  <span className="mt-0.5 block text-xs leading-snug text-slate-300">28 days: {sent} sent{sent ? ` (${goal(x.step, 'sent')} came back)` : ''} · {dry} dry · {held} held out{held ? ` (${goal(x.step, 'holdout')} came back)` : ''}{n(x.step, 'failed') ? ` · ${n(x.step, 'failed')} failed` : ''}</span>
                </span>
              </label>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-ghost btn-sm" disabled={busy} onClick={preview}>Email me one of each</button>
          <span className="text-xs text-mute">{note || `${st.suppressed ?? 0} unsubscribed · ${st.holdout_pct ?? '10'}% held out to measure`}</span>
        </div>
      </div>
    </Section>
  );
}

function FrontDoor() {
  const [f, setF] = useState<Funnel | null>(null);
  const [days, setDays] = useState(28);
  useEffect(() => { rpc<Funnel>('platform_funnel', { p_days: days }).then((r) => setF(r), () => setF(null)); }, [days]);
  if (!f) return null;
  const sum = (step: string) => f.counts.filter((c) => c.step === step).reduce((n, c) => n + c.n, 0);
  // the start page's own steps ride on start_open under their own page names (NewPool.tsx): 'new' is the page opened
  const at = (page: string) => f.counts.filter((c) => c.step === 'start_open' && c.page === page).reduce((n, c) => n + c.n, 0);
  const steps = [
    { k: 'Site visits', v: sum('view'), sub: 'superpoolsai.com pages' },
    { k: 'Start page', v: at('new'), sub: 'opened' },
    { k: 'Kind picked', v: at('new-mode'), sub: 'pool or league' },
    { k: 'Event picked', v: at('new-kinds'), sub: 'sports pools only' },
    { k: 'Name step', v: at('new-details'), sub: 'reached' },
    { k: 'Form filled', v: at('new-ready'), sub: 'ready to start' },
    { k: 'Start pressed', v: sum('start_go'), sub: 'tried to start' },
    { k: 'Started', v: f.started.reduce((n, x) => n + x.n, 0), sub: 'by real accounts' },
    { k: 'Seats taken', v: f.seats.reduce((n, x) => n + x.n, 0), sub: 'in every pool' },
  ];
  const top = Math.max(1, ...steps.map((s) => s.v));
  // where visitors came from: the sources with the most site visits, and how many of each reached the start page
  const bySrc = new Map<string, { view: number; open: number }>();
  for (const c of f.counts) {
    if (c.step === 'start_go' || (c.step === 'start_open' && c.page !== 'new')) continue;
    const s = bySrc.get(c.src || '(direct)') ?? { view: 0, open: 0 };
    if (c.step === 'view') s.view += c.n; else s.open += c.n;
    bySrc.set(c.src || '(direct)', s);
  }
  const srcs = [...bySrc.entries()].sort((a, b) => b[1].view + b[1].open - (a[1].view + a[1].open)).slice(0, 8);
  const pages = new Map<string, number>();
  for (const c of f.counts) if (c.step === 'view') pages.set(c.page, (pages.get(c.page) ?? 0) + c.n);
  const topPages = [...pages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  return (
    <Section title="The front door" right={
      <select className="rounded-lg border border-white/10 bg-white/[.04] px-2 py-1 text-xs text-slate-200" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="How far back">
        {[7, 28, 90].map((d) => <option key={d} value={d}>last {d} days</option>)}
      </select>}>
      <div className="card space-y-1.5 p-3">
        {steps.map((s, i) => (
          <div key={s.k} className="flex items-center gap-2 text-xs">
            <span className="w-24 shrink-0"><b className="block text-slate-100">{s.k}</b><span className="text-[10px] text-mute">{s.sub}</span></span>
            <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[.06]"><span className="block h-full rounded-full bg-gold/70" style={{ width: `${Math.max(2, (100 * s.v) / top)}%` }} /></span>
            <span className="num fits-20 shrink-0 text-right"><b className="text-slate-100">{s.v.toLocaleString()}</b>
              {i > 0 && steps[i - 1].v > 0 && <span className="ml-1 text-[10px] text-mute">{Math.round((100 * s.v) / steps[i - 1].v)}%</span>}</span>
          </div>
        ))}
        {f.counts.length === 0 && <p className="pt-1 text-xs text-mute">Nothing counted yet: the count starts the day migration 361 goes live.</p>}
      </div>
      {(srcs.length > 0 || topPages.length > 0) && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div className="card p-3">
            <div className="label mb-1.5">Where they came from</div>
            {srcs.map(([s, x]) => (
              <div key={s} className="flex items-baseline gap-2 text-xs"><span className="min-w-0 flex-1 break-all font-semibold text-slate-200">{s}</span><span className="num text-mute"><b className="text-slate-200">{x.view}</b> visits · {x.open} to start</span></div>
            ))}
          </div>
          <div className="card p-3">
            <div className="label mb-1.5">Pages opened</div>
            {topPages.map(([p, n]) => (
              <div key={p} className="flex items-baseline gap-2 text-xs"><span className="min-w-0 flex-1 truncate font-semibold text-slate-200">{p}</span><span className="num text-slate-200">{n}</span></div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}
