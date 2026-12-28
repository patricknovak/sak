# The guides and free tools (15 December 2026): pages that answer what people type into a search box before they ever
# look for an app. "How does a survivor pool work", "confidence pool strategy", "printable NFL playoff bracket",
# "football squares generator", "office pool ideas", "funny pool names". Each one is the whole answer, written to be
# useful on its own, and ends on the pool that does the scoring for them. Written through guide_page() in gen_sports.py.
#
# Rules for this file. Every claim about what Super Pools does is one the app does today (docs/POOL-TYPES.md says which
# migration built it); a rule of thumb about playing well is general advice and is worded that way; no page promises a
# result. The landing's copy test applies (supabase/tests/landing-copy-safe.test.mjs): none of the gambling words, and
# never money. NFL dates are events_content.py's.
from events_content import FIELD, WILD, SB, MM_LOCK, MM_END
from sports_content import a, APP_Q, APP_A

PUBLISHED = '2026-12-15'
UPDATED = '2026-12-22'

# The start buttons follow the calendar, as the event pages' do (22 December 2026): the NFL's regular season leaves the
# app's list on the night of 10 January, and from then a `comp=nfl` link opens a bare start page in the two weeks people
# search for these most. Each guide names its playoff game until that is over, then the plain start page.
def until(*steps):
    """[(query, label, the moment it ends or None)] in order, as `ctas` for buttons() in gen_sports.py"""
    out, frm = [], None
    for q, label, end in steps:
        out.append(dict(q=q, label=label, attrs={**({'data-from': frm} if frm else {}), **({'data-until': end} if end else {})}))
        frm = end
    return out

CONF = '2027-01-31T20:00:00Z'       # championship Sunday: too late to begin an Eliminator
NBA_END = '2027-04-05T04:00:00Z'    # the last full week of the NBA's regular season begins
MONEY = ('Is there any money in it?', 'No. Super Pools is free and pools are played for points and a crown. Supercoins are never bought, never sold and never turned into money.')
APPQ = (APP_Q, APP_A)

def rel(*keys):
    return [RELATED[k] for k in keys]

# icon, name, line, href, the word on the right
RELATED = {
    'survivor': ('shield', 'Survivor pools', 'The rules, the settings to agree on and how to last past week 5.', '/survivor-pool', 'Read'),
    'pickem': ('check', "NFL pick'em pools", 'Straight up, against the spread or confidence, and which suits your group.', '/nfl-pickem-pool', 'Read'),
    'confidence': ('target', 'Confidence pools', 'How the points work, with a worked week, and where pools are won.', '/confidence-pool', 'Read'),
    'lms': ('shield', 'Last man standing', 'The Premier League version: one club a matchweek, a draw puts you out.', '/last-man-standing', 'Read'),
    'predictor': ('target', 'Score predictor leagues', 'Call every score with friends: 3 for exact, 1 for the result.', '/score-predictor', 'Read'),
    'hockey': ('box', 'How to run a hockey pool', 'Draft, box or pick a team: the formats, the scoring and the dates.', '/hockey-pool-guide', 'Read'),
    'office': ('users', 'How to run an office pool', 'Pick the format for your crowd, and a calendar for the whole year.', '/office-pool', 'Read'),
    'names': ('trophy', 'Pool names', 'More than a hundred names for brackets, squares, survivor and hockey pools.', '/pool-names', 'Browse'),
    'bracket': ('bracket', 'Printable NFL playoff bracket', 'The 14-team bracket for 2026-27 on one page, blank or with the teams.', '/printable-nfl-playoff-bracket', 'Print'),
    'mmbracket': ('bracket', 'Printable March Madness bracket', 'The 2027 bracket on one page, blank, with the new Opening Round.', '/printable-march-madness-bracket', 'Print'),
    'squares': ('grid', 'Football squares generator', 'Fill a 10 by 10 or 5 by 5 grid, draw the numbers and print it. Free.', '/football-squares-generator', 'Open'),
    'runplayoff': ('bracket', 'How to run an NFL playoff pool', 'The dates, the scoring with a worked example, and three messages to paste.', '/how-to-run-an-nfl-playoff-pool', 'Read'),
    'posurvivor': ('shield', 'NFL playoff survivor pools', 'Four rounds, four different teams: the rules, a plan and a pick sheet.', '/nfl-playoff-survivor-pool', 'Read'),
    'picture': ('bracket', 'The NFL playoff picture, live', 'The seeds and wild card games as the standings stand today.', '/nfl-playoff-bracket', 'See'),
    'nflpools': ('bracket', 'NFL playoff pools', 'The bracket, a pick on every game, the Eliminator and squares.', '/nfl-playoff-pools', 'See'),
    'sbsquares': ('grid', 'Super Bowl squares', 'The grid on Super Bowl LXI, scored every quarter by itself.', '/super-bowl-squares', 'See'),
    'props': ('sheet', 'Super Bowl prop sheet', 'Eight calls on the game, a point each, settled as it plays.', '/super-bowl-prop-sheet', 'See'),
    'sbideas': ('trophy', 'Super Bowl pool ideas', 'Seven games for a party or an office, and which one suits your crowd.', '/super-bowl-pool-ideas', 'Read'),
    'madness': ('bracket', 'March Madness pools', 'The 63-game bracket for your group, from Selection Sunday.', '/march-madness-pools', 'See'),
    'cup': ('box', 'Stanley Cup playoff pools', 'The playoff box pool and the bracket, from the night the field is set.', '/stanley-cup-playoff-pools', 'See'),
    'soccer': ('target', 'Soccer pools', 'Every game you can run on the Premier League today.', '/soccer-pools', 'See'),
    'hockeypools': ('box', 'Hockey pools', 'The box pool, live from the next puck drop.', '/hockey-pools', 'See'),
    'host': ('users', "Run your group's pool", 'The winter as a calendar, each event one tap to start.', '/host', 'See'),
}

# ------------------------------------------------------------------------------------------------ survivor
SURVIVOR = dict(
    slug='survivor-pool', name='Survivor pools', published=PUBLISHED,
    title='NFL Survivor Pool: Rules, Settings and Strategy | Super Pools',
    desc='How an NFL survivor pool works: the rules, the settings to agree on before week 1, and how to last past the weeks that knock most people out. Run one free.',
    og_title='How a survivor pool works, and how to last',
    og_desc='One team a week, never the same one twice. The rules, the settings worth arguing about and the thinking that keeps you alive.',
    eyebrow='Survivor, eliminator, last one standing',
    h1='How a survivor pool works, <span class="l2"><em>and how to last.</em></span>',
    sub='Pick one team to win each week. If they win you play on; if they lose you are out. You can never pick the same team twice. That is the whole game, and it is the best pool there is for a group that will not do homework.',
    modified=UPDATED,
    ctas=until(('comp=nfl&kind=survivor&src=guide-survivor', 'Start a survivor pool', FIELD),
               ('comp=nfl-post-2026&kind=survivor&src=guide-survivor', 'Start a playoff survivor pool', CONF),
               ('src=guide-survivor', 'Start a pool', None)), jump=('The rules', '#rules'),
    sections=[
        dict(id='rules', eyebrow='The rules', h2='Five rules, and you know the game.', html='''        <ol>
          <li><b>One pick a week.</b> Choose one team you think will win its game. No spread, no score, just the winner.</li>
          <li><b>Win and you survive.</b> Your team wins, you are through to next week.</li>
          <li><b>Lose and you are out.</b> In most pools a tie counts as a loss too. Agree on that before the season, not after the first tie.</li>
          <li><b>Each team once.</b> Use the best team in week 1 and it is gone for the year. This is where every hard decision in the game comes from.</li>
          <li><b>Last one standing wins.</b> The pool ends when one person is left, or when the season does.</li>
        </ol>
        <p>The same game goes by three names. Americans say <b>survivor pool</b>, some sites call it an <b>eliminator</b> or <b>knockout pool</b>, and British football fans know it as <b><a href="/last-man-standing">last man standing</a></b>. In the Super Pools app it is called last one standing; for the playoffs this site also calls it the Eliminator.</p>'''),
        dict(id='settings', eyebrow='Before week 1', h2='Six settings to agree on.', html='''        <p>Most survivor arguments are about a rule nobody wrote down. Settle these when you start the pool.</p>
        <table class="gtable">
          <tr><th>The question</th><th>The usual answers</th><th>What we would pick</th></tr>
          <tr><td>How many lives?</td><td>One strike and out, or two or three lives.</td><td>One life for a big pool. Two for a group of friends, so nobody is done by week 2.</td></tr>
          <tr><td>What is a tie?</td><td>A loss, a win, or a strike.</td><td>A tie costs a life. It is rare and it should hurt.</td></tr>
          <tr><td>What if someone forgets?</td><td>Out, or a strike.</td><td>A missed week costs a life, the same as a loss. Send a reminder the day before.</td></tr>
          <tr><td>When do picks lock?</td><td>At the week's first kickoff, or each pick at its own game.</td><td>Each pick at its own kickoff, so a Thursday game does not rush the whole pool.</td></tr>
          <tr><td>Can people see each other's picks?</td><td>Always, never, or after the lock.</td><td>After the lock. Before it, people copy the room.</td></tr>
          <tr><td>What if everyone goes out the same week?</td><td>They share it, or they all come back for another week.</td><td>Decide it now. Either is fine; deciding it afterwards is not.</td></tr>
        </table>
        <p class="gnote"><b>On Super Pools:</b> you choose one to three lives when you start the pool. A loss, a tie or a week with no pick each cost one life. Every pick locks at its own kickoff, and the pool's split of picks shows only after the lock.</p>'''),
        dict(id='strategy', eyebrow='Playing it well', h2='How to last past week 5.', html='''        <p>Most of a survivor pool goes out early, and nearly always the same way: on a big favourite that lost at home. There is no pick that cannot lose. What you can do is make fewer careless ones.</p>
        <h3>Take the surest win you can afford</h3>
        <p>Each week, start with the game where one team is the clearest favourite. Then ask what picking it costs you. A strong team with easy games still to come is worth saving. A middling team that happens to be at home against the worst team in the league this week is the perfect pick: likely to win, and you will not miss it later.</p>
        <h3>Look four weeks ahead, not one</h3>
        <p>Before you pick, look at the next month of the schedule and pencil in a team for each week. If your plan needs the same team twice, fix it now. The people who reach December are the ones who still have two or three good teams left when everyone else is choosing between coin flips.</p>
        <h3>Be careful with division games and road favourites</h3>
        <p>Teams that play each other twice a year know each other well, and those games are closer than the records suggest. A favourite playing away is less safe than the same favourite at home. Neither is a rule, both are reasons to look for a different game.</p>
        <h3>In a big pool, think about everyone else</h3>
        <p>If half the pool is on one team and it loses, half the pool is gone and you are suddenly close to winning. In a pool of a hundred, picking the second surest team when the whole room is on the first can be the better play. In a pool of eight friends it matters much less: just survive.</p>
        <h3>Short weeks are traps</h3>
        <p>Thursday games, holiday games and the last week of the season, when good teams rest their starters, produce more surprises than an ordinary Sunday. If a normal Sunday game is nearly as safe, take it.</p>'''),
        dict(id='start', eyebrow='When to start', h2='You have not missed it.', html='''        <p>A survivor pool does not have to start in week 1. Three good moments to start one:</p>
        <ul>
          <li><b>Any week of the regular season.</b> Start from the next week still to be played. With fewer weeks left, one life is plenty.</li>
          <li><b>The NFL playoffs.</b> A four-round Eliminator: one team to win each round, never the same one twice. It starts on wild card weekend, Saturday 16 January 2027. With only 14 teams and four rounds, saving a team for the Super Bowl is the whole puzzle. <a href="/nfl-playoff-survivor-pool">The playoff rules, a plan and a pick sheet to print.</a></li>
          <li><b>Another sport.</b> The NBA and NHL work by the week, and the Premier League version, <a href="/last-man-standing">last man standing</a>, runs by the matchweek.</li>
        </ul>'''),
    ],
    related=rel('posurvivor', 'pickem', 'confidence', 'lms', 'names'),
    faq=[
        ('How does a survivor pool work?', 'Everyone picks one team to win each week. If your team wins you move on; if it loses you are out. You cannot pick the same team twice in a season. The last person left wins.'),
        ('What happens if my team ties?', 'It depends on the pool. Most count a tie as a loss. On Super Pools a tie costs one life, the same as a loss.'),
        ('How many lives should a survivor pool have?', 'One life is the classic rule and works for a big pool. For a small group of friends, two lives keeps people in past the first few weeks. Super Pools lets the host choose one, two or three.'),
        ('Can you start a survivor pool in the middle of the season?', 'Yes. Start from the next week still to be played, or run a four-round Eliminator on the playoffs.'),
        ('What is the best survivor pool strategy?', 'Take the clearest favourite you can afford to use, plan a team for each of the next four weeks before you pick, and be wary of division games, road favourites and short weeks. In a large pool it can pay to avoid the team most of the room is picking.'),
        MONEY, APPQ,
    ],
    close_h2='Start one before the next kickoff.',
    close_p='A minute to set up, one link for the group chat, and friends join with just a name. It keeps score, counts the lives and sends the reminders.',
    close_link=('NFL pools', '/football-pools'),
    league_note='Not affiliated with the NFL or any team.',
)

