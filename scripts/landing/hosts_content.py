# The hosts' page (1 December 2026): for the one person in an office, a team or a family chat who runs the pool. The growth
# review of 1 December 2026 put Super Pools' winter on hosts rather than ads: every host brings a whole group, and one pool
# can carry that group from the last weeks of the NFL season through the playoffs, the Super Bowl grid, March Madness
# and the Stanley Cup. This page says that in the host's words and lists the winter as a calendar, each row a start link.
#
# Every start button carries src=hosts (the start page counts it on the Platform page's Front door, and the app keeps it
# as the pool's first-touch source when no UTM came with it). A recruited host's own link adds utm_source and
# utm_campaign to this page's address; site.js carries them onto every app link, so the pool they start is attributed.
#
# Dates. The NFL's as events_content.py has them (operations.nfl.com, read 1 December 2026). March Madness 2027
# (ncaa.com, "2027 Selection Sunday", read 1 December 2026): Selection Sunday 14 March, a 76-team field for the first
# time with an Opening Round on 16 and 17 March, the First Round 18 and 19 March, the Final Four 3 April and the final
# 5 April in Detroit. The bracket locks at the First Round's first tip, so the Opening Round stays out of it.
from sports_content import a, APP_Q, APP_A
from events_content import FIELD, WILD, SB, CUP_FIELD, CUP_END

MM_FIELD = '2027-03-15T04:00:00Z'    # Selection Sunday is over (14 March, Eastern)
MM_LOCK = '2027-03-18T16:00:00Z'     # the First Round's first tip, about noon Eastern
MM_END = '2027-04-06T04:00:00Z'      # the national final is over

H = 'src=hosts'
HOST_DEMO = '''        <figure class="scr bk rv" aria-label="A sample pool's table, one pool across the winter">
          <span class="sample-cap">Sample pool</span>
          <div class="scr-head"><b>The table</b><small>14 members</small></div>
          <div class="sub2"><span>The Office Pool · one pool, all winter</span><span>You host</span></div>
          <div class="bk-rounds">
            <div class="bk-r"><span class="bk-h">NFL pick&rsquo;em <i>weeks 14 to 18</i></span>
              <span class="bk-t y">Done</span></div>
            <div class="bk-r"><span class="bk-h">The playoff bracket <i>13 games</i></span>
              <span class="bk-t w">Live</span></div>
            <div class="bk-r"><span class="bk-h">Super Bowl squares <i>14 Feb</i></span>
              <span class="bk-t">Added</span></div>
            <div class="bk-r fin"><span class="bk-h">March Madness <i>opens 14 Mar</i></span>
              <span class="bk-t">Next</span></div>
          </div>
          <div class="bk-tab">
            <div class="bx-row"><span class="rk">1</span><span>Priya</span><span class="tot">41</span><span class="mv">up 2 this week</span></div>
            <div class="bx-row me"><span class="rk">2</span><b>You</b><span class="tot">38</span><span class="mv">3 behind</span></div>
            <div class="bx-row"><span class="rk">3</span><span>Marco</span><span class="tot">36</span><span class="mv">down 1</span></div>
          </div>
          <div class="pk-foot"><span>Same members, same chat, one table</span><b>Add a game</b></div>
          <figcaption>Sample pool · names and points made up</figcaption>
        </figure>'''

