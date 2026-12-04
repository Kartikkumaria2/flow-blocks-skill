---
name: flow-blocks
description: Build an animated 3D-block diagram, interactive step-by-step lesson or short video that shows how something flows through a system (requests, messages, data, failures). Use whenever someone asks for an animated architecture diagram, a system design visual, a "show how it flows" explainer, or a video of one, even if they only say diagram or animation.
---

# Flow blocks

This skill makes one self-contained web page: a stage of 3D (isometric) blocks joined by wires, with shapes that travel along the wires. A named traveller (one request, one message, one key) moves through the system in every step, a crowd shows load, replies come back, blocked requests turn red, and blocks show what is inside them (a fill level, a count). A step card beside the stage asks one question or offers one control per step. The same page works on a laptop and on a phone, and a script can film it as a video.

It exists because diagrams of systems usually fail in one way: they become rows of boxes that stand still, and the reader cannot see what actually happens. Everything here is built so that the picture moves and the movement means something.

## What is in the skill

| Path | What it is |
|---|---|
| `assets/flow-kit.js`, `assets/flow.css` | The engine and its styles (light and dark). Do not edit per diagram. |
| `assets/starter.js`, `assets/page-template.html` | A small working diagram and the page shell to start from. |
| `scripts/init.py` | Creates a project folder with the engine, the starter and the scripts. |
| `scripts/build.py` | Builds one self-contained HTML page. |
| `scripts/audit.py`, `scripts/check.py` | Checks: format rules, every step and control, page errors, words per card, movement, laptop fold, phone view. |
| `scripts/record.py` | Films the page as `.webm` and `.mp4`. |
| `references/lesson-api.md` | Every field of the diagram file. Read it before writing a scene. |
| `references/flow-rules.md` | The rules that keep a diagram clear and moving. Read it before planning steps. |
| `examples/one-server/` | A full 14-step lesson with a free lab (one server growing into a load-balanced, replicated system) and its flow plan. |

Needs Python 3 with Playwright and Pillow, and Chrome or Chromium (set `CHROME` to its path if it is not `/usr/bin/google-chrome`). `ffmpeg` is needed only for `.mp4`.

## How to work

### 1. Plan the flow before any code

Write a flow plan: one row per step with three answers. What moves? From where to where? What changes when it arrives? If a row's honest answer is "nothing moves", merge or redesign that step. `examples/one-server/FLOW-PLAN.md` shows the shape. Read `references/flow-rules.md` first; the plan is where most of its rules are won or lost.

Choose the layout from the real shape of the system: a ring for consistent hashing, a tree for a trie, a fan-out for a feed, two-way lines for chat. Do not reuse the layout of the last diagram you made with new names on the blocks.

### 2. Start a project

```
python3 <skill>/scripts/init.py <project-folder> <name> "Title"
cd <project-folder>
python3 build.py <name>          # writes dist/<name>.html and dist/index.html
```

This gives `src/<name>.js` (the diagram), `src/<name>.html` (page shell and Reference text), the engine in `src/`, and the scripts in `test/`.

### 3. Write the diagram file

Edit `src/<name>.js`. It defines `window.SD_LESSON` with five parts: `initial` (state), `sim` (numbers worked out from the state), `scene` (blocks, wires, paths), `trip` and `crowd` (lists of legs), and `steps`. `references/lesson-api.md` documents every field, and `assets/starter.js` is the smallest complete example. Keep invented numbers in a `SAMPLE VALUES` comment at the top and in the page's Reference, so nobody takes them for real ones.

### 4. Check, then look

```
python3 build.py <name>
python3 test/audit.py <name>            # add --strict for the full lesson format (10 to 14 steps, say-back last)
python3 test/check.py <name> 1280 dark  # laptop
python3 test/check.py <name> 402 dark   # phone (iPhone 17 size)
```

Each prints PASS or FAIL. Then open the pictures in `test/out/<name>-<width>-<scheme>/`: `sheet-NN.png` (three frames per state) and `full-<step>-<state>.png`. The scripts only prove that pixels changed and nothing crashed. Looking is how you find a label on top of another label, a part that sits outside the phone window, or a claim on a gauge that is not true. A fresh reviewer who did not build the diagram finds more than its builder; use one when the result matters.

### 5. Deliver

- **A page:** `dist/<name>.html` is one file with everything inline. Publish or send that file.
- **A video:** `python3 test/record.py <name> --seconds 9` films every step (it answers each question correctly, then lets the stage run). Options: `--steps 3,4,5`, `--width`, `--height`, `--scheme light`, `--phone`. The video has no sound; add narration afterwards, one sentence per movement of the traveller.
- **A still diagram:** use a `full-*.png` frame from `test/out/`, or screenshot the stage.

Say what you checked and what you did not, for example "not tried on a real phone".

## The few rules that matter most

1. One traveller with a name and a label moves in every step, and its reply comes back.
2. Each step adds at most one new part and says so ("New on the stage: ...").
3. One control or one question per step, and about 80 words at most on the card.
4. A gauge or result line that says something is safe is a claim. Check it.
5. A step that depends on timing must stay true if the reader is slow: declare `holdTag`.
6. On the phone, the new or changed part must be inside the zoomed window; give the step a `cam` when the window should look at a fixed place.
