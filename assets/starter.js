/* Starter diagram: a request, a reply, and what happens under load.
   Copy this file, rename it, and replace the scene, the trips and the steps.
   SAMPLE VALUES (invented): the names, the capacity (300 requests each second), the traffic levels. */
window.SD_LESSON = (function () {
  'use strict';
  // Where each block stands, in grid units. x grows to the lower right, y to the lower left.
  var POS = { user: [0.8, 3], crowd: [0.8, 6.2], api: [5.2, 3], db: [9, 3] };
  var CAP = 300;
  var pct = function (x) { return Math.round(x * 100); };

  // 1. State: everything a control or an answer can change.
  function initial() { return { withDb: false, crowd: false, traffic: 0 }; }

  // 2. Simulation: numbers worked out from the state. Gauges and trips read these.
  function sim(S) {
    var answered = S.traffic ? Math.min(1, CAP / S.traffic) : 1;
    return { answered: answered, load: S.traffic ? Math.min(1, S.traffic / CAP) : 0 };
  }

  // 3. Scene: the blocks, the wires that are drawn, and the paths that packets follow.
  function scene(S, sm) {
    var nodes = [
      { id: 'user', at: POS.user, size: [1.3, 1.1, 0.5], look: 'client', name: 'Asha', sub: 'browser' },
      { id: 'api', at: POS.api, size: [1.6, 1.6, 1.15], look: 'web', name: 'API server',
        right: S.crowd ? { text: pct(sm.load) + '%', cap: 'load' } : null,
        fill: S.crowd ? { f: sm.load, state: sm.answered < 1 ? 'bad' : sm.load >= 0.8 ? 'warn' : 'ok' } : null,
        chip: sm.answered < 1 ? { text: 'full', state: 'bad' } : null }
    ];
    var wires = [{ id: 'in', pts: [POS.user, POS.api] }], paths = { 'in': [POS.user, POS.api] };
    if (S.crowd) {
      nodes.push({ id: 'crowd', at: POS.crowd, size: [1.9, 1.5, 0.4], look: 'crowd', name: 'Other users', sub: S.traffic + ' a second' });
      paths.crowd = [POS.crowd, [2.6, 6.2], [2.6, 3], POS.api];
      wires.push({ id: 'crowd', pts: [POS.crowd, [2.6, 6.2], [2.6, 3]] });
    }
    if (S.withDb) {
      nodes.push({ id: 'db', at: POS.db, size: [1.5, 1.5, 1.05], look: 'db', name: 'Database' });
      paths.db = [POS.api, POS.db];
      wires.push({ id: 'db', pts: paths.db });
    }
    return { nodes: nodes, wires: wires, paths: paths };
  }

  // 4. Trips: a list of legs. `say` puts the leg in the trip strip; `tag` is the label on the packet.
  function legs(S, sm, api, me) {
    var failed = !me && Math.random() > sm.answered, out = [];
    out.push({ wire: me ? 'in' : 'crowd', kind: 'req', tag: me ? 'GET /orders' : null, say: me ? 'Request reaches the API server' : null, to: 'api',
      work: me && sm.answered < 1 ? 1400 : null });
    if (S.withDb && !failed) {
      out.push({ wire: 'db', kind: 'req', tag: me ? 'read orders' : null, say: me ? 'API server asks the database' : null, to: 'db' });
      out.push({ wire: 'db', rev: true, kind: 'reply', tag: me ? 'rows' : null, say: me ? 'Database answers' : null, to: 'api' });
    }
    out.push({ wire: me ? 'in' : 'crowd', rev: true, kind: failed ? 'err' : 'reply', tag: me ? 'JSON' : null, say: me ? 'Reply reaches Asha' : null, to: me ? 'user' : null,
      onArrive: me ? function (a) { a.setChip('user', 'page shown', 'ok'); } : null });
    return out;
  }

  var tiles = [['ok', 'Requests answered'], ['load', 'Server load']];
  function gauge(key, S, sm) {
    if (key === 'ok') { var a = pct(sm.answered); return [a >= 100 ? 'pass' : a >= 80 ? 'warn' : 'fail', a + '%']; }
    return [sm.answered < 1 ? 'fail' : sm.load >= 0.8 ? 'warn' : 'pass', pct(sm.load) + '%'];
  }

  // 5. Steps: one new part per step, one control or one question per step, about 80 words at most.
  var steps = [
    { ch: 'One request', title: 'Asha opens her orders', body: 'Her browser sends one request to the **API server**.',
      predict: { q: 'What comes back?', opts: ['Nothing', 'A reply with her orders', 'A new request'], ok: 1,
        why: 'Every request gets a **reply**. Watch the blue circle go out and the green square come back.' } },
    { ch: 'One request', delta: 'New on the stage: a **database**.', title: 'Where the orders live',
      body: 'The API server does not keep the orders itself.', preset: function (S) { S.withDb = true; }, cam: [7, 3],
      predict: { q: 'Who asks the database?', opts: ['Asha\'s browser', 'The API server', 'Nobody'], ok: 1,
        why: 'The browser talks only to the API server. The API server asks the database and passes the answer on.' } },
    { ch: 'Load', delta: 'New on the stage: **other users**.', title: 'More users arrive', body: 'Every request uses part of the server.',
      preset: function (S) { S.withDb = true; S.crowd = true; S.traffic = 100; }, cam: 'api', gauges: ['ok', 'load'],
      control: { key: 'traffic', label: 'Requests each second', opts: [[100, '100'], [300, '300'], [600, '600']] },
      result: function (S, sm) {
        return sm.answered < 1 ? ['fail', 'Only ' + pct(sm.answered) + '% get a reply. The red requests get no reply.']
          : ['pass', 'The server answers every request. Its **load** is ' + pct(sm.load) + '%: the share of its capacity in use.'];
      } },
    { ch: 'Recap', title: 'Say it back', preset: function (S) { S.withDb = true; S.crowd = true; S.traffic = 100; }, gauges: ['ok', 'load'],
      sayback: { prompt: 'Say aloud: how does Asha get her orders, and what happens when too many users arrive?',
        answer: 'The browser sends a request to the API server. The API server asks the database and sends the reply back. When requests are more than the server\'s capacity, some get no reply.' } }
  ];

  return {
    id: 'starter', traveller: 'Asha\'s request', view: [640, 420], origin: [250, 70], gap: 1200,
    aria: 'Blocks for a browser, an API server and a database. Shapes move along the wires to show requests and replies.',
    initial: initial, sim: sim, scene: scene,
    trip: function (S, sm, api) { return legs(S, sm, api, true); },
    crowd: function (S, sm, api) { return legs(S, sm, api, false); },
    crowdEvery: function (S) { return S.crowd ? ({ 100: 900, 300: 380, 600: 200 }[S.traffic] || 0) : 0; },
    tiles: tiles, gauge: gauge, steps: steps
  };
})();
