"""Start a new flow-blocks project.   python3 <skill>/scripts/init.py <project-folder> <name> ["Title"]
Copies the engine, the styles, the page shell, a starter diagram and the build and check scripts."""
import sys, pathlib, shutil
if len(sys.argv) < 3: sys.exit(__doc__)
skill = pathlib.Path(__file__).resolve().parent.parent
proj, name = pathlib.Path(sys.argv[1]), sys.argv[2]
title = sys.argv[3] if len(sys.argv) > 3 else name.replace('-', ' ').capitalize()
(proj / 'src').mkdir(parents=True, exist_ok=True); (proj / 'test').mkdir(exist_ok=True); (proj / 'docs').mkdir(exist_ok=True)
shutil.copy(skill / 'assets' / 'flow-kit.js', proj / 'src' / 'flow-kit.js')
shutil.copy(skill / 'assets' / 'flow.css', proj / 'src' / 'flow.css')
shutil.copy(skill / 'scripts' / 'build.py', proj / 'build.py')
for f in ('check.py', 'audit.py', 'record.py'): shutil.copy(skill / 'scripts' / f, proj / 'test' / f)
js, html = proj / 'src' / f'{name}.js', proj / 'src' / f'{name}.html'
if js.exists() or html.exists(): sys.exit(f'{js} or {html} already exists; nothing overwritten (engine and scripts were refreshed)')
js.write_text((skill / 'assets' / 'starter.js').read_text(encoding='utf-8').replace("id: 'starter'", f"id: '{name}'"), encoding='utf-8')
t = (skill / 'assets' / 'page-template.html').read_text(encoding='utf-8')
html.write_text(t.replace('__TITLE__', title).replace('__CRUMB__', 'Flow diagram').replace('__STEPS__', '4').replace('__MINUTES__', '5'), encoding='utf-8')
(proj / 'docs' / f'{name}-FLOW-PLAN.md').write_text(f"# Flow plan: {title}\n\nTraveller: \n\n| Step | New or changed | What moves, from where to where | What changes when it arrives |\n|---|---|---|---|\n| 1 | | | |\n", encoding='utf-8')
print(f'created {proj}. Next:  cd {proj} && python3 build.py {name} && python3 test/check.py {name} 1280 dark')