# ------------------------------------------------------------------------------------------------ pick'em
PICKEM = dict(
    slug='nfl-pickem-pool', name="NFL pick'em pools", published=PUBLISHED,
    title="NFL Pick'em Pool: Rules, Formats, Tiebreakers | Super Pools",
    desc="How an NFL pick'em pool works: straight up, against the spread or confidence, the tiebreaker, missed picks and how to keep a group playing all season. Free.",
    og_title="How to run an NFL pick'em pool",
    og_desc='Straight up, against the spread or confidence. The rules, the tiebreaker and the settings that keep a group playing to week 18.',
    eyebrow="Pick'em",
    h1="How to run an NFL pick'em pool <span class=\"l2\"><em>people finish.</em></span>",
    sub="Everyone picks the winner of every game, every week. The most right picks wins. It is the most played pool in football, and the settings you choose decide whether your group is still playing in December.",
    modified=UPDATED,
    ctas=until(('comp=nfl&kind=pickem&src=guide-pickem', "Start a pick'em pool", FIELD),
               ('comp=nfl-post-2026&kind=series&src=guide-pickem', 'Pick every playoff game', SB),
               ('src=guide-pickem', 'Start a pool', None)), jump=('The three formats', '#formats'),
    sections=[
        dict(id='formats', eyebrow='Choose one', h2="Three kinds of pick'em.", html='''        <table class="gtable">
          <tr><th>Format</th><th>How you score</th><th>Best for</th></tr>
          <tr><td><b>Straight up</b></td><td>Pick who wins each game. A point for every right pick.</td><td>Families, offices and anyone new. Nobody needs to know what a spread is.</td></tr>
          <tr><td><b>Against the spread</b></td><td>Pick who covers the line. The favourite has to win by more than the number; the underdog can lose by less.</td><td>Groups who follow the NFL closely. It makes every game a real decision, because the favourite is no longer the easy answer.</td></tr>
          <tr><td><b><a href="/confidence-pool">Confidence</a></b></td><td>Pick every winner, then rank your picks. Your surest pick is worth the most points.</td><td>Groups who found straight up too easy. Two people with the same picks can finish far apart.</td></tr>
        </table>
        <p>If you are not sure, start straight up. It is easy to make a pool harder next season and hard to win people back once they have stopped picking.</p>'''),
        dict(id='rules', eyebrow='The settings', h2='Five decisions before week 1.', html='''        <h3>When picks lock</h3>
        <p>Either everything locks at the first kickoff of the week, or each pick locks at its own kickoff. The second is kinder: a Thursday night game does not force the whole pool to pick Sunday's games four days early, and a late injury can still change a mind.</p>
        <h3>The tiebreaker</h3>
        <p>The standard tiebreaker is the total points scored in the week's last game, usually Monday night. Everyone guesses a number and the closest wins the week when picks are level.</p>
        <h3>What happens to a missed pick</h3>
        <p>Someone always forgets. The harsh rule scores a missed pick as zero. The friendlier rule gives a missed pick the favourite, so one forgotten week does not end a season. For a group of friends, be friendly.</p>
        <h3>Whether to drop the worst weeks</h3>
        <p>Dropping each person's one or two lowest weeks keeps people in the race after a holiday or a bad Sunday. It matters most in a long pool with casual players.</p>
        <h3>Who can see the picks</h3>
        <p>Hide everyone's picks until the game locks. If picks are visible early, the last person to pick has an advantage and people simply copy whoever is leading.</p>
        <p class="gnote"><b>On Super Pools:</b> each pick locks at its own kickoff. The tiebreaker is the total in the week's last game. You can switch on the favourite for a missed pick, drop up to three of each person's lowest weeks, and play straight up, against the spread or confidence. Against the spread, each pick keeps the line it was made at, and landing exactly on the number scores nothing for either side.</p>'''),
        dict(id='keep', eyebrow='Running it', h2='How to keep people picking.', html='''        <ul>
          <li><b>Crown a winner every week,</b> not only at the end. A season table rewards the same two people from October on. A weekly winner gives everyone a reason to pick again.</li>
          <li><b>Remind people twice:</b> once before the week's first game, and once on Sunday morning.</li>
          <li><b>Put the chat where the picks are.</b> The pool is the excuse; the talk is the point.</li>
          <li><b>Let late joiners in.</b> A pool can start from any week. A friend who joins in November can still win a week.</li>
          <li><b>Carry it into January.</b> When the season ends, the same group rolls into a <a href="/nfl-playoff-pools">playoff bracket</a> and a <a href="/super-bowl-squares">Super Bowl grid</a>.</li>
        </ul>'''),
    ],
    related=rel('confidence', 'survivor', 'nflpools', 'office', 'names'),
    faq=[
        ("How does an NFL pick'em pool work?", 'Each week everyone picks the winner of every NFL game. A right pick is worth a point, or more in a confidence pool. The most points wins the week, and the totals add up over the season.'),
        ('What does against the spread mean?', 'Each game has a line. The favourite has to win by more than the line for a pick on it to count; the underdog can lose by less than the line, or win. It makes each game closer to a coin flip.'),
        ("What is the tiebreaker in a pick'em pool?", "Usually the total points in the week's last game. Everyone guesses the total and the closest guess wins when picks are level."),
        ('What happens if someone forgets to pick?', 'It depends on the rule the pool chose. Some pools score it as zero. On Super Pools the host can switch on the favourite for a missed pick.'),
        ("Can you start a pick'em pool mid-season?", 'Yes. A pool starts from the next week still to be played, and each week has its own winner.'),
        MONEY, APPQ,
    ],
    close_h2='Start yours before kickoff.',
    close_p='Name it, choose the format and drop one link in the group chat. Friends join with just a name, and the pool scores itself as games go final.',
    close_link=('NFL pools', '/football-pools'),
    league_note='Not affiliated with the NFL or any team.',
)

# ------------------------------------------------------------------------------------------------ confidence
CONFIDENCE = dict(
    slug='confidence-pool', name='Confidence pools', published=PUBLISHED,
    title='Confidence Pool: How It Works and How to Win | Super Pools',
    desc="How a confidence pool works, with a worked week: rank every pick from surest to least sure, and a right pick earns its number. Where the points are won and lost.",
    og_title='Confidence pools, explained with a worked week',
    og_desc='Rank every pick from surest to least sure. A right pick earns its number. Here is where the points are really won.',
    eyebrow="Confidence pick'em",
    h1='Confidence pools, <span class="l2"><em>explained.</em></span>',
    sub="A confidence pool is pick'em with one extra question: how sure are you? You pick the winner of every game, then rank your picks. Your surest pick is worth the most points and your shakiest is worth one.",
    modified=UPDATED,
    # confidence is a way to play pick'em, which the NFL's playoffs don't offer; the NBA's weeks do
    ctas=until(('comp=nfl&kind=pickem&src=guide-confidence', 'Start a confidence pool', FIELD),
               ('comp=nba-2026-27&kind=pickem&src=guide-confidence', 'Start one on the NBA', NBA_END),
               ('src=guide-confidence', 'Start a pool', None)), jump=('A worked week', '#example'),
    sections=[
        dict(id='how', eyebrow='The rules', h2='How the points work.', html='''        <ol>
          <li><b>Pick the winner of every game</b> that week.</li>
          <li><b>Give each pick a number,</b> from 1 up to the number of games. In a 16-game week that is 1 to 16. Each number is used once.</li>
          <li><b>A right pick earns its number.</b> A wrong pick earns nothing.</li>
          <li><b>The most points wins the week.</b></li>
        </ol>
        <p>In a 16-game week the most anyone can score is 136, which is 16 + 15 + 14 and so on down to 1. In a 14-game week it is 105, and in a 13-game week, 91.</p>'''),
        dict(id='example', eyebrow='A worked week', h2='Same picks, different scores.', html='''        <p>Two friends pick the same winners in a five-game slate and both get four of five right. In a straight up pool they are level. In a confidence pool they are not. The one game they got wrong was Game C.</p>
        <table class="gtable gnum">
          <tr><th>Game</th><th>Result</th><th>Sam ranked it</th><th>Sam scores</th><th>Alex ranked it</th><th>Alex scores</th></tr>
          <tr><td>Game A</td><td>Right</td><td>5</td><td>5</td><td>2</td><td>2</td></tr>
          <tr><td>Game B</td><td>Right</td><td>4</td><td>4</td><td>4</td><td>4</td></tr>
          <tr><td>Game C</td><td>Wrong</td><td>1</td><td>0</td><td>5</td><td>0</td></tr>
          <tr><td>Game D</td><td>Right</td><td>3</td><td>3</td><td>3</td><td>3</td></tr>
          <tr><td>Game E</td><td>Right</td><td>2</td><td>2</td><td>1</td><td>1</td></tr>
          <tr><td><b>Total</b></td><td>4 of 5</td><td></td><td><b>14</b></td><td></td><td><b>10</b></td></tr>
        </table>
        <p>Sam put only one point on the game that went wrong. Alex put five on it. Same picks, four points apart. That gap, repeated over a season, is the whole game.</p>'''),
        dict(id='strategy', eyebrow='Playing it well', h2='Where the points are won.', html='''        <h3>The top of your list matters most</h3>
        <p>In a 16-game week your top four picks are worth 58 of the 136 points. Getting your 16 wrong costs more than getting your bottom five wrong together. Spend your time on the top of the list, not the coin flips at the bottom.</p>
        <h3>Rank by how sure you are, not by how much you like the team</h3>
        <p>The honest order is from the most lopsided game to the closest one. The team you support does not belong at 16 unless it is also the week's clearest favourite.</p>
        <h3>Put your upset picks low</h3>
        <p>If you fancy an underdog, pick it, and give it a small number. If you are right you gain on everyone who had the favourite. If you are wrong you have lost a point or two. A long shot ranked high is how good weeks become bad ones.</p>
        <h3>To win a week, differ somewhere in the middle</h3>
        <p>If you copy the favourites in the obvious order you will finish near the middle every week, because most of the room did the same. Weeks are won by the person who was right about a game ranked 7 to 11 that the room got wrong. One or two considered disagreements in the middle is enough.</p>
        <h3>Mind the early games</h3>
        <p>A pick usually locks at its game's kickoff. If your number 16 is on Thursday night, it is locked before you have seen Sunday's injury news. That is fine if the game is lopsided; just do it on purpose.</p>'''),
        dict(id='run', eyebrow='Running one', h2='Three things to settle.', html='''        <ul>
          <li><b>Byes and short weeks.</b> The numbers run from 1 to however many games there are that week, so a 13-game week tops out at 13.</li>
          <li><b>A missed pick.</b> Decide whether it scores nothing or takes the favourite with the lowest number still free.</li>
          <li><b>The tiebreaker.</b> The total points in the week's last game, closest guess wins.</li>
        </ul>
        <p class="gnote"><b>On Super Pools:</b> choose Confidence when you start a pick'em pool. You number each week's picks from 1 up to the number of games, a right pick earns its number, and if you switch on the favourite for missed picks, a forgotten game takes the favourite with the lowest number still free. It works on the NFL, the NBA, the NHL and Premier League matchweeks.</p>'''),
    ],
    related=rel('pickem', 'survivor', 'nflpools', 'office', 'names'),
    faq=[
        ('What is a confidence pool?', "A pick'em pool where you also rank your picks. In a 16-game week you give each pick a number from 16, your surest, down to 1. A right pick earns its number in points."),
        ('What is the highest score in a confidence pool?', 'In a 16-game week, 136 points. In a 15-game week, 120. In a 14-game week, 105. In a 13-game week, 91.'),
        ('How should I rank my confidence picks?', 'From the most lopsided game to the closest. Put picks you are unsure about, and any upsets, at the bottom where a miss costs little.'),
        ('How do you win a confidence pool?', 'Protect the top of your list, since the top four picks are worth over 40 per cent of the points, and disagree with the room on one or two games in the middle of your ranking.'),
        ("Is a confidence pool better than regular pick'em?", 'It is better for a group that follows the sport and found straight up too easy. For a group with casual players, plain pick\'em is simpler to explain.'),
        MONEY, APPQ,
    ],
    close_h2='Rank this week with your group.',
    close_p="Start a pick'em pool, choose Confidence and send one link. It adds up the numbers for you.",
    close_link=("NFL pick'em pools", '/nfl-pickem-pool'),
    league_note='Not affiliated with the NFL or any team.',
)

# ------------------------------------------------------------------------------------------------ last man standing
LMS = dict(
    slug='last-man-standing', name='Last man standing', published=PUBLISHED,
    title='Last Man Standing: Premier League Rules and Tips | Super Pools',
    desc='How a Premier League last man standing competition works: one club to win each matchweek, never the same one twice, a draw puts you out. Rules, tips and a free one to run.',
    og_title='Last man standing, the Premier League way',
    og_desc='One club to win each matchweek, never the same one twice. A draw and you are out. The rules, the tips and a free one to run.',
    eyebrow='Premier League · last man standing',
    h1='Last man standing: <span class="l2"><em>the rules, and how to stay in.</em></span>',
    sub='Pick one Premier League club to win each matchweek. If they win, you are through. If they draw or lose, you are out. You cannot pick the same club twice. The pub classic, and the easiest football competition to run with friends or at work.',
    cta='comp=epl&kind=survivor&src=guide-lms', cta_label='Start a last man standing', jump=('The rules', '#rules'),
    sections=[
        dict(id='rules', eyebrow='The rules', h2='The whole game in five lines.', html='''        <ol>
          <li><b>One club each matchweek.</b> Pick a club you think will win its match.</li>
          <li><b>A win takes you through.</b></li>
          <li><b>A draw or a loss puts you out.</b> This is what makes the football version harder than the American one: about a quarter of Premier League matches end level.</li>
          <li><b>Each club once.</b> Use a title contender in week 1 and you cannot use them again.</li>
          <li><b>The last one left wins.</b> If everyone left goes out in the same week, most competitions either share it or bring those players back for another round. Agree which before you start.</li>
        </ol>'''),
        dict(id='settings', eyebrow='Before you start', h2='What to agree on.', html='''        <ul>
          <li><b>The deadline.</b> Either the first kick-off of the matchweek, or each pick at its own kick-off. Matchweeks now stretch from Friday to Monday, so a pick that locks at its own kick-off is kinder.</li>
          <li><b>A missed pick.</b> The usual rule is that you are out. Some groups give the forgetful player the lowest-placed club still available. Either way, a reminder the day before saves friendships.</li>
          <li><b>Postponed matches.</b> If your match is called off, the usual rule is that you go through and get the club back.</li>
          <li><b>Lives.</b> A second life keeps a small group playing longer. In a big competition, one life is the tradition.</li>
          <li><b>When it restarts.</b> Many groups start a new round the week after someone wins, so there are several winners in a season.</li>
        </ul>
        <p class="gnote"><b>On Super Pools:</b> last one standing runs on the Premier League and the WSL by the matchweek. The host picks one to three lives; a draw, a loss or a week with no pick costs one. Picks lock at kick-off and the group's split of picks shows only after the lock.</p>'''),
        dict(id='tips', eyebrow='Staying in', h2='Six tips that actually help.', html='''        <h3>Back home sides against the bottom three</h3>
        <p>The pick to look for each week is a solid club at home to a side near the foot of the table. It does not need to be one of the title contenders, and it is better if it is not, because you want to keep those.</p>
        <h3>Do not burn the best clubs in August</h3>
        <p>Early in the season almost everyone is still in and almost any decent pick will do. The top clubs are far more valuable in the winter, when you have used up the easy options and they are still winning most weeks.</p>
        <h3>Plan around the fixture list</h3>
        <p>Look four or five matchweeks ahead and pencil in a club for each. If two of your weeks need the same club, change the plan now, not on the Saturday.</p>
        <h3>Be wary after Europe and around the cups</h3>
        <p>A club that played in Europe on Thursday and rotates on Sunday is a less safe pick than its league position suggests. The same goes for the weeks around domestic cup ties.</p>
        <h3>Away favourites draw more than you think</h3>
        <p>Because a draw puts you out, an away favourite is a much weaker pick than it looks. Given two similar choices, take the one playing at home.</p>
        <h3>In a big competition, dodge the crowd now and then</h3>
        <p>If most of the room is on one club and it draws, most of the room is gone. When two picks look equally safe, the less popular one is worth more.</p>'''),
    ],
    related=rel('predictor', 'soccer', 'survivor', 'office', 'names'),
    faq=[
        ('How does last man standing work?', 'Each matchweek every player picks one Premier League club to win. A win puts you through to the next week; a draw or a loss puts you out. You cannot pick the same club twice. The last player left wins.'),
        ('Does a draw count in last man standing?', 'A draw puts you out, the same as a loss. Your club has to win.'),
        ('What happens if everyone is knocked out in the same week?', 'It depends on the rule the group agreed. The two common answers are to share the win, or to bring those players back for another round.'),
        ('What happens if I forget to pick?', 'In most competitions you are out. On Super Pools a week with no pick costs one life, and a reminder goes out before the matchweek.'),
        ('Can we start part way through the season?', 'Yes. A competition starts from the next matchweek still to be played, and a new one can start as soon as someone wins.'),
        MONEY, APPQ,
    ],
    close_h2='Start one before the next matchweek.',
    close_p='Name it, send one link to the group chat, and friends join with just a name. It keeps track of who is in, who is out and which clubs everyone has used.',
    close_link=('Soccer pools', '/soccer-pools'),
    league_note='Not affiliated with the Premier League or any club.',
)

