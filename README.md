# flow-blocks

A skill for AI agents (and people) that builds animated 3D-block diagrams which show how things flow through a system: requests, replies, load, failures, copies of data. One diagram is one self-contained web page with a step-by-step card, and a script films it as a video.

![what it looks like](examples/one-server/preview.png)

## Use it as a skill

Give an agent this folder. `SKILL.md` tells it what to do. The short version:

```
python3 scripts/init.py my-project my-diagram "My diagram"
cd my-project
python3 build.py my-diagram                 # dist/my-diagram.html
python3 test/check.py my-diagram 1280 dark  # checks every step, saves pictures
python3 test/record.py my-diagram           # dist/my-diagram.mp4
```

Needs Python 3 with `playwright` and `Pillow`, Chrome or Chromium, and `ffmpeg` for `.mp4`.

## What is here

- `SKILL.md`: the instructions.
- `assets/`: the engine (`flow-kit.js`, `flow.css`), a starter diagram and the page shell.
- `scripts/`: init, build, checks, video recording.
- `references/`: the diagram file format, and the rules that keep a diagram clear and moving.
- `examples/one-server/`: a 14-step lesson, "One server, then a system that survives a failure". To build it, copy `one-server.js` and `one-server.html` into a project's `src/` folder and run `python3 build.py one-server`.

## Notes

- The page loads its fonts from Google Fonts and falls back to system fonts without a network.
- The phone view was checked with Chrome set to an iPhone 17 screen size, not on a real phone.
- The example lesson's text is original. It follows the topics of chapter 1 of "System Design Interview" by Alex Xu; its numbers and names are sample values.
