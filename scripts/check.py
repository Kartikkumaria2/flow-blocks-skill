"""Full check of a lesson page: every step, every control, word counts, movement (3 frames per state)."""
import sys, json, pathlib, io, os
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageStat, ImageDraw
here = pathlib.Path(__file__).resolve().parent.parent
args = sys.argv[1:]
lesson = args.pop(0) if args and not args[0].isdigit() else None
if not lesson: sys.exit('usage: python3 test/check.py <lesson> [width] [light|dark]   e.g. python3 test/check.py my-diagram 1280 dark')
W = int(args[0]) if args else 1280
scheme = args[1] if len(args) > 1 else 'light'
out = here / 'test' / 'out' / f'{lesson}-{W}-{scheme}'
import shutil; shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
url = (here / 'dist' / f'{lesson}.html').as_uri()
problems = []
report, sheets = [], []

def words(pg):
    return pg.evaluate("""() => { const c = document.querySelector('.sd-card').cloneNode(true);
      c.querySelectorAll('.sd-count,.sd-nav').forEach(e => e.remove()); return c.innerText.trim().split(/\\s+/).filter(Boolean).length; }""")

trav_seen, trav_in = {}, {}
def watch_traveller(pg, step):
    if not pg.evaluate("SD.compact()"): return
    if pg.evaluate(f"(() => {{ const c = SD_LESSON.steps[{step}].cam; return c !== undefined && c !== 'traveller'; }})()"): return
    for _ in range(8):
        pg.wait_for_timeout(350)
        r = pg.evaluate("(() => { const t = SD.trav(), v = SD.view(); return t ? [t[0] >= v[0] + 4 && t[0] <= v[0] + v[2] - 4 && t[1] >= v[1] + 4 && t[1] <= v[1] + v[3] - 4] : null; })()")
        if r is not None:
            trav_seen[step] = trav_seen.get(step, 0) + 1; trav_in[step] = trav_in.get(step, 0) + (1 if r[0] else 0)

def frames(pg, label, late=False):
    """Three pictures of one state. Movement = pixels that change inside the stage between them."""
    phone = pg.evaluate("SD.compact()")
    if phone:   # the stage is sticky on a phone: picture the screen as the learner sees it, stage on top
        pg.evaluate("(() => { const m = document.querySelector('.sd-main'); window.scrollTo(0, Math.round(m.getBoundingClientRect().top + window.scrollY)); })()")
    el = pg.query_selector('.sd-main')
    grab = (lambda: Image.open(io.BytesIO(pg.screenshot())).convert('RGB')) if phone else (lambda: Image.open(io.BytesIO(el.screenshot())).convert('RGB'))
    shots = []
    for wait in (500, 1300, 1300):
        pg.wait_for_timeout(wait)
        shots.append(grab())
    st = pg.query_selector('.sd-stage').bounding_box(); mb = el.bounding_box()
    if phone:
        k = shots[0].width / pg.viewport_size['width']
        box = (int(st['x'] * k), int(st['y'] * k), int((st['x'] + st['width']) * k), int((st['y'] + st['height']) * k))
    else:
        box = (int(st['x'] - mb['x']), int(st['y'] - mb['y']), int(st['x'] - mb['x'] + st['width']), int(st['y'] - mb['y'] + st['height']))
    diffs = []
    for a, b in ((0, 1), (1, 2)):
        d = ImageChops.difference(shots[a].crop(box), shots[b].crop(box)).convert('L').point(lambda v: 255 if v > 24 else 0)
        diffs.append(ImageStat.Stat(d).sum[0] / 255)
    sheets.append((label, shots))
    shots[1].save(out / ('full-' + label.replace(' ', '-') + '.png'))
    if late:   # long trips: one more full-size frame about 8 seconds in
        pg.wait_for_timeout(4800)
        grab().save(out / ('full-' + label.replace(' ', '-') + '-8s.png'))
    return diffs