# ------------------------------------------------------------------------------------------------ score predictor
PREDICTOR = dict(
    slug='score-predictor', name='Score predictor leagues', published=PUBLISHED,
    title='Premier League Score Predictor With Friends | Super Pools',
    desc='Run a Premier League score predictor league with friends: call every score before kick-off, 3 points for the exact score, 1 for the result, one banker doubled. Free.',
    og_title='A score predictor league for your group',
    og_desc='Call every Premier League score before kick-off. 3 for the exact score, 1 for the result, one banker doubled.',
    eyebrow='Premier League · call the score',
    h1='A score predictor league <span class="l2"><em>for your group.</em></span>',
    sub='Before each matchweek, everyone calls the score of every match. Get the result right and you score. Get the exact score and you score big. It rewards people who actually watch, and it gives every match in the weekend something riding on it for your group.',
    cta='comp=epl&kind=score&src=guide-predictor', cta_label='Start a predictor league', jump=('How the points work', '#points'),
    sections=[
        dict(id='points', eyebrow='The scoring', h2='How the points work.', html='''        <table class="gtable gnum">
          <tr><th>Your call</th><th>The match ends</th><th>You score</th><th>Why</th></tr>
          <tr><td>2-1</td><td>2-1</td><td>3</td><td>The exact score.</td></tr>
          <tr><td>2-1</td><td>1-0</td><td>1</td><td>The right result: a home win.</td></tr>
          <tr><td>1-1</td><td>0-0</td><td>1</td><td>The right result: a draw.</td></tr>
          <tr><td>2-1</td><td>1-1</td><td>0</td><td>The wrong result.</td></tr>
          <tr><td>2-1 as your banker</td><td>2-1</td><td>6</td><td>The banker doubles the match.</td></tr>
        </table>
        <p>That is the scoring Super Pools uses: 3 for the exact score, 1 for the right result, and one banker a matchweek that doubles whatever that match earns. Every call locks at its own kick-off.</p>'''),
        dict(id='tips', eyebrow='Playing it well', h2='How to pick up points.', html='''        <h3>Get the result right first</h3>
        <p>Over a season, most of your points come from right results, not exact scores. Decide who wins, then choose a score. Do not start from a score you like and talk yourself into the result.</p>
        <h3>Call common scores</h3>
        <p>Low scores are far more common than high ones. 1-0, 2-1, 1-1 and 2-0 between them cover a large share of football matches. A 4-3 is memorable because it is rare. Save the wild scores for the pub.</p>
        <h3>Do not be afraid of the draw</h3>
        <p>Around a quarter of Premier League matches end level, and most people call far fewer draws than that. When two mid-table sides meet, 1-1 is often the best call on the board, and fewer of your rivals will have it.</p>
        <h3>Use the banker on your surest result</h3>
        <p>The banker doubles what the match earns, so it is worth most on the match where you are most sure of the result. A strong home side against a struggling one is the usual place for it.</p>
        <h3>Never leave a match blank</h3>
        <p>A blank scores nothing. A quick 1-1 gives you a real chance of a point. If you are short of time, fill in every match first and tidy up afterwards.</p>'''),
        dict(id='run', eyebrow='Running one', h2='What makes a good league.', html='''        <ul>
          <li><b>A table for the matchweek and a table for the season.</b> The season rewards the best player; the week gives everyone else a chance.</li>
          <li><b>Calls hidden until kick-off.</b> Otherwise the last person to call just copies the leader.</li>
          <li><b>A reminder on Friday.</b> Matchweeks start earlier than people expect.</li>
          <li><b>Somewhere to gloat.</b> A league with its own chat lasts longer than one without.</li>
        </ul>
        <p class="gnote"><b>On Super Pools:</b> this game is called Call the score. It runs on the Premier League and the WSL, every call locks at its own kick-off, the group's calls show only once a match has started, and results come in from the public score feeds as matches finish. The same pool can also run <a href="/last-man-standing">last one standing</a> and pick'em side by side, on one table.</p>'''),
    ],
    related=rel('lms', 'soccer', 'office', 'names'),
    faq=[
        ('How does a score predictor league work?', 'Before each matchweek every player calls the score of every match. On Super Pools an exact score earns 3 points and the right result earns 1. One match each week is your banker and scores double.'),
        ('What is a banker?', 'The one match each matchweek that you choose to score double. Use it on the result you are most sure of.'),
        ('When do predictions lock?', 'Each call locks at its own kick-off, so you can still change Sunday\'s matches after Saturday\'s have been played.'),
        ('Can my friends see my predictions?', 'Only after a match has kicked off. Before that, everyone\'s calls are hidden.'),
        ('Can we start part way through the season?', 'Yes. A league starts from the next matchweek still to be played.'),
        MONEY, APPQ,
    ],
    close_h2='Call this weekend with your group.',
    close_p='A minute to set up and one link for the group chat. Friends join with just a name, and the table updates as the matches finish.',
    close_link=('Soccer pools', '/soccer-pools'),
    league_note='Not affiliated with the Premier League, the WSL or any club.',
)

# ------------------------------------------------------------------------------------------------ hockey pool guide
HOCKEY = dict(
    slug='hockey-pool-guide', name='How to run a hockey pool', published=PUBLISHED,
    title='How to Run a Hockey Pool: Formats and Scoring | Super Pools',
    desc='How to run a hockey pool: draft, box or pick a team, the usual scoring (goals, assists, goalie wins), how many players, and when to start one. Free box pool included.',
    og_title='How to run a hockey pool',
    og_desc='Draft, box or pick a team. The usual scoring, how many players, and when to start one. From a league that has run since 2013.',
    eyebrow='Hockey pools',
    h1='How to run <span class="l2"><em>a hockey pool.</em></span>',
    sub='Every office, family and beer league in Canada has had one. Pick NHL players, add up their points, argue until June. This is how the three main formats work, the scoring most pools use, and how to run one without a spreadsheet.',
    cta='comp=nhl-2026&kind=players&src=guide-hockey', cta_label='Start a box pool', jump=('The three formats', '#formats'),
    sections=[
        dict(id='formats', eyebrow='Choose one', h2='Three ways to pick players.', html='''        <table class="gtable">
          <tr><th>Format</th><th>How it works</th><th>Good for</th><th>The catch</th></tr>
          <tr><td><b>Box pool</b></td><td>Players are sorted into boxes of similar players. Everyone takes one from each box. The same player can be on many entries.</td><td>Any number of people, with no draft night. The classic office and family pool.</td><td>The top entries often share a few stars, so the boxes of lesser-known players decide it.</td></tr>
          <tr><td><b>Draft pool</b></td><td>A snake draft. Each player belongs to one person only.</td><td>Six to twelve people who want a night out of it.</td><td>Everyone has to be in the same place, or online, at the same time.</td></tr>
          <tr><td><b>Open pick</b></td><td>Pick any players you like within the roster rules, sometimes under a salary cap or one player a club.</td><td>Big pools where a draft is impossible.</td><td>Without a cap, entries look alike.</td></tr>
        </table>
        <p>For a group that just wants to play, the box pool is the answer. Nobody has to do homework, a latecomer can still enter, and it works as well for eight people as for eighty.</p>'''),
        dict(id='scoring', eyebrow='The scoring', h2='What most pools count.', html='''        <table class="gtable gnum">
          <tr><th>Stat</th><th>Usual points</th><th>Note</th></tr>
          <tr><td>Goal</td><td>1</td><td>Some pools give 2 to make goal scorers worth more than playmakers.</td></tr>
          <tr><td>Assist</td><td>1</td><td></td></tr>
          <tr><td>Goalie win</td><td>2</td><td>Goalies are scored on wins, so the team in front matters as much as the goalie.</td></tr>
          <tr><td>Shutout</td><td>1 extra</td><td>On top of the win.</td></tr>
          <tr><td>Overtime loss</td><td>0 or 1</td><td>Optional. Leave it out in a simple pool.</td></tr>
        </table>
        <p>Keep the scoring to a line you can say out loud: a point for a goal, a point for an assist, two for a goalie win, one more for a shutout. Every extra stat is one more thing to explain and one more thing to check.</p>
        <h3>How many players?</h3>
        <p>A draft pool usually runs 10 forwards, 5 defencemen and 2 goalies. A box pool can be much smaller: five to ten boxes is plenty, and a short pool of five boxes is the easiest way to get a new group started.</p>'''),
        dict(id='when', eyebrow='The calendar', h2='When to start one.', html='''        <ul>
          <li><b>Tonight.</b> A box pool does not need opening night. Run one for a week, four weeks or the rest of the regular season, from the next night with games.</li>
          <li><b>The second half.</b> A fresh pool after the mid-season break brings back everyone whose first pool went wrong.</li>
          <li><b>The playoffs.</b> The big one. The 2026-27 regular season ends on 10 April 2027, the field of 16 is set that night and the first round starts in the days after. In a playoff pool, picking players from teams that go deep matters more than picking the best players. <a href="/stanley-cup-playoff-pools">See Stanley Cup playoff pools.</a></li>
        </ul>'''),
        dict(id='tips', eyebrow='Playing it well', h2='Four things good poolies do.', html='''        <ul>
          <li><b>Count games, not names.</b> In a one-week pool, a good player with four games beats a great player with two. Check the schedule before you pick.</li>
          <li><b>In the playoffs, pick teams first.</b> A second-line forward on a team that plays four rounds outscores a star who is out in five games.</li>
          <li><b>Pick goalies on good teams.</b> Goalie points come from wins. The starter on the best team is usually worth more than the best goalie on a poor one.</li>
          <li><b>Differ where it is cheap.</b> In a box pool everyone takes the same star from the top box. The pool is decided in the lower boxes, so that is where to spend your thinking.</li>
        </ul>
        <p class="gnote"><b>On Super Pools:</b> the box pool scores a goal 1, an assist 1, a goalie win 2 and a shutout 1 more, live from the NHL's box scores. The boxes are dealt by expected points so each one is an even choice, entries lock at the first puck drop, and any number of people can join from one link. A keeper league with a draft room lives on the <a href="/fantasy-hockey">fantasy side</a>.</p>'''),
    ],
    related=rel('hockeypools', 'cup', 'office', 'names'),
    faq=[
        ('How does a hockey box pool work?', 'NHL players are sorted into boxes of similar players and everyone picks one from each box. Your players score points for goals, assists and goalie wins, and the entry with the most points wins. The same player can be on many entries, so any number of people can play.'),
        ('What is the usual scoring in a hockey pool?', 'A point for a goal, a point for an assist, two points for a goalie win and an extra point for a shutout.'),
        ('How many people do you need for a hockey pool?', 'A box pool works with any number, from three or four to a whole office. A draft pool is best with six to twelve.'),
        ('When should a playoff hockey pool start?', 'Entries should lock at the first puck drop of the first round. The 2026-27 NHL regular season ends on 10 April 2027 and the playoffs start in the days after.'),
        ('Can I start a hockey pool in the middle of the season?', 'Yes. A box pool can run for a week, four weeks or the rest of the season from the next night with games.'),
        MONEY, APPQ,
    ],
    close_h2='Start one before the next puck drop.',
    close_p='Pick the length, send one link, and poolies join with just a name. Points move with every goal.',
    close_link=('Hockey pools', '/hockey-pools'),
    league_note='Not affiliated with the NHL or any team.',
)

