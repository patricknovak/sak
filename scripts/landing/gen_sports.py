#!/usr/bin/env python3
"""Writes landing/{hockey,football,basketball,soccer}-pools.html, and the event pages (nfl-playoff-pools,
super-bowl-squares, march-madness-pools, stanley-cup-playoff-pools; events_content.py) and the hosts' page (host; hosts_content.py), from one template, so the head, header, footer and
the FAQPage JSON-LD (built from the visible FAQ) stay the same on all of them."""
import html, json, re, subprocess, sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[2] / 'landing'
APP = 'https://app.superpoolsai.com/#/new?'

def app(q):
    return html.escape(APP + q, quote=True)

def ico(name):
    return f'<svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-{name}"/></svg>'

def strip_tags(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s))).strip()

HEADER = '''  <header class="site-head">
    <a class="wordmark" href="./" aria-label="Super Pools home">
      <svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#111b30"/><circle cx="32" cy="32" r="21" fill="#1f6fd0" stroke="#f7c548" stroke-width="4.75"/><path fill="#fff" d="M39.75 35.5H45.75A1.5 1.5 0 0 1 45.75 38.5H41.85A0.6 0.6 0 0 0 41.25 39.1V41.75A1.5 1.5 0 0 1 38.25 41.75V37A1.5 1.5 0 0 1 39.75 35.5ZM24.25 35.5H18.25A1.5 1.5 0 0 0 18.25 38.5H22.15A0.6 0.6 0 0 1 22.75 39.1V41.75A1.5 1.5 0 0 0 25.75 41.75V37A1.5 1.5 0 0 0 24.25 35.5ZM39.75 28.5H45.75A1.5 1.5 0 0 0 45.75 25.5H41.85A0.6 0.6 0 0 1 41.25 24.9V22.25A1.5 1.5 0 0 0 38.25 22.25V27A1.5 1.5 0 0 0 39.75 28.5ZM24.25 28.5H18.25A1.5 1.5 0 0 1 18.25 25.5H22.15A0.6 0.6 0 0 0 22.75 24.9V22.25A1.5 1.5 0 0 1 25.75 22.25V27A1.5 1.5 0 0 1 24.25 28.5Z"/><circle cx="32" cy="32" r="4.75" fill="#f7c548"/></svg>
      <span><b>SUPER</b> POOLS</span>
    </a>
    <nav class="navlinks" aria-label="Doors"><a href="/fantasy-hockey">Fantasy league</a><a href="./#kinds">Sports pools</a><a href="/together">Show pools</a><a href="/fans">Fan zones</a><a href="/pricing">Pricing</a></nav>
    <div class="head-right">
      <a class="signin" href="https://app.superpoolsai.com/">Sign in</a>
      <button type="button" class="menu-btn" id="menu-btn" aria-expanded="false" aria-controls="menu" aria-label="Open the menu">
        <svg class="bars" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        <svg class="x" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
      </button>
    </div>
    <nav class="menu" id="menu" aria-label="Menu">
      <a href="/fantasy-hockey"><span class="mi"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-trophy"/></svg></span><span><b>Fantasy league</b><small>Keepers, the draft room, a league voice</small></span></a>
      <a href="./#kinds"><span class="mi"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-target"/></svg></span><span><b>Sports pools</b><small>The NFL, NHL, NBA and soccer</small></span></a>
      <a href="/together"><span class="mi r"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-tv"/></svg></span><span><b>Show pools</b><small>Call what happens next, with your group</small></span></a>
      <a href="/fans"><span class="mi"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-chart"/></svg></span><span><b>Fan zones</b><small>Every club, read like a front office</small></span></a>
      <a href="/pricing"><span class="mi n"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-coin"/></svg></span><span><b>Pricing</b><small>Per pool, never per person</small></span></a>
      <a href="https://app.superpoolsai.com/"><span class="mi n"><svg class="ico" aria-hidden="true" focusable="false"><use href="./icons.svg#i-users"/></svg></span><span><b>Sign in</b><small>Back to your pools</small></span></a>
    </nav>
  </header>
'''

