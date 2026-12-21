// The pool's week on its home (docs/DEVELOPMENT.md §9.95): who leads, who climbed, the call of the week, the miss, the
// busiest caller and the chirp everyone reacted to, with one button that turns it into a picture for the group chat.
// It says nothing in a quiet week, and nothing at all until the database can tell it (src/lib/poolWeek.ts).
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarRange } from 'lucide-react';
import { useLeague } from '../lib/store';
import { useBrand } from '../lib/brand';
import { useBlocks } from '../lib/blocks';
import { shareCard } from '../lib/shareCard';
import { usePoolWeek, weekRange, weekStory } from '../lib/poolWeek';
import { ShareButton, useCardBrand } from './ShareButton';
import { Section } from './ui';

export function PoolWeekCard() {
  const { teams, league, me } = useLeague();
  const brand = useBrand();
  const cardBrand = useCardBrand();
  const week = usePoolWeek();
  const { blocked } = useBlocks(league?.league_id);
  const story = useMemo(() => weekStory(week, teams, brand.coin, cardBrand.color, blocked), [week, teams, brand.coin, cardBrand.color, blocked]);
  if (!week || story.length < 2) return null;
  const range = weekRange(week.to);
  // the picture holds five lines: with all six to tell, who made the most calls is the one left on the page
  const onCard = story.length > 5 ? story.filter((l) => l.key !== 'busy') : story;
  return (
    <Section title="The week" icon={<CalendarRange className="h-5 w-5 text-gold" />} right={<span className="text-sm text-mute">{range}</span>}>
      <div className="card overflow-hidden p-0">
        <ul className="divide-y divide-white/[.06]">
          {story.map((l, i) => {
            const body = (
              <>
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-xl ${i === 0 ? 'bg-gold/15 ring-1 ring-gold/30' : 'bg-white/[.06]'}`} aria-hidden>{l.icon}</span>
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
            make={() => shareCard({ kind: 'week', brand: cardBrand, range, rows: onCard.map((l) => ({ icon: l.icon, label: l.label, name: l.name, color: l.color, text: l.text })) },
              `The week in ${cardBrand.pool}, ${range}.`)} />
          <p className="mt-2 text-center text-[11px] text-mute">{week.settled > 0 ? `${week.settled} question${week.settled === 1 ? '' : 's'} settled` : 'Nothing settled'} and {week.calls} call{week.calls === 1 ? '' : 's'} made in the last seven days.</p>
        </div>
      </div>
    </Section>
  );
}