# ------------------------------------------------------------------------------------------------ office pool
OFFICE = dict(
    slug='office-pool', name='How to run an office pool', published=PUBLISHED,
    title='How to Run an Office Pool: Ideas for the Year | Super Pools',
    desc='How to run an office pool people enjoy: which format suits your crowd, a calendar of pool ideas for every month of 2027, and a host checklist. Free, and never money.',
    og_title='How to run an office pool people actually enjoy',
    og_desc='Which format suits your crowd, a pool idea for every month of the year, and a checklist for the person who ends up running it.',
    eyebrow='For the one who runs it',
    h1='How to run an office pool <span class="l2"><em>people actually enjoy.</em></span>',
    sub='A good office pool is not about sport. It is a reason for forty people who share a building, or a group chat, to talk to each other. Choose the right format for your crowd, keep the rules to three lines, and let something else do the scoring.',
    cta='src=guide-office', cta_label='Start a pool', jump=('Pick a format', '#formats'),
    sections=[
        dict(id='formats', eyebrow='Start here', h2='Pick the format for your crowd.', html='''        <p>The most common mistake is choosing a pool that suits the two people who follow the sport and loses everyone else by week 3. Choose for the least interested person you want to include.</p>
        <table class="gtable">
          <tr><th>Your crowd</th><th>Run this</th><th>Why it works</th></tr>
          <tr><td>Most people do not follow the sport</td><td><a href="/super-bowl-squares">Squares</a>, or a sweepstake where teams are dealt from a hat</td><td>Pure luck. Nobody can be bad at it, and it takes thirty seconds to join.</td></tr>
          <tr><td>A mix of fans and non-fans</td><td>A bracket, or a <a href="/super-bowl-prop-sheet">prop sheet</a> on one big game</td><td>Filled in once. Fans can think hard; everyone else can pick by mascot and still win.</td></tr>
          <tr><td>People who watch every week</td><td><a href="/nfl-pickem-pool">Pick'em</a> or <a href="/survivor-pool">survivor</a></td><td>A reason to talk every Monday. Survivor needs one pick a week; pick'em needs every game.</td></tr>
          <tr><td>People who think they know better</td><td>A <a href="/confidence-pool">confidence pool</a> or against the spread</td><td>Rewards judgement, and settles who actually knows.</td></tr>
          <tr><td>Not a sports office at all</td><td>A <a href="/together">show pool</a>: who wins, who goes home, what happens next</td><td>The same game, on the series everyone is already talking about.</td></tr>
        </table>'''),
        dict(id='calendar', eyebrow='Ideas by month', h2='A pool for every part of the year.', html='''        <table class="gtable">
          <tr><th>When</th><th>The event</th><th>The pool</th></tr>
          <tr><td>January</td><td>NFL playoffs, wild card weekend from 16 January 2027</td><td>A 13-game <a href="/nfl-playoff-pools">playoff bracket</a>, filled in before the first kickoff. <a href="/how-to-run-an-nfl-playoff-pool">How to run one</a>, or <a href="/printable-nfl-playoff-bracket">print a blank one</a> for the wall.</td></tr>
          <tr><td>January to March</td><td>The Traitors, from 14 January 2027</td><td>A <a href="/traitors">show pool</a>: three calls before the premiere and one each week.</td></tr>
          <tr><td>February</td><td>Super Bowl LXI, Sunday 14 February 2027</td><td><a href="/super-bowl-squares">Squares</a> for the whole office and a <a href="/super-bowl-prop-sheet">prop sheet</a> for the party. Or <a href="/football-squares-generator">print a grid</a>. <a href="/super-bowl-pool-ideas">Seven Super Bowl pool ideas.</a></td></tr>
          <tr><td>March and April</td><td>March Madness, Selection Sunday 14 March 2027</td><td>The <a href="/march-madness-pools">bracket</a>. The one pool non-fans ask to join. There is a <a href="/printable-march-madness-bracket">blank one to print</a>.</td></tr>
          <tr><td>April to June</td><td>The Stanley Cup playoffs, from mid-April 2027, and the NBA playoffs</td><td>A <a href="/stanley-cup-playoff-pools">playoff box pool</a> or a round-by-round series pool.</td></tr>
          <tr><td>August to May</td><td>The Premier League season</td><td><a href="/last-man-standing">Last man standing</a> or a <a href="/score-predictor">score predictor</a> league.</td></tr>
          <tr><td>September to January</td><td>The NFL regular season</td><td>Weekly <a href="/nfl-pickem-pool">pick'em</a> or a <a href="/survivor-pool">survivor pool</a>.</td></tr>
          <tr><td>October to April</td><td>The NHL and NBA regular seasons</td><td>A <a href="/hockey-pool-guide">hockey box pool</a> for a week or a month, or a daily streak.</td></tr>
        </table>'''),
        dict(id='checklist', eyebrow='The host checklist', h2='Seven things the good ones do.', html='''        <ol>
          <li><b>Write the rules in three lines.</b> How you score, when it locks, what breaks a tie. If it needs a fourth line, the format is too complicated for an office.</li>
          <li><b>Make joining take under a minute.</b> One link. No account to create, no app to install, no form. Every extra step loses people.</li>
          <li><b>Set one clear deadline and say it three times:</b> when you announce it, the day before, and the morning of.</li>
          <li><b>Keep it free and friendly.</b> A pool for points and bragging rights includes everyone and worries nobody. Check your workplace's own policy before anyone suggests anything else.</li>
          <li><b>Hide picks until the lock.</b> Otherwise the last person in copies the first.</li>
          <li><b>Share the table without being asked.</b> A Monday message with the standings and one good line about who is last does more than any reward.</li>
          <li><b>Give the winner something silly, never money.</b> A trophy that moves desks, the good parking spot for a week, the loser buys the coffee. People play harder for a silly trophy than you would think.</li>
        </ol>
        <p class="gnote"><b>On Super Pools:</b> a pool is one link, people join with just a name, picks lock themselves, results come in from the scores, and the table and the chat live in the same place. It is free, and pools are played for points and a crown, never money. <a href="/host">The hosts' page</a> has the winter laid out as a calendar.</p>'''),
    ],
    related=rel('host', 'nflpools', 'sbideas', 'squares', 'bracket', 'names'),
    faq=[
        ('What is the easiest office pool to run?', 'Squares on one big game, or a bracket. Both are filled in once, need no sports knowledge and are over in a day or a few weeks.'),
        ('What office pool works for people who do not follow sports?', 'Squares and sweepstakes are pure luck, so nobody is at a disadvantage. A pool on a TV series works well too.'),
        ('How many people do you need for an office pool?', 'Squares work best with ten or more people on a 10 by 10 grid, or five or six on a 5 by 5. A bracket, pick\'em or survivor pool works with any number from three up.'),
        ('How do I keep people interested all season?', 'Crown a winner every week as well as at the end, send the standings every Monday, and keep the chat in the same place as the picks.'),
        ('Does an office pool need money?', 'No. A trophy, bragging rights or the loser buying coffee work just as well, and a free pool includes everyone. Super Pools is played for points and a crown only.'),
        APPQ,
    ],
    close_h2='Be the one who starts it.',
    close_p='A minute to set up and one link for the office chat. People join with just a name, and it scores itself.',
    close_link=("Run your group's pool", '/host'),
)

# ------------------------------------------------------------------------------------------------ names
def names(title, note, items):
    lis = ''.join(f'<li>{n}</li>' for n in items)
    return f'        <h3>{title}</h3>\n        <p>{note}</p>\n        <ul class="gnames">{lis}</ul>'

NAMES = dict(
    slug='pool-names', name='Pool names', published=PUBLISHED, ld_type='Article',
    title='130 Funny Pool Names: Brackets, Squares, Survivor | Super Pools',
    desc='More than 130 names for your office pool, March Madness bracket, Super Bowl squares, survivor pool, pick\'em and hockey pool. Clean enough for work, and free to take.',
    og_title='130 pool names, free to take',
    og_desc='For brackets, squares, survivor pools, pick\'em and hockey pools. Clean enough for the office.',
    eyebrow='Names',
    h1='130 pool names, <span class="l2"><em>free to take.</em></span>',
    sub='The pool needs a name before it needs anything else. Here are more than 130, sorted by the kind of pool, all clean enough to put in a work email. Take one, change one word and call it yours.',
    cta='src=guide-names', cta_label='Name your pool and start it', jump=('Jump to the names', '#bracket'),
    sections=[
        dict(id='bracket', eyebrow='March Madness and playoff brackets', h2='Bracket pool names.', html='\n'.join([
            names('For any bracket', 'Works for March Madness, the NFL playoffs or the Stanley Cup.', [
                'Busted by Thursday', 'Bracket Science', 'Chalk Dust', 'The Paper Shredders', 'Pencil It In', 'One Shining Spreadsheet', 'Final Fourcast',
                'The Upset Alerts', 'Twelve Over Five', 'Cinderella Stories', 'Glass Slipper Society', 'Sweet Sixteen Candles', 'Bracketology Dropouts',
                'The Bubble Burst', 'Eraser Marks', 'Mascot Method', 'Picked by My Dog', 'The Coin Flippers', 'Net Cutters', 'Seeds of Doubt']),
            names('For the office', 'Safe for the all-staff email.', [
                'Reply All Madness', 'The Break Room Bracket', 'Out of Office Picks', 'Per My Last Bracket', 'Quarterly Projections', 'The Third Floor Invitational',
                'Meeting That Could Have Been a Bracket', 'Human Resources Approved', 'Accounts Deceivable', 'Circle Back Champions']),
        ])),
        dict(id='squares', eyebrow='Super Bowl squares and party pools', h2='Squares and Super Bowl pool names.', html='\n'.join([
            names('Squares', 'For the grid on the fridge or the one in the group chat.', [
                'Hip to Be Square', 'Fair and Square', 'Square Roots', 'Be There or Be Square', 'The Square Dance', 'Box Office', 'Seven Three Heaven',
                'Zero Heroes', 'Stuck With Two-Two', 'The Grid Iron', 'Last Digit Standing', 'Numbers Game', 'Squares R Us', 'Four Quarters, One Dollar Store Trophy',
                'Think Inside the Box']),
            names('The party', 'For the prop sheet and the people who came for the snacks.', [
                'Here for the Commercials', 'Guac and Roll', 'The Halftime Show', 'Wings and Prayers', 'Dip Happens', 'Anthem Stopwatch Club', 'Seven Layer Picks',
                'Chili Bowl LXI', 'Coin Toss Committee', 'The Nacho Average Pool']),
        ])),
        dict(id='football', eyebrow="Survivor and pick'em", h2='NFL pool names.', html='\n'.join([
            names('Survivor pools', 'One team a week, and a name for when it goes wrong.', [
                'Outwit, Outpick, Outlast', 'The Tribe Has Spoken', 'Week Three Casualties', 'Still Alive, Somehow', 'One and Done', 'The Walking Wounded',
                'Thanksgiving Graveyard', 'Home Favourite, Famous Last Words', 'Used My Good Teams', 'Staying Alive', 'Last One Standing', 'Extinguished Torches',
                'Only the Paranoid Survive', 'So You Are Saying There Is a Chance', 'The Bye Week Blues']),
            names("Pick'em and confidence pools", 'For the weekly grind.', [
                "Pick'em and Weep", 'Monday Morning Quarterbacks', 'Sunday Scaries', 'Against the Spreadsheet', 'Thursday Night Regrets', 'The Tiebreakers',
                'Confidently Wrong', 'Sixteen Points of Shame', 'Straight Up Guessing', 'Hail Mary Picks', 'The Armchair GMs', 'Fourth and Long', 'Any Given Sunday League',
                'Upset Stomachs', 'Home Field Disadvantage', 'Red Zone Regulars', 'The Push', 'Garbage Time All-Stars', 'Prevent Defence', 'Audible at the Line']),
        ])),
        dict(id='hockey', eyebrow='Hockey', h2='Hockey pool names.', html='\n'.join([
            names('For any hockey pool', 'Regular season or playoffs.', [
                'Five Hole Heroes', 'The Zamboni Drivers', 'Top Shelf Where Mom Hides the Cookies', 'Puck Luck', 'The Healthy Scratches', 'Dump and Chase',
                'Two Minutes for Looking So Good', 'Empty Netters', 'Pylons', 'The Fourth Line', 'Icing on the Cake', 'Bar Down', 'The Sin Bin', 'Shorthanded',
                'Game Seven Nerves', 'Lord Stanley\'s Accountants', 'Beauty League', 'Playoff Beards', 'Off the Post and Out', 'Too Many Men']),
        ])),
        dict(id='soccer', eyebrow='Football, the other kind', h2='Soccer pool names.', html='\n'.join([
            names('Last man standing and predictor leagues', 'For the Premier League weekend.', [
                'Last Man Sitting', 'Stoppage Time Heartbreak', 'Nil Satis Nisi Optimum Picks', 'Expected Goals, Actual Tears', 'Park the Bus', 'Back of the Net',
                'Away Draw Specialists', 'Wet Night in Stoke', 'Banker Gone Wrong', 'One Nil to the Group Chat', 'The Offside Trap', 'Squeaky Bum Time', 'Six Pointers',
                'Clean Sheets', 'On Me Head']),
        ])),
        dict(id='anything', eyebrow='Anything else', h2='Names for any pool.', html='\n'.join([
            names('Group chats, families and reality TV', 'When the pool is not really about the sport.', [
                'The Group Chat Invitational', 'Family Feud, Scored', 'Cousins Cup', 'The In-Laws Open', 'Bragging Rights Only', 'Loser Buys Coffee', 'No Prize, All Pride',
                'The Annual Disagreement', 'Rose Ceremony Regulars', 'Most Likely to Be Wrong', 'Trust No One', 'Round Table Regulars', 'Spoiler Alert',
                'The Know-It-Alls', 'Beginner\'s Luck']),
            '''        <h3>How to pick a good one</h3>
        <ul>
          <li><b>Short enough for a trophy.</b> If it does not fit on a plaque or in a chat title, it is too long.</li>
          <li><b>Name the place or the people.</b> "The Third Floor Invitational" beats any pun, because it is yours.</li>
          <li><b>Keep it for years.</b> The best pool names get a number after them: the 9th Annual. Pick one you will not be embarrassed by in 2035.</li>
        </ul>''',
        ])),
    ],
    related=rel('office', 'bracket', 'squares', 'survivor', 'hockey'),
    faq=[
        ('What is a good name for an office pool?', 'One that names your office or team, is short enough for an email subject line and is clean enough for the all-staff list. "The Third Floor Invitational" or "Reply All Madness" are safe choices.'),
        ('What is a good name for a March Madness bracket?', 'Popular ones play on upsets and bracket jargon: Busted by Thursday, Cinderella Stories, Twelve Over Five, One Shining Spreadsheet.'),
        ('Can I use these names?', 'Yes. They are free to use for your own pool.'),
        MONEY,
    ],
    close_h2='Named it? Start it.',
    close_p='Type the name, choose the kind of pool and send one link. Friends join with just a name.',
    close_link=('Every kind of pool', '/#kinds'),
)

# ------------------------------------------------------------------------------------------------ printable bracket
# a line of the sheet: the seed, and an empty place beside it that the Worker writes the team in (worker/landing.ts,
# sheetPage). It shows only while the sheet has the teams on, so the page as it stands here is the blank bracket.
def pb_line(seed, conf=''):
    return f'<span><b>{seed}</b>' + (f'<em class="pb-t" data-seed="{conf}-{seed}"></em>' if seed and conf else '') + '</span>'

def pb_game(top, bot, note='', conf=''):
    n = f'<i>{note}</i>' if note else ''
    return f'<div class="pb-g">{n}{pb_line(top, conf)}{pb_line(bot, conf)}</div>'

def pb_side(conf, mirror=False):
    wc = f'''<div class="pb-col"><h4>Wild card<br /><small>16 to 18 Jan</small></h4>
            <div class="pb-bye">{pb_line('1', conf)}<i>Bye</i></div>
            {pb_game('2', '7', conf=conf)}{pb_game('3', '6', conf=conf)}{pb_game('4', '5', conf=conf)}</div>'''
    dv = f'''<div class="pb-col"><h4>Divisional<br /><small>23 and 24 Jan</small></h4>
            {pb_game('1', '', 'The 1 seed hosts the lowest seed left', conf)}{pb_game('', '', 'The other two winners')}</div>'''
    ch = f'''<div class="pb-col"><h4>{conf} championship<br /><small>31 Jan</small></h4>
            {pb_game('', '')}</div>'''
    cols = [wc, dv, ch]
    if mirror:
        cols.reverse()
    return f'<div class="pb-side{" pb-r" if mirror else ""}"><h3>{conf}</h3><div class="pb-cols">{"".join(cols)}</div></div>'

PRINT_BRACKET = f'''        <div class="pb-pick noprint" id="bracket-pick" hidden>
          <div class="pb-tabs" role="group" aria-label="Which bracket to print"><button type="button" data-sheet="blank" aria-pressed="true">Blank</button><button type="button" data-sheet="teams" aria-pressed="false">With the teams</button></div>
          <p id="bracket-say"></p>
        </div>
        <div class="pb-wrap">
          <div class="pb printable" id="bracket-sheet">
            <div class="pb-top"><b>NFL PLAYOFF BRACKET 2026-27</b><span>Name <u></u></span><span>Tiebreaker: Super Bowl total points <u class="s"></u></span></div>
            <p class="pb-note pb-t" id="bracket-note"></p>
            <div class="pb-main">
              {pb_side('AFC')}
              <div class="pb-sb"><h3>Super Bowl LXI</h3><small>Sun 14 Feb · SoFi Stadium</small>{pb_game('', '')}<div class="pb-champ"><i>Champion</i><span></span></div></div>
              {pb_side('NFC', mirror=True)}
            </div>
            <div class="pb-foot"><span><span class="pb-blank">Write each team beside its seed. </span>After wild card weekend the NFL reseeds: the 1 seed plays the lowest seed still alive.</span><span>superpoolsai.com/printable-nfl-playoff-bracket<br />Not affiliated with the NFL or any team</span></div>
          </div>
        </div>
        <p class="gactions noprint"><button type="button" class="btn btn-ice" data-print>Print the bracket</button><a class="textlink" href="/nfl-playoff-bracket">See the live playoff picture</a></p>
        <p class="fine noprint">Prints on one landscape page, in black and white. To save a PDF, choose "Save as PDF" in the print window.</p>'''

