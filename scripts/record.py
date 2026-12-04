"""Record a built page as a video.   python3 test/record.py <name> [--steps 1,2,3] [--seconds 9] [--width 1280] [--height 720] [--scheme dark] [--phone]
For each step it opens the step, answers the question correctly (or leaves the control as it is), and films the stage and the card.
Output: dist/<name>.webm, and dist/<name>.mp4 when ffmpeg is installed. No sound: add narration afterwards."""
import sys, os, pathlib, shutil, subprocess, argparse
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument('name'); ap.add_argument('--steps', default=''); ap.add_argument('--seconds', type=float, default=9)
ap.add_argument('--width', type=int, default=1280); ap.add_argument('--height', type=int, default=720); ap.add_argument('--scheme', default='dark'); ap.add_argument('--phone', action='store_true')
a = ap.parse_args()
here = pathlib.Path(__file__).resolve().parent.parent
page_file = here / 'dist' / f'{a.name}.html'
tmp = here / 'dist' / '_rec'; shutil.rmtree(tmp, ignore_errors=True)
size = {'width': 402, 'height': 874} if a.phone else {'width': a.width, 'height': a.height}
chrome = os.environ.get('CHROME', '/usr/bin/google-chrome')
with sync_playwright() as p:
    b = p.chromium.launch(**({'executable_path': chrome} if os.path.exists(chrome) else {}), args=['--no-sandbox'])
    ctx = b.new_context(viewport=size, color_scheme=a.scheme, record_video_dir=str(tmp), record_video_size=size, **({'is_mobile': True, 'has_touch': True} if a.phone else {}))
    pg = ctx.new_page(); pg.goto(page_file.as_uri()); pg.wait_for_timeout(400)
    n = pg.evaluate('SD_LESSON.steps.length')
    steps = [int(x) - 1 for x in a.steps.split(',') if x] or list(range(n))
    for i in steps:
        pg.evaluate(f'SD.go({i}, false)')
        if not a.phone: pg.evaluate("document.querySelector('.sd-main').scrollIntoView({block: 'start'})")
        ok = pg.evaluate(f'(() => {{ const s = SD_LESSON.steps[{i}]; return s.predict ? s.predict.ok : null; }})()')
        if ok is not None:
            pg.wait_for_timeout(2500); pg.click(f'#opt-{ok}')
        pg.wait_for_timeout(int(a.seconds * 1000))
    ctx.close(); b.close()
webm = next(tmp.glob('*.webm')); out = here / 'dist' / f'{a.name}.webm'; shutil.move(str(webm), out); shutil.rmtree(tmp, ignore_errors=True)
print('wrote', out)
if shutil.which('ffmpeg'):
    mp4 = out.with_suffix('.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(out), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(mp4)], check=True)
    print('wrote', mp4)
