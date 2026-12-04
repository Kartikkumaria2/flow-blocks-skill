"""Build one self-contained page: dist/<name>.html (and dist/index.html). Run from the project folder: python3 build.py <name>"""
import pathlib, sys
here = pathlib.Path(__file__).parent
if len(sys.argv) < 2: sys.exit('usage: python3 build.py <name>   (reads src/<name>.js and src/<name>.html)')
lesson = sys.argv[1]
html = (here / 'src' / f'{lesson}.html').read_text(encoding='utf-8')
html = html.replace('/*__CSS__*/', (here / 'src' / 'flow.css').read_text(encoding='utf-8'))
html = html.replace('/*__KIT__*/', (here / 'src' / 'flow-kit.js').read_text(encoding='utf-8'))
html = html.replace('/*__LESSON__*/', (here / 'src' / f'{lesson}.js').read_text(encoding='utf-8'))
assert '</script>' not in (here / 'src' / f'{lesson}.js').read_text(encoding='utf-8')
(here / 'dist').mkdir(exist_ok=True)
(here / 'dist' / f'{lesson}.html').write_text(html, encoding='utf-8')
(here / 'dist' / 'index.html').write_text(html, encoding='utf-8')
print('built', lesson, len(html), 'bytes')