BRACKET = dict(
    slug='printable-nfl-playoff-bracket', name='Printable NFL playoff bracket', published=PUBLISHED, ld_type='WebPage',
    js=['guide-tools.js'], no_sticky=True,
    title='Printable NFL Playoff Bracket 2026-27, Blank or With Teams',
    desc='A free printable NFL playoff bracket for 2026-27, blank or with the 14 teams filled in: the bye, wild card weekend, the reseeded rounds and Super Bowl LXI. One page.',
    og_title='Printable NFL playoff bracket, 2026-27',
    og_desc='A 14-team bracket on one page, blank or with the teams filled in: the byes, wild card weekend, the reseeded divisional round and Super Bowl LXI.',
    og_image='og-nfl-playoffs.png', og_alt='Super Pools: the NFL playoff bracket, wild card weekend to the Super Bowl.',
    eyebrow='Free to print',
    h1='Printable NFL playoff bracket, <span class="l2"><em>2026-27.</em></span>',
    sub='A 14-team bracket that prints on one page, blank or with the teams filled in: seven seeds in each conference, the 1 seed\'s bye, wild card weekend, the divisional round, the conference championships and Super Bowl LXI. The field is set on the night of Sunday 10 January 2027.',
    modified='2026-12-27',
    ctas=until(('comp=nfl-post-2026&kind=bracket&src=guide-print-bracket', 'Or fill one in online with friends', WILD),
               ('comp=nfl-post-2026&kind=series&src=guide-print-bracket', 'Pick the games still to play', SB),
               ('src=guide-print-bracket', 'Start a pool', None)), jump=('The bracket', '#bracket'),
    sections=[
        dict(id='bracket', eyebrow='The bracket', h2='Print it, fill it in, tape it up.', cls='gwide', html=PRINT_BRACKET),
        dict(id='how', eyebrow='How to fill it in', h2='Four steps, and one thing people get wrong.', cls='noprint', html='''        <ol>
          <li><b>Write in the 14 teams</b> once the field is set on Sunday 10 January 2027, or print the bracket with the teams already on it. Each conference has four division winners, seeded 1 to 4 by record, and three wild cards, seeded 5 to 7. The <a href="/nfl-playoff-bracket">live playoff picture</a> shows who holds each seed today.</li>
          <li><b>Pick the three wild card games in each conference:</b> 2 hosts 7, 3 hosts 6 and 4 hosts 5. The 1 seed rests.</li>
          <li><b>Reseed for the divisional round.</b> This is the step people miss. The NFL does not use a fixed bracket. The 1 seed plays the lowest seed that won on wild card weekend, and the other two winners play each other, with the better seed at home. So if the 7 seed wins, it goes to the 1 seed, wherever it sat on the page.</li>
          <li><b>Pick the two conference champions and the Super Bowl winner,</b> then write a total score for the Super Bowl as your tiebreaker.</li>
        </ol>
        <h3>Scoring a bracket pool</h3>
        <p>The common way is to double the points each round, so later games matter more:</p>
        <table class="gtable gnum">
          <tr><th>Round</th><th>Games</th><th>Points each</th><th>Round total</th></tr>
          <tr><td>Wild card</td><td>6</td><td>1</td><td>6</td></tr>
          <tr><td>Divisional</td><td>4</td><td>2</td><td>8</td></tr>
          <tr><td>Conference championships</td><td>2</td><td>4</td><td>8</td></tr>
          <tr><td>Super Bowl</td><td>1</td><td>8</td><td>8</td></tr>
          <tr><td><b>Perfect bracket</b></td><td>13</td><td></td><td><b>30</b></td></tr>
        </table>
        <p>Collect the sheets before the first wild card kickoff on Saturday 16 January 2027 at 4:30 pm Eastern. After that, nobody changes a pick.</p>'''),
        dict(id='dates', eyebrow='The dates', h2='The 2026-27 NFL playoff schedule.', cls='noprint', html='''        <table class="gtable">
          <tr><th>Date</th><th>Round</th><th>Games</th></tr>
          <tr><td>Sunday 10 January 2027</td><td>The regular season ends</td><td>The 14-team field is set that night.</td></tr>
          <tr><td>16 to 18 January</td><td>Wild card weekend</td><td>Six games. The first kicks off Saturday at 4:30 pm Eastern.</td></tr>
          <tr><td>23 and 24 January</td><td>Divisional round</td><td>Four games, reseeded.</td></tr>
          <tr><td>Sunday 31 January</td><td>Conference championships</td><td>The AFC and NFC title games.</td></tr>
          <tr><td>Sunday 14 February</td><td>Super Bowl LXI</td><td>6:30 pm Eastern, SoFi Stadium, Inglewood, California.</td></tr>
        </table>
        <p class="gnote"><b>Tired of marking sheets by hand?</b> A bracket pool on Super Pools opens the night the field is set, follows each person's own picks through the reseeding, locks at the first kickoff, and marks every pick as games go final. The table shows what each bracket can still win.</p>'''),
    ],
    related=rel('runplayoff', 'picture', 'nflpools', 'squares', 'names'),
    faq=[
        ('When can I fill in the NFL playoff bracket?', 'Once the field is set, after the last regular-season games on Sunday 10 January 2027. Until then you can print the blank bracket and follow the live playoff picture.'),
        ('Is there a bracket with the teams filled in?', 'Yes, on this page. Choose the version with the teams above the bracket. Until the field is set on the night of Sunday 10 January 2027 it shows the seeds if the season ended today, with the date printed on it; after that it has the 14 real teams. If the standings can\'t be read, only the blank bracket is offered.'),
        ('How many teams are in the NFL playoff bracket?', 'Fourteen: seven from the AFC and seven from the NFC. Only the 1 seed in each conference gets a bye.'),
        ('How does reseeding work in the NFL playoffs?', 'After wild card weekend, the 1 seed plays the lowest seed still alive and the other two winners play each other. The matchups are not fixed in advance.'),
        ('How do you score an NFL playoff bracket pool?', 'A common system is 1 point for each right wild card pick, 2 for the divisional round, 4 for the conference championships and 8 for the Super Bowl, for a perfect score of 30. Ties are broken by the closest guess at the Super Bowl\'s total points.'),
        ('How do I save the bracket as a PDF?', 'Press Print the bracket, then choose Save as PDF as the printer.'),
        MONEY,
    ],
    close_h2='Or let it score itself.',
    close_p='Start a bracket pool, send one link and friends fill theirs in on their phones. It locks at the first kickoff and marks every pick.',
    close_link=('NFL playoff pools', '/nfl-playoff-pools'),
    league_note='Not affiliated with the NFL or any team. Super Bowl is a trademark of the NFL.',
)

# ------------------------------------------------------------------------------------------------ printable March Madness bracket
# 27 December 2026, from the weekly SEO run: the NFL sheet had no March Madness twin, and "printable March Madness
# bracket" is the search of the week before the First Round. The 2027 field is 76 for the first time (events_content.py
# has the dates and the source), so the sheet is the bracket of 64 with the twelve Opening Round games in the middle.
# Blank on purpose: the regions' places on the page and the seed lines the Opening Round feeds are the committee's to
# announce on Selection Sunday, so the sheet leaves a line for each and guesses none.
MB_SEEDS = [(1, 16), (8, 9), (5, 12), (4, 13), (6, 11), (3, 14), (7, 10), (2, 15)]

def mb_game(top='', bot=''):
    return f'<div class="mb-g"><span><b>{top}</b></span><span><b>{bot}</b></span></div>'

def mb_region(mirror=False):
    cols = ['<div class="mb-col">' + ''.join(mb_game(a_, b_) for a_, b_ in MB_SEEDS) + '</div>'] + \
           ['<div class="mb-col">' + mb_game() * n + '</div>' for n in (4, 2, 1)]
    if mirror:
        cols.reverse()
    return f'<div class="mb-reg"><h3>Region <u></u></h3><div class="mb-cols">{"".join(cols)}</div></div>'

def mb_side(mirror=False):
    heads = ['First Round<br /><small>18 and 19 Mar</small>', 'Second Round<br /><small>20 and 21 Mar</small>',
             'Sweet 16<br /><small>25 and 26 Mar</small>', 'Elite Eight<br /><small>27 and 28 Mar</small>']
    if mirror:
        heads.reverse()
    return (f'<div class="mb-side{" mb-r" if mirror else ""}"><div class="mb-heads">' + ''.join(f'<h4>{h}</h4>' for h in heads)
            + f'</div>{mb_region(mirror)}{mb_region(mirror)}</div>')

def mb_open(n):
    return '<div class="mb-or">' + ''.join('<div class="mb-g"><span></span><span></span><i>To seed <u></u> in <u class="l"></u></i></div>' for _ in range(n)) + '</div>'

PRINT_MADNESS = f'''        <div class="pb-wrap">
          <div class="pb mb printable" id="madness-sheet">
            <div class="pb-top"><b>MARCH MADNESS BRACKET 2027</b><span>Name <u></u></span><span>Tiebreaker: the final's total points <u class="s"></u></span></div>
            <div class="mb-main">
              {mb_side()}
              <div class="mb-mid">
                <h4>Opening Round<br /><small>16 and 17 Mar · 12 games</small></h4>
                {mb_open(6)}
                <div class="mb-ff"><h3>Final Four</h3><small>Sat 3 Apr · Detroit</small>{mb_game()}{mb_game()}<small>Top: the two regions on the left. Bottom: the two on the right.</small></div>
                <div class="mb-ff"><h3>National final</h3><small>Mon 5 Apr</small>{mb_game()}<div class="pb-champ"><i>Champion</i><span></span></div></div>
                {mb_open(6)}
              </div>
              {mb_side(mirror=True)}
            </div>
            <div class="pb-foot"><span>Write the four regions and the 64 teams in on Selection Sunday, 14 March. Each Opening Round winner takes the seed line the committee names for it.</span><span>superpoolsai.com/printable-march-madness-bracket<br />Not affiliated with the NCAA or any school</span></div>
          </div>
        </div>
        <p class="gactions noprint"><button type="button" class="btn btn-ice" data-print>Print the bracket</button><a class="textlink" href="/march-madness-pools">Or run the pool online</a></p>
        <p class="fine noprint">Prints on one landscape page, in black and white. To save a PDF, choose "Save as PDF" in the print window.</p>'''

MM_PRINT_Q = 'comp=ncaam-2027&kind=%s&src=guide-print-madness'
MADNESS_BRACKET = dict(
    slug='printable-march-madness-bracket', name='Printable March Madness bracket', published='2026-12-27', ld_type='WebPage',
    js=['guide-tools.js'], no_sticky=True,
    title='Printable March Madness Bracket 2027: Blank, 76 Teams',
    desc='A free printable March Madness bracket for 2027, blank and on one page: the new 12-game Opening Round, the bracket of 64, the Final Four and the final in Detroit.',
    og_title='Printable March Madness bracket, 2027',
    og_desc='The 2027 bracket on one page, blank: the new 12-game Opening Round, the bracket of 64, the Final Four and the final in Detroit.',
    og_image='og-march-madness.png', og_alt='Super Pools: the March Madness bracket pool that scores itself. A sample bracket, alive to the final.',
    eyebrow='Free to print',
    h1='Printable March Madness bracket, <span class="l2"><em>2027.</em></span>',
    sub='A blank bracket that prints on one page, drawn for the first 76-team tournament: twelve Opening Round games, the bracket of 64 in four regions, the Final Four and the national final. The field is announced on Selection Sunday, 14 March 2027.',
    ctas=until((MM_PRINT_Q % 'bracket', 'Or fill one in online with friends', MM_LOCK),
               (MM_PRINT_Q % 'series', 'Pick the games still to play', MM_END),
               ('src=guide-print-madness', 'Start a pool', None)), jump=('The bracket', '#bracket'),
    sections=[
        dict(id='bracket', eyebrow='The bracket', h2='Print it, fill it in, tape it up.', cls='gwide', html=PRINT_MADNESS),
        dict(id='new', eyebrow='New in 2027', h2='Seventy-six teams, and what that changes.', cls='noprint', html='''        <p>The men's tournament grows from 68 teams to 76 in 2027. The four-game First Four becomes a twelve-game Opening Round, played on Tuesday 16 and Wednesday 17 March. Twenty-four teams play in it: the twelve lowest-seeded conference champions and the twelve lowest-seeded at-large teams. The twelve winners join the other 52 teams, and from Thursday it is the bracket of 64 everyone knows.</p>
        <p>For a pool, almost nothing changes. Most pools score the 63 games from the First Round on and leave the Opening Round out, which is why it sits in the middle of this sheet with a line under each game for where its winner goes. The committee names those seed lines with the bracket on Selection Sunday, so the sheet leaves them for you to write in.</p>
        <p class="gnote"><b>The one thing that does change:</b> more First Round games are missing a team until Wednesday night. Decide before you hand out sheets whether brackets are due before the Opening Round or before the First Round's first tip on Thursday 18 March. Thursday is kinder, and it is the deadline most pools use.</p>'''),
        dict(id='how', eyebrow='How to fill it in', h2='Five steps.', cls='noprint', html='''        <ol>
          <li><b>Write the region names</b> on the four lines once the bracket is announced. The two regions on each side of the sheet meet in a national semifinal.</li>
          <li><b>Write in the teams beside their seeds.</b> Every region has seeds 1 to 16, already printed in bracket order: 1 plays 16, 8 plays 9, 5 plays 12, 4 plays 13, 6 plays 11, 3 plays 14, 7 plays 10 and 2 plays 15.</li>
          <li><b>Fill in the Opening Round</b> in the middle, and note under each game which seed and region its winner takes. Leave that seed's line in the bracket until the game is played, or write both names small.</li>
          <li><b>Pick every game, round by round,</b> writing each winner on the next line in: 32 games in the First Round, 16 in the Second, then the Sweet 16, the Elite Eight, the Final Four and the final.</li>
          <li><b>Write a tiebreaker:</b> the total points scored by both teams in the national final.</li>
        </ol>
        <h3>Scoring a bracket pool</h3>
        <p>The classic way doubles the points each round, so every round is worth the same 32 points in all:</p>
        <table class="gtable gnum">
          <tr><th>Round</th><th>Games</th><th>Points each</th><th>Round total</th></tr>
          <tr><td>First Round</td><td>32</td><td>1</td><td>32</td></tr>
          <tr><td>Second Round</td><td>16</td><td>2</td><td>32</td></tr>
          <tr><td>Sweet 16</td><td>8</td><td>4</td><td>32</td></tr>
          <tr><td>Elite Eight</td><td>4</td><td>8</td><td>32</td></tr>
          <tr><td>Final Four</td><td>2</td><td>16</td><td>32</td></tr>
          <tr><td>National final</td><td>1</td><td>32</td><td>32</td></tr>
          <tr><td><b>Perfect bracket</b></td><td>63</td><td></td><td><b>192</b></td></tr>
        </table>
        <p>A flat point a game is the other common choice. It keeps more people in the race for longer, and it rewards the person who gets the first weekend right over the one who only guessed the champion. Say which you are using at the top of the group chat before anyone picks.</p>'''),
        dict(id='dates', eyebrow='The dates', h2='The 2027 March Madness schedule.', cls='noprint', html='''        <table class="gtable">
          <tr><th>Date</th><th>Round</th><th>Games</th></tr>
          <tr><td>Sunday 14 March 2027</td><td>Selection Sunday</td><td>The 76-team field and the bracket are announced.</td></tr>
          <tr><td>16 and 17 March</td><td>Opening Round</td><td>Twelve games. The winners complete the bracket of 64.</td></tr>
          <tr><td>18 and 19 March</td><td>First Round</td><td>Thirty-two games. Most pools lock at the first tip on Thursday.</td></tr>
          <tr><td>20 and 21 March</td><td>Second Round</td><td>Sixteen games.</td></tr>
          <tr><td>25 and 26 March</td><td>Sweet 16</td><td>Eight games.</td></tr>
          <tr><td>27 and 28 March</td><td>Elite Eight</td><td>Four games, one in each region.</td></tr>
          <tr><td>Saturday 3 April</td><td>Final Four</td><td>The two national semifinals, in Detroit.</td></tr>
          <tr><td>Monday 5 April</td><td>National final</td><td>In Detroit.</td></tr>
        </table>
        <p class="gnote"><b>Tired of marking 63 games by hand, for every sheet?</b> A <a href="/march-madness-pools">March Madness bracket pool</a> on Super Pools opens the night the field is set, locks at the First Round's first tip and marks every pick as games go final. The table shows what each bracket can still win.</p>'''),
    ],
    related=rel('madness', 'office', 'names', 'bracket', 'host'),
    faq=[
        ('When can I fill in the 2027 March Madness bracket?', 'Once the field is announced on Selection Sunday, 14 March 2027. Until then you can print the blank bracket and have it ready. Most pools collect brackets before the First Round\'s first tip on Thursday 18 March.'),
        ('How many teams are in March Madness in 2027?', 'Seventy-six, up from 68. Twenty-four of them play in a twelve-game Opening Round on 16 and 17 March, and the twelve winners join the other 52 teams in the bracket of 64.'),
        ('Do the Opening Round games count in a bracket pool?', 'In most pools, no. The bracket is the 63 games from the First Round to the final, and that is how a bracket on Super Pools is scored. A pool on paper can count them if everyone agrees before the first one tips off.'),
        ('Why are the regions and some seeds left blank?', 'Because they are not known yet. Where each region sits in the bracket, and which seed line each Opening Round winner takes, are announced with the field on Selection Sunday. The sheet leaves a line for each instead of guessing.'),
        ('How do you score a March Madness bracket pool?', 'The classic system gives 1 point for each right First Round pick, then 2, 4, 8, 16 and 32 for the rounds after, for a perfect score of 192. Ties are broken by the closest guess at the final\'s total points.'),
        ('How do I save the bracket as a PDF?', 'Press Print the bracket, then choose Save as PDF as the printer.'),
        MONEY,
    ],
    close_h2='Or let it score itself.',
    close_p='Start a bracket pool, send one link and friends fill theirs in on their phones. It locks at the First Round\'s first tip and marks every pick.',
    close_link=('March Madness pools', '/march-madness-pools'),
    league_note='Not affiliated with the NCAA or any school. March Madness is a trademark of the NCAA.',
)