def footer(league_note):
    return f'''  <footer class="site-foot">
    <div class="cols">
      <div><h2>Play</h2><ul><li><a href="/fantasy-hockey">Fantasy league</a></li><li><a href="/hockey-pools">Hockey pools</a></li><li><a href="/football-pools">NFL pools</a></li><li><a href="/basketball-pools">NBA pools</a></li><li><a href="/soccer-pools">Soccer pools</a></li><li><a href="/together">Show pools</a></li></ul></div>
      <div><h2>Coming up</h2><ul><li><a href="/nfl-playoff-bracket">NFL playoff picture</a></li><li><a href="/nfl-playoff-pools">NFL playoff pools</a></li><li><a href="/super-bowl-squares">Super Bowl squares</a></li><li><a href="/super-bowl-prop-sheet">Super Bowl prop sheet</a></li><li><a href="/march-madness-pools">March Madness pools</a></li><li><a href="/stanley-cup-playoff-pools">Stanley Cup playoff pools</a></li></ul></div>
      <div><h2>Look around</h2><ul><li><a href="/fans">Fan zones</a></li><li><a href="/example-pool">An example pool</a></li><li><a href="/host">Run your group's pool</a></li><li><a href="/guides">Pool guides and free tools</a></li><li><a href="/pricing">Pricing</a></li><li><a href="/changelog">Changelog</a></li></ul></div>
      <div><h2>Your pools</h2><ul><li><a href="https://app.superpoolsai.com/">Sign in</a></li><li><a href="mailto:hello@superpoolsai.com">hello@superpoolsai.com</a></li></ul></div>
      <div><h2>The fine print</h2><ul><li><a href="https://app.superpoolsai.com/#/privacy">Privacy</a></li><li><a href="https://app.superpoolsai.com/#/terms">Terms</a></li><li><button type="button" class="linkbtn" data-cookie-settings>Cookie settings</button></li></ul></div>
    </div>
    <div class="base"><span>© 2026 Super Pools · superpoolsai.com · Supercoins, never money</span><span>Planetterrian Ventures · 963 8th Ave W, Vancouver, BC V5Z 1E4, Canada</span><span>Scores from public score feeds. {league_note}</span></div>
  </footer>
'''

# each generated page's place in the site, for its BreadcrumbList: its own name, and the sport page above it (or None)
NFL, NHL, NBA = ('NFL pools', 'football-pools'), ('Hockey pools', 'hockey-pools'), ('NBA pools', 'basketball-pools')
CRUMBS = {
    'hockey-pools': ('Hockey pools', None), 'football-pools': ('NFL pools', None),
    'basketball-pools': ('NBA pools', None), 'soccer-pools': ('Soccer pools', None),
    'host': ("Run your group's pool", None),
    'nfl-playoff-pools': ('NFL playoff pools', NFL), 'nfl-playoff-bracket': ('NFL playoff picture and bracket', NFL), 'super-bowl-squares': ('Super Bowl squares', NFL),
    'super-bowl-prop-sheet': ('Super Bowl prop sheet', NFL),
    'march-madness-pools': ('March Madness pools', NBA), 'stanley-cup-playoff-pools': ('Stanley Cup playoff pools', NHL),
}

# the guides and free tools each page points to (guides_content.py, 15 December 2026)
GUIDE_LINKS = {
    'football-pools': ('New to one of these?', [('How survivor pools work', '/survivor-pool'), ("Pick'em rules", '/nfl-pickem-pool'), ('Confidence pools', '/confidence-pool')]),
    'soccer-pools': ('New to one of these?', [('Last man standing rules', '/last-man-standing'), ('Score predictor leagues', '/score-predictor')]),
    'hockey-pools': ('Running your first?', [('How to run a hockey pool', '/hockey-pool-guide'), ('Pool names', '/pool-names')]),
    'host': ('For the one who runs it.', [('How to run an NFL playoff pool', '/how-to-run-an-nfl-playoff-pool'), ('How to run an office pool', '/office-pool'), ('Pool names', '/pool-names'), ('Every guide', '/guides')]),
    'nfl-playoff-pools': ('Running one?', [('How to run a playoff pool', '/how-to-run-an-nfl-playoff-pool'), ('The Eliminator, round by round', '/nfl-playoff-survivor-pool')] + [('Printable bracket', '/printable-nfl-playoff-bracket'), ('Super Bowl pool ideas', '/super-bowl-pool-ideas')]),
    'nfl-playoff-bracket': ('For the one who runs it.', [('How to run a playoff pool', '/how-to-run-an-nfl-playoff-pool'), ('Printable NFL playoff bracket', '/printable-nfl-playoff-bracket')]),
    'super-bowl-squares': ('A grid for the fridge?', [('Free squares generator, printable', '/football-squares-generator'), ('Seven Super Bowl pool ideas', '/super-bowl-pool-ideas')]),
    'super-bowl-prop-sheet': ('For the party.', [('Super Bowl pool ideas', '/super-bowl-pool-ideas'), ('Free squares generator', '/football-squares-generator'), ('Pool names', '/pool-names')]),
    'march-madness-pools': ('Before Selection Sunday.', [('Printable bracket, blank', '/printable-march-madness-bracket'), ('Bracket pool names', '/pool-names'), ('How to run an office pool', '/office-pool')]),
    'stanley-cup-playoff-pools': ('Running your first?', [('How to run a hockey pool', '/hockey-pool-guide')]),
    'basketball-pools': ('New to one of these?', [('Printable March Madness bracket', '/printable-march-madness-bracket'), ('Confidence pools', '/confidence-pool'), ('How survivor pools work', '/survivor-pool')]),
}

