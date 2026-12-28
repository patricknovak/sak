#!/usr/bin/env python3
"""Writes the event pages' share cards (landing/og-<name>.html, 1200 by 630) from one layout: the wordmark, the event's
dates, the page's headline and one drawn sample. Bake each to its PNG with the headless Chromium (landing/README.md)."""
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'landing'
MARK = '<svg class="mark" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#111b30"/><circle cx="32" cy="32" r="21" fill="#1f6fd0" stroke="#f7c548" stroke-width="4.75"/><path fill="#fff" d="M39.75 35.5H45.75A1.5 1.5 0 0 1 45.75 38.5H41.85A0.6 0.6 0 0 0 41.25 39.1V41.75A1.5 1.5 0 0 1 38.25 41.75V37A1.5 1.5 0 0 1 39.75 35.5ZM24.25 35.5H18.25A1.5 1.5 0 0 0 18.25 38.5H22.15A0.6 0.6 0 0 1 22.75 39.1V41.75A1.5 1.5 0 0 0 25.75 41.75V37A1.5 1.5 0 0 0 24.25 35.5ZM39.75 28.5H45.75A1.5 1.5 0 0 0 45.75 25.5H41.85A0.6 0.6 0 0 1 41.25 24.9V22.25A1.5 1.5 0 0 0 38.25 22.25V27A1.5 1.5 0 0 0 39.75 28.5ZM24.25 28.5H18.25A1.5 1.5 0 0 1 18.25 25.5H22.15A0.6 0.6 0 0 0 22.75 24.9V22.25A1.5 1.5 0 0 1 25.75 22.25V27A1.5 1.5 0 0 1 24.25 28.5Z"/><circle cx="32" cy="32" r="4.75" fill="#f7c548"/></svg>'

CSS = '''
  @font-face { font-family: 'Barlow Condensed'; font-style: italic; font-weight: 900; src: url(./fonts/barlow-condensed-900-italic.woff2) format('woff2'); }
  @font-face { font-family: 'Barlow Condensed'; font-style: normal; font-weight: 900; src: url(./fonts/barlow-condensed-900.woff2) format('woff2'); }
  @font-face { font-family: 'Barlow Condensed'; font-style: normal; font-weight: 700; src: url(./fonts/barlow-condensed-700.woff2) format('woff2'); }
  @font-face { font-family: 'Inter'; font-weight: 400 700; src: url(./fonts/inter.woff2) format('woff2'); }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
  body { background: radial-gradient(900px 520px at 6% -10%, rgba(56,189,248,.24), transparent 60%), radial-gradient(800px 460px at 100% 0%, rgba(247,197,72,.16), transparent 55%), #0b1220; color: #eef2ff; font-family: Inter, sans-serif;
    display: grid; grid-template-columns: 640px 1fr; gap: 44px; align-items: center; padding: 0 64px 34px 72px; box-sizing: border-box; }
  .brand { display: flex; align-items: center; gap: 14px; font: 900 34px/1 'Barlow Condensed'; letter-spacing: .02em; }
  .brand b { color: #f7c548; font-style: italic; }
  .mark { width: 52px; height: 52px; }
  .eye { margin-top: 34px; font: 700 24px/1.25 'Barlow Condensed'; letter-spacing: .2em; text-transform: uppercase; color: #38bdf8; }
  h1 { margin: 12px 0 0; font: 900 92px/.92 'Barlow Condensed'; letter-spacing: .005em; }
  h1 em { font-style: italic; color: #f7c548; }
  .sub { margin-top: 22px; font-size: 25px; line-height: 1.4; color: #cbd5e1; }
  .foot { position: absolute; left: 72px; bottom: 36px; font-size: 19px; color: #94a3b8; }
  .panel { border-radius: 28px; padding: 22px; background: linear-gradient(180deg, rgba(17,27,48,.96), rgba(7,12,23,.96)); border: 1px solid rgba(255,255,255,.12); box-shadow: 0 40px 80px -40px rgba(0,0,0,.9); }
  .ph { display: flex; justify-content: space-between; align-items: baseline; font: 900 26px/1 'Barlow Condensed'; letter-spacing: .05em; text-transform: uppercase; margin: 2px 4px 14px; }
  .ph small { font: 600 15px/1 Inter; letter-spacing: 0; text-transform: none; color: #94a3b8; }
  .r { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 12px; margin-top: 8px; border-radius: 16px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.06); }
  .r > i { flex: 1 0 100%; display: flex; justify-content: space-between; font: 700 15px/1 'Barlow Condensed'; font-style: normal; letter-spacing: .16em; text-transform: uppercase; color: #94a3b8; }
  .t { padding: 8px 12px; border-radius: 11px; font: 900 22px/1 'Barlow Condensed'; letter-spacing: .04em; background: rgba(0,0,0,.3); border: 1px solid rgba(255,255,255,.1); }
  .t.y { background: rgba(56,189,248,.14); border-color: rgba(56,189,248,.5); }
  .t.n { color: #7c8aa3; text-decoration: line-through; }
  .r.fin { background: rgba(247,197,72,.07); border-color: rgba(247,197,72,.3); }
  .r.fin .t { font-size: 28px; padding: 10px 18px; border-color: rgba(247,197,72,.5); }
  .g { display: grid; grid-template-columns: repeat(11, 1fr); gap: 3px; }
  .g span { aspect-ratio: 1; border-radius: 6px; background: rgba(255,255,255,.06); display: grid; place-items: center; font: 900 19px/1 'Barlow Condensed'; }
  .g .d { background: rgba(0,0,0,.35); } .g .x { background: none; } .g .me { background: rgba(56,189,248,.75); } .g .hit { background: rgba(247,197,72,.2); box-shadow: inset 0 0 0 3px #f7c548; }
  .q { display: flex; justify-content: space-between; white-space: nowrap; gap: 12px; margin-top: 10px; padding: 11px 14px; border-radius: 13px; font-size: 17px; color: #cbd5e1; background: rgba(56,189,248,.07); border: 1px solid rgba(56,189,248,.22); }
  .q b { color: #eef2ff; }
  .b { display: grid; grid-template-columns: 54px 1fr auto; gap: 12px; align-items: center; padding: 11px 12px; margin-top: 8px; border-radius: 16px; background: rgba(255,255,255,.04); border: 1px solid rgba(255,255,255,.06); }
  .b .n { text-align: center; padding: 7px 0; border-radius: 11px; font: 900 22px/1 'Barlow Condensed'; background: rgba(0,0,0,.3); border: 1px solid rgba(255,255,255,.1); }
  .b .n small { display: block; font: 700 10px/1 'Barlow Condensed'; letter-spacing: .16em; color: #94a3b8; margin-bottom: 3px; }
  .b .p { font: 600 19px/1.2 Inter; } .b .p small { display: block; font-weight: 400; font-size: 14px; color: #94a3b8; margin-top: 3px; }
  .b .v { font: 900 34px/1 'Barlow Condensed'; color: #38bdf8; }
'''