# ------------------------------------------------------------------------------------------------ squares generator
SQUARES_TOOL = '''        <div class="sqg-tool" id="sqg-tool">
          <form class="sqg-form noprint" id="sqg-form">
            <label>Team across the top<input type="text" id="sqg-top" maxlength="24" placeholder="AFC champion" autocomplete="off" /></label>
            <label>Team down the side<input type="text" id="sqg-side" maxlength="24" placeholder="NFC champion" autocomplete="off" /></label>
            <label>Grid<select id="sqg-size"><option value="10">10 by 10, 100 squares</option><option value="5">5 by 5, 25 squares</option></select></label>
            <label class="sqg-names">Names, one on each line<textarea id="sqg-names" rows="6" placeholder="Sam&#10;Alex&#10;Priya&#10;Jordan" spellcheck="false"></textarea><small id="sqg-count">Add names, then fill the grid. Squares are shared out as evenly as they divide.</small></label>
            <div class="sqg-btns">
              <button type="button" class="btn btn-ice" id="sqg-fill">Fill the grid at random</button>
              <button type="button" class="btn btn-ghost" id="sqg-draw">Draw the numbers</button>
              <button type="button" class="btn btn-ghost" data-print>Print</button>
              <button type="button" class="linkbtn" id="sqg-clear">Start again</button>
            </div>
          </form>
          <div class="sqg-sheet printable" id="sqg-sheet">
            <div class="sqg-title"><b id="sqg-h">Football squares</b><span id="sqg-sub">Tap a square to type a name. Draw the numbers once the grid is full.</span></div>
            <div class="sqg-scroll"><div class="sqg-grid" id="sqg-grid" role="table" aria-label="The squares grid"><noscript>The grid needs JavaScript to fill itself. You can still print a blank one from your browser.</noscript></div></div>
            <div class="sqg-foot"><span>Q1 <u></u></span><span>Half <u></u></span><span>Q3 <u></u></span><span>Final <u></u></span><span class="sqg-url">superpoolsai.com/football-squares-generator</span></div>
          </div>
          <p class="fine noprint">Everything stays on this device. Nothing you type here is sent anywhere, and the grid is still here when you come back.</p>
        </div>'''

SQUARES = dict(
    slug='football-squares-generator', name='Football squares generator', published=PUBLISHED, ld_type='WebPage',
    js=['guide-tools.js'], no_sticky=True,
    ld_more=[{"@context": "https://schema.org", "@type": "WebApplication", "name": "Football squares generator", "url": "https://superpoolsai.com/football-squares-generator",
              "applicationCategory": "GameApplication", "operatingSystem": "Any", "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
              "description": "Fill a 10 by 10 or 5 by 5 football squares grid with names at random, draw the numbers and print it."}],
    title='Football Squares Generator: Free and Printable | Super Pools',
    desc='A free football squares generator: type your names, fill a 10 by 10 or 5 by 5 grid at random, draw the numbers and print it. Works for the Super Bowl or any game.',
    og_title='Free football squares generator',
    og_desc='Type the names, fill the grid at random, draw the numbers and print. 10 by 10 or 5 by 5, for the Super Bowl or any game.',
    og_image='og-super-bowl-squares.png', og_alt='Super Pools: a grid of football squares.',
    eyebrow='Free tool',
    h1='Football squares generator, <span class="l2"><em>free and printable.</em></span>',
    sub='Type your names, fill the grid at random, draw the numbers and print it. A 10 by 10 for the office or a 5 by 5 for a small group. No sign-up, and nothing leaves your device.',
    modified=UPDATED,
    ctas=until(('comp=nfl&kind=squares&src=guide-squares', 'Or run squares that score themselves', FIELD),
               ('comp=nfl-post-2026&kind=squares&src=guide-squares', 'Or run squares that score themselves', SB),
               ('src=guide-squares', 'Start a pool', None)), jump=('Make a grid', '#grid'),
    sections=[
        dict(id='grid', eyebrow='The generator', h2='Make your grid.', cls='gwide', html=SQUARES_TOOL),
        dict(id='how', eyebrow='How squares work', h2='The rules in a minute.', cls='noprint', html='''        <ol>
          <li><b>Draw a grid,</b> 10 squares by 10. One team goes across the top and the other down the side.</li>
          <li><b>Everyone claims squares</b> by writing a name in them, until all 100 are taken.</li>
          <li><b>Then draw the numbers.</b> The digits 0 to 9 are drawn at random for the columns, and again for the rows. Nobody knows their numbers when they choose a square; that is what keeps it fair.</li>
          <li><b>At the end of each quarter, take the last digit of each team's score.</b> If it is 17 to 13, find the column numbered 7 for the team on top and the row numbered 3 for the team on the side. Whoever owns the square where they meet wins that quarter.</li>
          <li><b>Repeat at half time, after the third quarter and at the final score.</b> Overtime counts toward the final.</li>
        </ol>
        <h3>The 5 by 5 grid, for a small group</h3>
        <p>With 25 squares, each row and each column gets two digits instead of one, so every score still lands on a square. Six people can fill it in a few minutes.</p>
        <h3>Which numbers are good?</h3>
        <p>Football scores move mostly in threes and sevens, so the digits 0, 3 and 7 come up far more often than the rest, and 4 is not far behind. The digits 2, 5 and 9 are the ones nobody wants. That is exactly why the numbers are drawn after the squares are claimed: every square has the same chance before the draw.</p>
        <h3>Four ways to keep it fair</h3>
        <ul>
          <li><b>Draw the numbers only when the grid is full,</b> in front of people or on a call.</li>
          <li><b>Cap the squares each person can hold</b> so one person cannot take a quarter of the grid.</li>
          <li><b>Decide what happens to an empty square</b> before kickoff. The usual answers are that it rolls to the next quarter or to the nearest claimed square.</li>
          <li><b>Agree what counts for each quarter:</b> the score at the end of the quarter, not at the moment someone looks.</li>
        </ul>'''),
        dict(id='online', eyebrow='The online version', h2='Or let the grid run itself.', cls='noprint', html='''        <p>A printed grid is right for a party where everyone is in one room. For a group chat or an office spread over three floors, an online grid is easier: nobody has to chase names, read a score at 1 am or settle an argument about the third quarter.</p>
        <p class="gnote"><b>On Super Pools:</b> a squares grid goes on any NFL game of the week, and on Super Bowl LXI from the night the playoff field is set, Sunday 10 January 2027. People claim squares from one link with just a name, the digits are drawn when the grid is full or at kickoff from a recorded seed anyone can check, and each quarter settles itself from the score. Squares are claimed with Supercoins, which are never bought, sold or turned into money. <a href="/super-bowl-squares">See Super Bowl squares.</a></p>'''),
    ],
    related=rel('sbsquares', 'props', 'sbideas', 'bracket', 'names'),
    faq=[
        ('How do football squares work?', "One team runs across the top of a 10 by 10 grid and the other down the side. People claim squares, then the digits 0 to 9 are drawn at random for each side. At the end of each quarter the last digit of each team's score picks the winning square."),
        ('How do I fill a squares grid at random?', 'Type the names into the generator, one on each line, and press Fill the grid at random. It shares the squares out as evenly as they divide and shuffles where they go.'),
        ('When should the numbers be drawn?', 'After every square is claimed, and before kickoff. Drawing them afterwards means nobody could choose a square for its numbers.'),
        ('What are the best numbers in football squares?', 'The digits 0, 3 and 7 come up most often because of how football is scored, followed by 4. The digits 2, 5 and 9 come up least. Because numbers are drawn after squares are claimed, nobody can choose them.'),
        ('How does a 5 by 5 squares grid work?', 'There are 25 squares, and each row and column carries two digits instead of one. It is the same game for a group too small to fill 100 squares.'),
        ('Is the generator free?', 'Yes. There is no sign-up, and the names you type stay on your device.'),
    ],
    close_h2='Squares that score themselves.',
    close_p='Start a grid, send one link, and each quarter settles from the score. Free, and never money.',
    close_link=('Super Bowl squares', '/super-bowl-squares'),
    league_note='Not affiliated with the NFL or any team. Super Bowl is a trademark of the NFL.',
)