def head(p):
    faq = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": strip_tags(q), "acceptedAnswer": {"@type": "Answer", "text": strip_tags(a)}} for q, a in p['faq']]}
    faq_json = json.dumps(faq, ensure_ascii=False, separators=(',', ':'))
    url = f"https://superpoolsai.com/{p['slug']}"
    # the trail search shows under the title: home, the sport page an event belongs to, the page (CRUMBS below)
    name, parent = p['crumb'] if p.get('crumb') else CRUMBS[p['slug']]
    trail = [('Super Pools', 'https://superpoolsai.com/')]
    if parent:
        trail.append((parent[0], f'https://superpoolsai.com/{parent[1]}'))
    trail.append((name, url))
    crumbs = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": u} for i, (n, u) in enumerate(trail)]}
    crumbs_json = json.dumps(crumbs, ensure_ascii=False, separators=(',', ':'))
    e = lambda s: html.escape(s, quote=True)
    # an event page has a share card of its own (gen_og.py); the sport pages share the home's
    og = f"https://superpoolsai.com/{p.get('og_image', 'og.png')}"
    og_alt = p.get('og_alt', 'Super Pools: Fantasy Pools from the Future. Fun fantasy pools with friends, for all. AI-enhanced. Fun for all.')
    extra_css = ''.join(f'\n  <link rel="stylesheet" href="./{c}" />' for c in p.get('css', []))
    extra_ld = ''.join('\n  <script type="application/ld+json">%s</script>' % json.dumps(d, ensure_ascii=False, separators=(',', ':')) for d in p.get('ld', []))
    return f'''<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>{e(p['title'])}</title>
  <meta name="description" content="{e(p['desc'])}" />
  <link rel="canonical" href="{url}" />
  <link rel="icon" href="./icon.svg" type="image/svg+xml" />
  <meta name="theme-color" content="#0b1220" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="Super Pools" />
  <meta property="og:url" content="{url}" />
  <meta property="og:title" content="{e(p['og_title'])}" />
  <meta property="og:description" content="{e(p['og_desc'])}" />
  <meta property="og:image" content="{og}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="{e(og_alt)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{e(p['og_title'])}" />
  <meta name="twitter:description" content="{e(p['og_desc'])}" />
  <meta name="twitter:image" content="{og}" />
  <script>/Apple/.test(navigator.vendor) || ['barlow-condensed-900', 'barlow-condensed-900-italic', 'inter'].forEach((n) => document.head.append(Object.assign(document.createElement('link'), {{ rel: 'preload', as: 'font', type: 'font/woff2', crossOrigin: '', href: `./fonts/${{n}}.woff2` }})))</script>
  <link rel="stylesheet" href="./site.css" />
  <link rel="stylesheet" href="./site-sports.css" />{extra_css}
  <!-- the questions people ask, for search: the same words as the FAQ on the page (written from it) -->
  <script type="application/ld+json">{faq_json}</script>
  <script type="application/ld+json">{crumbs_json}</script>{extra_ld}
</head>
'''

def buttons(p, cls, gold=True):
    """The page's start button: one, or one per stretch of the calendar (an event page's: before the field is set,
    while the event is on, after its final), each kept on or off the page by data-from / data-until."""
    cs = p.get('ctas') or [dict(q=p['cta'], label=p['cta_label'])]
    g = ' data-gold' if gold else ''
    return ''.join(f'<a class="{cls}"{g}{attrs_of(c.get("attrs", {}))} href="{app(c["q"])}">{c["label"]}</a>' for c in cs)

def attrs_of(d):
    return ''.join(' %s="%s"' % (a, v) for a, v in d.items())