with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ.get('CHROME', '/usr/bin/google-chrome')} if os.path.exists(os.environ.get('CHROME', '/usr/bin/google-chrome')) else {}), args=['--no-sandbox'])
    PHONE = W <= 700
    if PHONE:   # iPhone 17: 402 x 874 CSS pixels, touch, Safari
        ctx = b.new_context(viewport={'width': W, 'height': 874}, color_scheme=scheme, device_scale_factor=2, is_mobile=True, has_touch=True,
                            user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1')
    else:
        ctx = b.new_context(viewport={'width': W, 'height': 800}, color_scheme=scheme)   # 800: a laptop window
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'ERR_' not in m.text and 'Failed to load resource' not in m.text else None)
    pg.goto(url); pg.wait_for_timeout(600)
    n = pg.evaluate("SD_LESSON.steps.length")
    for i in range(n):
        pg.evaluate(f"SD.go({i}, true)")
        st = pg.evaluate(f"(() => {{ const s = SD_LESSON.steps[{i}]; return {{hold: s.holdTag || '', late: s.lateMs || 0, title: s.title, predict: s.predict ? s.predict.ok : null, nopts: s.predict ? s.predict.opts.length : 0, controls: (s.controls || (s.control ? [s.control] : [])).map(c => c.opts.length), lab: !!s.lab, say: !!s.sayback}}; }})()")
        row = {'step': i + 1, 'title': st['title'], 'words': [words(pg)], 'moved': []}
        if st['predict'] is not None:
            row['moved_before'] = frames(pg, f"{i+1} before answer")
            if st['hold']:   # the stage must still be right if the learner reads for a long time before answering
                pg.wait_for_timeout(27000)
                vis = pg.evaluate("(tag) => [...document.querySelectorAll('.g-pk .pk')].some(p => p.style.opacity !== '0' && p.textContent.trim() === tag)", st['hold'])
                if not vis: problems.append(f"step {i+1}: after 30 seconds without an answer, the packet '{st['hold']}' is no longer on the stage")
                pg.click('#sd-replay'); pg.wait_for_timeout(600)
                vis = pg.evaluate("(tag) => [...document.querySelectorAll('.g-pk .pk')].some(p => p.textContent.trim() === tag)", st['hold'])
                if not vis: problems.append(f"step {i+1}: the packet '{st['hold']}' is gone after Replay")
                if pg.evaluate('SD.compact()'): pg.evaluate("(() => { const m = document.querySelector('.sd-main'); window.scrollTo(0, Math.round(m.getBoundingClientRect().top + window.scrollY)); })()"); pg.wait_for_timeout(200)
                Image.open(io.BytesIO(pg.screenshot() if pg.evaluate('SD.compact()') else pg.query_selector('.sd-main').screenshot())).convert('RGB').save(out / f'full-{i+1}-before-answer-30s.png')
            # wrong answer path first, on a fresh visit
            wrong = (st['predict'] + 1) % st['nopts']
            pg.click(f'#opt-{wrong}'); pg.wait_for_timeout(200); row['words'].append(words(pg))
            pg.evaluate(f"SD.go({i}, true)")
            pg.evaluate("window.__minPk = 99; window.__pkT = setInterval(() => { window.__minPk = Math.min(window.__minPk, SD.packets()); }, 100)")
            pg.click(f"#opt-{st['predict']}"); pg.wait_for_timeout(150); row['words'].append(words(pg))
            row['moved'] = frames(pg, f"{i+1} after answer", late=True)
            if st['late']:   # during a timed change the traffic must not vanish from the stage
                pg.wait_for_timeout(st['late'])
                if pg.evaluate("window.__minPk") == 0: problems.append(f'step {i+1}: every moving shape disappeared during the timed change')
            pg.evaluate("clearInterval(window.__pkT)")
            if pg.query_selector('#sd-again'):
                pg.click('#sd-again'); pg.wait_for_timeout(300)
                if not pg.query_selector('#sd-again'): problems.append(f'step {i+1}: the replay button disappeared after use')
            if st['late']:
                pg.wait_for_timeout(st['late'])
                row['moved_late'] = frames(pg, f"{i+1} after promotion")
        elif st['controls']:
            row['moved'] = frames(pg, f"{i+1} start", late=True)
            for ci, cnt in enumerate(st['controls']):
                for oi in range(cnt):
                    pg.click(f'#ctl-{ci}-{oi}'); pg.wait_for_timeout(120); row['words'].append(words(pg))
                    if not st['lab'] and oi != 0 or (not st['lab'] and cnt == 1):
                        pass
                # leave the last option of the first control on for frames
            if not st['lab']:
                last = st['controls'][0] - 1
                for oi in range(st['controls'][0]):
                    pg.click(f'#ctl-0-{oi}')
                    row.setdefault('opt_moved', []).append(frames(pg, f"{i+1} option {oi+1}"))
        else:
            row['moved'] = frames(pg, f"{i+1}")
            if st['say']:
                pg.click('#sd-show'); pg.wait_for_timeout(100); row['words'].append(words(pg)); pg.click('#mark-0')
        watch_traveller(pg, i)
        row['packets'] = pg.evaluate("SD.packets()")
        row['lab'] = st['lab']
        fill = pg.evaluate("(() => { const h = document.querySelector('.sd-stage .hot'); return h ? getComputedStyle(h).fill : 'none'; })()")
        if fill != 'none': problems.append(f"step {i+1}: the highlight line is filled ({fill})")
        report.append(row)
    # navigation: next/back buttons, keys, map dots
    pg.evaluate("SD.go(0, true)"); pg.click('#sd-next'); pg.keyboard.press('ArrowRight'); pg.evaluate(f"document.getElementById('dot-{n - 1}').click()"); pg.click('#sd-back')
    nav_ok = pg.evaluate("SD.step()") == n - 2
    pg.click('#sd-pause'); pg.wait_for_timeout(200); pg.click('#sd-replay'); pg.wait_for_timeout(300)
    pg.click('details.ref > summary'); pg.wait_for_timeout(200)
    scroll = pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1")
    pg.evaluate(f"SD.go({max(0, n - 2)}, true)"); pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(300)
    fold = pg.evaluate("(() => { const b = e => { const el = document.querySelector(e); return el ? Math.round(el.getBoundingClientRect().bottom) : 0; }; return {h: window.innerHeight, stage: b('.sd-stagebox'), strip: b('.sd-strip'), tiles: b('.sd-tiles')}; })()")
    if W >= 1000 and fold['stage'] > fold['h']: problems.append(f"laptop window ({fold['h']} px high): the stage ends at {fold['stage']} px, below the fold")
    phone = {}
    if PHONE:
        # a step's new part must be inside the zoomed window when it arrives
        ids = pg.evaluate("""(() => SD_LESSON.steps.map(st => { if (SD_LESSON.reset) SD_LESSON.reset(); const S = SD_LESSON.initial(); if (st.preset) st.preset(S); return SD_LESSON.scene(S, SD_LESSON.sim(S)).nodes.map(n => n.id); }))()""")
        for i in range(1, n):
            new = [x for x in ids[i] if x not in ids[i - 1]]
            if not new: continue
            pg.evaluate(f"SD.go({i - 1}, true)"); pg.wait_for_timeout(700)
            pg.evaluate(f"SD.go({i}, false)"); pg.wait_for_timeout(1000)
            ok = pg.evaluate("(id) => { const p = SD.nodePos(id), v = SD.view(); return !!p && p[0] > v[0] + 20 && p[0] < v[0] + v[2] - 20 && p[1] > v[1] + 20 && p[1] < v[1] + v[3] - 10; }", new[0])
            if not ok: problems.append(f"phone: step {i + 1}: the new part '{new[0]}' is not inside the zoomed view one second after the step opens")
        tiny = pg.evaluate("""(() => { const svg = document.querySelector('.sd-stage'), k = svg.getBoundingClientRect().width / SD.view()[2]; let m = 99, w = '';
          svg.querySelectorAll('text').forEach(t => { const f = parseFloat(getComputedStyle(t).fontSize) * k; if (t.textContent.trim() && f < m) { m = f; w = t.textContent.trim().slice(0, 16); } }); return [m, w]; })()""")
        if tiny[0] < 8.9: problems.append(f"phone: stage text '{tiny[1]}' is {tiny[0]:.1f} px, under 9 px")
        lowmap = pg.evaluate("[...document.querySelectorAll('.sd-map .nm')].filter(b => b.getBoundingClientRect().height < 43.5).length")
        if lowmap: problems.append(f"phone: {lowmap} chapter buttons are under 44 px high")
        lastq = pg.evaluate("(() => { let r = null; SD_LESSON.steps.forEach((s, i) => { if (s.predict) r = [i, s.predict.ok]; }); return r; })()")
        if lastq:   # usually the longest card: the last question after its answer
            pg.evaluate(f"SD.go({lastq[0]}, true)"); pg.wait_for_timeout(400)
            pg.click(f'#opt-{lastq[1]}'); pg.wait_for_timeout(300)
        phone = pg.evaluate("""(() => {
          const q = s => document.querySelector(s), R = e => e.getBoundingClientRect();
          const svg = q('.sd-stage'), v = SD.view();
          const small = [...document.querySelectorAll('.sd-card button')].filter(b => R(b).height < 43.5).map(b => b.textContent.trim().slice(0, 20));
          const bar = [...document.querySelectorAll('.sd-motion button')].filter(b => R(b).height < 43.5).map(b => b.textContent.trim().slice(0, 20));
          const next = q('#sd-next'); next.scrollIntoView({block: 'end'});
          const st = R(q('.sd-stagebox')), nx = R(next);
          return {scale: R(svg).width / v[2], small, bar, stageTop: Math.round(st.top), stageBottom: Math.round(st.bottom), nextBottom: Math.round(nx.bottom), h: window.innerHeight,
                  sticky: Math.round(R(q('.sd-stagecol')).height)};
        })()""")
        pg.evaluate('window.scrollTo(0, 0)')
        if phone['scale'] < 0.8: problems.append(f"phone: the stage is drawn at {phone['scale']:.2f} of full size, too small to read")
        if phone['small']: problems.append(f"phone: card buttons under 44 px high: {phone['small']}")
        if phone['bar']: problems.append(f"phone: stage buttons under 44 px high: {phone['bar']}")
        if phone['stageTop'] < -1 or phone['stageBottom'] > phone['h']: problems.append(f"phone: the stage does not stay on screen when the learner scrolls to Next (top {phone['stageTop']}, bottom {phone['stageBottom']})")
        if phone['sticky'] > phone['h'] * 0.55: problems.append(f"phone: the stage block is {phone['sticky']} px high, more than 55% of the screen")
        for st_ix, seen in trav_seen.items():
            if seen >= 3 and trav_in.get(st_ix, 0) / seen < 0.7: problems.append(f"phone: step {st_ix + 1}: the traveller is outside the zoomed view in {seen - trav_in.get(st_ix, 0)} of {seen} samples")
    stage_cut = pg.evaluate("(() => { const s = document.querySelector('.sd-scroll'); return s.scrollWidth - s.clientWidth; })()")
    full = out / 'page.png'; pg.screenshot(path=str(full), full_page=True)
    b.close()