# ------------------------------------------------------------------------------------------------ Super Bowl pool ideas
# 21 December 2026, from the weekly SEO run: a host planning the party types "super bowl pool ideas" or "super bowl
# party games" before choosing squares or a sheet, and no page answered it (the squares and prop sheet pages each sell
# one game). Up eight weeks before Super Bowl LXI. Every "On Super Pools" line is a game events_content.py already
# offers on nfl-post-2026; the paper-only ideas say they are paper.
SBIDEAS = dict(
    slug='super-bowl-pool-ideas', name='Super Bowl pool ideas', published='2026-12-21',
    title='Super Bowl Pool Ideas: 7 Games for Any Party | Super Pools',
    desc='Seven Super Bowl pool ideas for a party or an office: squares, a prop sheet, the playoff bracket, a sweepstake and more, with which one suits your crowd. Free, never money.',
    og_title='Seven Super Bowl pool ideas, and which suits your crowd',
    og_desc='Squares, a prop sheet, the bracket, a sweepstake and three more, for Super Bowl LXI on Sunday 14 February 2027.',
    og_image='og-super-bowl-squares.png', og_alt='Super Pools: a grid of Super Bowl squares.',
    eyebrow='Super Bowl LXI · Sunday 14 February 2027',
    h1='Super Bowl pool ideas <span class="l2"><em>for any crowd.</em></span>',
    sub='Half the room at a Super Bowl party does not follow football. The right pool gives every one of them something to shout about by the end of the first quarter. Here are seven games, which crowd each one suits, and what to set up when.',
    modified=UPDATED,
    ctas=until(('comp=nfl-post-2026&kind=squares&src=guide-sb-ideas', 'Start a Super Bowl pool', SB),
               ('src=guide-sb-ideas', 'Start a pool', None)), jump=('Choose a game', '#pick'),
    sections=[
        dict(id='pick', eyebrow='Start here', h2='Which one for your crowd.', html="""        <p>Choose for the least interested person you want to include. A pool that needs football knowledge loses the room; one that takes a minute and no knowledge fills up.</p>
        <table class="gtable">
          <tr><th>Your crowd</th><th>Run this</th><th>When</th></tr>
          <tr><td>A whole office, or a big family</td><td><a href="#squares">Squares</a></td><td>From 10 Jan</td></tr>
          <tr><td>A party in one room</td><td><a href="#props">A prop sheet</a></td><td>From 7 Feb</td></tr>
          <tr><td>A group that watches every week</td><td><a href="#bracket">The playoff bracket</a></td><td>By 16 Jan</td></tr>
          <tr><td>People who want nothing to fill in</td><td><a href="#sweep">A sweepstake</a></td><td>By 16 Jan</td></tr>
          <tr><td>Here for the half-time show</td><td><a href="#own">Your own questions</a></td><td>Any time</td></tr>
          <tr><td>A handful of friends</td><td><a href="#score">Guess the final score</a></td><td>At kickoff</td></tr>
        </table>
        <p>Most good parties run two: squares for everybody, and a prop sheet for the people who want more to do.</p>"""),
        dict(id='ideas', eyebrow='The seven', h2='Seven Super Bowl pools, with the rules.', html="""        <h3 id="squares">1. Squares</h3>
        <p>The classic, and the easiest to fill. A 10 by 10 grid has one team across the top and the other down the side. People claim squares, then the digits 0 to 9 are drawn at random for each side. At the end of each quarter, the last digit of each team's score names the winning square: at 17 to 13, it is where 7 meets 3. Four quarters, four winners.</p>
        <ul>
          <li><b>Good for:</b> ten people or more, and anyone who has never watched a down. Nobody can be bad at it.</li>
          <li><b>Small group?</b> Use a 5 by 5 grid, where each row and column carries two digits.</li>
          <li><b>Agree first:</b> draw the numbers only when the grid is full, and decide what happens to an unclaimed square.</li>
        </ul>
        <p>On paper, the <a href="/football-squares-generator">free squares generator</a> fills a grid with your names, draws the numbers and prints it. Online, <a href="/super-bowl-squares">Super Bowl squares</a> on Super Pools fills from one link and scores each quarter by itself.</p>

        <h3 id="props">2. A prop sheet</h3>
        <p>Everyone answers the same short list of questions about the game before kickoff, and the most right answers wins. A good sheet mixes questions a fan can reason about with ones anybody can guess: who wins, whether the total points go over a line, the winning margin, who leads at the half, whether it goes to overtime.</p>
        <ul>
          <li><b>Good for:</b> a party in one room, five people to fifty. It gives people something to follow in every quarter.</li>
          <li><b>Keep it short.</b> Eight to twelve questions. A forty-question sheet does not get finished.</li>
          <li><b>Add a tiebreaker:</b> the closest guess at the total points in the game.</li>
        </ul>
        <p>The <a href="/super-bowl-prop-sheet">Super Bowl prop sheet</a> on Super Pools has eight calls, a point each, filled in on a phone and marked as each quarter ends. It opens a week before the game, on Sunday 7 February 2027.</p>

        <h3 id="bracket">3. The playoff bracket</h3>
        <p>Start a month early and the Super Bowl becomes the last game of your pool instead of the only one. Everyone picks all 13 playoff games before wild card weekend, and each round is worth double the last, so the Super Bowl pick is worth eight points and often decides it.</p>
        <ul>
          <li><b>Good for:</b> a group chat or an office that follows the NFL.</li>
          <li><b>The deadline is early:</b> the first wild card game kicks off on Saturday 16 January 2027, six days after the field is set.</li>
        </ul>
        <p>There is a <a href="/printable-nfl-playoff-bracket">printable NFL playoff bracket</a> for the wall, and <a href="/nfl-playoff-pools">NFL playoff pools</a> on Super Pools if you would rather it marked itself.</p>

        <h3 id="sweep">4. A sweepstake</h3>
        <p>Put the 14 playoff teams in a hat and deal them out. Whoever holds the champion wins. There is nothing to pick and nothing to know, which makes it the pool people join when they have refused every other one.</p>
        <ul>
          <li><b>Good for:</b> seven or fourteen people, so the teams divide evenly, and for children at a family party.</li>
          <li><b>Deal before the playoffs start.</b> By Super Bowl week there are only two teams left to draw.</li>
        </ul>
        <p>On Super Pools the sweepstake is one of the games on the NFL playoffs, dealt from the hat for you.</p>

        <h3 id="own">5. Your own questions</h3>
        <p>For the half of the room that came for the half-time show and the commercials. Write five or six questions that have nothing to do with football and one clear answer each:</p>
        <ul>
          <li>Is the anthem longer or shorter than two minutes?</li>
          <li>Heads or tails on the coin toss?</li>
          <li>What is the first song in the half-time show?</li>
          <li>Which kind of commercial comes first after kickoff: a car, a snack or a phone?</li>
          <li>What colour is the drink poured over the winning coach?</li>
          <li>Who does the game's most valuable player thank first?</li>
        </ul>
        <p>Name one person as the judge before kickoff, and write down how each question will be settled. On Super Pools this is a questions pool: you write the questions, or describe the party in a sentence and let the pool's writer draft them for you to edit, and the host settles each one.</p>

        <h3 id="score">6. Guess the final score</h3>
        <p>Everyone writes down a final score before kickoff. Closest wins: first by picking the right winner, then by the smallest total miss across both teams' points. It takes thirty seconds, needs only a sheet of paper, and works as a tiebreaker for any other pool on this page.</p>

        <h3 id="first">7. First and last</h3>
        <p>A quick one for a small group. Each person draws a team and a quarter from a hat, and scores a point if that team scores first in that quarter. Or simpler still: everyone calls which team scores first and which scores last. It is settled twice, at the start and the very end, so it keeps people in the room.</p>"""),
        dict(id='when', eyebrow='The dates', h2='What to set up, and when.', html="""        <table class="gtable">
          <tr><th>Date</th><th>What happens</th><th>What a host does</th></tr>
          <tr><td>Sunday 10 January 2027</td><td>The regular season ends and the 14-team field is set.</td><td>Open the bracket or deal the sweepstake. On Super Pools the Super Bowl squares grid opens this night too.</td></tr>
          <tr><td>Saturday 16 January</td><td>Wild card weekend begins, 4:30 pm Eastern.</td><td>Brackets lock at the first kickoff.</td></tr>
          <tr><td>Sunday 31 January</td><td>The conference championships.</td><td>The two Super Bowl teams are known. Send the squares link round again.</td></tr>
          <tr><td>Sunday 7 February</td><td>One week to go.</td><td>The Super Bowl prop sheet opens. Write your own questions.</td></tr>
          <tr><td>Sunday 14 February</td><td>Super Bowl LXI, 6:30 pm Eastern, SoFi Stadium.</td><td>Draw the squares numbers once the grid is full. Everything locks at kickoff.</td></tr>
        </table>
        <h3>Five things that make any of them work</h3>
        <ol>
          <li><b>One link, or one sheet.</b> Every extra step to join loses people.</li>
          <li><b>Three lines of rules:</b> how it scores, when it locks, what breaks a tie.</li>
          <li><b>Lock everything at kickoff,</b> and hide the answers until then so nobody copies the room.</li>
          <li><b>Keep it free.</b> A trophy that comes back next year, or the loser hosting next time, includes everyone and worries nobody. Check your workplace's policy before anyone suggests anything else.</li>
          <li><b>Put the table where people can see it,</b> on the TV or in the group chat, and update it at the end of each quarter.</li>
        </ol>
        <p class="gnote"><b>On Super Pools:</b> squares, the prop sheet, the bracket and the sweepstake can run in one pool, with one table and one chat. People join from a link with just a name, everything locks itself at kickoff, and the games on the score settle themselves. It is free, and pools are played for points and a crown, never money. <a href="/host">The hosts' page</a> lays out the whole winter.</p>"""),
    ],
    related=rel('sbsquares', 'props', 'squares', 'nflpools', 'names'),
    faq=[
        ('What is the easiest Super Bowl pool to run?', 'Squares. People claim squares on a grid, the numbers are drawn at random, and a square wins at the end of each quarter. It needs no football knowledge and takes each person under a minute.'),
        ('What Super Bowl pool works for people who do not watch football?', 'Squares and a sweepstake are pure luck. A short list of your own questions about the anthem, the half-time show and the commercials works well too.'),
        ('How many people do you need for Super Bowl squares?', 'Ten or more fill a 10 by 10 grid comfortably, with each person taking several squares. Five or six people can use a 5 by 5 grid, where each row and column carries two digits.'),
        ('What questions go on a Super Bowl prop sheet?', 'Who wins, whether the total points go over or under a line, the winning margin, who leads after the first quarter and at the half, and whether the game goes to overtime. Eight to twelve questions and a total-points tiebreaker is enough.'),
        ('When should I set up a Super Bowl pool?', 'A bracket or a sweepstake has to start before wild card weekend on Saturday 16 January 2027. Squares can open any time from Sunday 10 January, and a prop sheet in the week before the game on Sunday 14 February.'),
        ('Can a Super Bowl pool be free?', 'Yes. Points, a trophy or the loser hosting next year work as well as anything, and a free pool includes everyone. Super Pools is free and is played for points and a crown only.'),
        MONEY,
    ],
    close_h2='Pick one and send the link.',
    close_p='A minute to set up. Friends join with just a name, it locks at kickoff and it scores itself.',
    close_link=('Super Bowl squares', '/super-bowl-squares'),
    league_note='Not affiliated with the NFL or any team. Super Bowl is a trademark of the NFL.',
)

# ------------------------------------------------------------------------------------------------ running a playoff pool
# (22 December 2026) For the person who has offered to run it. /nfl-playoff-pools sells the games and
# /printable-nfl-playoff-bracket is the sheet; this is the plan: the dates, the scoring worked through, the words to send.
RUNPO = dict(
    slug='how-to-run-an-nfl-playoff-pool', name='How to run an NFL playoff pool', published=UPDATED,
    title='How to Run an NFL Playoff Bracket Pool, Free | Super Pools',
    desc='How to run an NFL playoff bracket pool for friends, family or the office: the dates, the scoring worked through, the tiebreaker and three messages to paste. Free.',
    og_title='How to run an NFL playoff bracket pool',
    og_desc='The dates, the scoring worked through, the tiebreaker and three messages to paste into the group chat.',
    og_image='og-nfl-playoffs.png', og_alt='Super Pools: the NFL playoff bracket, wild card weekend to the Super Bowl.',
    eyebrow='For the one who runs it',
    h1='How to run an NFL playoff pool <span class="l2"><em>in one week.</em></span>',
    sub='The 14 teams are known on the night of Sunday 10 January 2027. The first game kicks off on Saturday 16 January at 4:30 pm Eastern. You have six days to get everyone\'s bracket in. Here is the plan, the scoring and the words to send.',
    ctas=until(('comp=nfl-post-2026&kind=bracket&src=guide-run-playoffs', 'Start a bracket pool', WILD),
               ('comp=nfl-post-2026&kind=series&src=guide-run-playoffs', 'Start a playoff pool', SB),
               ('src=guide-run-playoffs', 'Start a pool', None)),
    jump=('The plan, day by day', '#plan'),
    sections=[
        dict(id='choose', eyebrow='First', h2='Bracket, or a pick each week?', html='''        <p>A bracket is the one everybody knows, and it is filled in once. It has one weakness: it cannot take anyone who turns up after the first kickoff. If your group is slow to answer, run a second game beside it.</p>
        <table class="gtable">
          <tr><th>The game</th><th>What each person picks</th><th>Last moment to join</th></tr>
          <tr><td><b>The bracket</b></td><td>All 13 games, once, and a tiebreaker</td><td>Saturday 16 January, 4:30 pm Eastern</td></tr>
          <tr><td><b>Pick every game</b></td><td>A winner for each game, weekend by weekend</td><td>Any time: they pick the games still to come</td></tr>
          <tr><td><b><a href="/nfl-playoff-survivor-pool">The Eliminator</a></b></td><td>One team a round, never the same one twice</td><td>Wild card weekend, before its last game</td></tr>
          <tr><td><b>A sweepstake</b></td><td>Nothing. Teams are dealt from a hat</td><td>Saturday 16 January, 4:30 pm Eastern</td></tr>
        </table>
        <p>For a family or an office where half the people do not follow football, the bracket still works: 13 taps, and somebody who picks by mascot can still win it. For people who will not do even that, deal them a team.</p>'''),
        dict(id='plan', eyebrow='The plan', h2='Day by day, to the Super Bowl.', html='''        <ol>
          <li><b>Before 10 January: get people in.</b> Start the pool and send the link now, while it is quiet. The bracket cannot be filled in until the teams are known, but the slow part of any pool is getting people to join. On Super Pools a pool started early plays the regular season as it stands, and the bracket is added to it later with everyone already there.</li>
          <li><b>Sunday 10 January, late: the field is set.</b> The last regular-season games finish and the 14 teams and their seeds are final. On Super Pools the host then sees a card on the pool's home saying the playoffs are open. Tap <b>Add a game</b>, choose the bracket, choose how it scores.</li>
          <li><b>Monday 11 to Thursday 14: brackets come in.</b> It takes about five minutes. Send the <a href="/nfl-playoff-bracket">real bracket</a> with the link, so people can see who plays whom. A bracket can be changed as often as you like until it locks.</li>
          <li><b>Friday 15: chase.</b> Name the people who are missing, in the chat, kindly. Super Pools reminds anyone who has nothing in the evening before the lock, but a message from you works better. If somebody is stuck without their phone, the host can put in their bracket for them.</li>
          <li><b>Saturday 16, 4:30 pm Eastern: it locks.</b> All of it, not game by game. Now everyone can see who has which champion, which is the best hour of the pool. Post the list.</li>
          <li><b>Every weekend to 14 February: post the table.</b> Points and, more important, what each bracket can still win. Somebody whose champion went out in January is not always finished.</li>
        </ol>
        <h3>The weekends</h3>
        <table class="gtable">
          <tr><th>Round</th><th>Dates</th><th>Games</th></tr>
          <tr><td>Wild card weekend</td><td>16 to 18 January 2027</td><td>6. The two 1 seeds rest</td></tr>
          <tr><td>Divisional round</td><td>23 and 24 January</td><td>4, reseeded</td></tr>
          <tr><td>Conference championships</td><td>Sunday 31 January</td><td>2</td></tr>
          <tr><td>Super Bowl LXI</td><td>Sunday 14 February, 6:30 pm Eastern</td><td>1</td></tr>
        </table>'''),
        dict(id='scoring', eyebrow='The scoring', h2='The same two brackets, two winners.', html='''        <p>There are two sensible ways to score a playoff bracket. <b>Classic</b> doubles each round: 1 point for a wild card game, 2 for a divisional game, 4 for a conference championship and 8 for the Super Bowl. <b>Flat</b> gives a point for every right winner. The choice matters more than it looks. Here are two made-up brackets:</p>
        <table class="gtable gnum">
          <tr><th>Right picks</th><th>Sam</th><th>Alex</th></tr>
          <tr><td>Wild card, of 6</td><td>5</td><td>3</td></tr>
          <tr><td>Divisional, of 4</td><td>3</td><td>2</td></tr>
          <tr><td>Conference, of 2</td><td>1</td><td>1</td></tr>
          <tr><td>Super Bowl</td><td>Wrong</td><td>Right</td></tr>
          <tr><td><b>Flat</b></td><td><b>9</b></td><td>7</td></tr>
          <tr><td><b>Classic</b></td><td>5 + 6 + 4 = 15</td><td><b>3 + 4 + 4 + 8 = 19</b></td></tr>
        </table>
        <p>Flat says Sam knew more football. Classic says Alex called the champion. Most groups want Classic, because it keeps nearly everyone alive until the last game: 8 of the 30 points on offer are still there on Super Bowl Sunday. Choose Flat if your group would rather reward the whole month.</p>
        <h3>The tiebreaker</h3>
        <p>Ask everyone for one number with their bracket: the total points both teams will score in the Super Bowl. If two people finish level, the closest number wins. Say the game ends 24 to 21, a total of 45: a guess of 47 beats a guess of 41. With only 13 games to separate people, you will need it sooner or later.</p>
        <h3>The step that spoils paper brackets</h3>
        <p>The NFL reseeds after wild card weekend. The 1 seed plays the lowest seed left, so the divisional games depend on who won, and a printed bracket with fixed lines is wrong as soon as there is a surprise. On paper, have people write in who plays whom. On Super Pools each person's own wild card picks set their own divisional games, and a pick counts when that team wins a game of that round, whoever it played.</p>'''),
        dict(id='words', eyebrow='To paste', h2='The rules, and three messages.', html='''        <p>Three lines of rules are enough. Change what you need and paste them in:</p>
        <p class="gnote">Pick all 13 playoff games before Saturday 16 January, 4:30 pm Eastern. A right pick is worth 1, 2, 4 or 8 points, more each round. If it is level, the closest guess at the Super Bowl's total points wins. It is free and there is no money in it.</p>
        <p class="gnote"><b>The invitation, now.</b> I'm running an NFL playoff pool. It's free, it takes five minutes, and you don't need to know football. Join here with just your name: [your link]. The teams are set on the night of 10 January and brackets are due that Saturday.</p>
        <p class="gnote"><b>The day before.</b> Brackets lock tomorrow at 4:30 pm Eastern. We're still missing [names]. Thirteen taps, that's all: [your link].</p>
        <p class="gnote"><b>The Monday after.</b> Wild card weekend is done. [Name] leads with [points]. [Name]'s champion is already out. There are 24 points still to play for, so nobody is finished yet.</p>
        <p>That last number is right for Classic scoring: 6 of the 30 points are decided in the first round, and 24 are left.</p>'''),
        dict(id='trouble', eyebrow='Before it happens', h2='Five things that go wrong.', html='''        <h3>Half a bracket</h3>
        <p>Someone picks the first round and stops. Decide now that only a full bracket counts. Super Pools keeps an unfinished one on that person's phone and will not take it until all 13 games are picked.</p>
        <h3>Someone joins on Sunday</h3>
        <p>Do not reopen the bracket. It is not fair on people who picked before the first game. Add a second game they can play from here, such as a pick on every game still to come.</p>
        <h3>People see each other's picks</h3>
        <p>If brackets are posted in the chat as they come in, the last person has everyone's homework. Keep them hidden until the lock.</p>
        <h3>A champion goes out early</h3>
        <p>It happens to somebody every January. Keep them in it with something new for the big game: a <a href="/super-bowl-squares">squares grid</a> or a <a href="/super-bowl-prop-sheet">prop sheet</a>, where everyone starts level.</p>
        <h3>Money comes up</h3>
        <p>A trophy, a silly forfeit or a year of bragging is enough, and it means nobody has to say no. In an office, read your workplace's own policy first. Super Pools has no money in it at all: pools are played for points and a crown.</p>'''),
    ],
    related=rel('nflpools', 'picture', 'bracket', 'posurvivor', 'names'),
    faq=[
        ('When can I start an NFL playoff bracket pool?', 'You can start the pool and invite people today. Brackets can be filled in from the night of Sunday 10 January 2027, when the 14 teams are set, until the first wild card kickoff on Saturday 16 January at 4:30 pm Eastern.'),
        ('How should I score an NFL playoff bracket?', 'Most pools double the points each round: 1 for a wild card game, 2 for a divisional game, 4 for a conference championship and 8 for the Super Bowl, for a perfect score of 30. A flat point a game is the other fair choice.'),
        ('What is a good tiebreaker?', 'The total points scored in the Super Bowl by both teams. Everyone gives one number with their bracket, and the closest wins a tie.'),
        ('How many people do I need?', 'Three is enough for a bracket, and it works the same for a whole office. A small group can add the Eliminator or squares to give people more to do.'),
        ('Can someone join after the playoffs start?', 'Not in the bracket, which locks at the first game. They can join the pool and pick the games still to come.'),
        MONEY, APPQ,
    ],
    close_h2='Start it now, fill it in later.',
    close_p='A minute to set up and one link for the group chat. The bracket marks itself from the first wild card game to the Super Bowl.',
    close_link=('Every way to play the playoffs', '/nfl-playoff-pools'),
    league_note='Not affiliated with the NFL or any team. Super Bowl is a trademark of the NFL.',
)