def kind_row(k):
    if k.get('href'):
        attrs = attrs_of(k.get('attrs', {}))
        return f'''        <li{attrs}><a class="kl" href="{k['href']}"><span class="ki">{ico(k['icon'])}</span><b>{k['name']}</b><span class="ln">{k['line']}</span><span class="go"><small>{k['tag']}</small>{k.get('go', 'Start')}</span></a></li>'''
    attrs = attrs_of(k.get('attrs', {}))
    whens = ''.join('<span class="when2"%s>%s</span>' % (attrs_of(w[1]), w[0]) for w in k['when'])
    return f'''        <li{attrs}><div class="kl"><span class="ki">{ico(k['icon'])}</span><b>{k['name']}</b><span class="ln">{k['line']}</span>{whens}</div></li>'''

def page(p):
    s = []
    s.append(head(p))
    # the header and the footer sit outside <main>, so the page has its banner and contentinfo landmarks
    s.append('<body>\n  <a class="skip" href="#main">Skip to content</a>\n')
    s.append(HEADER)
    s.append('  <main id="main">\n')
    ghosts = '<div class="ev ghost"></div>' * p['ghosts']
    one = ' one' if p['ghosts'] == 1 else ''
    eyebrow = f'<div class="eyebrow">{p["eyebrow"]}</div>\n        ' if p.get('eyebrow') else ''
    deadline = f'\n        <p class="deadline">{ico("clock")}{p["deadline"]}</p>' if p.get('deadline') else ''
    swipe = '\n        <p class="swipe">Swipe for every event</p>' if p['ghosts'] > 1 else ''
    s.append(f'''
    <!-- 1. Hero: the claim, the one gold button, and this sport's events open right now (real, from the app) -->
    <section class="hero2 hero2-split" id="top">
      <div class="hero2-copy">
        {eyebrow}<h1 class="display">{p['h1']}</h1>
        <p class="sub">{p['sub']} <b>Never money.</b></p>
        <div class="cta2">
          {buttons(p, 'btn btn-gold btn-lg')}
          <a class="textlink" href="#demo">{p['demo_link']}</a>
        </div>{deadline}
        <p class="proofline" id="proof"><span class="pi" aria-hidden="true">{ico(p['proof_icon'])}</span>{p['proofline']}</p>
      </div>
      <div class="nowpanel" id="open">
        <div class="nowhead">
          <h2 class="display">The next deadline</h2>
          <span class="livetag" id="now-tag" aria-live="polite">{p['now_tag']}</span>
          <p>{p['now_p']}</p>
        </div>
        <div class="rail{one}" id="now" data-src="{p['src']}" data-sport="{p['sport']}">
          {ghosts}
        </div>{swipe}
      </div>
    </section>
''')
    # 1b. the live picture (the bracket page): the landing Worker draws it into #nfl-picture (worker/picture.ts)
    if p.get('picture'):
        pc = p['picture_cta']
        s.append(f'''
    <!-- 1b. The picture as it stands, drawn at the edge from the live standings, then the real bracket -->
    <section id="picture">
      <div class="shead rv">
        <div class="eyebrow">The picture</div>
        <h2 class="display">{p['picture_h2']}</h2>
        <p class="lead">{p['picture_lead']}</p>
      </div>
      <div class="pc" id="nfl-picture" aria-live="off">
        {p['picture']}
      </div>
      <div class="cta2 pc-cta"><a class="btn btn-gold" href="{app(pc['q'])}">{pc['label']}</a>{pc.get('more', '')}</div>
    </section>
''')
    # 2. kinds
    rows = '\n'.join(kind_row(k) for k in p['kinds'])
    cal = ''
    if p.get('cal'):
        cal = f'''
      <div class="label klabel">{p['cal_label']}</div>
      <ul class="kindlist">
{chr(10).join(kind_row(k) for k in p['cal'])}
      </ul>'''
    more = p.get('more', '')
    # the guides that go with this page (guides_content.py): how it works, a printable, a free tool
    if p['slug'] in GUIDE_LINKS:
        links = ''.join(f'<a class="textlink" href="{h}">{n}</a>' for n, h in GUIDE_LINKS[p['slug']][1])
        more += f'''
      <p class="kl-more kl-guides"><span>{GUIDE_LINKS[p['slug']][0]}</span>{links}</p>'''
    s.append(f'''
    <!-- 2. The pools open on this sport today, each link keeping its kind; the ones still to come say when -->
    <section id="kinds">
      <div class="shead rv">
        <div class="eyebrow">The pools</div>
        <h2 class="display">{p['kinds_h2']}</h2>
        <p class="lead">{p['kinds_lead']}</p>
      </div>
      <ul class="kindlist">
{rows}
      </ul>{cal}{more}
    </section>
''')
    # 3. steps
    steps = '\n'.join(f'        <div class="card rv"><div class="num">0{i+1}</div><h3>{t}</h3><p>{b}</p></div>' for i, (t, b) in enumerate(p['steps']))
    s.append(f'''
    <!-- 3. Three steps from the group chat to a table -->
    <section id="how">
      <div class="shead rv">
        <div class="eyebrow">How it works</div>
        <h2 class="display">{p['steps_h2']}</h2>
      </div>
      <div class="steps">
{steps}
      </div>
    </section>
''')
    # 4. demo
    s.append(f'''
    <!-- 4. One sample pool, drawn in HTML (fictional, captioned so) -->
    <section id="demo">
      <div class="pillar3">
        <div class="rv">
          <div class="eyebrow">Sample pool</div>
          <h2 class="display">{p['demo_h2']}</h2>
          <p class="lead">{p['demo_lead']}</p>{p.get('demo_fine', '')}
        </div>
{p['demo']}
      </div>
    </section>
''')
    # 5. proof
    plist = '\n'.join(f'          <li><span class="pi" aria-hidden="true">{ico(i)}</span><span>{t}</span></li>' for i, t in p['proof'])
    s.append(f'''
    <!-- 5. Proof: the founding league, and what these pools do every game (docs/BRAND.md section 3; research gap-3 section 5) -->
    <section id="league">
      <div class="shead rv">
        <div class="eyebrow">Why it holds up</div>
        <h2 class="display">{p['proof_h2']}</h2>
      </div>
      <div class="proof2 rv">
        <div>
          <div class="crest-head"><img src="./img/sak-icon.svg" alt="The SaK Superleague crest" width="64" height="64" loading="lazy" data-gold /><div><b>SaK Superleague</b><small>Keeper league · est. 2013 · eight teams</small></div></div>
          <p class="founded">The founding league has run on Super Pools every night of the 2026-27 season, from the keeper deadline on.</p>
        </div>
        <ul class="prooflist">
{plist}
        </ul>
      </div>
    </section>
''')
    # 6. faq
    faq = '\n'.join(f'      <details><summary>{q}</summary><p>{a}</p></details>' for q, a in p['faq'])
    s.append(f'''
    <!-- 6. Before you ask (the FAQPage JSON-LD above is written from these words) -->
    <section class="faq" id="faq">
      <div class="shead">
        <div class="eyebrow">Questions</div>
        <h2 class="display">Before you ask.</h2>
      </div>
{faq}
    </section>
''')
    # 7. closer
    s.append(f'''
    <!-- 7. The gold button once more, and one quiet way in for the other reader -->
    <section id="start">
      <div class="closer rv">
        <h2 class="display">{p['close_h2']}</h2>
        <p>{p['close_p']}</p>
        <div class="cta2">
          {buttons(p, 'btn btn-gold btn-lg')}
          <a class="textlink" href="{p['close_link'][1]}">{p['close_link'][0]}</a>
        </div>
      </div>
    </section>

''')
    s.append('  </main>\n\n')
    s.append(footer(p['league_note']))
    s.append(f'''
  <div class="stickybar" id="sticky">{buttons(p, 'btn btn-gold', gold=False)}</div>
  <script src="./site.js"></script>
</body>
</html>
''')
    return ''.join(s)


