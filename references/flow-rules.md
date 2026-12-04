# Flow rules

These rules came from building a real lesson and having it audited four times by reviewers who had not seen it being built. Each rule is here because breaking it caused a real problem.

## Movement

- **One traveller.** A named thing (Maya's request, one message, one key) moves through the system in every step, with a label that says what it carries. The trip strip under the stage names each leg.
- **The reply comes back.** A request that only goes one way is half a picture.
- **Load is visible.** More load means more packets, a fill level rising on a block, or a queue growing. A request that gets no reply is red at the part that fails it.
- **Parts show their inside.** A database shows a count, a server shows its load, a bucket shows its tokens, when the step is about that.
- **Nothing means nothing.** No stray shapes, no leftover highlights, no label on top of another label.
- **Traffic does not vanish.** During a timed change (a failover), requests that the text says keep working must keep moving. A shape that means "on its way" never moves backward.
- **A timed change can be replayed.** If something plays once by timer, give the reader a button to see it again (`replayLabel`).
- **The stage stays true for a slow reader.** If a card says "the copy is still travelling", it must still be travelling a minute later. Declare `holdTag` so the check guards it.

## Steps

- One story from the first step to the last. Say any change of question, fault, traffic or size in one line ("Changed: ...").
- Each step adds at most one new part. Do not rename other blocks or start new kinds of traffic in the same step.
- One headline, one short line, and one control or one question. About 80 words at most on the card.
- The explanation comes after the action, in the result line. The result line for the current setting is always visible, so a definition cannot be missed.
- A gauge appears only after its measure has been explained, and the word on the gauge is explained on a card.
- Each step follows from the one before. Start a new chapter with one sentence that says why the new part is needed.
- Vary which answer is correct.
- End with "Say it back": the reader explains it aloud, then compares with a model answer.

## Truth

- A gauge or a result line makes a claim. "No single failure stops the site" is false if there is one load balancer. Ask what an expert would attack first.
- Watch the words "the only", "one ... is left", "no single" and "always". They claim more than the diagram has shown.
- List every invented number, name and address as a sample value.

## Language

- Simple, direct sentences, under about 20 words, one idea each. Many readers use English as a second language.
- Explain each term where it first appears, and bold it there.
- One word for one thing. A part is "running" or "stopped", not also crashed, failed, offline and lost. Say what a word refers to: "a copy of the write", not "its copy".
- No idioms: not "for good", "keeps up", "room to spare", "on top of", "catch up".

## Look

- The same kind of part always has the same look (`web`, `db`, `lb`, `client`, `dns`, `crowd`), and each moving shape keeps its meaning: circle = request, square = reply, red circle with a cross = no reply, diamond = copy, amber circle = lookup.
- A stopped part is grey with dashed edges. A replacement is a new part with its own name, not the old part repaired.
- Colours: green = fine, amber = at the limit, red = failing. Never rely on colour alone; shapes and words carry the same meaning.

## Phone

- At 700 px wide or less, the stage zooms in and stays on top; the card scrolls under it.
- The window follows the traveller unless the step has `cam` (a block id or a grid point).
- When a part is new or changes state, the window looks at it first. The step's point must not happen outside the window.