# ------------------------------------------------------------------------------------------------ the playoff survivor
# (22 December 2026) The Eliminator (migrations 212 and 288): each rule below is the app's own. A member needs a pick in
# every round from the start (`_survivor_alive`), out in the same round share it, still in after the last round share it.
PICK_SHEET = '''        <div class="pb-wrap">
          <div class="pb printable ps">
            <div class="pb-top"><b>NFL PLAYOFF SURVIVOR 2026-27</b><span>Pool <u></u></span></div>
            <table>
              <tr><th>Name</th><th>Wild card<small>16 to 18 Jan</small></th><th>Divisional<small>23 and 24 Jan</small></th><th>Conference<small>31 Jan</small></th><th>Super Bowl LXI<small>14 Feb</small></th></tr>
''' + '\n'.join(['              <tr><td></td><td></td><td></td><td></td><td></td></tr>'] * 14) + '''
            </table>
            <div class="pb-foot"><span>One team to win each round, in before it kicks off. Never the same team twice. A loss, or no pick, and you are out.</span><span>superpoolsai.com/nfl-playoff-survivor-pool</span></div>
          </div>
        </div>
        <p class="gactions noprint"><button type="button" class="btn btn-ice" data-print>Print the pick sheet</button><span class="fine">Fourteen names on one landscape page, in black and white.</span></p>'''

POSURVIVOR = dict(
    slug='nfl-playoff-survivor-pool', name='NFL playoff survivor pools', published=UPDATED,
    js=['guide-tools.js'],
    title='NFL Playoff Survivor Pool: Rules and Pick Sheet | Super Pools',
    desc='How an NFL playoff survivor pool works: one team a round, never the same team twice. The rules, the plan that gets you to the Super Bowl and a sheet to print.',
    og_title='How an NFL playoff survivor pool works',
    og_desc='Four rounds, four different teams. The rules, the plan that gets you to the Super Bowl and a pick sheet to print.',
    og_image='og-nfl-playoffs.png', og_alt='Super Pools: the NFL playoff bracket, wild card weekend to the Super Bowl.',
    eyebrow='The Eliminator',
    h1='NFL playoff survivor: <span class="l2"><em>four rounds, four teams.</em></span>',
    sub='Pick one team to win in each round of the playoffs. Win and you go on; lose and you are out. You can never use the same team twice, which is easy in September and very hard when only two teams are left.',
    ctas=until(('comp=nfl-post-2026&kind=survivor&src=guide-playoff-survivor', 'Start a playoff survivor pool', CONF),
               ('comp=nfl-post-2026&kind=squares&src=guide-playoff-survivor', 'Start a Super Bowl pool', SB),
               ('src=guide-playoff-survivor', 'Start a pool', None)),
    jump=('Print a pick sheet', '#sheet'),
    sections=[
        dict(id='rules', eyebrow='The rules', h2='One pick a round.', cls='noprint', html='''        <ol>
          <li><b>Before each round, pick one team</b> to win its game. Just the winner, no score.</li>
          <li><b>If it wins, you are through.</b> If it loses, you are out. A playoff game cannot end in a tie, so there is nothing to argue about.</li>
          <li><b>Each team once.</b> A team you have used is gone, even if it goes on to win the Super Bowl.</li>
          <li><b>No pick, no next round.</b> Forgetting counts as a loss.</li>
          <li><b>The last one in wins.</b> If several people are still in after the Super Bowl, they share it. If everybody left goes out in the same round, those people share it.</li>
        </ol>
        <table class="gtable">
          <tr><th>Round</th><th>When</th><th>Games</th><th>Teams you can choose from</th></tr>
          <tr><td>Wild card</td><td>16 to 18 January 2027</td><td>6</td><td>12. The two 1 seeds do not play</td></tr>
          <tr><td>Divisional</td><td>23 and 24 January</td><td>4</td><td>8, less the one you used</td></tr>
          <tr><td>Conference</td><td>Sunday 31 January</td><td>2</td><td>4, less any you used</td></tr>
          <tr><td>Super Bowl LXI</td><td>Sunday 14 February</td><td>1</td><td>2, less any you used</td></tr>
        </table>
        <p>It is the same game as a <a href="/survivor-pool">season survivor pool</a>, played in a month. Some people call it an eliminator. In the Super Pools app it is called last one standing.</p>'''),
        dict(id='trap', eyebrow='The catch', h2='Your last pick is made for you.', cls='noprint', html='''        <p>Think about what has to be true if you are still in on Super Bowl Sunday with one life. You picked a team in the conference round and it won. So it is in the Super Bowl, and you have used it. The only team you can pick is <b>the champion of the other conference</b>, and only if you have not used that team already.</p>
        <p>That is the whole game. The easy mistake is to use a strong team early and then watch it get to the Super Bowl. If you have used both finalists you have no pick at all, and no pick is a loss.</p>
        <h3>A plan that keeps a pick for the end</h3>
        <p>Take your first three picks from one conference. Then whoever comes out of the other one is still free for you on Super Bowl Sunday.</p>
        <table class="gtable">
          <tr><th>Round</th><th>A sample plan</th><th>Why</th></tr>
          <tr><td>Wild card</td><td>AFC 4 seed, at home to the 5</td><td>Good enough to win once, and not a team you will want later.</td></tr>
          <tr><td>Divisional</td><td>AFC 2 or 3 seed</td><td>You are keeping the 1 seed for one more week.</td></tr>
          <tr><td>Conference</td><td>AFC 1 seed</td><td>Your strongest team, in the round where you have the fewest choices.</td></tr>
          <tr><td>Super Bowl</td><td>The NFC champion</td><td>Whoever it is, you have not used it.</td></tr>
        </table>
        <p>The plan costs you something: three games to choose from on wild card weekend instead of six. If the surest game of the weekend is in the other conference, you can take it, as long as you think that team will lose before the Super Bowl. It has one weak spot, too: if the two teams you have used meet in that conference's final, you have nobody left to pick there. So make your wild card pick a team you expect to win once and then go home.</p>'''),
        dict(id='settings', eyebrow='For the host', h2='Two things to decide.', cls='noprint', html='''        <h3>One life or two?</h3>
        <p>Four rounds sounds short, but few people get through them. Suppose you are right two times in three. You survive all four rounds about one time in five. In a group of ten with one life, it can be over before the conference games. With fewer than about ten people, give everybody two lives. In a big pool, one is right.</p>
        <h3>When does a pick lock?</h3>
        <p>At its own game is kinder than at the first game of the round: somebody who forgot on Saturday can still pick a Sunday team. Keep picks hidden until they lock.</p>
        <p class="gnote"><b>On Super Pools:</b> the host chooses one, two or three lives. A loss or a round with no pick costs one. Each pick locks at its own kickoff, and other people's picks show only once their game has started. A reminder goes to anyone still in who has not picked. It opens on the night of Sunday 10 January 2027, when the 14 teams are set. Everyone needs a pick in every round, so get people in for wild card weekend: someone who joins the pool after that cannot enter this game, but they can <a href="/nfl-playoff-pools">pick every game</a> instead.</p>'''),
        dict(id='sheet', eyebrow='On paper', h2='A pick sheet to print.', cls='gwide', html=PICK_SHEET),
    ],
    related=rel('nflpools', 'runplayoff', 'survivor', 'bracket', 'sbsquares'),
    faq=[
        ('How does an NFL playoff survivor pool work?', 'Everyone picks one team to win in each of the four playoff rounds. If your team wins you go on; if it loses you are out. You cannot use the same team twice.'),
        ('Can I pick a 1 seed on wild card weekend?', 'No. The 1 seed in each conference has a bye and does not play until the divisional round on 23 and 24 January 2027.'),
        ('What if I have used both Super Bowl teams?', 'Then you have no pick, and that counts as a loss. Taking your first three picks from one conference avoids it, because the other conference\'s champion will be a team you have not used.'),
        ('What if everyone is knocked out in the same round?', 'The people who went out in that round share it. If more than one person is still in after the Super Bowl, they share it too.'),
        ('Can someone join after wild card weekend?', 'Not in the survivor game, because it needs a pick in every round. In the same pool they can pick each game still to come, or take squares on the Super Bowl.'),
        MONEY, APPQ,
    ],
    close_h2='Let it keep count.',
    close_p='One link for the group chat, and friends join with just a name. It hides the picks, counts the lives and reminds the ones who forget.',
    close_link=('Every way to play the playoffs', '/nfl-playoff-pools'),
    league_note='Not affiliated with the NFL or any team. Super Bowl is a trademark of the NFL.',
)

# ------------------------------------------------------------------------------------------------ the hub
def hub_list(keys):
    return '        <ul class="kindlist">\n' + '\n'.join(
        '          <li><a class="kl" href="%s"><span class="ki"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-%s"/></svg></span><b>%s</b><span class="ln">%s</span><span class="go">%s</span></a></li>' % (h, i, n, l, go)
        for i, n, l, h, go in rel(*keys)) + '\n        </ul>'

HUB = dict(
    slug='guides', name='Pool guides', published=PUBLISHED, ld_type='CollectionPage', no_sticky=True,
    title='Pool Guides and Free Tools: Rules, Printables | Super Pools',
    desc="How every kind of pool works, written plainly: survivor, pick'em, confidence, squares, brackets and hockey pools, with a printable NFL bracket and a squares generator.",
    og_title='Pool guides and free tools',
    og_desc="How survivor, pick'em, confidence, squares and hockey pools work, with a printable NFL bracket and a free squares generator.",
    eyebrow='Guides and free tools',
    h1='How every pool works, <span class="l2"><em>written plainly.</em></span>',
    sub='The rules, the settings worth agreeing on and how to play each one well, from a league that has kept score since 2013. Plus three free tools you can print.',
    cta='src=guides', cta_label='Start a pool', jump=('The guides', '#rules'),
    sections=[
        dict(id='tools', eyebrow='Free tools', h2='Print one.', html=hub_list(['squares', 'bracket', 'mmbracket'])),
        dict(id='rules', eyebrow='How it works', h2='The rules of every pool.', html=hub_list(['survivor', 'posurvivor', 'pickem', 'confidence', 'lms', 'predictor', 'hockey'])),
        dict(id='hosts', eyebrow='For the one who runs it', h2='Running a pool.', html=hub_list(['runplayoff', 'office', 'sbideas', 'names', 'host'])),
        dict(id='events', eyebrow='Coming up', h2='The next big ones.', html=hub_list(['picture', 'nflpools', 'sbsquares', 'props', 'madness', 'cup'])),
    ],
    faq=[
        ('What kinds of pool can I run on Super Pools?', "Pick'em straight up, against the spread or confidence, last one standing, brackets, squares, prop sheets, a hockey box pool, a daily streak, call the score, and pools on TV shows. Several can run in the same pool on one table."),
        MONEY, APPQ,
    ],
    close_h2='Ready when your group is.',
    close_p='A minute to set up, one link for the group chat, and friends join with just a name.',
    close_link=('Every kind of pool', '/#kinds'),
)

GUIDE_PAGES = [HUB, SURVIVOR, PICKEM, CONFIDENCE, LMS, PREDICTOR, HOCKEY, OFFICE, NAMES, BRACKET, MADNESS_BRACKET, SQUARES, SBIDEAS, RUNPO, POSURVIVOR]