def guide_page(p):
    """A guide or a free tool (guides_content.py, 15 December 2026): the same head, header, footer, FAQ and closer as the
    sport pages, around plain reading sections instead of the open-now board and the drawn sample. Each page answers one
    thing people search for (how a survivor pool works, a printable bracket, a squares grid to print) and ends on the
    pool that does it for them."""
    g = dict(p)
    g['crumb'] = (p['name'], ('Pool guides', 'guides') if p['slug'] != 'guides' else None)
    g['css'] = ['site-guides.css']
    url = f"https://superpoolsai.com/{p['slug']}"
    g['ld'] = [{"@context": "https://schema.org", "@type": p.get('ld_type', 'Article'), "headline": strip_tags(p['h1']),
                "description": p['desc'], "url": url, "datePublished": p['published'], "dateModified": p.get('modified', p['published']),
                "author": {"@type": "Organization", "name": "Super Pools", "url": "https://superpoolsai.com/"},
                "publisher": {"@type": "Organization", "name": "Super Pools", "url": "https://superpoolsai.com/"}}] + p.get('ld_more', [])
    s = [head(g), '<body class="gpage">\n  <a class="skip" href="#main">Skip to content</a>\n', HEADER, '  <main id="main">\n']
    crumb = '<a href="/guides">Pool guides</a>' if p['slug'] != 'guides' else 'Super Pools'
    cta = buttons(p, 'btn btn-gold btn-lg') if p.get('cta') or p.get('ctas') else ''
    jump = f'<a class="textlink" href="{p["jump"][1]}">{p["jump"][0]}</a>' if p.get('jump') else ''
    s.append(f'''
    <section class="hero2 ghero" id="top">
      <div class="hero2-copy">
        <div class="eyebrow">{crumb} · {p['eyebrow']}</div>
        <h1 class="display">{p['h1']}</h1>
        <p class="sub">{p['sub']}</p>
        <div class="cta2 noprint">
          {cta}
          {jump}
        </div>
      </div>
    </section>
''')
    for sec in p['sections']:
        cls = ' ' + sec['cls'] if sec.get('cls') else ''
        eyebrow = f'<div class="eyebrow">{sec["eyebrow"]}</div>\n        ' if sec.get('eyebrow') else ''
        s.append(f'''
    <section id="{sec['id']}" class="gsec{cls}">
      <div class="shead">
        {eyebrow}<h2 class="display">{sec['h2']}</h2>
      </div>
      <div class="guide">
{sec['html']}
      </div>
    </section>
''')
    if p.get('related'):
        rel = '\n'.join(f'        <li><a class="kl" href="{h}"><span class="ki">{ico(i)}</span><b>{n}</b><span class="ln">{l}</span><span class="go">{go}</span></a></li>' for i, n, l, h, go in p['related'])
        s.append(f'''
    <section id="next" class="noprint">
      <div class="shead">
        <div class="eyebrow">Keep going</div>
        <h2 class="display">{p.get('related_h2', 'Next to this.')}</h2>
      </div>
      <ul class="kindlist">
{rel}
      </ul>
    </section>
''')
    if p['faq']:
        faq = '\n'.join(f'      <details><summary>{q}</summary><p>{a}</p></details>' for q, a in p['faq'])
        s.append(f'''
    <section class="faq noprint" id="faq">
      <div class="shead">
        <div class="eyebrow">Questions</div>
        <h2 class="display">Before you ask.</h2>
      </div>
{faq}
    </section>
''')
    if cta:
        s.append(f'''
    <section id="start" class="noprint">
      <div class="closer">
        <h2 class="display">{p['close_h2']}</h2>
        <p>{p['close_p']}</p>
        <div class="cta2">
          {cta}
          <a class="textlink" href="{p['close_link'][1]}">{p['close_link'][0]}</a>
        </div>
      </div>
    </section>

''')
    s.append('  </main>\n\n')
    s.append(footer(p.get('league_note', 'Not affiliated with any league or team.')))
    scripts = ''.join(f'\n  <script src="./{j}" defer></script>' for j in p.get('js', []))
    sticky = f'\n  <div class="stickybar" id="sticky">{buttons(p, "btn btn-gold", gold=False)}</div>' if cta and not p.get('no_sticky') else ''
    s.append(f'''{sticky}
  <script src="./site.js"></script>{scripts}
</body>
</html>
''')
    return ''.join(s)


sys.path.insert(0, str(Path(__file__).parent))
from sports_content import PAGES  # noqa: E402
from guides_content import GUIDE_PAGES  # noqa: E402
from events_content import EVENT_PAGES  # noqa: E402
from hosts_content import HOST_PAGES  # noqa: E402
from bracket_content import BRACKET_PAGES  # noqa: E402

for p in PAGES + EVENT_PAGES + HOST_PAGES + BRACKET_PAGES:
    (OUT / f"{p['slug']}.html").write_text(page(p))
    print('wrote', p['slug'])
for p in GUIDE_PAGES:
    (OUT / f"{p['slug']}.html").write_text(guide_page(p))
    print('wrote', p['slug'])

# these pages are written whole, so they are given the App Store offer the rest of the site has, from the one switch
# (scripts/landing-app.mjs; nothing while the switch is empty)
subprocess.run(['node', str(OUT.parent / 'scripts' / 'landing-app.mjs')], check=True)