# contact sheets: one row per captured state, three frames each
rows = []
for label, shots in sheets:
    sc = 0.42 if W >= 1000 else 0.3
    th = [s.resize((int(s.width * sc), int(s.height * sc))) for s in shots]
    row = Image.new('RGB', (sum(t.width for t in th) + 8 * 2, th[0].height + 22), 'white')
    ImageDraw.Draw(row).text((4, 4), f'STEP {label}  (frames at 0.5 s, 1.8 s, 3.1 s)', fill='black')
    x = 0
    for t in th: row.paste(t, (x, 22)); x += t.width + 8
    rows.append(row)
per = 3
for k in range(0, len(rows), per):
    grp = rows[k:k + per]
    sheet = Image.new('RGB', (max(r.width for r in grp), sum(r.height for r in grp)), 'white')
    y = 0
    for r in grp: sheet.paste(r, (0, y)); y += r.height
    sheet.save(out / f'sheet-{k // per + 1:02d}.png')
MOVE_MIN = 900 if W >= 1000 else 300   # the zoomed phone view shows fewer packets at low traffic
for e in errs: problems.append('page error: ' + e)
if not nav_ok: problems.append('navigation (Next, arrow key, chapter dot, Back) did not land on the expected step')
if scroll: problems.append('the page scrolls sideways')
for r in report:
    if max(r['words']) > 80: problems.append(f"step {r['step']}: {max(r['words'])} words on the card (limit 80)")
    acted = [r.get('moved', [])] + r.get('opt_moved', []) + ([r['moved_late']] if r.get('moved_late') else [])
    for m in acted:
        if m and max(m) < MOVE_MIN: problems.append(f"step {r['step']}: almost nothing moved after the learner acted ({[int(x) for x in m]} changed pixels)")
