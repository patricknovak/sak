# The NFL playoff picture and bracket page (15 December 2026): /nfl-playoff-bracket. People search "NFL playoff picture"
# and "NFL playoff bracket" every week of December and January; this page answers with the real thing and puts a pool for
# the group chat one tap away. The picture itself is drawn into #nfl-picture by the landing Worker (worker/landing.ts,
# worker/picture.ts) from the live standings until the field is set, then from the app's own bracket; the words below
# are what stands when that read fails, and what the page says around it. Dates as events_content.py has them.
from events_content import FIELD, WILD, SB, NFL_PROOF
from sports_content import a, APP_Q, APP_A

Q = 'comp=nfl-post-2026&kind=%s&src=nfl-bracket'

PICTURE_FALLBACK = '''<p class="pc-asof">The picture fills in here from the live standings: seven seeds in each conference, the 1 seed's bye and the three wild card games if the season ended today. On the night of Sunday 10 January it becomes the real bracket.</p>'''

NFL_BRACKET = dict(
    slug='nfl-playoff-bracket', og_image='og-nfl-playoffs.png',
    og_alt='Super Pools: the NFL playoff bracket, wild card weekend to the Super Bowl.', src='nfl-bracket', sport='nfl', ghosts=1,
    title='NFL Playoff Picture and Bracket 2026-27, Live | Super Pools',
    desc='The NFL playoff picture as it stands: the seven seeds in each conference, the byes and the wild card games, then the real bracket from 10 January. Fill one in with friends, free.',
    og_title='The NFL playoff picture, live',
    og_desc='The seeds, the byes and the wild card games if the season ended today, then the real bracket. Fill one in with your group chat, free.',
    eyebrow='NFL playoffs · the field is set 10 January · wild card weekend 16 January',
    h1='The NFL playoff picture, <span class="l2"><em>live.</em></span>',
    sub='The seeds, the byes and the wild card games as the standings stand today, then the real bracket the night the field is set. Fill one in with your group chat, free.',
    ctas=[
        dict(q=Q % 'bracket', label='Start a bracket pool', attrs={'data-until': WILD}),
        dict(q=Q % 'series', label='Start a playoff pool', attrs={'data-from': WILD, 'data-until': SB}),
        dict(q='src=nfl-bracket', label='Start a pool', attrs={'data-from': SB}),
    ],
    demo_link='See the picture',
    deadline=(
        f'<span data-until="{FIELD}"><b>The field is set Sunday 10 January.</b> Start a pool now and the bracket joins it in a tap that night</span>'
        f'<span data-from="{FIELD}" data-until="{WILD}"><b>The bracket is open.</b> It locks at the first wild card kickoff, Saturday 16 January, 4:30&nbsp;pm&nbsp;ET</span>'
        f'<span data-from="{WILD}" data-until="{SB}"><b>The playoffs are on.</b> Pick every game that is left, and a grid on the Super Bowl</span>'
        f'<span data-from="{SB}"><b>Super Bowl LXI has kicked off.</b> The picture comes back next December</span>'),
    proof_icon='check',
    proofline='The picture reads the live NFL standings. Your pool settles itself from the scores as each game goes final.',
    now_tag='From the app', now_p='The next deadline in the NFL, counting down.',
    picture_h2='If the season ended today.',
    picture_lead='Seven teams in each conference make it. The 1 seed sits out wild card weekend; 2 hosts 7, 3 hosts 6 and 4 hosts 5. After that the NFL reseeds: the 1 seed plays the lowest seed left.',
    picture=PICTURE_FALLBACK,
    picture_cta=dict(q=Q % 'bracket', label='Fill in a bracket with friends', more='<a class="textlink" href="/printable-nfl-playoff-bracket#bracket">Print it</a>'),
    kinds_h2='Make it a pool.',
    kinds_lead='Every pick against your friends, settled by itself. Friends join from one link with just a name.',
    kinds=[
        dict(href=a(Q % 'bracket'), icon='bracket', name='The bracket', line='All 13 games, wild card weekend to the Super Bowl, picked before the first kickoff. Each round is worth double the last.', tag='Locks 16 Jan',
             attrs={'data-until': WILD}),
        dict(href=a(Q % 'series'), icon='check', name='Pick every game', line='The winner of each playoff game, round by round, so a late joiner still plays.', tag='Each round'),
        dict(href=a(Q % 'survivor'), icon='shield', name='The Eliminator', line='One team to win each round, never the same one twice. A loss and you are out.', tag='Each round'),
        dict(href=a('comp=nfl-post-2026&kind=squares&src=nfl-bracket'), icon='grid', name='Super Bowl squares', line='The 10 by 10 grid, or 5 by 5 for a small group, scored every quarter in Supercoins.', tag='14 Feb'),
    ],
    more='''
      <p class="kl-more"><span>Every way to play the playoffs, side by side.</span><a class="textlink" href="/nfl-playoff-pools">NFL playoff pools</a></p>''',
    steps_h2='From the picture to a pool in a minute.',
    steps=[
        ('Start it, send one link', 'Name the pool and drop the link in the group chat. Friends join with just a name, in the browser.'),
        ('Fill in the bracket', 'It opens the night the field is set and locks at the first wild card kickoff. A reminder goes out before it locks.'),
        ('It settles itself', 'Each pick marks itself as games go final, and the table shows what every bracket can still win.'),
    ],
    demo_h2='The dates that matter.',
    demo_lead='When the picture becomes a bracket, and when each round kicks off. Times are Eastern.',
    demo='''        <ul class="pc-dates rv">
          <li><b>Sun 10 Jan</b><span>The last regular-season Sunday. The 14-team field is set that night and the bracket opens.</span></li>
          <li><b>Sat 16 Jan, 4:30 pm</b><span>The first wild card kickoff. Brackets lock.</span></li>
          <li><b>16 to 18 Jan</b><span>Wild card weekend: six games, the two 1 seeds rest.</span></li>
          <li><b>23 and 24 Jan</b><span>The divisional round, reseeded.</span></li>
          <li><b>31 Jan</b><span>The AFC and NFC championships.</span></li>
          <li><b>Sun 14 Feb, 6:30 pm</b><span>Super Bowl LXI at SoFi Stadium.</span></li>
        </ul>''',
    proof_h2='Built by a league.',
    proof=NFL_PROOF,
    faq=[
        ('How many teams make the NFL playoffs?', 'Fourteen: seven from the AFC and seven from the NFC. Each conference sends its four division winners, seeded 1 to 4 by record, and three wild cards, seeded 5 to 7.'),
        ('Who gets a bye?', 'Only the 1 seed in each conference. It sits out wild card weekend and hosts the lowest seed left in the divisional round.'),
        ('What does reseeding mean?', 'After wild card weekend the NFL does not follow a fixed bracket. The 1 seed plays the lowest seed still alive, and the other two winners play each other, the better seed at home. Super Pools follows your own picks to set your divisional games.'),
        ('When is the playoff field set?', 'After the last regular-season games on Sunday 10 January 2027. The bracket on this page becomes the real one that night.'),
        ('When does a bracket lock?', 'At the first wild card kickoff, Saturday 16 January 2027 at 4:30 pm Eastern.'),
        ('Is it free, and is there any money in it?', 'It is free, and there is no money in it. Pools are played for points and a crown. Supercoins are never bought, never sold and never turned into money.'),
        (APP_Q, APP_A),
    ],
    close_h2='Fill one in before wild card weekend.',
    close_p='A minute to set up, one link for the group chat, and friends join with just a name.',
    close_link=('NFL playoff pools', '/nfl-playoff-pools'),
    league_note='Not affiliated with the NFL or any team. Standings from public score feeds. Super Bowl is a trademark of the NFL.',
)

BRACKET_PAGES = [NFL_BRACKET]
