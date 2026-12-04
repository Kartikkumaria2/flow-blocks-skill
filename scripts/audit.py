"""Rule check of a lesson's content (static). Run after build.py:  python3 test/audit.py <name> [--strict]
--strict turns the course-format rules (10 to 14 steps, say-back last, Reference sections, sample values) from warnings into failures.
Checks the format rules that a machine can check. The human-style audit (facts, language, flow sense,
consistency with the course ledger) is in the audit skill. Exit code 1 if any rule fails."""
import sys, json, re, pathlib, os
from playwright.sync_api import sync_playwright
here = pathlib.Path(__file__).resolve().parent.parent
STRICT = '--strict' in sys.argv
args = [a for a in sys.argv[1:] if not a.startswith('--')]
if not args: sys.exit('usage: python3 test/audit.py <name> [--strict]')
lesson = args[0]
page_file = here / 'dist' / f'{lesson}.html'
src = (here / 'src' / f'{lesson}.js').read_text(encoding='utf-8')
shell = (here / 'src' / f'{lesson}.html').read_text(encoding='utf-8')

JS = r"""() => {
  const L = window.SD_LESSON, out = [];
  let prev = null;
  L.steps.forEach((st, i) => {
    if (L.reset) L.reset();
    const S = L.initial(); if (st.preset) st.preset(S);
    const sm = L.sim(S), sc = L.scene(S, sm);
    const nodes = sc.nodes.map(n => n.id);
    let legs = 0, says = 0;
    const probe = (state) => { const t = (L.trip || L.maya)(state, L.sim(state), {spawn(){}, setText(){}, setChip(){}, pulse(){}, later(){}, rerender(){}, setTile(){}}); if (t) { legs = Math.max(legs, t.length); says = Math.max(says, t.filter(x => x.say).length); } };
    probe(S);
    if (st.predict && st.predict.after) { const S2 = L.initial(); if (st.preset) st.preset(S2); st.predict.after(S2, {later(){}, rerender(){}}); probe(S2); }
    const texts = [st.delta, st.title, st.body, st.predict && st.predict.q, st.predict && st.predict.why, st.sayback && st.sayback.prompt, st.sayback && st.sayback.answer].filter(Boolean);
    (st.predict ? st.predict.opts : []).forEach(o => texts.push(o));
    const ctrls = st.controls || (st.control ? [st.control] : []);
    const results = [];
    if (st.result) ctrls.slice(0, st.lab ? 0 : 1).forEach(c => c.opts.forEach(o => { const S3 = L.initial(); if (st.preset) st.preset(S3); S3[c.key] = o[0]; results.push(st.result(S3, L.sim(S3))[1]); }));
    out.push({ i: i + 1, ch: st.ch, title: st.title, delta: st.delta || '', lab: !!st.lab, predict: st.predict ? { n: st.predict.opts.length, ok: st.predict.ok } : null,
      controls: ctrls.length, sayback: !!st.sayback, nodes, added: prev ? nodes.filter(n => prev.indexOf(n) < 0) : [], removed: prev ? prev.filter(n => nodes.indexOf(n) < 0) : [],
      legs, says, texts: texts.concat(results), gauges: st.gauges || [] });
    prev = nodes;
  });
  return { id: L.id, traveller: L.traveller, tiles: L.tiles.map(t => t[1]), steps: out,
    refHeads: [...document.querySelectorAll('.ref h3')].map(h => h.textContent.trim()), facts: [...document.querySelectorAll('.facts li')].map(l => l.textContent.trim()) };
}"""
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': os.environ.get('CHROME', '/usr/bin/google-chrome')} if os.path.exists(os.environ.get('CHROME', '/usr/bin/google-chrome')) else {}), args=['--no-sandbox'])
    pg = b.new_page(); pg.goto(page_file.as_uri()); pg.wait_for_timeout(400)
    data = pg.evaluate(JS); b.close()

fails, warns, terms = [], [], []
steps = [s for s in data['steps'] if not s['lab']]
def fail(rule, msg): fails.append(f'{rule}: {msg}')
def warn(rule, msg): warns.append(f'{rule}: {msg}')
def soft(rule, msg): (fail if STRICT else warn)(rule, msg)