states = sum(len([m for m in ([r.get('moved', [])] + r.get('opt_moved', []) + ([r['moved_late']] if r.get('moved_late') else []) + ([r['moved_before']] if r.get('moved_before') else [])) if m]) for r in report)
print(f'LESSON {lesson}  width {W}  {scheme}')
print('CHECK:', 'PASS' if not problems else f'FAIL ({len(problems)})')
for pr in problems: print('  FAIL', pr)
if stage_cut > 4: print(f'  note: the stage is {stage_cut} px wider than its box at this width')
if phone: print(f"  phone: smallest stage text {tiny[0]:.1f} px ('{tiny[1]}'); stage scale {phone['scale']:.2f}; stage block {phone['sticky']} px of {phone['h']}; traveller inside the view in {sum(trav_in.values())} of {sum(trav_seen.values())} samples")
if W >= 1000: print(f"  fold at {fold['h']} px: stage ends {fold['stage']}, trip strip ends {fold['strip']}, gauges end {fold['tiles']}")
print(f'states captured: {states}; sheets and full-size middle frames are in {out}')
for r in report:
    mv = r.get('moved', [])
    print(r['step'], r['title'][:34].ljust(34), 'words max', max(r['words']), '| moved px', [int(x) for x in mv],
          '| before', [int(x) for x in r.get('moved_before', [])], '| options', [[int(x) for x in o] for o in r.get('opt_moved', [])],
          '| late', [int(x) for x in r.get('moved_late', [])], '| packets', r['packets'])

sys.exit(1 if problems else 0)
