// The week, on a pool's home and a fantasy league's (docs/DEVELOPMENT.md §9.95 and §9.98): who leads, who climbed and
// what happened, each line opening what it is about, with one button that turns it into a picture for the group
// chat. The lines come from one rule per kind of league (src/lib/poolWeek.ts, src/lib/leagueWeek.ts), and the picture
// draws the same ones. It says nothing in a quiet week, and nothing at all until there is a week to tell.
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { useLeague } from '../lib/store';
import { PRODUCT_SHARE_URL, useBrand } from '../lib/brand';
import { useBlocks } from '../lib/blocks';
import { shareCard } from '../lib/shareCard';
import { spanRange, usePoolWeek, weekRange, weekStory, type WeekLine } from '../lib/poolWeek';
import { forCard, h2hWeekStory, leagueWeekStory, useH2HWeek, useLeagueWeek } from '../lib/leagueWeek';
import { ShareButton, useCardBrand } from './ShareButton';
import { Section } from './ui';
import { lead } from './Ico';

// `url` is where the picture's words point: a pool's own join link when none is given, the product for a league
// `span` is the week's own dates when it isn't the seven days to `to` (a head-to-head league's week)
function WeekView({ story, to, note, url, span }: { story: WeekLine[]; to: string; note: string; url?: string; span?: string }) {
  const { me } = useLeague();
  const cardBrand = useCardBrand();
  if (story.length < 2) return null;
  const range = span ?? weekRange(to);
  return (
    <Section title="The week" icon={<CalendarRange className="h-5 w-5 text-gold" />} right={<span className="text-sm text-mute">{range}</span>}>
      <div className="card overflow-hidden p-0">
        <ul className="divide-y divide-white/[.06]">
          {story.map((l, i) => {
            const body = (
              <>
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-xl ${i === 0 ? 'bg-gold/15 ring-1 ring-gold/30' : 'bg-white/[.06]'}`} aria-hidden>{lead(l.icon)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[11px] font-bold uppercase tracking-[.16em] ${i === 0 ? 'text-gold' : 'text-mute'}`}>{l.label}</span>
                  <span className="mt-0.5 flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: l.color }} aria-hidden />
                    <b className="min-w-0 break-words text-white">{l.name}{l.team_id === me?.id ? <span className="ml-1.5 rounded-full bg-gold/15 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-gold">You</span> : null}</b>
                  </span>
                  <span className="mt-0.5 block break-words text-sm leading-snug text-slate-300">{l.text}</span>
                </span>
              </>
            );
            return (
              <li key={l.key}>
                {l.link ? <Link to={l.link} className="flex items-start gap-3 px-3.5 py-3 hover:bg-white/[.03]">{body}</Link> : <div className="flex items-start gap-3 px-3.5 py-3">{body}</div>}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-white/[.06] p-3">
          <ShareButton className="btn-gold w-full py-3" label="Share the week" heading="The week"
            make={() => shareCard({ kind: 'week', brand: cardBrand, range, rows: forCard(story).map((l) => ({ icon: l.icon, label: l.label, name: l.name, color: l.color, text: l.text })) },
              `The week in ${cardBrand.pool}, ${range}.`, url)} />
          <p className="mt-2 text-center text-[11px] text-mute">{note}</p>
        </div>
      </div>
    </Section>
  );
}

// a prediction pool's week, from pool_week() (migration 402); no card until the database can tell it
export function PoolWeekCard() {
  const { teams, league } = useLeague();
  const brand = useBrand();
  const cardBrand = useCardBrand();
  const week = usePoolWeek();
  const { blocked } = useBlocks(league?.league_id);
  const story = useMemo(() => weekStory(week, teams, brand.coin, cardBrand.color, blocked), [week, teams, brand.coin, cardBrand.color, blocked]);
  if (!week) return null;
  return <WeekView story={story} to={week.to}
    note={`${week.settled > 0 ? `${week.settled} question${week.settled === 1 ? '' : 's'} settled` : 'Nothing settled'} and ${week.calls} call${week.calls === 1 ? '' : 's'} made in the last seven days.`} />;
}

// a fantasy league's week: a league played for the season's points tells its last seven days (§9.98), a head-to-head
// league its last finished week of matchups (§9.101); a categories league has no points to add up, and the playoffs
// are their own race
export function LeagueWeekCard() {
  const { teams, league, kind, standings, playoffs, players, leagueDay } = useLeague();
  const cardBrand = useCardBrand();
  const points = kind !== 'predict' && league?.phase === 'season' && !league?.categories?.length;
  const on = points && league?.format !== 'h2h' && !playoffs.some((t) => Number(t.points) !== 0);
  const h2hOn = points && league?.format === 'h2h';
  const week = useLeagueWeek(on, leagueDay);
  const h2h = useH2HWeek(h2hOn, leagueDay);
  const { blocked } = useBlocks(league?.league_id);
  const story = useMemo(() => {
    const name = (id: number) => players.get(id)?.name ?? null;
    return h2hOn ? h2hWeekStory(h2h, teams, name, cardBrand.color, blocked) : leagueWeekStory(week, standings, teams, name, cardBrand.color, blocked);
  }, [h2hOn, h2h, week, standings, teams, players, cardBrand.color, blocked]);
  if (h2hOn) {
    return h2h ? <WeekView story={story} to={h2h.to} span={`Week ${h2h.week}, ${spanRange(h2h.from, h2h.to)}`}
      note={`From week ${h2h.week}’s matchups, the lineups and the chat.`} url={PRODUCT_SHARE_URL('week')} /> : null;
  }
  if (!on || !week) return null;
  return <WeekView story={story} to={week.to} note="From the last seven days of the standings, the lineups and the chat." url={PRODUCT_SHARE_URL('week')} />;
}