if not 10 <= len(steps) <= 14: soft('R1 step count', f'{len(steps)} steps (want 10 to 14)')
if not data.get('traveller'): fail('R12 traveller', 'lesson has no named traveller')
seen = {}
for s in data['steps']:
    tag = f"step {s['i']} ({s['title']})"
    if s['i'] > 1 and not s['lab']:
        if (s['added'] or s['removed']) and not re.match(r'(New on the stage|Changed):', s['delta']):
            fail('R3 delta line', f"{tag}: stage changed ({'+' + ','.join(s['added']) if s['added'] else ''} {'-' + ','.join(s['removed']) if s['removed'] else ''}) but no 'New on the stage:' or 'Changed:' line")
        if len(s['added']) > 1: fail('R2 one new part', f"{tag}: adds {len(s['added'])} parts ({', '.join(s['added'])})")
        if s['added'] and s['delta'].startswith('Changed:'): warn('R3 delta wording', f"{tag}: adds {', '.join(s['added'])} but the line says 'Changed:'; make sure the text names the new part")
    if not s['lab']:
        acts = (1 if s['predict'] else 0) + s['controls'] + (1 if s['sayback'] else 0)
        if acts != 1: fail('R5 one action', f"{tag}: has {acts} actions (want exactly one control, question or say-back)")
        if s['legs'] < 1: fail('R-flow traveller moves', f'{tag}: the traveller has no trip in this step')
        elif s['says'] < 1: fail('R-flow trip strip', f'{tag}: the trip has no spoken legs for the strip')
    if s['predict'] and s['predict']['n'] != 3: fail('R5 options', f"{tag}: {s['predict']['n']} options (want 3)")
    for t in s['texts']:
        for m in re.findall(r'\*\*(.+?)\*\*', t):
            k = m.lower()
            if k not in seen: seen[k] = s['i']; terms.append((s['i'], m))
        plain = re.sub(r'\*\*', '', t)
        for sent in re.split(r'(?<=[.?!])\s+', plain):
            n = len(sent.split())
            if n > 22: warn('L1 sentence length', f"{tag}: {n} words: \"{sent[:70]}...\"")
        if re.search(r'[—]', t): warn('L2 dash aside', f'{tag}: long dash in "{t[:50]}"')
oks = [s['predict']['ok'] for s in steps if s['predict']]
if len(oks) >= 3 and len(set(oks)) == 1: fail('R5 answer position', f'every correct answer is option {oks[0] + 1}; vary it')
if not steps[-1]['sayback']: soft('R-end say it back', 'the last step is not "Say it back"')
if not any(s['lab'] for s in data['steps']): warn('R-end free lab', 'no free lab')
if 'SAMPLE VALUES' not in src[:1200]: soft('F1 sample values', 'the lesson file does not list SAMPLE VALUES in its top comment')
for need in ('Sample values', 'Where the book is simplified', 'Links to what you know', 'Words for the same thing'):
    if need not in data['refHeads']: (soft if need != 'Words for the same thing' else warn)('F2 reference sections', f'Reference has no "{need}" section')
if STRICT and not any('book pages' in f for f in data['facts']): fail('F3 book pages', 'the page does not state the book pages')
if 'class="key"' not in shell: warn('F2 key ideas', 'Reference has no key idea boxes')

print(f"LESSON {data['id']}: {len(steps)} steps" + (' + free lab' if len(steps) != len(data['steps']) else ''))
print('RULE CHECK:', 'PASS' if not fails else f'FAIL ({len(fails)})')
for f in fails: print('  FAIL', f)
for w in warns: print('  warn', w)
print('PARTS ADDED PER STEP:', '; '.join(f"{s['i']}: {'+'.join(s['added']) or '-'}" for s in data['steps'][1:]))
print('CORRECT ANSWER POSITIONS:', oks)
print('GAUGE NAMES:', ' | '.join(data['tiles']))
print('BOLD TERMS, first use (compare with the course ledger):')
for i, t in terms: print(f'  step {i}: {t}')
sys.exit(1 if fails else 0)