HOSTS = dict(
    slug='host', og_image='og-host.png',
    og_alt='Super Pools: run the pool, skip the spreadsheet. One sample pool from the NFL playoffs to March Madness.', src='hosts', sport='', ghosts=2,
    title='Run Your Office Pool, Free: NFL Playoffs to March Madness | Super Pools',
    desc='For the person who runs the pool. One free pool for your office, team or group chat: NFL pick\'em, the playoff bracket, Super Bowl squares, March Madness and the Stanley Cup. It scores itself. Never money.',
    og_title='Run the pool. Skip the spreadsheet.',
    og_desc='One link for the group chat, one pool all winter: the NFL playoffs, the Super Bowl grid, March Madness and the Cup. It scores itself.',
    eyebrow="For whoever runs the pool · free",
    h1='Run the pool. <span class="l2"><em>Skip the spreadsheet.</em></span>',
    sub='One pool for your office, team or group chat, from the NFL playoffs to the Super Bowl grid, March Madness and the Cup. It scores itself, and you keep the crew all winter.',
    ctas=[
        dict(q='comp=nfl-post-2026&kind=bracket&' + H, label='Start your pool', attrs={'data-until': SB}),
        dict(q='comp=ncaam-2027&kind=bracket&' + H, label='Start your pool', attrs={'data-from': SB, 'data-until': MM_LOCK}),
        dict(q='comp=nhl-post-2027&kind=players&' + H, label='Start your pool', attrs={'data-from': MM_LOCK, 'data-until': CUP_END}),
        dict(q=H, label='Start your pool', attrs={'data-from': CUP_END}),
    ],
    demo_link='See a pool',
    deadline=(
        f'<span data-until="{FIELD}"><b>Start now and play the rest of the NFL regular season.</b> The playoff bracket joins the same pool in a tap on Sunday 10 January</span>'
        f'<span data-from="{FIELD}" data-until="{WILD}"><b>The NFL bracket is open.</b> It locks at the first wild card kickoff, Saturday 16 January, 4:30&nbsp;pm&nbsp;ET</span>'
        f'<span data-from="{WILD}" data-until="{SB}"><b>The NFL playoffs are on.</b> A pick on every game left, and a grid on the Super Bowl, Sunday 14 February</span>'
        f'<span data-from="{SB}" data-until="{MM_FIELD}"><b>March Madness is next.</b> Start now on the NBA, and the bracket joins the same pool on Selection Sunday, 14 March</span>'
        f'<span data-from="{MM_FIELD}" data-until="{MM_LOCK}"><b>The March Madness bracket is open.</b> It locks at the First Round\'s first tip, Thursday 18 March</span>'
        f'<span data-from="{MM_LOCK}" data-until="{CUP_END}"><b>The Stanley Cup is next.</b> The playoff box pool opens the night the field is set, Saturday 10 April</span>'
        f'<span data-from="{CUP_END}"><b>The NFL is back in September.</b> Start on anything open today and keep the crew in one place</span>'),
    proof_icon='users',
    proofline='You start it and send one link. Picks lock on their own, results land as games end, and nobody asks you for the standings again.',
    now_tag='From the app', now_p='Every event open right now, with the next lock counting down.',
    kinds_h2='One pool for the whole winter.',
    kinds_lead='Start it once. Each event below joins the same pool from its Host page, under Add a game, the night it opens: same members, same chat, one table.',
    kinds=[
        dict(href=a('comp=nfl&kind=pickem&' + H), icon='check', name='NFL pick&rsquo;em, the rest of the regular season', line='A winner on every game, week by week to week 18, to warm the group up. A late joiner starts next week.', tag='Open now',
             attrs={'data-until': FIELD}),
        dict(href=a('comp=nfl-post-2026&kind=bracket&' + H), icon='bracket', name='The NFL playoff bracket', line='All 13 games from wild card weekend to the Super Bowl, picked before the first kickoff, each round worth double the last.', tag='Locks 16 Jan',
             attrs={'data-until': WILD}),
        dict(href=a('comp=nfl-post-2026&kind=squares&' + H), icon='grid', name='Super Bowl squares', line='The 10 by 10 grid, or 5 by 5 for a small group. The digits are drawn fairly and every quarter scores itself.', tag='14 Feb',
             attrs={'data-until': SB}),
        dict(href=a('comp=ncaam-2027&kind=bracket&' + H), icon='bracket', name='The March Madness bracket', line='The whole tournament from the First Round to the final in Detroit, picked before the first tip on 18 March.', tag='Opens 14 Mar',
             attrs={'data-until': MM_LOCK}),
        dict(href=a('comp=nhl-post-2027&kind=players&' + H), icon='box', name='The Stanley Cup box pool', line='One player from every box, counted live from the box scores to the last night of the final.', tag='Opens 10 Apr',
             attrs={'data-until': CUP_END}),
        dict(href=a('type=questions&' + H), icon='q', name='Your own questions', line='Write the calls your group already argues about: the awards, the office, the family. Everyone answers; you settle them.', tag='Any time'),
    ],
    more='''
      <p class="kl-more"><span>Running a fantasy league instead? Keepers, the draft room and a league voice live on the fantasy side.</span><a class="textlink" href="./fantasy-hockey.html">Bring your league</a></p>''',
    steps_h2='What hosting takes.',
    steps=[
        ('A minute to start it', 'Pick what you are playing, name the pool and you are its host. Nothing to install, nothing to pay.'),
        ('One link in the group chat', 'It unfurls as an invite card. People join with just a name, in the browser, and any number can play.'),
        ('Add each event as it opens', 'When a playoff field is set, the new event is one tap on the pool\'s Host page, under Add a game, and the pool\'s home tells you when its own sport\'s playoffs open. Results settle themselves; you only set one if a feed gets it wrong.'),
    ],
    demo_h2='One pool, every event.',
    demo_lead='Every game you add shares the pool\'s members, chat and table, so the group that came for the playoffs is still there for the Super Bowl grid and March Madness.',
    demo=HOST_DEMO,
    proof_h2='Built by a league.',
    proof=[
        ('shield', '<b>You stay in charge.</b> A result the feed gets wrong is yours to set for the pool alone, with the reason on the record.'),
        ('target', '<b>Scored from public score feeds,</b> every pick locked at its own start, every split shown only after the lock.'),
        ('users', '<b>The pool has its own chat,</b> so the trash talk stays with the table instead of burying your group chat.'),
    ],
    faq=[
        ('Is it free, and is there any money in it?', 'It is free, and there is no money in it. Pools are played for points and a crown. Supercoins are never bought, never sold and never turned into money. If your office collects a few dollars a head, that stays between you.'),
        ('What does hosting cost me in time?', 'A minute to start the pool, one link in the chat, and a tap the night each new event opens. Picks lock on their own and results land as games end, so there are no standings to update.'),
        (APP_Q, APP_A),
        ('Can one pool run the NFL playoffs and March Madness?', 'Yes. Start it on whatever is open today, then add each event from the pool\'s Host page, under Add a game, the night it opens. They share one set of members, one chat and one table.'),
        ('How many people can join?', 'Any number. Send the link to the whole office or just the family chat; a pool of six and a pool of sixty run the same way.'),
        ('What if someone joins late?', 'They can\'t fill in a bracket that has locked, but pick\'em takes them from the next week, and every event you add later starts fresh for everyone.'),
        ('What if I step away?', 'The pool keeps going. Picks lock and results settle without you, and if you ever delete your account the pool passes to the member who joined first, so the group keeps its table.'),
        ('What happens when billing starts?', 'Nothing is charged today. When it starts, the plan is that a pool begun in the 2026-27 season keeps every feature free until its season ends, then pays a founding rate. <a href="./pricing.html">The planned prices.</a>'),
    ],
    close_h2='Get your crew in before the playoffs.',
    close_p='Hosting ten or more people, or a pool you have run on a spreadsheet for years? Write to us and we will help you set it up.',
    close_link=('Write to us', 'mailto:hello@superpoolsai.com?subject=Hosting%20a%20pool'),
    league_note='Not affiliated with the NFL, the NCAA, the NHL or any team. Super Bowl is a trademark of the NFL; March Madness is a trademark of the NCAA; Stanley Cup is a trademark of the NHL.',
)

HOST_PAGES = [HOSTS]