def grid():
    top = [3, 7, 0, 4, 1, 8, 6, 9, 2, 5]; side = [0, 3, 7, 4, 1, 6]
    c = ['<span class="x"></span>'] + [f'<span class="d">{d}</span>' for d in top]
    for r, d in enumerate(side):
        c.append(f'<span class="d">{d}</span>')
        for k in range(10):
            cls = 'hit' if (top[k], d) == (7, 3) else 'me' if (r * 3 + k * 7) % 13 == 4 else ''
            c.append(f'<span class="{cls}"></span>')
    return ''.join(c)

CARDS = [
    dict(name='nfl-playoffs', eye='NFL playoffs · from 16 January', h1='The playoff pool <em>that scores itself.</em>',
         sub='The bracket, a pick on every game, prop sheets and Super Bowl squares. One link for the group chat.',
         panel='''<div class="ph">Your bracket <small>2nd of 11</small></div>
      <div class="r"><i><span>Wild card</span><span>1 pt</span></i><span class="t y">BUF</span><span class="t y">BAL</span><span class="t n">LAC</span><span class="t y">DET</span><span class="t y">PHI</span><span class="t n">GB</span></div>
      <div class="r"><i><span>Divisional</span><span>2 pts</span></i><span class="t y">KC</span><span class="t y">BUF</span><span class="t">DET</span><span class="t">PHI</span></div>
      <div class="r"><i><span>Conference</span><span>4 pts</span></i><span class="t">BUF</span><span class="t">DET</span></div>
      <div class="r fin"><i><span>Super Bowl</span><span>8 pts</span></i><span class="t">BUF</span></div>'''),
    dict(name='super-bowl-squares', eye='Super Bowl LXI · Sunday 14 February', h1='Super Bowl squares, <em>run&nbsp;for&nbsp;you.</em>',
         sub='The grid fills from one link, the digits are drawn fairly and every quarter scores itself.',
         panel=f'''<div class="ph">The grid <small>94 of 100 claimed</small></div>
      <div class="g">{grid()}</div>
      <div class="q"><span>At the half · 17-13</span><b>Raj's square</b></div>'''),
    dict(name='cup-playoffs', eye='Stanley Cup playoffs · April 2027', h1='The playoff pool, <em>counted live.</em>',
         sub='The playoff box pool, the bracket and pick the series, every goal counted as it goes in.',
         panel='''<div class="ph">Your entry <small>2nd of 31</small></div>
      <div class="b"><span class="n"><small>BOX</small>1</span><span class="p">MacKinnon<small>COL · leads 3-1 · 4G 5A</small></span><span class="v">9</span></div>
      <div class="b"><span class="n"><small>BOX</small>2</span><span class="p">Kaprizov<small>MIN · 2nd period · 2G 3A</small></span><span class="v">5</span></div>
      <div class="b"><span class="n"><small>BOX</small>4</span><span class="p">Makar<small>COL · leads 3-1 · 1G 4A</small></span><span class="v">5</span></div>
      <div class="b"><span class="n"><small>BOX</small>5</span><span class="p">Hellebuyck<small>WPG · tied 2-2 · 2 wins</small></span><span class="v">4</span></div>'''),
    dict(name='host', eye='For whoever runs the pool · free', h1='Run the pool. <em>Skip the spreadsheet.</em>',
         sub='One pool all winter: the NFL playoffs, the Super Bowl grid, March Madness and the Cup. It scores itself.',
         panel='''<div class="ph">The Office Pool <small>14 members</small></div>
      <div class="r"><i><span>NFL pick&rsquo;em</span><span>Done</span></i><span class="t y">Weeks 14 to 18</span></div>
      <div class="r"><i><span>Playoff bracket</span><span>Live</span></i><span class="t y">13 games</span></div>
      <div class="r"><i><span>Super Bowl squares</span><span>14 Feb</span></i><span class="t">10 by 10</span></div>
      <div class="r fin"><i><span>March Madness</span><span>From 14 Mar</span></i><span class="t">Next</span></div>'''),
    dict(name='march-madness', eye='March Madness · Selection Sunday 14 March', h1='The bracket pool <em>that scores itself.</em>',
         sub='The whole bracket, a pick on every game and the sweepstake, scored as each game ends.',
         panel='''<div class="ph">Your bracket <small>3rd of 24</small></div>
      <div class="r"><i><span>First Round</span><span>1 pt</span></i><span class="t y">29 of 32</span></div>
      <div class="r"><i><span>Second Round</span><span>2 pts</span></i><span class="t y">11 of 16</span></div>
      <div class="r"><i><span>Sweet 16</span><span>4 pts</span></i><span class="t y">East</span><span class="t n">West</span><span class="t">South</span><span class="t">Midwest</span></div>
      <div class="r fin"><i><span>Final Four to the title</span><span>8 to 32</span></i><span class="t">Champion alive</span></div>'''),
    dict(name='super-bowl-props', eye='Super Bowl LXI · Sunday 14 February', h1='The prop sheet <em>that marks itself.</em>',
         sub='Eight calls on the game, filled in on every phone from one link, marked quarter by quarter.',
         panel='''<div class="ph">Your sheet <small>3 of 4 right</small></div>
      <div class="q"><span>Who leads after the 1st?</span><b>NFC &#10003;</b></div>
      <div class="q"><span>1st-quarter points, over 9.5?</span><b>Over &#10003;</b></div>
      <div class="q"><span>Who leads at the half?</span><b>NFC &#10003;</b></div>
      <div class="q"><span>A side held to 10 or fewer?</span><b>Yes &#10007;</b></div>
      <div class="q"><span>Who wins?</span><b>NFC &middot; 17-13</b></div>
      <div class="q"><span>Total points, over 44.5?</span><b>Over &middot; 30 so far</b></div>'''),
]

for c in CARDS:
    (OUT / f"og-{c['name']}.html").write_text(f'''<!doctype html>
<!-- A share card, written by scripts/landing/gen_og.py. Render to og-{c['name']}.png with the headless Chromium (README.md); 1200 x 630. -->
<html lang="en"><head><meta charset="utf-8" />
<style>{CSS}</style></head>
<body>
  <div>
    <div class="brand">{MARK}<span><b>SUPER</b> POOLS</span></div>
    <div class="eye">{c['eye']}</div>
    <h1>{c['h1']}</h1>
    <div class="sub">{c['sub']}</div>
  </div>
  <div class="panel">
      {c['panel']}
  </div>
  <div class="foot">superpoolsai.com · free · Supercoins, never money · a sample pool</div>
</body></html>
''')
    print('wrote og-' + c['name'])
