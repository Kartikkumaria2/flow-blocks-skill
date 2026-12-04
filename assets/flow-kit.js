/* SD flow kit: 3D-block stage where things visibly move.
   Shared engine for the system design course. One lesson file supplies the
   state, the scene, the traveller's trip, the crowd's trips and the steps.
   Rules this engine enforces by design:
   - a named traveller loops through its trip in every step;
   - many packets can move at once (crowd, copies), and replies travel back;
   - packets pass behind blocks correctly (hidden while a block covers them);
   - parts can show what is inside them (face text, fill level, chips). */
window.SDFlow = (function () {
  'use strict';
  var U = 44, K = 0.866, NS = 'http://www.w3.org/2000/svg';
  var esc = function (s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var md = function (s) { return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); };
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function mount(root, L) {
    var OX = L.origin[0], OY = L.origin[1];
    var P = function (gx, gy, gz) { return [OX + (gx - gy) * U * K, OY + (gx + gy) * U * 0.5 - (gz || 0) * U]; };
    var poly = function (a) { return a.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); };

    var S = null, stepIx = 0, answered = null, acted = false, shown = false;
    var scene = null, sim = null, pathMap = {}, boxes = [];
    var prevNodes = null, prevWires = null;
    var packets = [], mayaTrip = null, mayaWait = 0, crowdAcc = 0, liveAcc = 0, lastT = 0;
    var paused = reduce, timers = [], stripKey = '';
    // Phone mode: the stage is too wide for a phone, so the view zooms in and follows the action.
    var mq = window.matchMedia ? window.matchMedia('(max-width: 700px)') : null;
    var compact = !!(mq && mq.matches), follow = true, cam = null, lastTrav = null;
    var prevSig = null, lookAt = null, lookMs = 0, vb = [0, 0, L.view[0], L.view[1]], prevTiles = null, toastTimer = null;
    var VW = (L.phoneView || [440, 300])[0], VH = (L.phoneView || [440, 300])[1];
    var total = L.steps.length, counted = L.steps.filter(function (x) { return !x.lab; }).length;

    var store = {
      get: function (k) { try { return JSON.parse(localStorage.getItem(L.id + ':' + k)); } catch (e) { return null; } },
      set: function (k, v) { try { localStorage.setItem(L.id + ':' + k, JSON.stringify(v)); } catch (e) { /* storage may be off */ } }
    };

    var legendHtml =
      '<ul class="sd-legend" aria-label="What the moving shapes mean">' +
      '<li><svg viewBox="0 0 16 16" aria-hidden="true"><circle class="k-req" cx="8" cy="8" r="6"/></svg>request</li>' +
      '<li><svg viewBox="0 0 16 16" aria-hidden="true"><rect class="k-reply" x="2.5" y="2.5" width="11" height="11" rx="2"/></svg>reply</li>' +
      '<li><svg viewBox="0 0 16 16" aria-hidden="true"><circle class="k-err" cx="8" cy="8" r="6"/><path class="k-x" d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2"/></svg>no reply</li>' +
      (L.legendAsk ? '<li><svg viewBox="0 0 16 16" aria-hidden="true"><circle class="k-ask" cx="8" cy="8" r="6.5"/><text class="t-lq" x="8" y="11.2" text-anchor="middle">?</text></svg>lookup</li>' : '') +
      (L.legendCopy ? '<li><svg viewBox="0 0 16 16" aria-hidden="true"><rect class="k-copy" x="3.5" y="3.5" width="9" height="9" transform="rotate(45 8 8)"/></svg>copy</li>' : '') + '</ul>';

    root.innerHTML =
      '<nav class="sd-map" aria-label="Chapters of this lesson"></nav>' +
      '<div class="sd-main">' +
      '<div class="sd-side"><aside class="sd-card"></aside><div class="sd-tiles"></div><div class="sd-legend2">' + legendHtml + '</div></div>' +
      '<section class="sd-stagecol" aria-label="Stage">' +
      '<div class="sd-stagebox"><div class="sd-scroll">' +
      '<svg class="sd-stage" viewBox="0 0 ' + L.view[0] + ' ' + L.view[1] + '" role="img" aria-label="' + esc(L.aria) + '">' +
      '<g class="g-zones"></g><g class="g-wires"></g><g class="g-hot"></g><g class="g-nodes"></g><g class="g-marks"></g><g class="g-pk"></g>' +
      '</svg><div class="sd-toast" aria-hidden="true"></div><p class="sd-rotate">Turn the phone upright for this lesson.</p></div>' +
      '<div class="sd-motion">' +
      '<button type="button" class="sd-btn" id="sd-pause">' + (paused ? 'Play' : 'Pause') + '</button>' +
      '<button type="button" class="sd-btn" id="sd-replay"><span class="lg">Replay ' + esc(L.traveller) + '</span><span class="sm">Replay</span></button>' +
      '<button type="button" class="sd-btn" id="sd-view" aria-pressed="false">Whole stage</button>' +
      legendHtml +
      '</div></div>' +
      '<ol class="sd-strip" aria-label="The trip, leg by leg"></ol>' +
      '</section></div>';

    var fullBox = '0 0 ' + L.view[0] + ' ' + L.view[1];
    var elToast = root.querySelector('.sd-toast');
    var elMap = root.querySelector('.sd-map'), elCard = root.querySelector('.sd-card');
    var svg = root.querySelector('.sd-stage'), elStrip = root.querySelector('.sd-strip'), elTiles = root.querySelector('.sd-tiles');
    var gZ = svg.querySelector('.g-zones'), gW = svg.querySelector('.g-wires'), gH = svg.querySelector('.g-hot');
    var gN = svg.querySelector('.g-nodes'), gM = svg.querySelector('.g-marks'), gPk = svg.querySelector('.g-pk');

    /* ---------- drawing ---------- */
    function chipSvg(text, state, extra) {
      var w = Math.round(text.length * 6.3 + 18);
      return '<g class="chip st-' + state + (extra ? ' ' + extra : '') + '"><rect x="' + (-w / 2) + '" y="-11" width="' + w + '" height="21" rx="10.5"/>' +
        '<text class="t-chip" text-anchor="middle" y="4">' + esc(text) + '</text></g>';
    }
    function faceText(side, corner, h, o) {
      if (!o) return '';
      var m = side === 'left' ? 'matrix(0.866,0.5,0,1,' : 'matrix(0.866,-0.5,0,1,';
      var mid = -(h * U) / 2;
      var out = '<g transform="' + m + corner[0].toFixed(1) + ',' + corner[1].toFixed(1) + ')">';
      if (o.cap) {
        out += '<text class="t-face"' + (o.id ? ' id="tx-' + o.id + '"' : '') + ' x="7" y="' + (mid + 1).toFixed(1) + '">' + esc(o.text) + '</text>';
        out += '<text class="t-cap" x="7" y="' + (mid + 13).toFixed(1) + '">' + esc(o.cap) + '</text>';
      } else {
        out += '<text class="t-tag"' + (o.id ? ' id="tx-' + o.id + '"' : '') + ' x="7" y="' + (mid + 4).toFixed(1) + '">' + esc(o.text) + '</text>';
      }
      return out + '</g>';
    }
    function blockSvg(n, isNew) {
      var w = n.size[0], d = n.size[1], cx = n.at[0], cy = n.at[1];
      var x0 = cx - w / 2, y0 = cy - d / 2, x1 = cx + w / 2, y1 = cy + d / 2;
      var layers = n.layers || [{ h: n.size[2], look: n.look }];
      var H = 0; layers.forEach(function (l) { H += l.h; });
      var out = '<g class="node' + (isNew ? ' is-new' : '') + (n.dim ? ' dim' : '') + (n.off ? ' off' : '') + '" id="n-' + n.id + '">';
      var z = 0;
      layers.forEach(function (ly, k) {
        var zb = z, zt = z + ly.h;
        var A = P(x0, y0, zt), B = P(x1, y0, zt), C = P(x1, y1, zt), D = P(x0, y1, zt);
        var Cb = P(x1, y1, zb), Db = P(x0, y1, zb), Bb = P(x1, y0, zb);
        out += '<g class="ly look-' + (n.off ? 'off' : ly.look) + '" id="n-' + n.id + '-L' + k + '">' +
          '<polygon class="f-left" points="' + poly([D, C, Cb, Db]) + '"/>' +
          '<polygon class="f-right" points="' + poly([B, C, Cb, Bb]) + '"/>' +
          (k === layers.length - 1 ? '<polygon class="f-top" points="' + poly([A, B, C, D]) + '"/>' : '') +
          (ly.tag ? faceText('left', Db, ly.h, { text: ly.tag }) : '') + '</g>';
        z = zt;
      });
      var C0 = P(x1, y1, 0), B0 = P(x1, y0, 0), D0 = P(x0, y1, 0);
      if (n.fill && n.fill.f > 0) {
        var f = Math.min(1, n.fill.f) * H;
        out += '<polygon class="lvl st-' + n.fill.state + '" points="' + poly([C0, B0, P(x1, y0, f), P(x1, y1, f)]) + '"/>';
      }
      if (n.right) out += faceText('right', C0, H, n.right);
      if (n.left) out += faceText('left', D0, H, n.left);
      var T = P(cx, cy, H);
      out += '<text class="t-name" text-anchor="middle" x="' + T[0].toFixed(1) + '" y="' + (T[1] + (n.sub ? 0 : 4)).toFixed(1) + '">' + esc(n.name) + '</text>';
      if (n.sub) out += '<text class="t-sub" text-anchor="middle" x="' + T[0].toFixed(1) + '" y="' + (T[1] + 13).toFixed(1) + '">' + esc(n.sub) + '</text>';
      var A2 = P(x0, y0, H);
      out += '<g class="chipbox" id="chip-' + n.id + '" transform="translate(' + T[0].toFixed(1) + ',' + (A2[1] - 14).toFixed(1) + ')">' +
        (n.chip ? chipSvg(n.chip.text, n.chip.state, n.chip.extra) : '') + '</g>';
      return out + '</g>';
    }

    function render(keep) {
      sim = L.sim(S);
      scene = L.scene(S, sim);
      var nodeIds = {}, wireIds = {};
      // zones
      gZ.innerHTML = (scene.zones || []).map(function (z) {
        var r = z.rect, a = P(r[0], r[1]), b = P(r[2], r[1]), c = P(r[2], r[3]), d = P(r[0], r[3]);
        var t = P(r[0] + 0.15, r[3] - 0.12);
        return '<polygon class="zone" points="' + poly([a, b, c, d]) + '"/>' +
          '<text class="t-zone" transform="matrix(0.866,0.5,-0.866,0.5,' + t[0].toFixed(1) + ',' + t[1].toFixed(1) + ')">' + esc(z.label) + '</text>';
      }).join('');
      // wires
      gW.innerHTML = (scene.wires || []).map(function (w) {
        wireIds[w.id] = 1;
        var isNew = prevWires && !prevWires[w.id];
        return '<polyline class="wire kind-' + (w.kind || 'net') + (w.dim ? ' dim' : '') + (isNew ? ' is-new' : '') + '" points="' +
          poly(w.pts.map(function (p) { return P(p[0], p[1]); })) + '"/>';
      }).join('');
      // nodes, back to front
      var ns = scene.nodes.slice().sort(function (a, b) { return (a.at[0] + a.at[1]) - (b.at[0] + b.at[1]); });
      gN.innerHTML = ns.map(function (n) { nodeIds[n.id] = 1; return blockSvg(n, prevNodes && !prevNodes[n.id]); }).join('');
      gM.innerHTML = (scene.marks || []).map(function (m) {
        var p = P(m.at[0], m.at[1]);
        return '<g transform="translate(' + p[0].toFixed(1) + ',' + (p[1] - 12).toFixed(1) + ')">' + chipSvg(m.text, m.state) + '</g>';
      }).join('');
      // phone window: look first at the part that is new, or that just changed state
      var sig = {}, fresh = null, changed = null;
      scene.nodes.forEach(function (n) {
        sig[n.id] = (n.off ? 'off' : 'on') + '|' + n.name;
        if (prevSig && !(n.id in prevSig)) fresh = fresh || n;
        else if (prevSig && prevSig[n.id] !== sig[n.id]) changed = changed || n;
      });
      var look = fresh || changed;
      if (look && !keep) { lookAt = P(look.at[0], look.at[1], (look.size[2] || 1) / 2); lookMs = 1700; }
      prevSig = sig;
      prevNodes = nodeIds; prevWires = wireIds;
      // geometry for packets
      boxes = scene.nodes.map(function (n) {
        var H = 0; (n.layers || [{ h: n.size[2] }]).forEach(function (l) { H += l.h; });
        return [n.at[0] - n.size[0] / 2, n.at[1] - n.size[1] / 2, n.at[0] + n.size[0] / 2, n.at[1] + n.size[1] / 2, H];
      });
      pathMap = {};
      Object.keys(scene.paths || {}).forEach(function (id) {
        var g = [], last = null;
        scene.paths[id].forEach(function (p) { if (!last || last[0] !== p[0] || last[1] !== p[1]) { g.push(p); last = p; } });
        pathMap[id] = g;
      });
      if (keep) packets.slice().forEach(function (p) { if (p.who === 'mcopy') kill(p); });
      else { clearPackets(); mayaWait = 300; crowdAcc = 0; }
      renderTiles();
      if (L.afterRender) L.afterRender(S, api, sim);
    }

    function hidden(gx, gy) {
      for (var i = 0; i < boxes.length; i++) {
        var b = boxes[i];
        var lo = Math.max(b[0] - gx, b[1] - gy, 0), hi = Math.min(b[2] - gx, b[3] - gy, b[4]);
        if (lo <= hi) return true;
      }
      return false;
    }

    /* ---------- packets ---------- */
    function clearPackets() {
      packets.forEach(function (p) { if (p.el.parentNode) p.el.parentNode.removeChild(p.el); });
      packets = []; mayaTrip = null; gH.innerHTML = ''; setStrip(-1);
    }
    function kill(pk) {
      if (pk.el.parentNode) pk.el.parentNode.removeChild(pk.el);
      var i = packets.indexOf(pk); if (i >= 0) packets.splice(i, 1);
    }
    function shapeSvg(kind, big) {
      var r = big ? 7.5 : 3.8;
      if (kind === 'reply') return '<rect class="shape k-reply" x="' + (-r) + '" y="' + (-r) + '" width="' + (2 * r) + '" height="' + (2 * r) + '" rx="' + (big ? 2.5 : 1.2) + '"/>';
      if (kind === 'copy') return '<rect class="shape k-copy" x="' + (-r * 0.85) + '" y="' + (-r * 0.85) + '" width="' + (1.7 * r) + '" height="' + (1.7 * r) + '" transform="rotate(45)"/>';
      if (kind === 'err') {
        var a = r * 0.45;
        return '<circle class="shape k-err" r="' + r + '"/><path class="k-x" d="M' + (-a) + ' ' + (-a) + 'L' + a + ' ' + a + 'M' + a + ' ' + (-a) + 'L' + (-a) + ' ' + a + '"/>';
      }
      if (kind === 'ask') return '<circle class="shape k-ask" r="' + r + '"/>' + (big ? '<text class="t-q" text-anchor="middle" y="4">?</text>' : '');
      return '<circle class="shape k-req" r="' + r + '"/>';
    }
    function spawn(legs, who) {
      if (!legs || !legs.length || packets.length > 90) return null;
      var el = document.createElementNS(NS, 'g');
      el.setAttribute('class', 'pk who-' + who);
      gPk.appendChild(el);
      var pk = { who: who, legs: legs, i: -1, el: el, state: 'idle', big: who === 'maya' || who === 'mcopy' };
      packets.push(pk);
      nextLeg(pk);
      return pk;
    }
    function nextLeg(pk) {
      for (;;) {
        pk.i++;
        if (pk.i >= pk.legs.length && pk.legs.loop) pk.i = 0;
        if (pk.i >= pk.legs.length) {
          kill(pk);
          if (pk.who === 'maya') { mayaTrip = null; mayaWait = L.gap || 1300; gH.innerHTML = ''; }
          return;
        }
        var lg = pk.legs[pk.i];
        if (pk.who === 'maya' && lg.sayIx != null) setStrip(lg.sayIx);
        if (lg.stay) {
          pk.state = 'work'; pk.workLeft = lg.work || 400; pk.el.style.opacity = 0;
          if (lg.pulse) pulse(lg.pulse[0], lg.pulse[1]);
          if (pk.who === 'maya') gH.innerHTML = '';
          return;
        }
        var g = pathMap[lg.wire];
        if (!g || g.length < 2) continue;
        if (lg.rev) g = g.slice().reverse();
        var s = g.map(function (p) { return P(p[0], p[1]); });
        var cum = [0];
        for (var i = 1; i < s.length; i++) cum.push(cum[i - 1] + Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]));
        pk.g = g; pk.s = s; pk.cum = cum; pk.len = cum[cum.length - 1];
        pk.d = (lg.from || 0) * pk.len;
        pk.end = (lg.until != null ? lg.until : 1) * pk.len;
        pk.speed = lg.speed || (pk.who === 'maya' ? 180 : (lg.kind === 'copy' ? 120 : 235));
        pk.lane = (lg.kind === 'req' || lg.kind === 'ask') ? -4 : (lg.kind === 'copy' ? 0 : 4);
        var inner = shapeSvg(lg.kind, pk.big);
        if (lg.tag) {
          var w = Math.round(lg.tag.length * 6.4 + 16);
          inner += '<g class="tag"><rect x="' + (-w / 2) + '" y="-33" width="' + w + '" height="20" rx="5"/>' +
            '<text class="t-tagp" text-anchor="middle" y="-19">' + esc(lg.tag) + '</text></g>';
        }
        pk.el.innerHTML = inner;
        pk.tagEl = lg.tag ? pk.el.querySelector('.tag') : null; pk.tagW = lg.tag ? w : 0;
        pk.el.setAttribute('data-kind', lg.kind);
        pk.state = 'move';
        if (pk.who === 'maya') gH.innerHTML = '<polyline class="hot k-' + lg.kind + '" points="' + poly(s) + '"/>';
        place(pk);
        return;
      }
    }
    function place(pk) {
      var d = Math.min(pk.d, pk.len), i = 1;
      while (i < pk.cum.length - 1 && pk.cum[i] < d) i++;
      var seg = pk.cum[i] - pk.cum[i - 1], t = seg > 0 ? (d - pk.cum[i - 1]) / seg : 0;
      var x = pk.s[i - 1][0] + (pk.s[i][0] - pk.s[i - 1][0]) * t, y = pk.s[i - 1][1] + (pk.s[i][1] - pk.s[i - 1][1]) * t;
      var gx = pk.g[i - 1][0] + (pk.g[i][0] - pk.g[i - 1][0]) * t, gy = pk.g[i - 1][1] + (pk.g[i][1] - pk.g[i - 1][1]) * t;
      pk.el.setAttribute('transform', 'translate(' + x.toFixed(1) + ',' + (y - 9 + pk.lane).toFixed(1) + ')');
      pk.pos = [x, y - 9];
      if (pk.tagEl) {   // keep the label inside the visible window: slide it sideways, or put it under the shape near the top edge
        var half = pk.tagW / 2 + 4, dx = 0;
        if (x - half < vb[0]) dx = vb[0] - (x - half); else if (x + half > vb[0] + vb[2]) dx = vb[0] + vb[2] - (x + half);
        var dy = (y - 9 - 36 < vb[1]) ? 46 : 0;
        pk.tagEl.setAttribute('transform', 'translate(' + dx.toFixed(1) + ',' + dy + ')');
      }
      pk.el.style.opacity = hidden(gx, gy) ? 0 : 1;
    }
    function pulse(id, layer) {
      var el = svg.querySelector('#n-' + id + (layer != null ? '-L' + layer : ''));
      if (!el) return;
      el.classList.remove('pulse');
      void el.getBoundingClientRect();
      el.classList.add('pulse');
    }
    function setStrip(ix) {
      var items = elStrip.children;
      for (var i = 0; i < items.length; i++) items[i].className = i === ix ? 'on' : (ix >= 0 && i < ix ? 'done' : '');
    }
    function buildStrip(legs) {
      var says = [], ix = -1;
      legs.forEach(function (lg) { if (lg.say) { says.push(lg.say); ix++; } lg.sayIx = ix >= 0 ? ix : null; });
      var key = says.join('|');
      if (key !== stripKey) {
        stripKey = key;
        elStrip.innerHTML = says.map(function (t, i) { return '<li><span class="n">' + (i + 1) + '</span>' + esc(t) + '</li>'; }).join('');
      }
      elStrip.hidden = !says.length;
    }

    var api = {
      pulse: pulse,
      spawn: spawn,
      setText: function (id, text) { var el = svg.querySelector('#tx-' + id); if (el) el.textContent = text; },
      setChip: function (id, text, state, extra) {
        var el = svg.querySelector('#chip-' + id);
        if (el) el.innerHTML = text ? chipSvg(text, state || 'info', extra) : '';
      },
      setTile: function (key, state, text) {
        var el = elTiles.querySelector('[data-tile="' + key + '"]');
        if (!el) return;
        el.className = 'sd-tile st-' + state;
        el.querySelector('.v').textContent = text;
      },
      later: function (ms, fn) { timers.push({ t: ms, fn: fn }); },
      rerender: function () { render(true); renderCard(); },
      state: function () { return S; }
    };

    function tick(now) {
      var dt = Math.min(60, now - (lastT || now)); lastT = now;
      if (!paused && S) {
        // traveller
        if (!mayaTrip) {
          mayaWait -= dt;
          if (mayaWait <= 0) {
            var legs = (L.trip || L.maya)(S, sim, api);
            if (legs && legs.length) { buildStrip(legs); mayaTrip = spawn(legs, 'maya'); }
            else { buildStrip([]); mayaWait = 400; }
          }
        }
        // crowd
        var every = L.crowdEvery ? L.crowdEvery(S, sim) : 0;
        if (every > 0) {
          crowdAcc += dt;
          while (crowdAcc >= every) { crowdAcc -= every; spawn(L.crowd(S, sim, api), 'crowd'); }
        }
        // move
        var list = packets.slice();
        for (var i = 0; i < list.length; i++) {
          var pk = list[i], lg = pk.legs[pk.i];
          if (!lg) continue;
          if (pk.state === 'work') {
            pk.workLeft -= dt;
            if (pk.workLeft <= 0) nextLeg(pk);
          } else if (pk.state === 'move') {
            if (lg.slowTo) { pk.d += (pk.end - pk.d) * Math.min(1, lg.slowTo * dt / 1000); place(pk); continue; }
            pk.d += pk.speed * dt / 1000;
            if (pk.d >= pk.end) {
              if (lg.to && pk.big && !lg.quiet) pulse(lg.to, lg.layer);
              if (lg.onArrive) lg.onArrive(api);
              if (lg.work === 0) { nextLeg(pk); continue; }
              pk.state = 'work';
              pk.workLeft = lg.work != null ? lg.work : (pk.who === 'maya' ? 260 : 40);
              pk.el.style.opacity = 0;
            } else place(pk);
          }
        }
        if (timers.length) {
          var due = [];
          timers = timers.filter(function (tm) { tm.t -= dt; if (tm.t <= 0) { due.push(tm); return false; } return true; });
          due.forEach(function (tm) { tm.fn(); });
        }
        liveAcc += dt;
        if (liveAcc > 200) { liveAcc = 0; if (L.liveTick) L.liveTick(S, sim, api); }
      }
      applyView(dt);
      requestAnimationFrame(tick);
    }

    /* ---------- panel ---------- */
    function renderTiles() {
      var st = L.steps[stepIx];
      var keys = (st.gauges || []).slice();
      if (answered != null && st.gaugesAfter) keys = keys.concat(st.gaugesAfter);
      if (st.gaugesIf) keys = keys.concat(st.gaugesIf(S));
      elTiles.innerHTML = L.tiles.filter(function (t) { return keys.indexOf(t[0]) >= 0; }).map(function (t) {
        var g = L.gauge(t[0], S, sim);
        return '<div class="sd-tile st-' + g[0] + '" data-tile="' + t[0] + '"><span class="k">' + esc(t[1]) + '</span><span class="v">' + esc(g[1]) + '</span></div>';
      }).join('');
      elTiles.hidden = !keys.length;
      var now = {}, notes = [];
      L.tiles.forEach(function (t) {
        if (keys.indexOf(t[0]) < 0) return;
        var g = L.gauge(t[0], S, sim); now[t[0]] = g[0] + '|' + g[1];
        if (prevTiles && prevTiles[t[0]] !== now[t[0]] && !(L.liveTiles && L.liveTiles.indexOf(t[0]) >= 0 && prevTiles[t[0]])) notes.push('<div class="st-' + g[0] + '"><span class="k">' + esc(t[1]) + '</span> <span class="v">' + esc(g[1]) + '</span></div>');
      });
      prevTiles = now;
      if (notes.length && compact) {
        elToast.innerHTML = notes.slice(0, 2).join(''); elToast.classList.add('on');
        clearTimeout(toastTimer); toastTimer = setTimeout(function () { elToast.classList.remove('on'); }, 3200);
      }
    }
    function segHtml(c, ci) {
      return '<div class="sd-control"><span class="sd-clabel" id="cl-' + ci + '">' + esc(c.label) + '</span>' +
        '<div class="sd-seg" role="group" aria-labelledby="cl-' + ci + '">' + c.opts.map(function (o, oi) {
          var on = S[c.key] === o[0];
          return '<button type="button" id="ctl-' + ci + '-' + oi + '" data-ci="' + ci + '" data-oi="' + oi + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : '') + '>' + esc(o[1]) + '</button>';
        }).join('') + '</div></div>';
    }
    function controlsOf(st) { return st.controls || (st.control ? [st.control] : []); }
    function renderCard() {
      var st = L.steps[stepIx], h = '';
      h += '<p class="sd-count">' + (st.lab ? 'Free lab · no steps, no order' : 'Step ' + (stepIx + 1) + ' of ' + counted + ' · ' + esc(st.ch)) + '</p>';
      if (st.delta) h += '<p class="sd-delta">' + md(st.delta) + '</p>';
      h += '<h2>' + md(st.title) + '</h2>';
      if (st.body) h += '<p class="sd-body">' + md(st.body) + '</p>';
      if (st.predict) {
        var p = st.predict;
        h += '<p class="sd-q">' + md(p.q) + '</p><div class="sd-opts">' + p.opts.map(function (o, i) {
          var cls = answered == null ? '' : (i === p.ok ? ' right' : (i === answered ? ' wrong' : ' rest'));
          return '<button type="button" id="opt-' + i + '" class="sd-opt' + cls + '" data-opt="' + i + '"' + (answered != null ? ' disabled' : '') + '>' + md(o) + '</button>';
        }).join('') + '</div>';
        if (answered != null) h += '<p class="sd-result st-' + (answered === p.ok ? 'pass' : 'info') + '"><strong>' + (answered === p.ok ? 'Correct.' : 'Not quite.') + '</strong> ' + md(p.why) + '</p>';
        if (answered != null && p.replayLabel) h += '<button type="button" class="sd-btn wide" id="sd-again">' + esc(p.replayLabel) + '</button>';
      }
      controlsOf(st).forEach(function (c, ci) { h += segHtml(c, ci); });
      if (st.result) {
        var r = st.result(S, sim); h += '<p class="sd-result st-' + r[0] + '">' + md(r[1]) + '</p>';
        if (!acted && !st.controls) h += '<p class="sd-hint">Change it and watch the stage.</p>';
      }
      if (st.sayback) {
        h += '<p class="sd-q">' + md(st.sayback.prompt) + '</p>';
        if (!shown) h += '<button type="button" class="sd-btn wide" id="sd-show">Show a model answer</button>';
        else {
          var mark = store.get('mark');
          h += '<p class="sd-result st-info">' + md(st.sayback.answer) + '</p><div class="sd-control"><span class="sd-clabel" id="cl-mark">How did it go?</span><div class="sd-seg" role="group" aria-labelledby="cl-mark">' +
            ['Said it', 'Partly', 'Could not'].map(function (m, i) { return '<button type="button" id="mark-' + i + '" data-mark="' + i + '" aria-pressed="' + (mark === i) + '"' + (mark === i ? ' class="on"' : '') + '>' + m + '</button>'; }).join('') + '</div></div>';
        }
      }
      h += '<div class="sd-nav"><button type="button" class="sd-btn" id="sd-back"' + (stepIx === 0 ? ' disabled' : '') + '>Back</button>' +
        '<button type="button" class="sd-btn primary" id="sd-next"' + (stepIx === total - 1 ? ' disabled' : '') + '>' + (st.nextLabel || 'Next') + '</button></div>';
      elCard.innerHTML = h;
    }
    function renderMap() {
      var chs = [], cur = null;
      L.steps.forEach(function (st, i) {
        if (!cur || cur.name !== st.ch) { cur = { name: st.ch, steps: [] }; chs.push(cur); }
        cur.steps.push(i);
      });
      elMap.innerHTML = '<ol>' + chs.map(function (c) {
        var on = c.steps.indexOf(stepIx) >= 0, done = c.steps[c.steps.length - 1] < stepIx;
        return '<li class="' + (on ? 'on' : done ? 'done' : '') + '"><button type="button" class="nm" data-go="' + c.steps[0] + '">' + esc(c.name) + '</button><span class="dots">' + c.steps.map(function (i) {
          return '<button type="button" id="dot-' + i + '" data-go="' + i + '" class="' + (i === stepIx ? 'on' : i < stepIx ? 'done' : '') + '" aria-label="Step ' + (i + 1) + ': ' + esc(L.steps[i].title) + '"' + (i === stepIx ? ' aria-current="step"' : '') + '></button>';
        }).join('') + '</span></li>';
      }).join('') + '</ol>';
    }

    function camTarget() {
      var st = L.steps[stepIx], c = typeof st.cam === 'function' ? st.cam(S, answered) : st.cam;
      if (Array.isArray(c)) return P(c[0], c[1]);
      if (typeof c === 'string' && c !== 'traveller' && scene) {
        for (var i = 0; i < scene.nodes.length; i++) if (scene.nodes[i].id === c) { var n = scene.nodes[i]; return P(n.at[0], n.at[1], (n.size[2] || 1) / 2); }
      }
      for (var j = 0; j < packets.length; j++) if (packets[j].who === 'mcopy' && packets[j].tagEl && packets[j].pos) return packets[j].pos;   // a labelled copy is the thing to watch
      if (mayaTrip && mayaTrip.pos) lastTrav = mayaTrip.pos;
      if (lastTrav) return lastTrav;
      var home = scene && scene.nodes[0]; return home ? P(home.at[0], home.at[1]) : [L.view[0] / 2, L.view[1] / 2];
    }
    function applyView(dt) {
      if (!compact || !follow) {
        if (svg.getAttribute('viewBox') !== fullBox) svg.setAttribute('viewBox', fullBox);
        vb = [0, 0, L.view[0], L.view[1]]; elStrip.classList.remove('away'); return;
      }
      if (lookMs > 0 && dt != null) lookMs -= dt;
      var t = lookMs > 0 && lookAt ? lookAt : camTarget();
      if (!cam || dt == null) cam = t.slice();
      else if (reduce) {   // reduced motion: no glide; cut to the target when it leaves the middle of the window
        if (Math.abs(t[0] - cam[0]) > VW * 0.32 || Math.abs(t[1] - cam[1]) > VH * 0.32) cam = t.slice();
      } else { var k = Math.min(1, dt * 0.0035); cam[0] += (t[0] - cam[0]) * k; cam[1] += (t[1] - cam[1]) * k; }
      var x = Math.max(0, Math.min(L.view[0] - VW, cam[0] - VW / 2)), y = Math.max(0, Math.min(L.view[1] - VH, cam[1] - VH / 2));
      vb = [x, y, VW, VH];
      svg.setAttribute('viewBox', x.toFixed(1) + ' ' + y.toFixed(1) + ' ' + VW + ' ' + VH);
      // the caption says so when the traveller is outside the window
      var tp = mayaTrip && mayaTrip.pos, away = !!(tp && mayaTrip.state === 'move' && (tp[0] < x || tp[0] > x + VW || tp[1] < y || tp[1] > y + VH));
      elStrip.classList.toggle('away', away);
    }
    function sizeSticky() {
      var col = root.querySelector('.sd-stagecol');
      document.documentElement.style.scrollPaddingTop = compact && col ? (col.offsetHeight + 8) + 'px' : '';
    }
    function resume() {
      if (paused && !reduce) { paused = false; var pb = root.querySelector('#sd-pause'); if (pb) pb.textContent = 'Pause'; }
    }

    function goStep(i, quiet) {
      stepIx = Math.max(0, Math.min(total - 1, i));
      timers = [];
      answered = null; acted = false; shown = false;
      if (L.reset) L.reset();
      S = L.initial();
      var st = L.steps[stepIx];
      if (st.preset) st.preset(S);
      S.ans = null;
      stripKey = '~'; lastTrav = null; resume();
      render(); renderCard(); renderMap();
      store.set('step', stepIx);
      if (compact && !quiet) { var mn = root.querySelector('.sd-main'); window.scrollTo(0, Math.round(mn.getBoundingClientRect().top + window.scrollY)); }
      if (!quiet) { var h2 = elCard.querySelector('h2'); if (h2) { h2.setAttribute('tabindex', '-1'); h2.focus({ preventScroll: true }); } }
    }

    root.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      var st = L.steps[stepIx];
      if (b.dataset.go != null) return goStep(+b.dataset.go);
      if (b.id === 'sd-next') return goStep(stepIx + 1);
      if (b.id === 'sd-back') return goStep(stepIx - 1);
      if (b.id === 'sd-pause') { paused = !paused; b.textContent = paused ? 'Play' : 'Pause'; return; }
      if (b.id === 'sd-replay') { if (mayaTrip) kill(mayaTrip); mayaTrip = null; gH.innerHTML = ''; setStrip(-1); mayaWait = 0; if (paused) { paused = false; root.querySelector('#sd-pause').textContent = 'Pause'; } return; }
      if (b.id === 'sd-view') { follow = !follow; b.textContent = follow ? 'Whole stage' : 'Follow'; b.setAttribute('aria-pressed', String(!follow)); applyView(); return; }
      if (b.id === 'sd-show') { shown = true; renderCard(); return; }
      if (b.id === 'sd-again' && st.predict && answered != null) {
        timers = [];
        if (L.reset) L.reset();
        S = L.initial(); if (st.preset) st.preset(S); S.ans = answered;
        if (st.predict.after) st.predict.after(S, api);
        render(!!st.predict.keepTraffic); renderCard();
        var ag = elCard.querySelector('#sd-again'); if (ag) ag.focus({ preventScroll: true });
        return;
      }
      if (b.dataset.mark != null) { store.set('mark', +b.dataset.mark); renderCard(); return; }
      if (b.dataset.opt != null && st.predict && answered == null) {
        answered = +b.dataset.opt; S.ans = answered; resume();
        if (st.predict.after) st.predict.after(S, api);
        render(!!st.predict.keepTraffic); renderCard(); return;
      }
      if (b.dataset.ci != null) {
        var c = controlsOf(st)[+b.dataset.ci], v = c.opts[+b.dataset.oi][0];
        if (S[c.key] === v) return;
        S[c.key] = v; acted = true; resume();
        if (st.onChange) st.onChange(S, api);
        render(); renderCard();
        var again = elCard.querySelector('#ctl-' + b.dataset.ci + '-' + b.dataset.oi); if (again) again.focus({ preventScroll: true });
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      var t = e.target && e.target.tagName;
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
      if (e.key === 'ArrowRight') goStep(stepIx + 1);
      else if (e.key === 'ArrowLeft') goStep(stepIx - 1);
    });

    var saved = store.get('step');
    goStep(typeof saved === 'number' && saved < total ? saved : 0, true);
    if (mq) {
      var onMq = function () { compact = mq.matches; cam = null; applyView(); sizeSticky(); };
      if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
    }
    applyView(); sizeSticky();
    window.addEventListener('resize', sizeSticky);
    requestAnimationFrame(tick);

    return {
      nodePos: function (id) { for (var i = 0; i < scene.nodes.length; i++) if (scene.nodes[i].id === id) return P(scene.nodes[i].at[0], scene.nodes[i].at[1]); return null; },
      view: function () { return svg.getAttribute('viewBox').split(' ').map(Number); },
      trav: function () { return mayaTrip && mayaTrip.pos && mayaTrip.state === 'move' && mayaTrip.el.style.opacity !== '0' ? mayaTrip.pos : null; },
      compact: function () { return compact; },
      go: goStep, api: api, step: function () { return stepIx; }, packets: function () { return packets.length; }, setPaused: function (v) { paused = v; } };
  }

  return { mount: mount };
})();
