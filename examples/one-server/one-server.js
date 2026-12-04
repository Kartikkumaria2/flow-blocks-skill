/* SD 1.1  One server, then a system that survives a failure
   Book: System Design Interview (Alex Xu, 2nd ed.), Chapter 1, pages 5 to 14.
   Traveller: Maya's request. Crowd: other shoppers.
   SAMPLE VALUES (not from the book): requests per second, server capacities
   (200 / 400 / 800 / 1,600 a second), server sizes (Small, Medium, Largest sold),
   IP addresses, order numbers, the names, the times (a sale, evening),
   the share of crowd requests that are writes (12%), and the example requests
   GET /headphones and POST /orders. */
window.SD_LESSON = (function () {
  'use strict';
  var PUB = '203.0.113.10';
  var POS = {
    maya: [0.8, 5], crowd: [0.8, 8.4], dns: [0.8, 1.2], lb: [3.8, 5],
    s1: [7.4, 5], s2: [7.4, 8.1], s3: [7.4, 1.9],
    dbp: [11.2, 5], rn: [11.2, 5], r1: [11.2, 8.1], r2: [11.2, 1.9]
  };
  var T_LB = 5.2, T_DB = 9.2, T_CP = 12.6, JOIN = 1.9;
  var CAP = [400, 800, 1600], CAP_ONE = 200;
  var live = { rows: {}, rr: 0, rd: 0 };
  var fmt = function (n) { return n.toLocaleString('en-US'); };
  var pct = function (x) { return Math.round(x * 100); };

  function reset() { live.rows = { dbp: 1042, rn: 1042, r1: 1042, r2: 1042 }; live.rr = 0; live.rd = 0; }
  reset();

  function initial() {
    return {
      plainDb: false, client: 'web', traffic: 0, crowd: false, crowdWrites: false, showLoad: false,
      split: false, size: 0, n: 1, lb: false, down1: false,
      reps: 0, repUp: 2, req: 'read', primary: 'up', newRep: false, crawl: false,
      withDns: false, dnsOnly: false, hold: false
    };
  }

  function dbs(S) {
    if (!S.split) return null;
    var reps = ['r1', 'r2'].slice(0, S.reps);
    var repDown = function (id) { return (id === 'r1' && S.repUp < 2) || (id === 'r2' && S.repUp < 1); };
    var primary = S.primary === 'promoted' ? 'r1' : 'dbp';
    var readers = reps.filter(function (id) { return !repDown(id) && id !== primary; });
    if (S.primary === 'promoted' && S.newRep) readers.push('rn');
    return { first: S.newRep ? 'rn' : 'dbp', reps: reps, repDown: repDown, primary: primary, primaryUp: S.primary !== 'down', readers: readers };
  }

  function sim(S) {
    var servers = ['s1', 's2', 's3'].slice(0, S.n);
    var up = servers.filter(function (id) { return !(id === 's1' && S.down1); });
    var routable = S.lb ? up : (S.down1 ? [] : ['s1']);
    var capEach = S.split ? CAP[S.size] : CAP_ONE;
    var cap = capEach * routable.length, t = S.traffic;
    var answered = !routable.length ? 0 : (t === 0 ? 1 : Math.min(1, cap / t));
    var load = {};
    servers.forEach(function (id) { load[id] = routable.indexOf(id) >= 0 ? Math.min(1, t / routable.length / capEach) : 0; });
    var d = dbs(S), spof;
    if (!S.split) spof = ['fail', 'Yes: the one server'];
    else if (!S.lb || routable.length <= 1) spof = ['fail', 'Yes: the web server'];
    else if (!d.primaryUp) spof = ['warn', 'Writes wait for a new primary'];
    else if (!d.readers.length) spof = ['fail', 'Yes: the database'];
    else spof = ['pass', 'No'];
    return { servers: servers, routable: routable, answered: answered, load: load, db: d, spof: spof, writesDown: !!(d && !d.primaryUp) };
  }

  /* ---------- scene ---------- */
  function serverNode(id, k, S, sm) {
    var multi = S.n > 1 || S.lb, sz = id === 's1' ? S.size : 0;
    var w = [1.6, 1.9, 2.2][sz], h = [1.15, 1.5, 1.85][sz];
    var off = id === 's1' && S.down1, load = sm.load[id] || 0;
    var idle = sm.routable.indexOf(id) < 0 && !off;
    var n = {
      id: id, at: POS[id], size: [w, w, h], look: 'web', off: off,
      name: !S.split ? 'Server' : (multi ? 'Web server ' + (k + 1) : 'Web server'),
      sub: S.lb ? '10.0.0.1' + (k + 1) : (id === 's1' ? PUB : '')
    };
    if (!S.split) n.layers = [{ h: 0.5, look: 'db', tag: 'database' }, { h: 0.65, look: 'web', tag: 'web app' }];
    if (S.showLoad && !off && !idle) {
      n.right = { text: pct(load) + '%', cap: 'load' };
      n.fill = { f: load, state: load >= 1 && sm.answered < 1 ? 'bad' : load >= 0.8 ? 'warn' : 'ok' };
    }
    if (off) n.chip = { text: 'stopped', state: 'bad' };
    else if (idle) n.chip = { text: 'idle', state: 'info' };
    else if (S.showLoad && load >= 1) n.chip = { text: 'full', state: sm.answered < 1 ? 'bad' : 'warn' };
    return n;
  }
  function dbNode(id, S, d) {
    var n = { id: id, at: POS[id], size: [1.5, 1.5, 1.05], look: 'db' };
    if (id === 'rn') { n.name = 'New replica'; n.sub = 'reads'; n.chip = { text: 'new', state: 'info' }; }
    else if (id === 'dbp') {
      if (S.primary === 'up') { n.name = S.reps && !S.plainDb ? 'Primary' : 'Database'; if (S.reps && !S.plainDb) n.sub = 'writes'; }
      else { n.name = 'Old primary'; n.off = true; n.chip = { text: 'stopped', state: 'bad' }; }
    } else {
      var promoted = S.primary === 'promoted' && id === 'r1';
      n.name = promoted ? 'Primary' : 'Replica ' + id.charAt(1);
      n.sub = promoted ? 'writes' : 'reads';
      if (promoted) n.chip = { text: 'promoted', state: 'ok' };
      if (d.repDown(id)) { n.off = true; n.chip = { text: 'stopped', state: 'bad' }; }
    }
    if (S.reps && !n.off && !S.plainDb) n.left = { id: 'rows-' + id, text: fmt(live.rows[id]), cap: 'orders' };
    return n;
  }

  function scene(S, sm) {
    var nodes = [], wires = [], paths = {}, zones = [], marks = [];
    var entry = S.lb ? 'lb' : 's1';
    nodes.push({
      id: 'maya', at: POS.maya, size: [1.3, 1.1, 0.5], look: 'client', name: 'Maya',
      sub: S.client === 'web' ? 'browser' : 'mobile app',
      chip: S.hold ? { text: 'soundshop.com ?', state: 'info', extra: 'breathe' } : null
    });
    nodes.push({ id: 'dns', at: POS.dns, size: [1.4, 1.4, 0.9], look: 'dns', name: 'DNS', sub: 'name lookup', dim: !S.withDns });
    paths.dns = [POS.maya, POS.dns];
    wires.push({ id: 'dns', pts: paths.dns, dim: !S.withDns });
    paths['in'] = [POS.maya, POS[entry]];
    wires.push({ id: 'in', pts: paths['in'] });
    if (S.crowd) {
      nodes.push({ id: 'crowd', at: POS.crowd, size: [1.9, 1.5, 0.4], look: 'crowd', name: 'Other shoppers', sub: fmt(S.traffic) + ' a second' });
      paths.crowd = [POS.crowd, [JOIN, 8.4], [JOIN, 5], POS[entry]];
      wires.push({ id: 'crowd', pts: [POS.crowd, [JOIN, 8.4], [JOIN, 5]] });
    }
    if (S.lb) nodes.push({ id: 'lb', at: POS.lb, size: [1.7, 1.7, 0.8], look: 'lb', name: 'Load balancer', sub: PUB });
    var ys = sm.servers.map(function (id) { return POS[id][1]; });
    var yMin = Math.min.apply(null, ys), yMax = Math.max.apply(null, ys);
    sm.servers.forEach(function (id, k) {
      nodes.push(serverNode(id, k, S, sm));
      var y = POS[id][1];
      if (S.lb) {
        paths['lb>' + id] = [POS.lb, [T_LB, 5], [T_LB, y], POS[id]];
        wires.push({ id: 'lbs-' + id, pts: [[T_LB, y], POS[id]] });
      }
    });
    if (S.lb) {
      wires.push({ id: 'lb-out', pts: [POS.lb, [T_LB, 5]] });
      if (yMax > yMin) wires.push({ id: 'lb-trunk', pts: [[T_LB, yMin], [T_LB, yMax]] });
    }
    var d = sm.db;
    if (d) {
      var dbIds = [d.first].concat(d.reps);
      dbIds.forEach(function (id) { nodes.push(dbNode(id, S, d)); });
      var dys = dbIds.map(function (id) { return POS[id][1]; });
      var all = ys.concat(dys), tMin = Math.min.apply(null, all), tMax = Math.max.apply(null, all);
      sm.servers.forEach(function (sv) {
        var y = POS[sv][1];
        wires.push({ id: 'sdb-' + sv, pts: [POS[sv], [T_DB, y]], dim: sm.routable.indexOf(sv) < 0 });
        dbIds.forEach(function (db) { paths[sv + '>' + db] = [POS[sv], [T_DB, y], [T_DB, POS[db][1]], POS[db]]; });
      });
      dbIds.forEach(function (db) { wires.push({ id: 'dbs-' + db, pts: [[T_DB, POS[db][1]], POS[db]] }); });
      if (tMax > tMin) wires.push({ id: 'db-trunk', pts: [[T_DB, tMin], [T_DB, tMax]] });
      if (d.reps.length && !S.plainDb) {
        var src = d.primary, sy = POS[src][1];
        var targets = dbIds.filter(function (id) { return id !== src; });
        targets.forEach(function (id) {
          paths['cp>' + id] = [POS[src], [T_CP, sy], [T_CP, POS[id][1]], POS[id]];
          wires.push({ id: 'cps-' + id, pts: [[T_CP, POS[id][1]], POS[id]], kind: 'copy' });
        });
        wires.push({ id: 'cp-out', pts: [POS[src], [T_CP, sy]], kind: 'copy' });
        var cys = dbIds.map(function (id) { return POS[id][1]; });
        wires.push({ id: 'cp-trunk', pts: [[T_CP, Math.min.apply(null, cys)], [T_CP, Math.max.apply(null, cys)]], kind: 'copy' });
      }
      var grow = [0, 0.2, 0.4][S.size];
      zones.push({ rect: [6.1 - grow, yMin - 1.3 - grow, 8.7 + grow, yMax + 1.3 + grow], label: 'web tier' });
      zones.push({ rect: [10.2, Math.min.apply(null, dys) - 1.2, 12.2, Math.max.apply(null, dys) + 1.2], label: 'data tier' });
      if (S.lost) marks.push({ at: [T_CP + 0.6, 6.6], text: 'copy of order 1,043 lost', state: 'bad' });
    }
    return { nodes: nodes, wires: wires, paths: paths, zones: zones, marks: marks };
  }

  /* ---------- trips ---------- */
  function copies(sm, api, from, value, me) {
    var d = sm.db; if (!d) return;
    var first = true;
    d.reps.concat(['rn']).forEach(function (rid) {
      if (rid === from || d.readers.indexOf(rid) < 0) return;
      var t = me && first ? 'copy of the order' : null; first = false;
      api.spawn([{
        wire: 'cp>' + rid, kind: 'copy', tag: t, to: rid,
        onArrive: function (a) { if (live.rows[rid] < value) { live.rows[rid] = value; a.setText('rows-' + rid, fmt(value)); } }
      }], me ? 'mcopy' : 'copy');
    });
  }

  function trip(S, sm, api, me) {
    var legs = [], d = sm.db;
    var write = me ? S.req === 'write' : (S.crowdWrites && Math.random() < 0.12);
    var reply = S.client === 'mobile' ? 'JSON' : 'HTML page';
    var say = function (t) { return me ? t : null; }, tag = function (t) { return me ? t : null; };
    if (me && S.withDns) {
      if (S.dnsOnly) api.setChip('maya', '');
      legs.push({ wire: 'dns', kind: 'ask', tag: 'soundshop.com ?', say: 'Browser asks DNS', to: 'dns', work: 380 });
      legs.push({
        wire: 'dns', rev: true, kind: 'reply', tag: PUB, say: 'DNS answers with the address', to: 'maya', work: 380,
        onArrive: function (a) { if (S.dnsOnly) a.setChip('maya', PUB, 'ok'); }
      });
      if (S.dnsOnly) return legs;
    }
    var entry = S.lb ? 'lb' : 's1', reqTag = write ? 'POST /orders' : 'GET /headphones';
    var hops = [{ wire: me ? 'in' : 'crowd', to: entry, say: S.lb ? 'Request reaches the load balancer' : 'Request reaches the server' }];
    var failed = false, slow = false, sv = 's1';
    if (!S.lb && S.down1) failed = true;
    if (!failed && S.lb) {
      if (!sm.routable.length) failed = true;
      else { sv = sm.routable[live.rr++ % sm.routable.length]; hops.push({ wire: 'lb>' + sv, to: sv, say: 'Load balancer picks a server' }); }
    }
    if (!failed) { if (me) slow = sm.answered < 1; else if (Math.random() > sm.answered) failed = true; }
    hops.forEach(function (h, i) {
      var last = i === hops.length - 1;
      legs.push({
        wire: h.wire, kind: 'req', tag: tag(reqTag), say: say(h.say), to: h.to,
        work: last && slow ? 1500 : null,
        onArrive: last && slow && me ? function (a) { a.setChip('maya', 'waiting', 'warn'); } : null
      });
    });
    var dbWire = null, dbFail = false;
    if (!failed) {
      if (!S.split) legs.push({ stay: true, pulse: ['s1', 0], work: 430, say: say('Web app reads its own database') });
      else {
        var target = write ? d.primary : (d.readers.length ? d.readers[live.rd++ % d.readers.length] : d.primary);
        var alive = target === d.primary ? d.primaryUp : true;
        var isRep = target !== d.primary;
        dbWire = sv + '>' + target;
        legs.push({
          wire: dbWire, kind: 'req', tag: tag(write ? 'save order' : 'read product'), to: alive ? target : null,
          say: say(write ? 'Write goes to the primary' : (isRep ? 'Read goes to a replica' : (S.reps ? 'Read goes to the primary' : 'Web server asks the database'))),
          onArrive: alive && write ? function (a) { var v = ++live.rows[target]; a.setText('rows-' + target, fmt(v)); copies(sm, a, target, v, me); } : null
        });
        if (!alive) { dbFail = true; failed = true; }
      }
    }
    var kind = failed ? 'err' : 'reply';
    if (dbWire && write && !failed && d.readers.length) legs.push({ stay: true, pulse: [d.primary], work: 520, say: say('A copy leaves for each replica') });
    if (dbWire) legs.push({ wire: dbWire, rev: true, kind: kind, tag: tag(failed ? 'no reply' : (write ? 'saved' : 'product data')), say: say(failed ? 'The primary does not answer' : 'Database answers'), to: sv });
    for (var i = hops.length - 1; i >= 0; i--) {
      var first = i === 0;
      legs.push({
        wire: hops[i].wire, rev: true, kind: kind, tag: tag(failed ? 'no reply' : reply), to: first ? (me ? 'maya' : null) : hops[i - 1].to,
        say: i === hops.length - 1 ? say(failed ? 'No reply reaches Maya' : 'Reply: ' + reply) : null,
        onArrive: first && me ? function (a) { a.setChip('maya', failed ? 'no reply' : (S.client === 'mobile' ? 'JSON shown' : 'page shown'), failed ? 'bad' : 'ok'); } : null
      });
    }
    return legs;
  }

  function maya(S, sm, api) {
    if (S.hold) return [
      { wire: 'in', kind: 'ask', tag: 'address ?', until: 0.3, work: 350, say: 'The browser has a name, not an address' },
      { wire: 'in', rev: true, from: 0.7, kind: 'ask', tag: 'address ?', work: 200 }
    ];
    return trip(S, sm, api, true);
  }
  function crowd(S, sm, api) { return trip(S, sm, api, false); }
  function crowdEvery(S) { return (!S.crowd || !S.traffic) ? 0 : ({ 50: 1100, 200: 520, 500: 300, 1000: 175 }[S.traffic] || 0); }

  function lagOf(S, sm) {
    var d = sm.db; if (!d || !S.reps) return ['idle', ''];
    if (S.lost) return ['fail', 'order 1,043 missing'];
    var lag = 0;
    d.readers.forEach(function (id) { lag = Math.max(lag, live.rows[d.primary] - live.rows[id]); });
    if (!d.readers.length) return ['warn', 'no replica running'];
    return [lag > 0 ? 'warn' : 'pass', lag + (lag === 1 ? ' order' : ' orders')];
  }
  function liveTick(S, sm, api) { var g = lagOf(S, sm); if (g[1]) api.setTile('lag', g[0], g[1]); }

  function afterRender(S, api) {
    if (S.primary === 'down') api.spawn([
      { wire: 's2>dbp', kind: 'req', tag: 'save order', from: 0.25 },
      { wire: 's2>dbp', rev: true, kind: 'err', tag: 'no reply' }
    ], 'mcopy');
    if (S.crawl) ['r1', 'r2'].forEach(function (rid) {
      api.spawn([{ wire: 'cp>' + rid, kind: 'copy', tag: rid === 'r1' ? 'copy of order 1,043' : null, from: rid === 'r1' ? 0.3 : 0.42, until: rid === 'r1' ? 0.58 : 0.66, slowTo: 0.04 }], 'mcopy');
    });
  }

  var tiles = [['ok', 'Requests answered'], ['load', 'Busiest server'], ['spof', 'Can one web server or database stop the site?'], ['lag', 'Replicas behind by']];
  function gauge(key, S, sm) {
    if (key === 'ok') { if (sm.writesDown) return ['fail', 'reads only']; var a = pct(sm.answered); return [a >= 100 ? 'pass' : a >= 80 ? 'warn' : 'fail', a + '%']; }
    if (key === 'load') {
      var m = 0; Object.keys(sm.load).forEach(function (k) { m = Math.max(m, sm.load[k]); });
      if (!sm.routable.length) return ['fail', 'stopped'];
      return [m >= 1 && sm.answered < 1 ? 'fail' : m >= 0.8 ? 'warn' : 'pass', pct(m) + '% load'];
    }
    if (key === 'spof') return sm.spof;
    if (key === 'lag') { var g = lagOf(S, sm); return g[1] ? g : ['pass', '0 orders']; }
    return ['idle', ''];
  }

  /* ---------- steps ---------- */
  var TRAFFIC = { key: 'traffic', label: 'Requests each second', opts: [[50, '50'], [200, '200'], [500, '500'], [1000, '1,000']] };
  var full = function (S) { S.split = true; S.crowd = true; S.showLoad = true; S.lb = true; S.n = 3; S.traffic = 500; };

  var steps = [
    {
      ch: 'One server', cam: [0.8, 3.1], title: 'Maya types soundshop.com',
      body: 'SoundShop runs on **one server**. Maya\'s browser knows the name, but not where the server is.',
      preset: function (S) { S.withDns = true; S.hold = true; },
      predict: {
        q: 'What must the browser find first?', opts: ['The server\'s IP address', 'The product page', 'The database'], ok: 0,
        why: '**DNS** (Domain Name System) turns a name into an **IP address**: the number that locates a server. An outside provider runs DNS, not SoundShop.',
        after: function (S) { S.hold = false; S.dnsOnly = true; }
      }
    },
    {
      ch: 'One server', delta: 'Changed: the browser now has the address.', title: 'Request out, reply back',
      body: 'Maya sends an **HTTP request**: a message that asks for a page. The web app reads the database inside the same server, then replies.',
      control: { key: 'client', label: 'Maya uses', opts: [['web', 'Web browser'], ['mobile', 'Mobile app']] },
      result: function (S) {
        return S.client === 'web' ? ['info', 'A browser gets an **HTML page** to show.']
          : ['info', 'A mobile app gets **JSON**: plain data. The app builds the screen from it. The path is the same.'];
      }
    },
    {
      ch: 'One server', delta: 'New on the stage: **other shoppers**.', cam: 's1', title: 'More shoppers arrive',
      body: 'Every request uses the server\'s CPU and memory. The web app and the database share them.',
      preset: function (S) { S.crowd = true; S.showLoad = true; S.traffic = 50; },
      gauges: ['ok', 'load'], control: TRAFFIC,
      result: function (S, sm) {
        if (sm.answered < 1) return ['fail', 'Only ' + pct(sm.answered) + '% get a reply. The red requests get no reply, and Maya waits.'];
        return S.traffic < 200 ? ['pass', 'The server answers every request. Its **load** is 25%: the share of its capacity in use.'] : ['warn', 'The server is exactly full: 100% **load**. No capacity is left.'];
      }
    },
    {
      ch: 'Split', delta: 'New on the stage: a **database server**. Traffic is now 500 a second.', cam: [8.7, 5], title: 'Give the database its own server',
      body: 'The web app and the database no longer share one machine.',
      preset: function (S) { S.split = true; S.crowd = true; S.showLoad = true; S.traffic = 500; },
      gauges: ['ok', 'load'], control: TRAFFIC,
      result: function (S, sm) {
        var tail = ' The **web tier** (requests) and the **data tier** (data) can now be scaled separately. Which database to choose is in the Reference.';
        return sm.answered >= 1 ? ['pass', 'The web server can now answer 400 requests each second, not 200.' + tail]
          : [sm.answered >= 0.8 ? 'warn' : 'fail', 'Only ' + pct(sm.answered) + '% get a reply, so the web server needs more power.' + tail];
      }
    },
    {
      ch: 'Bigger or more', delta: 'Changed: a sale starts. 1,000 requests each second.', cam: 's1', title: 'Buy a bigger server',
      body: '**Vertical scaling** (scale up) means more CPU and memory in the same server.',
      preset: function (S) { S.split = true; S.crowd = true; S.showLoad = true; S.traffic = 1000; },
      gauges: ['ok', 'load'],
      control: { key: 'size', label: 'Web server size', opts: [[0, 'Small'], [1, 'Medium'], [2, 'Largest sold']] },
      result: function (S) {
        return [['fail', 'Only 40% get a reply.'], ['warn', '80% get a reply. The server is still full.'],
          ['pass', 'The largest server answers every request. But no larger server exists. Vertical scaling has a **hard limit**.']][S.size];
      }
    },
    {
      ch: 'Bigger or more', delta: 'Changed: the web server is now the largest size.', cam: 's1', title: 'The big server stops',
      body: 'SoundShop depends on this one web server.',
      preset: function (S) { S.split = true; S.crowd = true; S.showLoad = true; S.traffic = 1000; S.size = 2; },
      gauges: ['ok', 'load'], gaugesAfter: ['spof'],
      predict: {
        q: 'The server stops during the sale. What do shoppers see?', opts: ['A slower site', 'No site at all', 'An old copy of the site'], ok: 1,
        why: 'No second server can take over. A part whose failure stops everything is a **single point of failure**. One big server gives no **failover**: no other part takes over its work.',
        after: function (S) { S.down1 = true; }
      }
    },
    {
      ch: 'Bigger or more', delta: 'New on the stage: a **second web server**. Both servers are the small size again.', cam: [7.2, 6.4], title: 'Add servers instead',
      body: '**Horizontal scaling** (scale out) means more servers. But Maya\'s browser has one address, so server 2 gets nothing.',
      preset: function (S) { S.split = true; S.crowd = true; S.showLoad = true; S.traffic = 1000; S.n = 2; },
      gauges: ['ok', 'load', 'spof'],
      predict: {
        q: 'Who should choose a server for each request?', opts: ['Maya\'s browser', 'The database', 'A new part in front of the servers'], ok: 2,
        why: 'A **load balancer** is a part in front of the servers. It chooses a server for each request. It arrives in the next step.'
      }
    },
    {
      ch: 'Load balancer', delta: 'New on the stage: the **load balancer**.', title: 'One address, many servers',
      body: 'DNS now gives one address: the load balancer\'s. The load balancer is in front of the servers.',
      preset: function (S) { full(S); S.n = 2; S.traffic = 1000; S.withDns = true; },
      gauges: ['ok', 'load', 'spof'],
      control: { key: 'n', label: 'Web servers', opts: [[2, '2'], [3, '3']] },
      result: function (S) {
        return S.n === 2 ? ['warn', 'Two servers answer 80%. Add one more.']
          : ['pass', 'The load balancer starts using server 3 by itself. Maya still uses one **public IP**: an address that anyone can reach. The servers have **private IPs**: addresses that work only inside the network.'];
      }
    },
    {
      ch: 'Load balancer', delta: 'Changed: evening traffic, 500 requests each second, and a third web server.', cam: [6, 5], title: 'Stop a web server',
      body: 'Three servers share the work.',
      preset: full, gauges: ['ok', 'load', 'spof'],
      control: { key: 'down1', label: 'Web server 1', opts: [[false, 'Running'], [true, 'Stopped']] },
      result: function (S) {
        return S.down1 ? ['pass', 'The load balancer sends everything to servers 2 and 3. The site keeps working. This is failover. The spare servers are **redundancy**. Then you add a new server.']
          : ['info', 'Each server carries about 42% load.'];
      }
    },
    {
      ch: 'Database copies', delta: 'New on the stage: a **replica** database.', cam: [10.4, 6.5], title: 'Writes to one, reads from replicas',
      body: 'The database is still one part: if it stops, the site stops. So it gets a **replica**: a copy of the database.',
      preset: function (S) { full(S); S.reps = 1; S.plainDb = true; },
      onChange: function (S) { if (S.req === 'write') { S.plainDb = false; S.crowdWrites = true; } },
      gauges: ['ok', 'spof'], gaugesIf: function (S) { return S.req === 'write' ? ['lag'] : []; },
      control: { key: 'req', label: 'Maya\'s request', opts: [['read', 'View a product'], ['write', 'Place an order']] },
      result: function (S) {
        return S.req === 'read' ? ['info', 'A read goes to the replica. Most requests are reads, so replicas do most of the work.']
          : ['info', 'A write goes to the **primary**: the one database that takes writes. A copy of the write then travels to the replica. This is **replication**. Until the copy arrives, the replica is **behind**.'];
      }
    },
    {
      ch: 'Database copies', delta: 'New on the stage: a **second replica**.', cam: [10.4, 4.4], title: 'Replicas stop',
      body: 'Reads are shared between two replicas.',
      preset: function (S) { full(S); S.reps = 2; S.crowdWrites = true; },
      gauges: ['ok', 'spof', 'lag'],
      control: { key: 'repUp', label: 'Replicas running', opts: [[2, 'Both'], [1, 'One'], [0, 'None']] },
      result: function (S) {
        return [['warn', 'The primary serves reads for a short time and still takes all writes. New replicas must come soon.'],
          ['pass', 'Reads move to the running replica. A new replica then replaces the stopped one.'],
          ['info', 'Reads alternate between the two replicas. (The book calls the primary "master" and a replica "slave".)']][S.repUp];
      }
    },
    {
      ch: 'Database copies', lateMs: 2600, holdTag: 'copy of order 1,043', delta: 'Changed: order 1,043 has just reached the primary.', cam: [11.2, 5.4], title: 'The primary stops',
      body: 'The copy of order 1,043 is still travelling to the replicas.',
      preset: function (S) { full(S); S.reps = 2; S.crawl = true; live.rows.dbp = 1043; },
      gauges: ['ok', 'spof', 'lag'],
      predict: {
        q: 'The primary stops now. What happens?', opts: ['Writes stop forever', 'A replica becomes the new primary', 'Both replicas accept writes'], ok: 1,
        replayLabel: 'Replay the failure', keepTraffic: true,
        why: 'A replica is **promoted** to primary, and a new replica joins. Until the promotion, writes get no reply. The copy of order 1,043 never reached a replica, so a recovery script must restore the order.',
        after: function (S, api) {
          S.crawl = false; S.primary = 'down'; S.lost = true;
          api.later(2200, function () { S.primary = 'promoted'; api.rerender(); });
          api.later(4600, function () { S.newRep = true; live.rows.rn = live.rows.r1; api.rerender(); });
        }
      }
    },
    {
      ch: 'Recap', delta: 'Changed: the system is repaired. Maya places an order.', title: 'One order through everything',
      body: 'Follow the order through every part.',
      preset: function (S) { full(S); S.reps = 2; S.crowdWrites = true; S.withDns = true; S.req = 'write'; },
      gauges: ['ok', 'load', 'spof', 'lag'],
      predict: {
        q: 'Where does the web server send the order?', opts: ['To a replica', 'To the load balancer', 'To the primary'], ok: 2,
        why: 'Writes go to the primary, and copies of each write go to the replicas. The load balancer is still one part, so it is a single point of failure too. Real systems run two load balancers.'
      }
    },
    {
      ch: 'Recap', title: 'Say it back',
      preset: function (S) { full(S); S.reps = 2; S.crowdWrites = true; S.withDns = true; S.req = 'write'; },
      gauges: ['ok', 'load', 'spof', 'lag'],
      sayback: {
        prompt: 'Answer aloud. An interviewer asks: "Why not one large server? What happens if a web server or the primary stops?"',
        answer: 'One large server has a hard limit and is a single point of failure. The load balancer skips a stopped web server. Writes go to the primary, and a copy of each write goes to the replicas. If the primary stops, a replica is promoted, and missing writes must be recovered with a script.'
      },
      nextLabel: 'Open the free lab'
    },
    {
      ch: 'Free lab', lab: true, title: 'Free lab', body: 'Change anything. Try to make requests fail, then repair the system.',
      preset: function (S) { full(S); S.reps = 2; S.crowdWrites = true; },
      gauges: ['ok', 'load', 'spof', 'lag'],
      controls: [TRAFFIC,
        { key: 'n', label: 'Web servers', opts: [[2, '2'], [3, '3']] },
        { key: 'down1', label: 'Web server 1', opts: [[false, 'Running'], [true, 'Stopped']] },
        { key: 'repUp', label: 'Replicas running', opts: [[2, 'Both'], [1, 'One'], [0, 'None']] },
        { key: 'req', label: 'Maya\'s request', opts: [['read', 'View a product'], ['write', 'Place an order']] }],
      result: function (S, sm) {
        if (sm.answered < 1) return ['fail', 'The web tier is too small: ' + sm.routable.length + (sm.routable.length === 1 ? ' running server answers ' : ' running servers answer ') + pct(sm.answered) + '%.'];
        if (sm.routable.length <= 1) return ['warn', 'Requests are answered, but only one web server is running. If it stops, the site stops.'];
        if (!sm.db.readers.length) return ['warn', 'Requests are answered, but the primary does everything. If it stops, the site stops.'];
        return ['pass', 'Every request is answered. No web server or database can stop the site alone. The load balancer still can.'];
      }
    }
  ];

  return {
    id: 'one-server', traveller: 'Maya\'s request', legendCopy: true, legendAsk: true,
    view: [860, 580], origin: [372, 66], gap: 1300,
    aria: 'A stage of 3D blocks: Maya\'s browser, DNS, a load balancer, web servers and databases. Shapes move along the wires to show requests, replies and copies.',
    initial: initial, reset: reset, sim: sim, scene: scene, maya: maya, crowd: crowd, crowdEvery: crowdEvery,
    liveTick: liveTick, liveTiles: ['lag'], afterRender: afterRender, tiles: tiles, gauge: gauge, steps: steps
  };
})();
