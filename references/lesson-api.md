# The diagram file

`src/<name>.js` sets `window.SD_LESSON` to one object. `assets/starter.js` is a complete small example; `examples/one-server/one-server.js` is a large one.

## Top level

| Field | Meaning |
|---|---|
| `id` | Short name. Used for saved progress in the browser. |
| `traveller` | Name shown on the Replay button, for example `"Maya's request"`. |
| `view: [w, h]` | Size of the drawing in units. Blocks and labels must fit inside it. |
| `origin: [x, y]` | Where grid point (0, 0) is drawn. |
| `aria` | One sentence that describes the stage for a screen reader. |
| `initial()` | Returns a fresh state object. Called at the start of every step. |
| `reset()` | Optional. Resets counters that live outside the state (for example row counts). |
| `sim(S)` | Returns numbers worked out from state `S`. Passed to `scene`, trips, gauges and results. |
| `scene(S, sim)` | Returns `{nodes, wires, paths, zones, marks}` (below). |
| `trip(S, sim, api)` | Returns the traveller's legs for one trip, or `null` for none. It loops, with a pause of `gap` ms. |
| `crowd(S, sim, api)` | Returns the legs for one crowd packet. |
| `crowdEvery(S, sim)` | Milliseconds between crowd packets; 0 for no crowd. |
| `tiles` | Gauges: `[[key, 'Label'], ...]`. |
| `gauge(key, S, sim)` | Returns `[state, text]`, state is `pass`, `warn` or `fail`. |
| `liveTick(S, sim, api)`, `liveTiles` | Optional. Called about 5 times a second to update gauges that change with the traffic (`api.setTile`). List their keys in `liveTiles`. |
| `afterRender(S, api, sim)` | Optional. Called after each redraw; spawn special packets here. |
| `steps` | The steps (below). |
| `legendCopy`, `legendAsk` | Show the diamond (copy) and amber (lookup) entries in the legend. |
| `phoneView: [w, h]` | Size of the phone window in units. Default `[440, 300]`. |

## Grid

Positions are grid points `[gx, gy]`. `gx` grows toward the lower right of the screen and `gy` toward the lower left; one unit is 44 px. Draw wires along the grid axes (change one coordinate at a time) so they look like part of the 3D scene. Packets are hidden while a block covers them, so they pass behind blocks correctly.

## Scene

**nodes**: `{id, at: [gx, gy], size: [w, d, h], look, name, sub, ...}`

| Field | Meaning |
|---|---|
| `look` | `web`, `db`, `lb`, `client`, `dns`, `crowd` (colours). |
| `name`, `sub` | Text on the top face: a bold name and a small second line. |
| `left`, `right` | Text on a side face: `{text, cap, id}`. `cap` is a small word under it. `id` lets `api.setText(id, ...)` change it later. |
| `fill` | Level on the right face: `{f: 0..1, state: 'ok'|'warn'|'bad'}`. |
| `chip` | Label above the block: `{text, state: 'ok'|'warn'|'bad'|'info'}`. |
| `layers` | Stack of layers in place of one block: `[{h, look, tag}, ...]`, bottom first. |
| `off` | `true` draws the block as stopped (grey, dashed). |
| `dim` | `true` fades a block this step is not about. |

**wires**: lines that are drawn: `{id, pts: [[gx, gy], ...], kind: 'net'|'copy', dim}`.

**paths**: routes that packets follow: `{pathId: [[gx, gy], ...]}`. A path can run along several drawn wires.

**zones**: dashed areas on the ground: `{rect: [x0, y0, x1, y1], label}`. **marks**: labels on the ground: `{at, text, state}`.

## Legs

A trip is a list of legs. A packet runs them in order.

| Field | Meaning |
|---|---|
| `wire` | Path id. `rev: true` runs it backward. |
| `kind` | `req` (circle), `reply` (square), `err` (red, no reply), `copy` (diamond), `ask` (amber lookup). |
| `tag` | Label on the packet. Give one only to the traveller and other packets the reader must follow. |
| `say` | Text for the trip strip. Legs without `say` stay under the previous strip entry. |
| `to` | Block that flashes when the packet arrives. |
| `work` | Milliseconds the packet waits after arriving. |
| `onArrive(api)` | Called on arrival: change a count, set a chip, spawn another packet. |
| `stay: true` | A leg without movement: waits `work` ms and can `pulse: [nodeId, layerIndex]`. |
| `from`, `until` | Start and stop part of the way along the path (0 to 1). |
| `slowTo` | Approach `until` slower and slower and never arrive (a thing still on its way). |
| `speed` | Pixels per second. |

`api` has: `spawn(legs, who)` (`who` is `'mcopy'` for a large labelled extra packet, `'copy'` for a small one), `setText(id, text)`, `setChip(nodeId, text, state)`, `setTile(key, state, text)`, `pulse(nodeId)`, `later(ms, fn)` (a timer that follows Pause), `rerender()`.

## Steps

| Field | Meaning |
|---|---|
| `ch` | Chapter name. Steps with the same name are grouped in the chapter map. |
| `title`, `body` | Headline and one short line. `**bold**` marks a term. |
| `delta` | Line above the headline: `New on the stage: ...` or `Changed: ...`. |
| `preset(S)` | Sets the state for this step. |
| `predict` | A question: `{q, opts: [3 options], ok: index, why, after(S, api), replayLabel, keepTraffic}`. `after` changes the state when the reader answers. |
| `control` | One control: `{key, label, opts: [[value, 'Label'], ...]}`. It sets `S[key]`. |
| `onChange(S, api)` | Called after a control changes the state. |
| `result(S, sim)` | Returns `[state, text]` for the result line (`pass`, `warn`, `fail`, `info`). |
| `gauges`, `gaugesAfter`, `gaugesIf(S)` | Gauge keys to show: always, after the answer, or when a condition holds. |
| `sayback` | `{prompt, answer}` for the last step. |
| `lab: true`, `controls: [...]` | A free lab with several controls. |
| `cam` | Phone window: a block id or `[gx, gy]`. Leave out to follow the traveller. |
| `holdTag` | Label of a packet that must still be on the stage after 30 seconds without an answer. |
| `lateMs` | Milliseconds of a timed change after the answer; the check takes frames after it. |
| `nextLabel` | Text for the Next button. |

## Page shell

`src/<name>.html` holds the title, the three facts under it, and the Reference section (key ideas, tables, sample values). The build puts the styles, the engine and the diagram file into it. The page exposes `window.SD` for scripts: `SD.go(stepIndex, quiet)`, `SD.step()`, `SD.packets()`, `SD.view()`, `SD.trav()`, `SD.compact()`.
