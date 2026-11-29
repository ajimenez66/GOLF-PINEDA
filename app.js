/* Golf Pineda — interfaz y funciones de campo */
(function () {
  'use strict';
  const C = window.Core;
  let COURSE = C.PINEDA;
  const KEY = 'golfpineda.v1';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (x, d) => (x == null || isNaN(x) ? '–' : (d ? Number(x).toFixed(d) : String(Math.round(x))).replace('.', ','));
  const fmt1 = (x) => (x == null ? '–' : String(C.r1(x)).replace('.', ','));
  const today = () => new Date().toISOString().slice(0, 10);
  const uid = () => Math.random().toString(36).slice(2, 10);

  // ---------------- Estado ----------------
  let S;
  function defaultState() {
    return {
      v: 1,
      players: [{ id: 'p1', name: 'Alfredo', index: 20.3, sex: 'M', tee: 'amarillas', primary: true, clubs: Object.assign({}, C.DEFAULT_CLUBS), shots: [], recResults: [], records: [], indexHistory: [{ date: today(), index: 20.3, official: true }] }],
      courses: JSON.parse(JSON.stringify(C.COURSES)), courseId: 'pineda', geos: {},
      rounds: [],
      current: null,
      settings: { narrator: 'completo', autoHole: true, allowance: 0.95, preferTeeClub: false, windAgainst: 0.01, windFavor: 0.005, competition: false, elevation: true },
      practice: { club: 'Hierro 7', start: null, lie: 'calle', pid: 'p1' },
      view: 'home'
    };
  }
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const s = Object.assign(defaultState(), JSON.parse(raw));
        if (s.geo && !Object.keys(s.geos).length) { s.geos = { pineda: s.geo }; } delete s.geo;
        C.COURSES.forEach((bc) => { if (!s.courses.find((c) => c.id === bc.id)) s.courses.push(JSON.parse(JSON.stringify(bc))); });
        if (s.ratings) { const pc = s.courses.find((c) => c.id === 'pineda'); Object.keys(s.ratings).forEach((t) => Object.keys(s.ratings[t]).forEach((sx) => { if (pc.tees[t]) pc.tees[t].rating[sx] = s.ratings[t][sx]; })); delete s.ratings; }
        s.settings = Object.assign(defaultState().settings, s.settings);
        return s;
      }
    } catch (e) {}
    return defaultState();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { toast('No se pudo guardar en el móvil (memoria llena).'); } }
  S = load();
  const UI = { pos: null, watch: null, wake: null, listening: false, mapTap: null, sheet: null, heard: '', lastTeeWarn: {}, undo: [] };

  const player = (id) => S.players.find((p) => p.id === id);
  const primary = () => S.players.find((p) => p.primary) || S.players[0];
  const round = () => S.rounds.find((r) => r.id === S.current) || null;
  function syncCourse() {
    let id = S.courseId || 'pineda';
    const r = round(); if (r) id = r.course;
    if ((S.view === 'summary' || S.view === 'card') && !r && UI.viewRound) { const vr = S.rounds.find((x) => x.id === UI.viewRound); if (vr) id = vr.course; }
    COURSE = S.courses.find((c) => c.id === id) || S.courses[0];
  }
  function GEO() { S.geos[COURSE.id] = S.geos[COURSE.id] || { holes: {}, features: [], osmDate: null }; return S.geos[COURSE.id]; }
  const courseName = (id) => { const c = S.courses.find((x) => x.id === id); return c ? c.name : id; };
  const teeM = (tee, h) => (COURSE.tees[tee] && COURSE.tees[tee].m && COURSE.tees[tee].m[h - 1]) || null;
  function rating(tee, sex) {
    const t = COURSE.tees[tee];
    const rt = t && t.rating && t.rating[sex];
    return rt && rt.cr && rt.slope ? rt : null;
  }
  function courseWithRatings() {
    return COURSE;
  }
  function estIndex(p) {
    const low = Math.min(...p.indexHistory.filter((h) => h.official && (Date.now() - new Date(h.date)) < 365 * 864e5).map((h) => h.index).concat([p.index]));
    const r = C.computeIndex(p.records || [], { lowIndex: isFinite(low) ? low : null });
    return r ? r.index : null;
  }

  // ---------------- Utilidades UI ----------------
  let toastT;
  function toast(msg, ms) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    document.body.appendChild(el); clearTimeout(toastT); toastT = setTimeout(() => el.remove(), ms || 3500);
  }
  function speak(text, force) {
    if (!force && S.settings.narrator === 'off') return;
    try {
      if (!('speechSynthesis' in window)) return;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'es-ES'; u.rate = 1.02;
      const vs = speechSynthesis.getVoices().filter((v) => /^es(-|_)ES/i.test(v.lang));
      if (vs.length) u.voice = vs.find((v) => /monica|lucia|paulina|google/i.test(v.name)) || vs[0];
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function narr(text, level) { // level: 'hole' | 'score' | 'final'
    const m = S.settings.narrator;
    if (m === 'off') return;
    if (m === 'final' && level !== 'final') return;
    speak(text);
  }

  // ---------------- GPS ----------------
  function startGPS() {
    if (UI.watch != null || !navigator.geolocation) return;
    UI.watch = navigator.geolocation.watchPosition((p) => {
      UI.pos = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
      onPosition();
    }, (err) => { if (err.code === 1) toast('Permite la ubicación para ver distancias.'); }, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  }
  function stopGPS() { if (UI.watch != null) { navigator.geolocation.clearWatch(UI.watch); UI.watch = null; } }
  async function wake(on) {
    try {
      if (on && 'wakeLock' in navigator) { UI.wake = await navigator.wakeLock.request('screen'); }
      else if (!on && UI.wake) { UI.wake.release(); UI.wake = null; }
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { save(); return; }
    if (S.current && round()) { wake(true); stopGPS(); startGPS(); if (['home', 'setup', 'summary'].includes(S.view)) { S.view = 'play'; } render(); }
  });
  window.addEventListener('pagehide', () => save());

  // ---------------- Geometría del campo ----------------
  function holeGeo(h) {
    const g = GEO().holes[h] || {};
    const m = g.manual || {};
    const green = {};
    green.poly = g.greenPoly || null;
    green.center = m.center || (g.greenPoly ? C.centroid(g.greenPoly) : null) || g.greenEnd || null;
    green.front = m.front || null; green.back = m.back || null;
    green.pin = g.pin || null;
    const tee = m.tee || g.tee || null;
    return { green, tee, line: g.line || null, hasGreen: !!green.center };
  }
  function pinFor(h) { const r = round(); return r && r.pins && r.pins[h]; }
  // Distancias desde una posición
  function distancesFrom(pos, h) {
    const hg = holeGeo(h);
    if (!pos || !hg.hasGreen) return null;
    const g = hg.green;
    let front = null, back = null, center;
    if (g.front && g.back) { front = C.haversine(pos, g.front); back = C.haversine(pos, g.back); center = C.haversine(pos, g.center); }
    else { const d = C.greenDistances(pos, { poly: g.poly, center: g.center }); front = d.front; back = d.back; center = d.center; }
    let target = center, pinLabel = 'centro';
    const pin = pinFor(h);
    if (pin && pin.lat) { target = C.haversine(pos, pin); pinLabel = 'bandera'; }
    else if (pin && typeof pin === 'string') {
      const depth = front != null && back != null ? back - front : 20;
      const f = front != null ? front : center - depth / 2;
      target = pin === 'delante' ? f + depth * 0.25 : pin === 'detras' ? f + depth * 0.75 : center;
      pinLabel = pin === 'delante' ? 'bandera delante' : pin === 'detras' ? 'bandera detrás' : 'bandera centro';
    } else if (g.pin) { target = C.haversine(pos, g.pin); pinLabel = 'bandera'; }
    return { front, center, back, target, pinLabel };
  }
  function hazardsList(h) {
    if (!UI.pos) return [];
    const hg = holeGeo(h); const pin = pinFor(h);
    const tgt = pin && pin.lat ? pin : hg.green.pin || hg.green.center; if (!tgt) return [];
    return C.hazardsAhead(UI.pos, tgt, GEO().features, 30);
  }
  function holeBearing(h) {
    const hg = holeGeo(h);
    if (hg.tee && hg.green.center) return C.bearing(hg.tee, hg.green.center);
    if (hg.line && hg.line.length > 1) return C.bearing(hg.line[0], hg.line[hg.line.length - 1]);
    return null;
  }

  // Descarga OpenStreetMap
  async function downloadOSM() {
    if (!COURSE.center) { toast('Primero define el centro del campo (Centro = mi ubicación).'); return; }
    toast('Descargando el campo de OpenStreetMap…', 8000);
    const c = COURSE.center;
    const q = `[out:json][timeout:30];(way["golf"](around:${COURSE.radius || 1300},${c.lat},${c.lng});node["golf"="pin"](around:${COURSE.radius || 1300},${c.lat},${c.lng});way["natural"="water"](around:${COURSE.radius || 1300},${c.lat},${c.lng});way["leisure"="golf_course"](around:${COURSE.radius || 1300},${c.lat},${c.lng}););out geom;`;
    try {
      const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const pt = (g) => ({ lat: +g.lat.toFixed(6), lng: +g.lon.toFixed(6) });
      const features = []; const holes = []; const greens = []; const pins = []; const tees = [];
      data.elements.forEach((el) => {
        const t = el.tags || {};
        if (el.type === 'node' && t.golf === 'pin') { pins.push({ lat: el.lat, lng: el.lon, ref: t.ref }); return; }
        if (!el.geometry) return;
        const geom = el.geometry.map(pt);
        if (t.golf === 'hole') holes.push({ ref: parseInt(t.ref, 10), par: t.par, geom });
        else if (t.golf === 'green') { greens.push(geom); features.push({ k: 'green', g: geom }); }
        else if (t.golf === 'tee') { tees.push(geom); features.push({ k: 'tee', g: geom }); }
        else if (t.golf === 'fairway') features.push({ k: 'fairway', g: geom });
        else if (t.golf === 'bunker') features.push({ k: 'bunker', g: geom });
        else if (t.golf === 'water_hazard' || t.golf === 'lateral_water_hazard' || t.natural === 'water') features.push({ k: 'water', g: geom });
        else if (t.golf === 'rough') features.push({ k: 'rough', g: geom });
      });
      let found = 0;
      holes.forEach((ho) => {
        if (!ho.ref || ho.ref < 1 || ho.ref > 18) return;
        const end = ho.geom[ho.geom.length - 1];
        let gp = greens.find((g) => C.pointInPoly(end, g));
        if (!gp) { let best = null, bd = 80; greens.forEach((g) => { const d = C.haversine(end, C.centroid(g)); if (d < bd) { bd = d; best = g; } }); gp = best; }
        const cur = GEO().holes[ho.ref] || {};
        const gc = gp ? C.centroid(gp) : end;
        let pin = null; pins.forEach((p) => { if (C.haversine(p, gc) < 35) pin = { lat: p.lat, lng: p.lng }; });
        GEO().holes[ho.ref] = Object.assign(cur, { line: ho.geom, tee: ho.geom[0], greenEnd: end, greenPoly: gp || null, pin });
        found++;
      });
      GEO().features = features; GEO().osmDate = today();
      save(); render(); prefetchElev();
      toast(found ? `Campo descargado: ${found} de 18 hoyos con trazado. Los que falten, márcalos en el campo.` : 'OpenStreetMap no tiene los hoyos de Pineda. Márcalos en el campo con «Ajustar hoyo».', 6000);
    } catch (e) {
      toast('No se pudo descargar (¿sin conexión?). Inténtalo con cobertura o marca los greens a mano.', 6000);
    }
  }

  // ---------------- Viento ----------------
  async function fetchWind(r) {
    try {
      const c = COURSE.center || (UI.pos ? { lat: UI.pos.lat, lng: UI.pos.lng } : null); if (!c) return;
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lng}&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m,precipitation_probability&wind_speed_unit=kmh&timezone=auto&forecast_days=1`;
      const res = await fetch(url); if (!res.ok) return;
      const d = await res.json(); r.wind = d.hourly; save();
      const w = windNow(r);
      const rain = Math.max(...(d.hourly.precipitation_probability || [0]).slice(new Date().getHours(), new Date().getHours() + 5));
      if (rain >= 50) narr(`Atención: probabilidad de lluvia del ${rain} por ciento durante la vuelta.`, 'hole');
      if (w) toast(`Viento ${Math.round(w.speed)} km/h (rachas ${Math.round(w.gust)}), ${Math.round(w.temp)} °C`);
      render();
    } catch (e) {}
  }
  function windNow(r) {
    r = r || round(); if (!r || !r.wind || !r.wind.time) return null;
    const now = new Date(); const key = now.toISOString().slice(0, 13);
    let i = r.wind.time.findIndex((t) => t.slice(0, 13) === key);
    if (i < 0) i = Math.min(r.wind.time.length - 1, now.getHours());
    return { speed: r.wind.wind_speed_10m[i], dir: r.wind.wind_direction_10m[i], gust: r.wind.wind_gusts_10m[i], temp: r.wind.temperature_2m[i] };
  }
  function windForHole(h) {
    const w = windNow(); const b = holeBearing(h);
    if (!w || b == null) return null;
    return Object.assign({ speed: w.speed, dir: w.dir, bearing: b }, C.windEffect(w.speed, w.dir, b));
  }

  // ---------------- Desnivel (Open-Meteo elevation, modelo de 90 m) ----------------
  async function fetchElev(points) {
    const lat = points.map((p) => p.lat.toFixed(5)).join(','), lng = points.map((p) => p.lng.toFixed(5)).join(',');
    const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lng}`);
    if (!res.ok) throw new Error('elev'); const d = await res.json(); return d.elevation;
  }
  async function prefetchElev() {
    const pts = [], keys = [];
    for (let h = 1; h <= 18; h++) { const hg = holeGeo(h); if (hg.green.center) { pts.push(hg.green.center); keys.push([h, 'zGreen']); } if (hg.tee) { pts.push(hg.tee); keys.push([h, 'zTee']); } }
    if (!pts.length) return;
    try { const z = await fetchElev(pts); keys.forEach(([h, k], i) => { GEO().holes[h] = GEO().holes[h] || {}; GEO().holes[h][k] = z[i]; }); save(); } catch (e) {}
  }
  function elevDelta(h) {
    if (!S.settings.elevation || S.settings.competition || !UI.pos || !UI.zPos) return null;
    const zG = GEO().holes[h] && GEO().holes[h].zGreen; if (zG == null) return null;
    if (C.haversine(UI.zPos, UI.pos) > 40) return null;
    return zG - UI.zPos.z;
  }

  // ---------------- Palos ----------------
  function clubsFor(p, lie) { return C.effectiveClubs(p.clubs, p.shots, lie); }
  function recommendation(p, h, dist, lie) {
    if (dist == null || S.settings.competition) return null;
    const w = windForHole(h);
    let pl = w ? C.playsLike(dist, w.head, { against: S.settings.windAgainst, favor: S.settings.windFavor }) : dist;
    const ed = elevDelta(h); if (ed != null && Math.abs(ed) >= 2) pl += ed;
    const clubs = clubsFor(p, lie);
    const fromTee = lie === 'tee';
    let rec = C.recommendClub(clubs, pl, { fromTee, preferTeeClub: S.settings.preferTeeClub });
    if (!rec) return null;
    const bias = C.shortBias(p.recResults || [], rec.club);
    if (bias === 1) {
      const list = Object.keys(clubs).map((c) => ({ c, d: clubs[c].dist })).sort((a, b) => a.d - b.d);
      const i = list.findIndex((x) => x.c === rec.club);
      if (i >= 0 && i < list.length - 1) rec = Object.assign({}, rec, { club: list[i + 1].c, dist: list[i + 1].d, alt: rec.club, altDist: rec.dist, biased: true });
    }
    return Object.assign(rec, { playsLike: pl, wind: w, elev: ed });
  }
  function matchClub(text, p) {
    const t = C.normalize(text || '');
    const names = Object.keys(p.clubs).concat(C.CLUB_ORDER);
    let best = null;
    names.forEach((n) => { const nn = C.normalize(n); if (t.includes(nn) || nn.includes(t)) { if (!best || nn.length > C.normalize(best).length) best = n; } });
    if (!best) { const num = t.match(/(\d+)/); if (num) best = names.find((n) => C.normalize(n).includes(num[1])) || null; }
    return best;
  }

  // ---------------- Vuelta ----------------
  function newRound(cfg) {
    const r = {
      id: uid(), date: today(), course: COURSE.id, hole: 1,
      players: cfg.players.map((pp) => ({ pid: pp.pid, tee: pp.tee, index: player(pp.pid).index, sex: player(pp.pid).sex })),
      scores: cfg.players.map(() => Array(18).fill(null)), putts: cfg.players.map(() => Array(18).fill(null)),
      fir: Array(18).fill(null), pen: Array(18).fill(0), shots: [], pins: {}, lie: 'tee', finished: false, allowance: S.settings.allowance, visited: {}
    };
    S.rounds.push(r); S.current = r.id; S.view = 'play'; save();
    startGPS(); wake(true); fetchWind(r); prefetchElev();
    setTimeout(() => announceHole(1), 600);
    return r;
  }
  function calcFor(r, i) {
    const pp = r.players[i];
    const c = courseWithRatings();
    return C.roundCalc(c, { index: pp.index, sex: pp.sex, tee: pp.tee }, r.scores[i], r.allowance);
  }
  function pname(r, i) { const p = player(r.players[i].pid); return p ? p.name : 'Jugador ' + (i + 1); }
  function netName(diff) { return ({ '-3': 'albatros neto', '-2': 'eagle neto', '-1': 'birdie neto', '0': 'par neto', '1': 'bogey neto', '2': 'doble bogey neto' })[diff] || (diff > 2 ? `${diff} sobre par neto` : 'por debajo de par neto'); }
  function announceHole(h) {
    const r = round(); if (!r) return;
    const p0 = r.players[0]; const tee = COURSE.tees[p0.tee];
    const calc = calcFor(r, 0); const hc = calc.holes[h - 1];
    let txt = `Hoyo ${h}, par ${hc.par}${teeM(p0.tee, h) ? `, ${teeM(p0.tee, h)} metros desde ${tee.label.toLowerCase()}` : ''}. Hándicap del hoyo ${hc.si}: recibes ${hc.strokes === 1 ? 'un golpe' : hc.strokes + ' golpes'}`;
    if (hc.strokes > 0) txt += `, así que un ${hc.par + hc.strokes} te da 2 puntos.`; else txt += '.';
    if (r.players.length > 1) { const c1 = calcFor(r, 1).holes[h - 1]; txt += ` ${pname(r, 1)} recibe ${c1.strokes}.`; }
    const gh = GEO().holes[h] || {};
    if (gh.zTee != null && gh.zGreen != null && Math.abs(gh.zGreen - gh.zTee) >= 4) txt += ` El green está ${Math.round(Math.abs(gh.zGreen - gh.zTee))} metros más ${gh.zGreen > gh.zTee ? 'alto' : 'bajo'} que el tee.`;
    if (S.settings.competition) { narr(txt, 'hole'); return; }
    const w = windForHole(h);
    if (w && w.label !== 'calma') txt += ` Viento ${w.label}, ${Math.round(w.speed)} kilómetros por hora.`;
    const d = UI.pos ? distancesFrom(UI.pos, h) : null;
    const dist = d ? d.target : teeM(p0.tee, h);
    if (hc.par > 3 || dist) {
      const rec = recommendation(primary(), h, dist, 'tee');
      if (rec && hc.par === 3) txt += ` Para ${Math.round(rec.playsLike)} metros, ${rec.club}.`;
      else if (rec && hc.par > 3) txt += S.settings.preferTeeClub && primary().clubs['Palo de salida'] ? ' Sal con tu palo de salida.' : '';
    }
    narr(txt, 'hole');
  }
  function goHole(h, silent) {
    const r = round(); if (!r) return;
    if (h < 1) h = 18; if (h > 18) h = 1;
    r.hole = h; r.lie = 'tee'; r.visited[h] = true; save(); render();
    if (!silent) announceHole(h);
  }
  function setScore(i, h, val, fromVoice) {
    const r = round(); if (!r) return;
    pushUndo({ i, h, g: r.scores[i][h - 1], p: r.putts[i][h - 1] });
    r.scores[i][h - 1] = val; save(); render();
    if (fromVoice || S.settings.narrator === 'completo') scoreNarration(h, [i]);
  }
  function scoreNarration(h, idxs) {
    const r = round(); if (!r) return;
    const parts = idxs.map((i) => {
      const c = calcFor(r, i).holes[h - 1];
      if (c.gross == null) return '';
      if (c.gross === 'X') return `${pname(r, i)}: bola levantada, cero puntos.`;
      const nd = c.gross - c.strokes - c.par;
      return `${pname(r, i)}: ${c.gross}, ${netName(nd)}, ${c.points} ${c.points === 1 ? 'punto' : 'puntos'}.`;
    }).filter(Boolean);
    narr(parts.join(' '), 'score');
    // ritmo cada 3 hoyos completos
    const done = r.scores[0].filter((x) => x != null).length;
    const allDone = r.scores.every((s) => s[h - 1] != null);
    if (allDone && done > 0 && done % 3 === 0 && done < 18) setTimeout(() => narr(statusText(), 'score'), 300);
    if (allDone && r.scores.every((s) => s.every((x) => x != null))) setTimeout(() => { toast('Vuelta completa. Pulsa Terminar para ver el resumen.'); narr('Vuelta completa. Pulsa terminar para escuchar el resumen.', 'score'); }, 600);
  }
  function statusText() {
    const r = round(); if (!r) return '';
    const c0 = calcFor(r, 0);
    let t = `Llevas ${c0.points} puntos en ${c0.played} hoyos. Para jugar a tu hándicap tocarían ${c0.played * 2}`;
    t += c0.points > c0.played * 2 ? `: vas ${c0.points - c0.played * 2} por encima.` : c0.points < c0.played * 2 ? `: vas ${c0.played * 2 - c0.points} por debajo.` : ': vas justo a tu hándicap.';
    if (r.players.length > 1) {
      const c1 = calcFor(r, 1);
      t += ` ${pname(r, 1)} lleva ${c1.points}.`;
      const mp = C.matchPlay(COURSE, r.players[0], r.players[1], r.scores[0], r.scores[1], c0.ph, c1.ph);
      if (mp.played) t += mp.up === 0 ? ' El match va empatado.' : ` En el match, ${mp.up > 0 ? pname(r, 0) : pname(r, 1)} va ${Math.abs(mp.up)} arriba.`;
    }
    return t;
  }
  function explainHole(h) {
    const r = round(); if (!r || !h || h < 1 || h > 18) return 'No encuentro ese hoyo.';
    const parts = [`Hoyo ${h}, par ${COURSE.par[h - 1]}, hándicap del hoyo ${COURSE.si.M[h - 1]}.`];
    r.players.forEach((pp, i) => {
      const c = calcFor(r, i).holes[h - 1];
      let t = `${pname(r, i)} recibía ${c.strokes === 1 ? 'un golpe' : c.strokes + ' golpes'}`;
      if (c.gross == null) t += ' y aún no tiene resultado.';
      else if (c.gross === 'X') t += ' y levantó bola: cero puntos.';
      else t += `; hizo ${c.gross}, ${netName(c.gross - c.strokes - c.par)}: ${c.points} ${c.points === 1 ? 'punto' : 'puntos'}.`;
      parts.push(t);
    });
    return parts.join(' ');
  }
  function slopeText() {
    const r = round(); const pp = r ? r.players[0] : { tee: primary().tee, sex: primary().sex, index: primary().index };
    const rt = rating(pp.tee, pp.sex);
    if (!rt) return `No tengo el Course Rating y Slope de ${pp.tee}. Añádelos en Campo.`;
    const ch = C.courseHandicap(pp.index, rt.slope, rt.cr, 72), ph = C.playingHandicap(pp.index, rt.slope, rt.cr, 72, r ? r.allowance : S.settings.allowance);
    return `Desde ${pp.tee}: Course Rating ${fmt1(rt.cr)} y Slope ${rt.slope}. Con índice ${fmt1(pp.index)} tu hándicap de campo es ${ch} y el de juego ${ph}.`;
  }
  // Golpes medidos con GPS
  function markShot(clubName) {
    const r = round(); const p = primary();
    if (!r) return;
    if (!UI.pos) { toast('Esperando señal GPS…'); return; }
    const h = r.hole;
    const prev = r.shots.filter((s) => s.h === h && s.pid === p.id && s.dist == null).pop();
    if (prev) closeShot(prev, UI.pos);
    const d = distancesFrom(UI.pos, h);
    const club = clubName || (UI.lastRec && UI.lastRec.club) || 'Hierro 7';
    const shot = { id: uid(), h, pid: p.id, club, lie: r.lie, lat: UI.pos.lat, lng: UI.pos.lng, target: d ? d.target : null, rec: UI.lastRec ? UI.lastRec.club : null, date: today() };
    r.shots.push(shot);
    r.lie = 'calle'; save(); render();
    narr(`Golpe con ${club} marcado.`, 'score');
  }
  function closeShot(s, endPos, onGreen) {
    s.dist = Math.round(C.haversine(s, endPos));
    const p = player(s.pid);
    if (s.dist > 5 && s.dist < 350) {
      p.shots.push({ club: s.club, dist: s.dist, lie: s.lie, date: s.date });
      if (p.shots.length > 600) p.shots.splice(0, p.shots.length - 600);
      if (s.rec && s.rec === s.club && s.target) {
        const res = onGreen ? 'bien' : s.dist < s.target - 10 ? 'corto' : s.dist > s.target + 10 ? 'largo' : 'bien';
        p.recResults.push({ club: s.club, res }); if (p.recResults.length > 200) p.recResults.shift();
      }
      const st = C.clubStats(p.shots, s.club);
      if (st && st.n === 5) narr(`Ya tengo 5 golpes con ${s.club}: le pegas ${st.mean} metros de media. Uso esa distancia a partir de ahora.`, 'score');
    }
  }
  function closeOpenShotsOnHoleChange(oldH) {
    const r = round(); if (!r) return;
    const hg = holeGeo(oldH);
    r.shots.filter((s) => s.h === oldH && s.dist == null).forEach((s) => {
      const end = hg.green.center; if (end) closeShot(s, end, true); else s.dist = 0;
    });
  }

  // Cambio automático de hoyo y aviso de desfase con la tarjeta
  function onPosition() {
    if (S.view === 'play') updateLive();
    if (S.view === 'practice') updatePractice();
    const r = round(); if (!r || !UI.pos || UI.pos.acc > 30) return;
    if (S.settings.elevation && !S.settings.competition && navigator.onLine !== false && (!UI.zPos || C.haversine(UI.zPos, UI.pos) > 25) && Date.now() - (UI.zT || 0) > 15000) {
      UI.zT = Date.now(); const at = { lat: UI.pos.lat, lng: UI.pos.lng };
      fetchElev([at]).then((z) => { UI.zPos = { lat: at.lat, lng: at.lng, z: z[0] }; }).catch(() => {});
    }
    const h = r.hole;
    // desfase tee-green vs tarjeta
    const hg = holeGeo(h);
    if (hg.tee && C.haversine(UI.pos, hg.tee) < 25 && hg.hasGreen && !UI.lastTeeWarn[r.id + '-' + h]) {
      const meas = C.haversine(UI.pos, hg.green.center), card = teeM(r.players[0].tee, h);
      if (card && Math.abs(meas - card) > 15) { UI.lastTeeWarn[r.id + '-' + h] = true; UI.teeWarn = { h, meas: Math.round(meas), card }; render(); }
    }
    if (!S.settings.autoHole) return;
    let bestH = null, bd = 25;
    for (let k = 1; k <= 18; k++) {
      if (k === h) continue;
      const t = holeGeo(k).tee; if (!t) continue;
      const d = C.haversine(UI.pos, t);
      if (d < bd && r.scores[0][k - 1] == null) { bd = d; bestH = k; }
    }
    const farFromGreen = !hg.hasGreen || C.haversine(UI.pos, hg.green.center) > 40;
    if (bestH && farFromGreen && (Date.now() - (UI.lastAuto || 0)) > 60000) {
      UI.lastAuto = Date.now();
      const missing = r.players.map((pp, i) => (r.scores[i][h - 1] == null ? pname(r, i) : null)).filter(Boolean);
      closeOpenShotsOnHoleChange(h);
      goHole(bestH, true);
      let t = '';
      if (missing.length) t = `Antes de seguir: faltan los golpes del hoyo ${h} de ${missing.join(' y ')}. `;
      narr(t, 'hole'); setTimeout(() => announceHole(bestH), t ? 2500 : 0);
    }
  }

  // ---------------- Voz ----------------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function listen() {
    if (!SR) { toast('Este navegador no permite el control por voz. Usa Chrome (Android) o Safari (iPhone).'); return; }
    if (UI.listening) { try { rec.stop(); } catch (e) {} return; }
    try { speechSynthesis.cancel(); } catch (e) {}
    rec = new SR(); rec.lang = 'es-ES'; rec.interimResults = false; rec.maxAlternatives = 3;
    rec.onresult = (e) => { const alts = Array.from(e.results[0]).map((a) => a.transcript); UI.heard = alts[0]; handleVoice(alts); };
    rec.onerror = (e) => { UI.listening = false; renderMic(); if (e.error === 'not-allowed') toast('Permite el micrófono para usar la voz.'); else if (e.error === 'network') toast('La voz necesita conexión en este móvil. Usa los botones.'); };
    rec.onend = () => { UI.listening = false; renderMic(); };
    UI.listening = true; renderMic(); rec.start();
  }
  function handleVoice(alts) {
    const r = round();
    if (S.view === 'practice') { if (practiceVoice(alts[0])) return; }
    const players = r ? r.players.map((pp) => ({ name: player(pp.pid).name })) : [{ name: primary().name }];
    let cmd = null;
    for (const a of alts) { cmd = C.parseCommand(a, players); if (cmd.type !== 'unknown') break; }
    showHeard(alts[0]);
    const h = r ? r.hole : 1;
    switch (cmd.type) {
      case 'distance': {
        const d = UI.pos && r ? distancesFrom(UI.pos, h) : null;
        if (!d) { speak(r ? 'No tengo todavía la posición o el green de este hoyo.' : 'Empieza una vuelta primero.', true); break; }
        speak(`${Math.round(d.target)} metros a ${d.pinLabel}.${d.front != null ? ` Entrada ${Math.round(d.front)}, fondo ${Math.round(d.back)}.` : ''}`, true); break;
      }
      case 'hazards': {
        if (!UI.pos || !r) { speak('Necesito tu posición.', true); break; }
        const hz = hazardsList(h);
        speak(hz.length ? hz.map((x) => `${x.k === 'water' ? 'agua' : 'búnker'}: llegas a ${x.reach} y lo pasas con ${x.carry}`).join('. ') + '.' : 'No tengo obstáculos mapeados entre tú y la bandera.', true); break;
      }
      case 'club': {
        if (S.settings.competition) { speak('Modo competición activo: solo te doy distancias.', true); break; }
        const d = UI.pos && r ? distancesFrom(UI.pos, h) : null;
        const rc = d ? recommendation(primary(), h, d.target, r.lie) : null;
        if (!rc) { speak('Necesito tu posición y el green del hoyo para recomendarte palo.', true); break; }
        let t = `${Math.round(d.target)} metros`;
        if (Math.abs(rc.playsLike - d.target) >= 3) t += `, juega como ${Math.round(rc.playsLike)}${rc.wind && rc.wind.label !== 'calma' ? ` por el viento ${rc.wind.label}` : ''}${rc.elev != null && Math.abs(rc.elev) >= 2 ? `${rc.wind && rc.wind.label !== 'calma' ? ' y' : ' por'} el green ${rc.elev > 0 ? 'en alto' : 'en bajo'}, ${Math.round(Math.abs(rc.elev))} metros` : ''}`;
        t += `. Te recomiendo ${rc.club}`; if (rc.alt) t += `; si vas suave, ${rc.alt}`; if (rc.biased) t += '. Subo un palo porque con este sueles quedarte corto';
        speak(t + '.', true); break;
      }
      case 'wind': {
        if (S.settings.competition) { speak('Modo competición activo: no puedo darte información de viento.', true); break; }
        const w = r ? windForHole(h) : null; const wn = windNow(r);
        if (!wn) { speak('No tengo datos de viento. Necesito conexión al empezar la vuelta.', true); break; }
        if (!w) { speak(`Viento de ${Math.round(wn.speed)} kilómetros por hora. Me falta la dirección del hoyo para decirte cómo te afecta.`, true); break; }
        const d = UI.pos ? distancesFrom(UI.pos, h) : null;
        let t = `${w.label === 'calma' ? 'Casi sin viento' : 'Viento ' + w.label}, ${Math.round(w.speed)} kilómetros por hora.`;
        if (d) { const rc = recommendation(primary(), h, d.target, r.lie); if (rc) t += ` Juega como ${Math.round(rc.playsLike)} metros: ${rc.club}.`; }
        speak(t, true); break;
      }
      case 'status': speak(r ? statusText() : 'No hay ninguna vuelta en curso.', true); break;
      case 'explain': speak(explainHole(cmd.hole), true); break;
      case 'slope': speak(slopeText(), true); break;
      case 'next': if (r) { closeOpenShotsOnHoleChange(h); goHole(h + 1); } break;
      case 'prev': if (r) goHole(h - 1); break;
      case 'undo': undo(); break;
      case 'shot': if (r) markShot(cmd.club ? matchClub(cmd.club, primary()) : null); break;
      case 'pickup': if (r) { setScore(cmd.player, h, 'X', true); } break;
      case 'clubDist': {
        const p = primary(); const club = matchClub(cmd.club, p);
        if (!club) { speak('No reconozco ese palo.', true); break; }
        const st = C.clubStats(p.shots, club);
        speak(st ? `Con ${club} le pegas ${st.mean} metros de media en ${st.n} golpes medidos; en 8 de cada 10 pasas de ${st.p80}.` : `Con ${club} tienes puesta una distancia de ${p.clubs[club] || 'ninguna'} metros. Aún no tengo golpes medidos.`, true);
        break;
      }
      case 'setIndex': {
        const p = primary(); setOfficialIndex(p, cmd.value);
        speak(`Hecho. Tu índice oficial ahora es ${fmt1(cmd.value)}. Se aplica desde la próxima vuelta.`, true); render(); break;
      }
      case 'score': {
        if (!r) { speak('Empieza una vuelta primero.', true); break; }
        cmd.entries.forEach((e) => {
          if (e.player >= r.players.length) return;
          pushUndo({ i: e.player, h, g: r.scores[e.player][h - 1], p: r.putts[e.player][h - 1] });
          r.scores[e.player][h - 1] = e.gross;
          if (e.putts != null) r.putts[e.player][h - 1] = e.putts;
        });
        save(); render();
        const idx = cmd.entries.map((e) => e.player).filter((i) => i < r.players.length);
        const old = S.settings.narrator; if (old === 'final') S.settings.narrator = 'completo';
        scoreNarration(h, idx); S.settings.narrator = old;
        break;
      }
      default: speak('No te he entendido. Prueba con: distancia, qué palo, o Alfredo cinco.', true);
    }
  }
  function showHeard(t) { UI.heard = t; const el = document.createElement('div'); el.className = 'heard'; el.textContent = '🎙 ' + t; document.querySelectorAll('.heard').forEach((x) => x.remove()); document.body.appendChild(el); setTimeout(() => el.remove(), 4000); }
  function pushUndo(e) { const r = round(); if (!r) return; r.undo = r.undo || []; r.undo.push(e); if (r.undo.length > 60) r.undo.shift(); }
  function undo() {
    const r = round(); const u = r && r.undo && r.undo.pop();
    if (!r || !u) { speak('No hay nada que deshacer.', true); return; }
    r.scores[u.i][u.h - 1] = u.g; r.putts[u.i][u.h - 1] = u.p; save(); render();
    speak(`Deshecho: hoyo ${u.h} de ${pname(r, u.i)}.`, true);
  }
  function setOfficialIndex(p, v) {
    p.index = C.r1(v); p.indexHistory.push({ date: today(), index: p.index, official: true }); save();
  }

  // ---------------- Final de vuelta ----------------
  function finishRound() {
    const r = round(); if (!r) return;
    closeOpenShotsOnHoleChange(r.hole);
    r.results = r.players.map((pp, i) => {
      const c = calcFor(r, i); const p = player(pp.pid);
      const res = { points: c.points, gross: c.gross, ch: c.ch, ph: c.ph, ags: c.ags, diff: c.diff, complete: c.complete, tee: pp.tee, rating: c.rating, indexBefore: pp.index };
      if (c.complete && c.diff != null) {
        const before = estIndex(p) != null ? estIndex(p) : pp.index;
        res.esr = C.esrFor(c.diff, before);
        p.records.push({ date: r.date, diff: c.diff, esr: res.esr, roundId: r.id });
        res.estAfter = estIndex(p);
        if (res.estAfter != null) p.indexHistory.push({ date: r.date, index: res.estAfter, official: false, roundId: r.id });
      }
      return res;
    });
    r.finished = true; S.current = null; UI.viewRound = r.id; S.view = 'summary'; save();
    stopGPS(); wake(false); render();
    setTimeout(() => speak(summaryText(r), true), 400);
  }
  function reopenRound(id) {
    const r = S.rounds.find((x) => x.id === id); if (!r) return;
    if (round() && S.current !== id) { toast('Ya hay otra vuelta en curso. Termínala antes de reabrir esta.'); return; }
    S.players.forEach((p) => { p.records = (p.records || []).filter((x) => x.roundId !== id); p.indexHistory = (p.indexHistory || []).filter((x) => x.roundId !== id); });
    r.finished = false; delete r.results; S.current = id; S.view = 'play'; save();
    startGPS(); wake(true); render(); toast(`Vuelta reabierta en el hoyo ${r.hole}.`);
  }
  function summaryText(r) {
    const parts = [];
    r.players.forEach((pp, i) => {
      const res = r.results[i]; const c = calcFor(r, i); const nm = pname(r, i);
      let t = `${nm}: ${res.points} puntos Stableford y ${res.gross} golpes brutos${c.pickedUp ? ', con alguna bola levantada' : ''}.`;
      if (res.rating) t += ` Desde ${pp.tee}, Course Rating ${fmt1(res.rating.cr)} y Slope ${res.rating.slope}: hándicap de campo ${res.ch} y de juego ${res.ph}.`;
      if (res.diff != null) {
        const capped = c.holes.filter((hh) => hh.gross != null && hh.gross !== 'X' && hh.gross > hh.adjusted);
        t += ` Resultado ajustado ${res.ags}`;
        if (capped.length) t += `, porque en ${capped.length === 1 ? 'el hoyo ' + capped[0].h : 'los hoyos ' + capped.map((x) => x.h).join(', ')} cuenta como máximo el doble bogey neto`;
        t += `. Diferencial de la vuelta: ${fmt1(res.diff)}.`;
        if (res.esr) t += ` Es una vuelta excepcional: el índice baja ${res.esr} punto${res.esr > 1 ? 's' : ''} extra.`;
        if (res.estAfter != null) t += ` Tu índice estimado queda en ${fmt1(res.estAfter)}; el oficial sigue en ${fmt1(res.indexBefore)} hasta que lo publique la Federación.`;
        else t += ` Con 3 vueltas guardadas empezaré a estimar tu índice.`;
      } else if (!res.complete) t += ' La vuelta no está completa, así que no cuenta para el hándicap.';
      const hs = c.holes.filter((x) => x.points != null);
      if (hs.length && i === 0) {
        const best = hs.slice().sort((a, b) => b.points - a.points)[0], worst = hs.slice().sort((a, b) => a.points - b.points)[0];
        t += ` Tu mejor hoyo, el ${best.h} con ${best.points} puntos; el peor, el ${worst.h} con ${worst.points}.`;
        const st = roundStats(r, 0);
        if (st.puttN >= 9) t += ` Hiciste ${st.putts} putts y ${st.gir} greens en regulación${st.firN ? `, y cogiste ${st.fir} de ${st.firN} calles` : ''}.`;
        if (st.puttN >= 9) { const ppg = st.putts / st.puttN; const girPct = st.gir / st.girN; t += ppg > 2.1 ? ' Donde más golpes se te van es en el green.' : girPct < 0.2 ? ' Donde más golpes pierdes es en la aproximación al green.' : st.firN && st.fir / st.firN < 0.4 ? ' Donde más pierdes es desde la salida.' : ''; }
      }
      parts.push(t);
    });
    if (r.players.length > 1) {
      const a = r.results[0], b = r.results[1];
      parts.push(a.points === b.points ? 'Empate a puntos.' : `Gana ${a.points > b.points ? pname(r, 0) : pname(r, 1)} por ${Math.abs(a.points - b.points)} puntos.`);
    }
    return parts.join(' ');
  }

  // ---------------- Prácticas ----------------
  function practiceVoice(t) {
    const p = player(S.practice.pid) || primary();
    const n = C.normalize(t);
    const m = n.match(/(\d{2,3})\s*(m|metros)?$/) || n.match(/ (\w+)$/);
    const club = matchClub(n.replace(/\d{2,3}\s*(m|metros)?$/, ''), p);
    const dist = m ? C.wordToNum(m[1]) : null;
    if (club && dist && dist > 20) { addPracticeShot(p, club, dist); speak(`${club}, ${dist} metros. Anotado.`, true); return true; }
    return false;
  }
  function addPracticeShot(p, club, dist) {
    p.shots.push({ club, dist: Math.round(dist), lie: S.practice.lie, date: today(), practice: true }); save(); render();
  }
  function updatePractice() { const el = $('#pr-live'); if (!el) return; const st = S.practice.start; el.textContent = UI.pos ? (st ? `${Math.round(C.haversine(st, UI.pos))} m desde la marca · GPS ±${Math.round(UI.pos.acc)} m` : `GPS ±${Math.round(UI.pos.acc)} m`) : 'Buscando GPS…'; }

  // ---------------- Mapa del hoyo (SVG) ----------------
  const MAP_W = 340, MAP_H = 420;
  function mapTransform(h) {
    const hg = holeGeo(h); const gc = hg.green.center; if (!gc) return null;
    const origin = hg.tee || (UI.pos && C.haversine(UI.pos, gc) < 650 ? UI.pos : null) || { lat: gc.lat - 0.0015, lng: gc.lng };
    const ang = C.bearing(origin, gc) * Math.PI / 180;
    const rot = (p) => { const q = C.toXY(origin, p); return { x: q.x * Math.cos(ang) - q.y * Math.sin(ang), y: q.x * Math.sin(ang) + q.y * Math.cos(ang) }; };
    const g = rot(gc); const L = Math.max(60, g.y);
    const minY = -40, maxY = L + 45, half = Math.max(70, (maxY - minY) * MAP_W / MAP_H / 2);
    const sc = Math.min(MAP_W / (2 * half), MAP_H / (maxY - minY));
    const tx = (p) => { const q = rot(p); return { x: MAP_W / 2 + q.x * sc, y: MAP_H - (q.y - minY) * sc, rx: q.x, ry: q.y }; };
    const inv = (sx, sy) => { // pantalla → lat/lng
      const qx = (sx - MAP_W / 2) / sc, qy = (MAP_H - sy) / sc + minY;
      const x = qx * Math.cos(-ang) - qy * Math.sin(-ang), y = qx * Math.sin(-ang) + qy * Math.cos(-ang);
      const R = 6371000; return { lat: origin.lat + (y / R) * 180 / Math.PI, lng: origin.lng + (x / (R * Math.cos(origin.lat * Math.PI / 180))) * 180 / Math.PI };
    };
    return { tx, inv, sc, L, half, minY, maxY, origin, gc, rot };
  }
  function mapSVG(h) {
    const T = mapTransform(h);
    if (!T) return `<div class="card small mut">Sin datos del green de este hoyo. Descarga el campo en <b>Campo</b> o márcalo con <b>Ajustar hoyo</b> cuando estés en él.</div>`;
    const hg = holeGeo(h);
    const poly = (g) => g.map((p) => { const q = T.tx(p); return q.x.toFixed(1) + ',' + q.y.toFixed(1); }).join(' ');
    const inView = (g) => g.some((p) => { const q = T.rot(p); return q.y > T.minY - 30 && q.y < T.maxY + 30 && Math.abs(q.x) < T.half + 30; });
    const col = { fairway: '#4fae4f', green: '#86e07a', tee: '#9fd89a', bunker: '#ecdcaa', water: '#3f8fd6', rough: '#2f7a3a' };
    const order = ['rough', 'fairway', 'water', 'tee', 'bunker', 'green'];
    let s = `<svg class="map" viewBox="0 0 ${MAP_W} ${MAP_H}" id="holemap" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="rgh" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#245e31"/><circle cx="2" cy="2" r="1" fill="#2c6d3a"/><circle cx="6" cy="6" r="1" fill="#2c6d3a"/></pattern></defs><rect width="${MAP_W}" height="${MAP_H}" fill="url(#rgh)"/>`;
    const feats = (GEO().features || []).filter((f) => inView(f.g));
    order.forEach((k) => feats.filter((f) => f.k === k).forEach((f) => { s += `<polygon points="${poly(f.g)}" fill="${col[k]}" stroke="${k === 'green' ? '#bff5b2' : 'none'}" stroke-width="1"/>`; }));
    if (!feats.some((f) => f.k === 'green')) { const c = T.tx(T.gc); s += `<ellipse cx="${c.x}" cy="${c.y}" rx="${14 * T.sc}" ry="${12 * T.sc}" fill="${col.green}" stroke="#bff5b2"/>`; }
    // anillos de distancia desde el green (layup)
    const gcS = T.tx(T.gc);
    [50, 100, 150, 200, 250].forEach((d) => { if (d < T.L + 10) s += `<circle cx="${gcS.x}" cy="${gcS.y}" r="${d * T.sc}" fill="none" stroke="rgba(255,255,255,.22)" stroke-dasharray="3 5"/><text x="${gcS.x + 4}" y="${gcS.y + d * T.sc - 4}" fill="rgba(255,255,255,.6)" font-size="10">${d}</text>`; });
    // línea tee-green
    if (hg.tee) { const t = T.tx(hg.tee); s += `<line x1="${t.x}" y1="${t.y}" x2="${gcS.x}" y2="${gcS.y}" stroke="rgba(255,255,255,.35)" stroke-width="1.5" stroke-dasharray="6 6"/><rect x="${t.x - 6}" y="${t.y - 4}" width="12" height="8" rx="2" fill="#fff"/>`; }
    // bandera
    const pin = pinFor(h); const pinPt = pin && pin.lat ? pin : (hg.green.pin || T.gc);
    const pp = T.tx(pinPt); s += `<line x1="${pp.x}" y1="${pp.y}" x2="${pp.x}" y2="${pp.y - 22}" stroke="#fff" stroke-width="2"/><polygon points="${pp.x},${pp.y - 22} ${pp.x + 13},${pp.y - 17} ${pp.x},${pp.y - 12}" fill="#e63946"/>`;
    // golpes marcados de la vuelta
    const r = round();
    if (r) { const sh = r.shots.filter((x) => x.h === h); sh.forEach((x, i) => { const a = T.tx(x); const nx = sh[i + 1] ? T.tx(sh[i + 1]) : null; if (nx) s += `<line x1="${a.x}" y1="${a.y}" x2="${nx.x}" y2="${nx.y}" stroke="#f2d24b" stroke-width="2"/>`; s += `<circle cx="${a.x}" cy="${a.y}" r="4" fill="#f2d24b"/>`; }); }
    // jugador
    if (UI.pos) { const q = T.rot(UI.pos); if (q.y > T.minY - 20 && q.y < T.maxY + 20 && Math.abs(q.x) < T.half + 20) { const a = T.tx(UI.pos); s += `<line x1="${a.x}" y1="${a.y}" x2="${pp.x}" y2="${pp.y}" stroke="#fff" stroke-width="1.5"/><circle cx="${a.x}" cy="${a.y}" r="${Math.max(6, Math.min(30, UI.pos.acc * T.sc))}" fill="rgba(80,160,255,.25)"/><circle cx="${a.x}" cy="${a.y}" r="7" fill="#3b8cff" stroke="#fff" stroke-width="2.5"/>`; } }
    // punto tocado
    if (UI.mapTap && UI.mapTap.h === h) {
      const a = T.tx(UI.mapTap.pt); const d2 = Math.round(C.haversine(UI.mapTap.pt, pinPt));
      const from = UI.pos ? Math.round(C.haversine(UI.pos, UI.mapTap.pt)) : null;
      if (UI.pos) { const b = T.tx(UI.pos); s += `<line x1="${b.x}" y1="${b.y}" x2="${a.x}" y2="${a.y}" stroke="#f2d24b" stroke-width="2"/>`; }
      s += `<line x1="${a.x}" y1="${a.y}" x2="${pp.x}" y2="${pp.y}" stroke="#f2d24b" stroke-width="2" stroke-dasharray="4 3"/><circle cx="${a.x}" cy="${a.y}" r="6" fill="#f2d24b" stroke="#000"/>`;
      s += `<rect x="8" y="8" width="200" height="${from != null ? 44 : 26}" rx="8" fill="rgba(0,0,0,.6)"/>`;
      if (from != null) s += `<text x="16" y="26" fill="#fff" font-size="14">Hasta el punto: ${from} m</text>`;
      s += `<text x="16" y="${from != null ? 44 : 26}" fill="#fff" font-size="14">Del punto a bandera: ${d2} m</text>`;
    }
    s += `<text x="${MAP_W - 8}" y="${MAP_H - 8}" fill="rgba(255,255,255,.55)" font-size="10" text-anchor="end">© OpenStreetMap</text></svg>`;
    return s;
  }

  // ---------------- Render ----------------
  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l9-8 9 8v10H3z"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 21V3l12 5-12 5"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16M15 4v16"/></svg>',
    clubs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 21L15 3M15 3l4 2-2 3"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'
  };
  function nav() {
    const r = round();
    const items = [['home', 'Inicio', 'home'], r ? ['play', 'Hoyo', 'play'] : ['setup', 'Jugar', 'play'], ['card', 'Tarjeta', 'card'], ['clubs', 'Mis palos', 'clubs'], ['more', 'Más', 'more']];
    return `<div class="nav">${items.map(([v, l, ic]) => `<button data-act="view" data-v="${v}" class="${S.view === v ? 'act' : ''}">${ICONS[ic]}<span>${l}</span></button>`).join('')}</div>`;
  }
  function micBtn() { return `<button class="mic ${UI.listening ? 'listen' : ''}" data-act="mic" aria-label="Hablar"><svg width="34" height="34" viewBox="0 0 24 24" fill="#04170b"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V22h2v-3.08A7 7 0 0 0 19 12z"/></svg></button>`; }
  function renderMic() { const m = $('.mic'); if (m) m.classList.toggle('listen', UI.listening); }

  function render() {
    try { renderInner(); } catch (err) {
      console.error(err); save();
      $('#app').innerHTML = `<h1>Algo ha fallado</h1><div class="card">Tus datos están a salvo${round() ? ` y la vuelta sigue en el hoyo ${round().hole}` : ''}.</div><button class="btn pri big" data-act="recover">${round() ? 'Volver a la vuelta' : 'Ir al inicio'}</button><p class="tiny mut">${esc(err && err.message)}</p>`;
    }
  }
  function renderInner() {
    syncCourse();
    const v = S.view; let h = '';
    if (v === 'home') h = vHome(); else if (v === 'setup') h = vSetup(); else if (v === 'play') h = round() ? vPlay() : vHome();
    else if (v === 'card') h = vCard(); else if (v === 'summary') h = vSummary(); else if (v === 'clubs') h = vClubs();
    else if (v === 'more') h = vMore(); else if (v === 'players') h = vPlayers(); else if (v === 'course') h = vCourse();
    else if (v === 'history') h = vHistory(); else if (v === 'practice') h = vPractice(); else if (v === 'settings') h = vSettings(); else h = vHome();
    $('#app').innerHTML = h + nav() + micBtn();
    $('#overlay').innerHTML = UI.sheet ? `<div class="sheet" data-act="closeSheet"><div data-stop="1">${UI.sheet()}</div></div>` : '';
    if (v === 'play') updateLive();
  }

  function vHome() {
    const p = primary(); const est = estIndex(p); const r = round();
    const rt = rating(p.tee, p.sex);
    const last = S.rounds.filter((x) => x.finished).slice(-3).reverse();
    return `<div class="row sp"><h1>Golf Pineda</h1><img src="icon-192.png" width="40" height="40" style="border-radius:10px" alt=""></div>
    <div class="card"><div class="row sp"><div><div class="mut small">${esc(p.name)} · índice oficial</div><div class="kpi">${fmt1(p.index)}</div></div>
    <div style="text-align:right"><div class="mut small">Estimado por la app</div><div class="kpi" style="color:var(--acc2)">${est != null ? fmt1(est) : '–'}</div></div></div>
    ${rt ? `<div class="small mut" style="margin-top:6px">En ${esc(COURSE.name.replace(/^(Real Club|Royal Country Club de) /, ''))} desde ${p.tee}: hándicap de campo <b>${C.courseHandicap(p.index, rt.slope, rt.cr, 72)}</b> · de juego <b>${C.playingHandicap(p.index, rt.slope, rt.cr, 72, S.settings.allowance)}</b></div>` : ''}
    ${est != null && Math.abs(est - p.index) > 1 ? `<div class="banner">Tu índice estimado (${fmt1(est)}) se separa más de 1 punto del oficial. Revisa el oficial en la web de la Federación y actualízalo en Jugadores.</div>` : ''}</div>
    ${S.rounds.filter((x) => !x.finished && x.id !== S.current).slice(-2).map((x) => `<div class="banner">Vuelta sin terminar del ${x.date} (${esc(courseName(x.course))}), hoyo ${x.hole}. <button class="btn sm" data-act="resume" data-id="${x.id}">Reanudar</button> <button class="btn sm ghost" data-act="discard" data-id="${x.id}">Descartar</button></div>`).join('')}
    ${r ? `<button class="btn pri big" data-act="view" data-v="play">Continuar vuelta · hoyo ${r.hole}</button>` : `<button class="btn pri big" data-act="view" data-v="setup">Nueva vuelta</button>`}
    <div class="grid2" style="margin-top:10px"><button class="btn" data-act="view" data-v="practice">Campo de prácticas</button><button class="btn" data-act="view" data-v="history">Historial</button></div>
    ${last.length ? `<h2>Últimas vueltas</h2>${last.map((x) => `<div class="card row sp" data-act="openRound" data-id="${x.id}"><div><b>${x.date}</b><div class="small mut">${x.players.map((pp, i) => esc(player(pp.pid) ? player(pp.pid).name : '?') + ' ' + (x.results ? x.results[i].points + ' pts' : '')).join(' · ')}</div></div><div class="mut">${x.results && x.results[0].diff != null ? 'Dif. ' + fmt1(x.results[0].diff) : ''}</div></div>`).join('')}` : ''}
    <p class="small mut">Pulsa el micrófono y di: «distancia», «qué palo», «${esc(p.name)} cinco, dos putts», «cómo voy», «explícame el hoyo 12».</p>`;
  }

  function teeOptions(sel, sex) { return Object.keys(COURSE.tees).map((t) => `<option value="${t}" ${t === sel ? 'selected' : ''}>${COURSE.tees[t].label}${rating(t, sex) ? '' : ' (sin valoración)'}</option>`).join(''); }
  function vSetup() {
    const p = primary(); const defTee = (pref) => (COURSE.tees[pref] ? pref : COURSE.tees.amarillas ? 'amarillas' : Object.keys(COURSE.tees)[0]);
    UI.setup = UI.setup || { two: true, p2: (S.players.find((x) => !x.primary) || {}).id || 'new', t1: p.tee, t2: null };
    const st = UI.setup; st.t1 = defTee(st.t1); if (st.t2) st.t2 = defTee(st.t2); const others = S.players.filter((x) => !x.primary);
    const p2 = st.p2 !== 'new' ? player(st.p2) : null;
    const t2 = st.t2 || defTee(p2 ? p2.tee : 'amarillas');
    const need1 = !rating(st.t1, p.sex); const sex2 = p2 ? p2.sex : (st.newSex || 'M'); const need2 = st.two && !rating(t2, sex2);
    return `<h1>Nueva vuelta</h1><div class="card"><label style="margin-top:0">Campo</label><select data-chg="setupCourse">${S.courses.map((c) => `<option value="${c.id}" ${c.id === COURSE.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><div class="small mut" style="margin-top:6px">${esc(COURSE.source || 'Campo añadido por ti')}${COURSE.dataDate ? ' · ' + COURSE.dataDate.split('-').reverse().join('/') : ''}</div>${COURSE.verified === false ? '<div class="banner">Datos de tarjeta sin verificar. Revísalos en Más → Campos antes de que cuenten para el hándicap.</div>' : ''}</div>
    <div class="card"><h3>Jugador 1</h3><b>${esc(p.name)}</b> · índice ${fmt1(p.index)}
      <label>Barras</label><select data-chg="setupT1">${teeOptions(st.t1, p.sex)}</select>
      ${need1 ? ratingInputs(st.t1, p.sex) : ''}</div>
    <div class="card"><div class="row sp"><h3 style="margin:0">Jugador 2</h3><button class="btn sm ${st.two ? 'on' : ''}" data-act="setupTwo">${st.two ? 'Sí' : 'No'}</button></div>
    ${st.two ? `<label>Quién</label><select data-chg="setupP2">${others.map((o) => `<option value="${o.id}" ${o.id === st.p2 ? 'selected' : ''}>${esc(o.name)} (${fmt1(o.index)})</option>`).join('')}<option value="new" ${st.p2 === 'new' ? 'selected' : ''}>+ Nuevo jugador…</option></select>
      ${st.p2 === 'new' ? `<div class="grid2"><div><label>Nombre</label><input id="np-name" placeholder="Nombre"></div><div><label>Índice</label><input id="np-idx" inputmode="decimal" placeholder="18,4"></div></div><label>Sexo (para valoración e índices de hoyo)</label><select id="np-sex" data-chg="setupNewSex"><option value="M" ${sex2 === 'M' ? 'selected' : ''}>Hombre</option><option value="F" ${sex2 === 'F' ? 'selected' : ''}>Mujer</option></select>` : ''}
      <label>Barras</label><select data-chg="setupT2">${teeOptions(t2, sex2)}</select>${need2 ? ratingInputs(t2, sex2, '2') : ''}` : ''}</div>
    <div class="card small mut">Hándicap de juego al ${Math.round(S.settings.allowance * 100)} % (Stableford individual). Cámbialo en Ajustes.</div>
    <button class="btn pri big" data-act="startRound">Empezar en el hoyo 1</button>`;
  }
  function ratingInputs(tee, sex, k) {
    return `<div class="banner">No tengo el Course Rating y Slope oficiales de ${tee} (${sex === 'F' ? 'señoras' : 'caballeros'}). Cópialos de la tabla del club:</div><div class="grid2"><div><label>Course Rating</label><input id="cr${k || ''}" inputmode="decimal" placeholder="68,6"></div><div><label>Slope</label><input id="sl${k || ''}" inputmode="numeric" placeholder="127"></div></div>`;
  }

  function vPlay() {
    const r = round(); const h = r.hole; const p0 = r.players[0];
    const tee = COURSE.tees[p0.tee];
    const calcs = r.players.map((_, i) => calcFor(r, i));
    const hc = calcs[0].holes[h - 1];
    const w = windForHole(h);
    const warn = UI.teeWarn && UI.teeWarn.h === h ? `<div class="banner">Desde el tee mido <b>${UI.teeWarn.meas} m</b> al centro del green y la tarjeta dice ${UI.teeWarn.card} m. Puede que la barra esté desplazada por la reforma. <button class="btn sm" data-act="saveTeeHere">Guardar este tee</button> <button class="btn sm ghost" data-act="dismissWarn">Ignorar</button></div>` : '';
    return `<div class="hdr"><button class="btn sm" data-act="prevHole">‹</button><div class="grow" style="text-align:center"><div class="hole-n">Hoyo ${h}</div>
      <div><span class="pill">Par ${hc.par}</span><span class="pill">Hcp ${hc.si}</span>${teeM(p0.tee, h) ? `<span class="pill">${teeM(p0.tee, h)} m</span>` : ''}${w && !S.settings.competition ? `<span class="pill wind">${windArrow(w)} ${Math.round(w.speed)} km/h ${w.label}</span>` : ''}</div></div><button class="btn sm" data-act="nextHole">›</button></div>
    ${warn}${S.settings.competition ? '<div class="banner">Modo competición: solo distancias. Sin viento, desnivel ni recomendación de palo (Regla 4.3).</div>' : ''}
    <div class="card"><div class="dist"><div><div class="lab">Entrada</div><div class="fb" id="d-front">–</div></div><div><div class="lab" id="d-lab">Centro</div><div class="c" id="d-center">–</div></div><div><div class="lab">Fondo</div><div class="fb" id="d-back">–</div></div></div>
      <div class="rec" id="d-rec"></div><div class="small" style="text-align:center;margin-top:4px" id="d-haz"></div><div class="tiny mut" style="text-align:center;margin-top:4px" id="d-gps">Buscando GPS…</div>
      <div class="chips" style="justify-content:center;margin-top:10px">${['tee', 'calle', 'rough', 'bunker'].map((l) => `<button class="chip ${r.lie === l ? 'on' : ''}" data-act="lie" data-l="${l}">${l === 'tee' ? 'Tee' : l[0].toUpperCase() + l.slice(1)}</button>`).join('')}</div>
      <div class="grid2" style="margin-top:10px"><button class="btn" data-act="shot">Marcar golpe</button><button class="btn" data-act="sheetAdjust">Ajustar hoyo / bandera</button></div></div>
    <div class="card">${r.players.map((pp, i) => playerRow(r, i, calcs[i], h)).join('')}
      ${hc.par > 3 ? `<div class="row" style="margin-top:6px"><span class="small mut grow">Calle (${esc(pname(r, 0))})</span><button class="chip ${r.fir[h - 1] === true ? 'on' : ''}" data-act="fir" data-v="1">Sí</button><button class="chip ${r.fir[h - 1] === false ? 'on' : ''}" data-act="fir" data-v="0">No</button></div>` : ''}</div>
    <div id="mapwrap">${mapSVG(h)}</div><div class="tiny mut" style="margin-top:4px">Toca el mapa para medir a un punto · doble toque para corregir el green o el tee</div>
    <div class="grid3" style="margin-top:10px"><button class="btn" data-act="undoBtn" ${r.undo && r.undo.length ? '' : 'disabled style="opacity:.4"'}>↶ Deshacer</button><button class="btn" data-act="view" data-v="card">Tarjeta</button><button class="btn danger" data-act="askFinish">Terminar</button></div>`;
  }
  function windArrow(w) { // flecha hacia donde sopla, relativa al hoyo (arriba = hacia el green)
    const rot = (w.dir + 180 - w.bearing + 360) % 360;
    return `<svg width="14" height="14" viewBox="0 0 24 24" style="transform:rotate(${rot}deg)"><path d="M12 2l6 10h-4v10h-4V12H6z" fill="#cfe"/></svg>`;
  }
  function playerRow(r, i, c, h) {
    const hh = c.holes[h - 1]; const g = r.scores[i][h - 1]; const pt = r.putts[i][h - 1];
    const val = g == null ? '–' : g === 'X' ? 'X' : g;
    return `<div class="pl"><div><b>${esc(pname(r, i))}</b> <span class="dots">${'•'.repeat(Math.max(0, hh.strokes))}</span>
      <div class="pts">${hh.points != null ? `<b style="color:var(--acc2)">${hh.points} pts</b> · ` : ''}${c.points} pts en ${c.played} hoyos</div></div>
      <div class="cnt"><button class="btn" data-act="stroke" data-i="${i}" data-d="-1">−</button><span class="v">${val}</span><button class="btn" data-act="stroke" data-i="${i}" data-d="1">+</button></div>
      <div class="row putt" style="grid-column:1/-1"><span class="small mut">Putts</span><button class="btn" data-act="putt" data-i="${i}" data-d="-1">−</button><span class="v">${pt == null ? '–' : pt}</span><button class="btn" data-act="putt" data-i="${i}" data-d="1">+</button><span class="grow"></span><button class="chip" data-act="pickup" data-i="${i}">Levantar bola</button></div></div>`;
  }
  function updateLive() {
    const r = round(); if (!r || S.view !== 'play') return;
    const h = r.hole; const d = UI.pos ? distancesFrom(UI.pos, h) : null;
    const set = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    if (UI.pos) set('d-gps', `GPS ±${Math.round(UI.pos.acc)} m${UI.pos.acc > 10 ? ' · precisión baja' : ''}`);
    if (d) {
      set('d-center', Math.round(d.target)); set('d-front', d.front != null ? Math.round(d.front) : '–'); set('d-back', d.back != null ? Math.round(d.back) : '–');
      set('d-lab', d.pinLabel[0].toUpperCase() + d.pinLabel.slice(1));
      const rc = recommendation(primary(), h, d.target, r.lie); UI.lastRec = rc;
      const el = $('#d-rec');
      if (el && rc) { const why = [rc.wind && rc.wind.label !== 'calma' ? 'viento' : null, rc.elev != null && Math.abs(rc.elev) >= 2 ? `${rc.elev > 0 ? '+' : '−'}${Math.round(Math.abs(rc.elev))} m desnivel` : null].filter(Boolean).join(', '); el.innerHTML = `<b>${esc(rc.club)}</b>${rc.alt ? ` <span class="mut">o ${esc(rc.alt)}</span>` : ''}${Math.abs(rc.playsLike - d.target) >= 3 ? ` · <span class="small">juega como ${Math.round(rc.playsLike)} m${why ? ' (' + why + ')' : ''}</span>` : ''}${rc.biased ? ' <span class="tiny warn">(sueles quedarte corto)</span>' : ''}`; }
      else if (el) el.innerHTML = '';
      const hz = $('#d-haz'); if (hz) { const l = hazardsList(h); hz.innerHTML = l.map((x) => `<span class="pill">${x.k === 'water' ? '💧 Agua' : '⛱ Búnker'} ${x.reach}–${x.carry}</span>`).join(''); }
    } else if (!holeGeo(h).hasGreen) { set('d-center', '–'); const el = $('#d-rec'); if (el) el.innerHTML = '<span class="small mut">Sin green marcado: usa «Ajustar hoyo» al llegar.</span>'; }
    const mw = $('#mapwrap'); if (mw && !UI.sheet) mw.innerHTML = mapSVG(h);
  }

  function vCard() {
    const r = round() || (UI.viewRound && S.rounds.find((x) => x.id === UI.viewRound));
    if (!r) return `<h1>Tarjeta</h1><div class="card mut">No hay ninguna vuelta en curso.</div>`;
    const calcs = r.players.map((_, i) => calcFor(r, i));
    const half = (a, b) => {
      let t = `<table><tr><th class="l">Hoyo</th>${range(a, b).map((h) => `<th data-act="goHole" data-h="${h}">${h}</th>`).join('')}<th>${a === 1 ? 'Ida' : 'Vta'}</th></tr>`;
      t += `<tr><td class="l mut">Par</td>${range(a, b).map((h) => `<td class="mut">${COURSE.par[h - 1]}</td>`).join('')}<td class="mut">${sumR(COURSE.par, a, b)}</td></tr>`;
      t += `<tr><td class="l mut">Hcp</td>${range(a, b).map((h) => `<td class="mut tiny">${COURSE.si.M[h - 1]}</td>`).join('')}<td></td></tr>`;
      r.players.forEach((pp, i) => {
        const c = calcs[i];
        t += `<tr><td class="l"><b>${esc(pname(r, i)).slice(0, 8)}</b></td>${range(a, b).map((h) => { const x = c.holes[h - 1]; const g = x.gross; const cls = g == null || g === 'X' ? '' : g - x.par <= -1 ? 'ok' : g - x.par >= 2 ? 'bad' : ''; return `<td class="${cls}" data-act="goHole" data-h="${h}">${g == null ? '' : g}${x.strokes ? `<sup class="tiny dots">${'•'.repeat(x.strokes)}</sup>` : ''}</td>`; }).join('')}<td><b>${range(a, b).reduce((s, h) => s + (typeof c.holes[h - 1].gross === 'number' ? c.holes[h - 1].gross : 0), 0) || ''}</b></td></tr>`;
        t += `<tr><td class="l small mut">Pts</td>${range(a, b).map((h) => `<td class="small">${c.holes[h - 1].points == null ? '' : c.holes[h - 1].points}</td>`).join('')}<td class="small"><b>${range(a, b).reduce((s, h) => s + (c.holes[h - 1].points || 0), 0)}</b></td></tr>`;
      });
      return t + '</table>';
    };
    let mp = '';
    if (r.players.length > 1) { const m = C.matchPlay(COURSE, r.players[0], r.players[1], r.scores[0], r.scores[1], calcs[0].ph, calcs[1].ph); if (m.played) mp = `<div class="card">Match play neto: ${m.up === 0 ? 'empatados' : `<b>${esc(m.up > 0 ? pname(r, 0) : pname(r, 1))}</b> ${Math.abs(m.up)} arriba`} tras ${m.played} hoyos</div>`; }
    return `<h1>Tarjeta · ${r.date}</h1><div class="card sc-wrap">${half(1, 9)}</div><div class="card sc-wrap">${half(10, 18)}</div>
    <div class="card">${r.players.map((pp, i) => `<div class="row sp"><b>${esc(pname(r, i))}</b><span>${calcs[i].gross} golpes · <b>${calcs[i].points} pts</b> · HJ ${calcs[i].ph}</span></div>`).join('')}</div>${mp}
    <p class="small mut">Toca un hoyo para ir a él. Los puntos dorados son los golpes que recibes.</p>`;
  }
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const sumR = (arr, a, b) => arr.slice(a - 1, b).reduce((s, x) => s + x, 0);

  function vSummary() {
    const r = S.rounds.find((x) => x.id === UI.viewRound); if (!r || !r.results) return vHome();
    return `<h1>Resumen · ${r.date}</h1>${r.players.map((pp, i) => {
      const res = r.results[i]; const c = calcFor(r, i);
      return `<div class="card"><div class="row sp"><h2 style="margin:0">${esc(pname(r, i))}</h2><span class="pill">${COURSE.tees[pp.tee].label}</span></div>
      <div class="kpis" style="margin-top:8px"><div><div class="kpi">${res.points}</div><div class="small mut">puntos</div></div><div><div class="kpi">${res.gross}</div><div class="small mut">golpes</div></div><div><div class="kpi">${res.diff != null ? fmt1(res.diff) : '–'}</div><div class="small mut">diferencial</div></div></div>
      <div class="small" style="margin-top:8px">${res.rating ? `CR ${fmt1(res.rating.cr)} · Slope ${res.rating.slope} · ` : ''}Hcp campo ${res.ch} · juego ${res.ph} · ajustado ${res.ags}${res.esr ? ` · <span class="ok">vuelta excepcional (−${res.esr})</span>` : ''}</div>
      ${statsLine(r, i)}
      ${res.estAfter != null ? `<div class="small ok">Índice estimado tras la vuelta: ${fmt1(res.estAfter)} (oficial ${fmt1(res.indexBefore)})</div>` : ''}
      <div class="sc-wrap"><table style="margin-top:8px"><tr><th>H</th>${range(1, 18).map((h) => `<th>${h}</th>`).join('')}</tr><tr><td class="mut">G</td>${c.holes.map((x) => `<td>${x.gross == null ? '' : x.gross}</td>`).join('')}</tr><tr><td class="mut">P</td>${c.holes.map((x) => `<td>${x.points == null ? '' : x.points}</td>`).join('')}</tr></table></div></div>`;
    }).join('')}
    <div class="grid2"><button class="btn pri" data-act="speakSummary">Escuchar resumen</button><button class="btn" data-act="share">Compartir</button></div>
    <button class="btn" style="width:100%;margin-top:10px" data-act="reopen" data-id="${r.id}">¿Terminada por error? Reabrir y seguir jugando</button>
    <button class="btn big" style="margin-top:10px" data-act="view" data-v="home">Volver al inicio</button>`;
  }

  function roundStats(r, i) {
    const par = COURSE.par; let gir = 0, girN = 0, fir = 0, firN = 0, putts = 0, puttN = 0;
    for (let h = 0; h < 18; h++) {
      const g = r.scores[i][h], p = r.putts[i][h];
      if (typeof g === 'number' && p != null) { girN++; if (g - p <= par[h] - 2) gir++; putts += p; puttN++; }
      if (i === 0 && par[h] > 3 && r.fir[h] != null) { firN++; if (r.fir[h]) fir++; }
    }
    return { gir, girN, fir, firN, putts, puttN };
  }
  function statsLine(r, i) { const st = roundStats(r, i); const parts = []; if (st.firN) parts.push(`Calles ${st.fir}/${st.firN}`); if (st.girN) parts.push(`Greens en regulación ${st.gir}/${st.girN}`); if (st.puttN) parts.push(`${st.putts} putts (${fmt(st.putts / st.puttN, 1)} por hoyo)`); return parts.length ? `<div class="small" style="margin-top:4px">${parts.join(' · ')}</div>` : ''; }
  function vClubs() {
    const p = player(UI.clubsPid) || primary(); const eff = clubsFor(p);
    const names = C.CLUB_ORDER.filter((c) => p.clubs[c] != null).concat(Object.keys(p.clubs).filter((c) => !C.CLUB_ORDER.includes(c)));
    const missing = C.CLUB_ORDER.filter((c) => p.clubs[c] == null);
    return `<h1>Mis palos</h1>${S.players.length > 1 ? `<select data-chg="clubsPid">${S.players.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
    <div class="card"><table><tr><th class="l">Palo</th><th>Tu dato (m)</th><th>Aprendido</th><th>±</th></tr>${names.map((c) => { const st = C.clubStats(p.shots, c); return `<tr><td class="l">${esc(c)}</td><td style="width:90px"><input data-chg="clubDist" data-c="${esc(c)}" value="${p.clubs[c] || ''}" inputmode="numeric" style="padding:6px;text-align:center"></td><td>${st ? `<b class="${st.n >= 5 ? 'ok' : ''}">${st.mean}</b> <span class="tiny mut">(${st.n})</span>` : '<span class="mut">–</span>'}</td><td class="small mut">${st && st.n >= 3 ? st.sd : ''}</td></tr>`; }).join('')}</table>
    <p class="small mut">Con 5 golpes medidos, la app usa la distancia aprendida (en verde) en vez de la tuya. Los golpes raros (topes) se descartan.</p>
    ${missing.length ? `<label>Añadir palo</label><select data-chg="addClub"><option value="">Elegir…</option>${missing.map((c) => `<option>${c}</option>`).join('')}</select>` : ''}</div>
    <div class="card row sp"><div><b>Salir sin driver</b><div class="small mut">Recomendar el «Palo de salida» desde el tee</div></div><button class="btn sm ${S.settings.preferTeeClub ? 'on' : ''}" data-act="toggle" data-k="preferTeeClub">${S.settings.preferTeeClub ? 'Sí' : 'No'}</button></div>`;
  }

  function vMore() {
    return `<h1>Más</h1>${[['players', 'Jugadores y hándicap', 'Índice oficial, acompañantes'], ['course', 'Campos', 'Pineda, Tánger y campos nuevos; tarjeta y mapa'], ['practice', 'Campo de prácticas', 'Medir distancias de tus palos'], ['history', 'Historial', 'Vueltas y evolución del índice'], ['settings', 'Ajustes', 'Voz, cambio de hoyo, copia de seguridad']].map(([v, t, s]) => `<div class="card row sp" data-act="view" data-v="${v}"><div><b>${t}</b><div class="small mut">${s}</div></div><span class="mut">›</span></div>`).join('')}`;
  }
  function vPlayers() {
    return `<h1>Jugadores</h1>${S.players.map((p) => { const est = estIndex(p); return `<div class="card"><div class="row sp"><b>${esc(p.name)}${p.primary ? ' (tú)' : ''}</b><span class="small mut">${p.sex === 'F' ? 'Mujer' : 'Hombre'}</span></div>
      <div class="grid2"><div><label>Índice oficial</label><input data-chg="pIndex" data-id="${p.id}" value="${fmt1(p.index)}" inputmode="decimal"></div><div><label>Barras habituales</label><select data-chg="pTee" data-id="${p.id}">${teeOptions(p.tee, p.sex)}</select></div></div>
      <div class="small mut" style="margin-top:6px">Estimado por la app: ${est != null ? fmt1(est) : 'aún no (mínimo 3 vueltas)'} · ${p.records.length} vueltas registradas</div>
      <div class="row" style="margin-top:8px"><input id="hist-${p.id}" placeholder="Diferencial antiguo (p. ej. 21,4)" inputmode="decimal"><button class="btn sm" data-act="addHist" data-id="${p.id}">Añadir</button></div>
      ${!p.primary ? `<button class="btn sm danger" style="margin-top:8px" data-act="delPlayer" data-id="${p.id}">Eliminar</button>` : ''}</div>`; }).join('')}
    <div class="card"><h3>Nuevo acompañante</h3><div class="grid2"><div><label>Nombre</label><input id="add-name"></div><div><label>Índice</label><input id="add-idx" inputmode="decimal"></div></div><label>Sexo</label><select id="add-sex"><option value="M">Hombre</option><option value="F">Mujer</option></select><button class="btn pri" style="margin-top:10px;width:100%" data-act="addPlayer">Añadir</button></div>
    <p class="small mut">Puedes cargar diferenciales de vueltas antiguas para que el índice estimado arranque antes. También por voz: «mi hándicap ahora es 19,8».</p>`;
  }
  function vCourse() {
    const c = COURSE; const builtin = C.COURSES.some((b) => b.id === c.id);
    const rows = range(1, 18).map((h) => { const g = GEO().holes[h] || {}; const m = g.manual || {}; const hg = holeGeo(h); return `<tr><td>${h}</td><td>${hg.tee ? (m.tee ? '<span class="ok">tuyo</span>' : 'OSM') : '<span class="warn">falta</span>'}</td><td>${hg.hasGreen ? (m.center ? '<span class="ok">tuyo</span>' : 'OSM') : '<span class="warn">falta</span>'}</td><td>${m.front && m.back ? '<span class="ok">sí</span>' : g.greenPoly ? 'OSM' : '–'}</td><td>${m.tee || m.center || m.front ? `<button class="chip" data-act="clearManual" data-h="${h}">Borrar</button>` : ''}</td></tr>`; }).join('');
    const cell = (k, h, v, w) => `<td><input data-chg="cEdit" data-k="${k}" data-h="${h}" value="${v == null ? '' : v}" inputmode="numeric" style="padding:4px;width:${w || 40}px;text-align:center;font-size:14px"></td>`;
    const holesTbl = (a, b) => `<table><tr><th class="l">Hoyo</th>${range(a, b).map((h) => `<th>${h}</th>`).join('')}</tr><tr><td class="l small">Par</td>${range(a, b).map((h) => cell('par', h, c.par[h - 1], 34)).join('')}</tr><tr><td class="l small">Hcp C</td>${range(a, b).map((h) => cell('siM', h, c.si.M[h - 1], 34)).join('')}</tr><tr><td class="l small">Hcp S</td>${range(a, b).map((h) => cell('siF', h, c.si.F[h - 1], 34)).join('')}</tr>${Object.keys(c.tees).map((t) => `<tr><td class="l small">${esc(c.tees[t].label)}</td>${range(a, b).map((h) => cell('m:' + t, h, c.tees[t].m ? c.tees[t].m[h - 1] : '', 34)).join('')}</tr>`).join('')}</table>`;
    const tr = Object.keys(c.tees).map((t) => ['M', 'F'].map((sx) => { const rt = rating(t, sx); return `<tr><td class="l">${esc(c.tees[t].label)} ${sx === 'F' ? '(S)' : '(C)'}</td><td><input data-chg="rate" data-t="${t}" data-s="${sx}" data-f="cr" value="${rt ? fmt1(rt.cr) : ''}" inputmode="decimal" style="padding:6px;width:70px;text-align:center"></td><td><input data-chg="rate" data-t="${t}" data-s="${sx}" data-f="slope" value="${rt ? rt.slope : ''}" inputmode="numeric" style="padding:6px;width:60px;text-align:center"></td></tr>`; }).join('')).join('');
    const siOk = (arr) => arr.slice().sort((x, y) => x - y).every((v, i) => v === i + 1);
    return `<h1>Campos</h1><select data-chg="courseSel">${S.courses.map((x) => `<option value="${x.id}" ${x.id === c.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <button class="btn" style="width:100%;margin-top:8px" data-act="newCourse">+ Añadir un campo nuevo</button>
    <div class="card"><label style="margin-top:0">Nombre</label><input data-chg="cName" value="${esc(c.name)}">
      <div class="small mut" style="margin-top:6px">${esc(c.source || 'Campo añadido por ti')}</div>
      ${c.verified === false ? `<div class="banner">Datos sin verificar. Cuando los cotejes con la tarjeta oficial, márcalos. <button class="btn sm" data-act="verifyCourse">Ya están verificados</button></div>` : ''}
      <div class="small mut">Centro: ${c.center ? fmt(c.center.lat, 5) + ', ' + fmt(c.center.lng, 5) : 'sin definir'}</div>
      <div class="grid2" style="margin-top:8px"><button class="btn sm" data-act="centerHere">Centro = mi ubicación</button><button class="btn sm pri" data-act="osm">Descargar mapa (OSM)</button></div>
      <div class="small mut" style="margin-top:6px">Mapa descargado: ${GEO().osmDate || 'nunca'}. Tus marcas en el campo siempre mandan sobre lo descargado.</div></div>
    <div class="card sc-wrap"><h3>Tarjeta</h3>${holesTbl(1, 9)}${holesTbl(10, 18)}
      ${!siOk(c.si.M) ? '<div class="banner">Los hándicaps de hoyo de caballeros deben ser del 1 al 18 sin repetir.</div>' : ''}
      <div class="small mut">Par total ${c.par.reduce((a, b) => a + b, 0)}. Cambios guardados al momento.</div>
      <div class="row" style="margin-top:8px"><input id="newTee" placeholder="Nueva barra (p. ej. Verdes)"><button class="btn sm" data-act="addTee">Añadir barra</button></div></div>
    <div class="card"><h3>Course Rating y Slope</h3><table><tr><th class="l">Barras</th><th>CR</th><th>Slope</th></tr>${tr}</table><p class="small mut">(C) caballeros · (S) señoras. Déjalo vacío si no existe.</p></div>
    <div class="card"><h3>Greens y tees (GPS)</h3><table><tr><th>Hoyo</th><th>Tee</th><th>Green</th><th>Entr./fondo</th><th></th></tr>${rows}</table></div>
    ${!builtin ? `<button class="btn danger" style="width:100%" data-act="delCourse">Eliminar este campo</button>` : `<button class="btn sm ghost" data-act="resetCourse">Restaurar la tarjeta original de la app</button>`}`;
  }
  function vHistory() {
    const rs = S.rounds.filter((x) => x.finished).slice().reverse();
    const p = primary();
    const pts = p.indexHistory.slice(-40);
    let chart = '';
    if (pts.length > 1) {
      const vals = pts.map((x) => x.index); const mn = Math.min(...vals) - 1, mx = Math.max(...vals) + 1;
      const X = (i) => 20 + (i * 300) / (pts.length - 1), Y = (v) => 130 - ((v - mn) / (mx - mn)) * 110;
      const line = (f) => pts.map((x, i) => (f(x) ? `${X(i).toFixed(1)},${Y(x.index).toFixed(1)}` : null)).filter(Boolean).join(' ');
      chart = `<svg viewBox="0 0 340 150" width="100%"><polyline points="${line((x) => x.official)}" fill="none" stroke="#f3f7fb" stroke-width="2"/><polyline points="${line((x) => !x.official)}" fill="none" stroke="#7ed957" stroke-width="2" stroke-dasharray="4 3"/>${pts.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x.index)}" r="3" fill="${x.official ? '#fff' : '#7ed957'}"/>`).join('')}<text x="4" y="14" fill="#9fb6cc" font-size="10">${fmt1(mx)}</text><text x="4" y="140" fill="#9fb6cc" font-size="10">${fmt1(mn)}</text></svg><div class="small mut">Blanco: oficial · Verde: estimado por la app</div>`;
    }
    return `<h1>Historial</h1><div class="card"><h3>Evolución del índice · ${esc(p.name)}</h3>${chart || '<span class="small mut">Aparecerá al jugar vueltas.</span>'}</div>
    ${rs.length ? rs.map((x) => `<div class="card row sp" data-act="openRound" data-id="${x.id}"><div><b>${x.date}</b> <span class="small mut">${esc(courseName(x.course))}</span><div class="small mut">${x.players.map((pp, i) => `${esc(player(pp.pid) ? player(pp.pid).name : '?')} ${x.results[i].points} pts`).join(' · ')}</div></div><div class="small">${x.results[0].diff != null ? 'Dif. ' + fmt1(x.results[0].diff) : 'incompleta'}</div></div>`).join('') : '<div class="card mut">Aún no hay vueltas terminadas.</div>'}`;
  }
  function vPractice() {
    const pr = S.practice; const p = player(pr.pid) || primary();
    const names = C.CLUB_ORDER.filter((c) => p.clubs[c] != null);
    const recent = p.shots.filter((s) => s.practice).slice(-8).reverse();
    return `<h1>Campo de prácticas</h1><div class="card"><label>Palo</label><select data-chg="prClub">${names.map((c) => `<option ${c === pr.club ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <div class="chips" style="margin-top:10px">${['tee', 'calle', 'rough', 'bunker'].map((l) => `<button class="chip ${pr.lie === l ? 'on' : ''}" data-act="prLie" data-l="${l}">${l}</button>`).join('')}</div>
      <h3>Con GPS (en el campo)</h3><div class="grid2"><button class="btn" data-act="prStart">1 · Marcar dónde golpeo</button><button class="btn pri" data-act="prEnd">2 · Estoy en la bola</button></div><div class="small mut" id="pr-live" style="margin-top:6px">${UI.pos ? 'GPS listo' : 'Buscando GPS…'}</div>
      <h3>En el driving range</h3><div class="row"><input id="pr-dist" inputmode="numeric" placeholder="Distancia (m)"><button class="btn" data-act="prAdd">Anotar</button></div>
      <p class="small mut">Por voz: «hierro 7, 135».</p></div>
    <div class="card"><h3>${esc(pr.club)}</h3>${(() => { const st = C.clubStats(p.shots, pr.club); return st ? `<div class="kpis"><div><div class="kpi">${st.mean}</div><div class="small mut">media</div></div><div><div class="kpi">±${st.sd}</div><div class="small mut">dispersión</div></div><div><div class="kpi">${st.p80}</div><div class="small mut">8 de 10 pasan</div></div></div><div class="small mut" style="text-align:center">${st.n} golpes</div>` : '<span class="mut small">Sin golpes todavía.</span>'; })()}</div>
    ${tsession(p)}
    ${recent.length ? `<div class="card"><h3>Últimos</h3>${recent.map((s) => `<div class="row sp small"><span>${esc(s.club)} · ${s.lie || ''}</span><b>${s.dist} m</b></div>`).join('')}</div>` : ''}`;
  }
  function tsession(p) {
    const cands = ['Driver', 'Palo de salida', 'Madera 3', 'Madera 5', 'Híbrido 22'].filter((c) => p.clubs[c] != null);
    const rows = cands.map((c) => ({ c, st: C.clubStats(p.shots.filter((s) => s.lie === 'tee' || s.practice), c) })).filter((x) => x.st);
    if (!rows.length) return '';
    const best = rows.slice().sort((a, b) => Math.abs(a.st.mean - 210) + a.st.sd - (Math.abs(b.st.mean - 210) + b.st.sd))[0];
    return `<div class="card"><h3>Palo de salida (objetivo 210 m)</h3>${rows.map((x) => `<div class="row sp small"><span>${x.c}</span><span>${x.st.mean} m ±${x.st.sd} (${x.st.n})</span></div>`).join('')}<div class="small" style="margin-top:6px">Mejor opción ahora: <b class="ok">${best.c}</b> (más cerca de 210 m con menos dispersión)</div></div>`;
  }
  function vSettings() {
    const s = S.settings;
    return `<h1>Ajustes</h1><div class="card"><h3>Voz del narrador</h3><div class="chips">${[['completo', 'Todo'], ['final', 'Solo resumen final'], ['off', 'Silencio']].map(([k, l]) => `<button class="chip ${s.narrator === k ? 'on' : ''}" data-act="narr" data-k="${k}">${l}</button>`).join('')}</div><button class="btn sm" style="margin-top:10px" data-act="testVoice">Probar voz</button></div>
    <div class="card row sp"><div><b>Cambio de hoyo automático</b><div class="small mut">Al llegar al siguiente tee</div></div><button class="btn sm ${s.autoHole ? 'on' : ''}" data-act="toggle" data-k="autoHole">${s.autoHole ? 'Sí' : 'No'}</button></div>
    <div class="card row sp"><div><b>Modo competición</b><div class="small mut">Solo distancias: sin viento, desnivel ni palo recomendado</div></div><button class="btn sm ${s.competition ? 'on' : ''}" data-act="toggle" data-k="competition">${s.competition ? 'Sí' : 'No'}</button></div>
    <div class="card row sp"><div><b>Desnivel en la distancia</b><div class="small mut">«Juega como» según la altura del green (necesita cobertura)</div></div><button class="btn sm ${s.elevation ? 'on' : ''}" data-act="toggle" data-k="elevation">${s.elevation ? 'Sí' : 'No'}</button></div>
    <div class="card"><label>Porcentaje de hándicap de juego</label><select data-chg="allow">${[1, 0.95, 0.9, 0.85].map((a) => `<option value="${a}" ${a === s.allowance ? 'selected' : ''}>${Math.round(a * 100)} %</option>`).join('')}</select>
      <label>Efecto del viento en contra (% por km/h)</label><input data-chg="wa" value="${fmt(s.windAgainst * 100, 1)}" inputmode="decimal"><label>A favor (% por km/h)</label><input data-chg="wf" value="${fmt(s.windFavor * 100, 1)}" inputmode="decimal"></div>
    <div class="card"><h3>Copia de seguridad</h3><div class="grid2"><button class="btn" data-act="export">Exportar</button><label class="btn" style="margin:0;text-align:center;color:var(--txt);font-size:17px;display:flex;align-items:center;justify-content:center">Importar<input type="file" accept="application/json" data-chg="import" style="display:none"></label></div><p class="small mut">Todo se guarda en este móvil. Exporta de vez en cuando y guarda el archivo en Drive.</p></div>
    <p class="tiny mut">Golf Pineda v1 · Datos de campo © OpenStreetMap · Tiempo: Open-Meteo</p>`;
  }

  // ---------------- Hojas (menús) ----------------
  function sheetAdjust() {
    const r = round(); const h = r.hole; const pin = r.pins[h];
    return `<h2 style="margin-top:0">Ajustar hoyo ${h}</h2><p class="small mut">Ponte de pie en el sitio y pulsa. ${UI.pos ? `GPS ±${Math.round(UI.pos.acc)} m` : 'Sin GPS todavía.'}</p>
    <h3>Bandera de hoy</h3><div class="chips">${[['delante', 'Delante'], ['centro', 'Centro'], ['detras', 'Detrás']].map(([k, l]) => `<button class="chip ${pin === k ? 'on' : ''}" data-act="pinPreset" data-k="${k}">${l}</button>`).join('')}<button class="chip ${pin && pin.lat ? 'on' : ''}" data-act="mark" data-k="pin">Bandera aquí</button></div>
    <h3>Calibrar el campo (se guarda para siempre)</h3><div class="grid2"><button class="btn" data-act="mark" data-k="tee">Tee aquí</button><button class="btn" data-act="mark" data-k="center">Centro green aquí</button><button class="btn" data-act="mark" data-k="front">Entrada green aquí</button><button class="btn" data-act="mark" data-k="back">Fondo green aquí</button></div>
    <button class="btn sm ghost" style="margin-top:10px" data-act="clearManual" data-h="${h}">Borrar mis marcas de este hoyo</button>
    <button class="btn big" style="margin-top:12px" data-act="closeSheet">Cerrar</button>`;
  }
  function sheetShot() {
    const p = primary(); const names = C.CLUB_ORDER.filter((c) => p.clubs[c] != null);
    const recc = UI.lastRec && UI.lastRec.club;
    return `<h2 style="margin-top:0">¿Con qué palo?</h2><p class="small mut">Marca el golpe donde estás. Al marcar el siguiente (o al cambiar de hoyo) mido la distancia y aprendo.</p><div class="grid3">${names.map((c) => `<button class="btn sm ${c === recc ? 'on' : ''}" data-act="shotClub" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div><button class="btn big" style="margin-top:12px" data-act="closeSheet">Cancelar</button>`;
  }
  function sheetMapTap() {
    const t = UI.mapTap;
    return `<h2 style="margin-top:0">Punto del mapa</h2><p class="small">${UI.pos ? `Hasta el punto: <b>${Math.round(C.haversine(UI.pos, t.pt))} m</b> · ` : ''}del punto a bandera: <b>${Math.round(C.haversine(t.pt, holeGeo(t.h).green.center))} m</b></p>
    <p class="small mut">Si el green del mapa no está bien (por la reforma), puedes corregirlo desde aquí:</p><div class="grid2"><button class="btn sm" data-act="tapSet" data-k="center">Centro green aquí</button><button class="btn sm" data-act="tapSet" data-k="tee">Tee aquí</button><button class="btn sm" data-act="tapSet" data-k="front">Entrada aquí</button><button class="btn sm" data-act="tapSet" data-k="back">Fondo aquí</button></div><button class="btn big" style="margin-top:12px" data-act="closeSheet">Cerrar</button>`;
  }
  function setManual(h, k, pt) {
    GEO().holes[h] = GEO().holes[h] || {}; const g = GEO().holes[h]; g.manual = g.manual || {};
    g.manual[k] = { lat: pt.lat, lng: pt.lng };
    if (k === 'center' || k === 'tee') setTimeout(prefetchElev, 50);
    if ((k === 'front' || k === 'back') && g.manual.front && g.manual.back && !g.manual.center) g.manual.center = { lat: (g.manual.front.lat + g.manual.back.lat) / 2, lng: (g.manual.front.lng + g.manual.back.lng) / 2 };
    save();
  }

  // ---------------- Acciones ----------------
  const A = {
    view: (el) => { const v = el.dataset.v; UI.sheet = null; if (v === 'play' && !round()) S.view = 'setup'; else S.view = v; if (v === 'practice') startGPS(); save(); render(); window.scrollTo(0, 0); },
    mic: () => listen(),
    closeSheet: (el, e) => { if (e && e.target.closest('[data-stop]') && el.classList.contains('sheet')) return; UI.sheet = null; render(); },
    setupTwo: () => { UI.setup.two = !UI.setup.two; render(); },
    startRound: () => {
      if (round()) { S.view = 'play'; render(); toast(`Tienes una vuelta en curso (hoyo ${round().hole}). Termínala antes de empezar otra.`); return; }
      const st = UI.setup; const p = primary();
      const readRating = (tee, sex, k) => { if (rating(tee, sex)) return true; const cr = parseFloat(($('#cr' + (k || '')) || {}).value.replace(',', '.')), sl = parseInt(($('#sl' + (k || '')) || {}).value, 10); if (!(cr > 50 && sl >= 55 && sl <= 155)) { toast('Introduce Course Rating y Slope válidos.'); return false; } COURSE.tees[tee].rating = COURSE.tees[tee].rating || {}; COURSE.tees[tee].rating[sex] = { cr, slope: sl }; save(); return true; };
      if (!readRating(st.t1, p.sex)) return;
      const players = [{ pid: p.id, tee: st.t1 }];
      if (st.two) {
        let p2 = st.p2 !== 'new' ? player(st.p2) : null;
        if (!p2) {
          const nm = ($('#np-name').value || '').trim(); const ix = parseFloat(($('#np-idx').value || '').replace(',', '.'));
          if (!nm || isNaN(ix)) { toast('Pon nombre e índice del jugador 2.'); return; }
          p2 = { id: uid(), name: nm, index: C.r1(ix), sex: $('#np-sex').value, tee: st.t2 || 'amarillas', clubs: {}, shots: [], recResults: [], records: [], indexHistory: [{ date: today(), index: C.r1(ix), official: true }] };
          S.players.push(p2); st.p2 = p2.id;
        }
        const t2 = st.t2 || p2.tee;
        if (!readRating(t2, p2.sex, '2')) return;
        players.push({ pid: p2.id, tee: t2 });
      }
      p.tee = st.t1; UI.teeWarn = null;
      newRound({ players }); render();
    },
    prevHole: () => goHole(round().hole - 1),
    nextHole: () => { closeOpenShotsOnHoleChange(round().hole); goHole(round().hole + 1); },
    goHole: (el) => { if (round()) { S.view = 'play'; goHole(+el.dataset.h); } },
    stroke: (el) => {
      const r = round(); const i = +el.dataset.i, d = +el.dataset.d, h = r.hole;
      let g = r.scores[i][h - 1]; if (g === 'X' || g == null) g = d > 0 ? COURSE.par[h - 1] : COURSE.par[h - 1]; else g = Math.max(1, Math.min(15, g + d));
      pushUndo({ i, h, g: r.scores[i][h - 1], p: r.putts[i][h - 1] }); r.scores[i][h - 1] = g; save(); render();
      clearTimeout(UI.scoreT); UI.scoreT = setTimeout(() => scoreNarration(h, [i]), 2200);
    },
    putt: (el) => { const r = round(); const i = +el.dataset.i, d = +el.dataset.d, h = r.hole; const v = r.putts[i][h - 1]; r.putts[i][h - 1] = Math.max(0, Math.min(6, (v == null ? (d > 0 ? 1 : 0) : v + d))); save(); render(); },
    pickup: (el) => setScore(+el.dataset.i, round().hole, 'X'),
    fir: (el) => { const r = round(); r.fir[r.hole - 1] = el.dataset.v === '1'; save(); render(); },
    lie: (el) => { round().lie = el.dataset.l; save(); render(); },
    shot: () => { UI.sheet = sheetShot; render(); },
    shotClub: (el) => { UI.sheet = null; markShot(el.dataset.c); },
    sheetAdjust: () => { UI.sheet = sheetAdjust; render(); },
    pinPreset: (el) => { const r = round(); r.pins[r.hole] = el.dataset.k; save(); UI.sheet = null; render(); },
    mark: (el) => {
      const r = round(); const k = el.dataset.k; if (!UI.pos) { toast('Sin GPS todavía.'); return; }
      if (UI.pos.acc > 15) toast(`Precisión GPS baja (±${Math.round(UI.pos.acc)} m). Guardado igualmente; repítelo si puedes.`);
      if (k === 'pin') r.pins[r.hole] = { lat: UI.pos.lat, lng: UI.pos.lng }; else setManual(r.hole, k, UI.pos);
      save(); UI.sheet = null; render(); toast('Guardado.');
    },
    clearManual: (el) => { const h = +el.dataset.h; if (GEO().holes[h]) delete GEO().holes[h].manual; save(); UI.sheet = null; render(); toast(`Marcas del hoyo ${h} borradas.`); },
    tapSet: (el) => { setManual(UI.mapTap.h, el.dataset.k, UI.mapTap.pt); UI.sheet = null; UI.mapTap = null; render(); toast('Corregido.'); },
    saveTeeHere: () => { const r = round(); if (UI.pos) setManual(r.hole, 'tee', UI.pos); UI.teeWarn = null; render(); toast('Tee guardado con la posición real.'); },
    dismissWarn: () => { UI.teeWarn = null; render(); },
    askFinish: () => { UI.sheet = () => `<h2 style="margin-top:0">¿Terminar la vuelta?</h2><p class="small mut">${round().scores[0].filter((x) => x == null).length ? 'Faltan hoyos por anotar: la vuelta no contará para el hándicap.' : 'Calculo puntos, diferencial e índice.'}</p><button class="btn pri big" data-act="finish">Terminar y ver resumen</button><button class="btn big" style="margin-top:8px" data-act="closeSheet">Seguir jugando</button>`; render(); },
    finish: () => { UI.sheet = null; finishRound(); },
    reopen: (el) => reopenRound(el.dataset.id),
    recover: () => { UI.sheet = null; UI.mapTap = null; S.view = round() ? 'play' : 'home'; save(); render(); },
    resume: (el) => { if (round()) { toast('Ya hay una vuelta en curso.'); return; } S.current = el.dataset.id; S.view = 'play'; save(); startGPS(); wake(true); render(); },
    discard: (el) => { const id = el.dataset.id; UI.sheet = () => `<h2 style="margin-top:0">¿Descartar esa vuelta?</h2><p class="small mut">Se borra y no cuenta para nada.</p><button class="btn danger big" data-act="discardOk" data-id="${id}">Descartar</button><button class="btn big" style="margin-top:8px" data-act="closeSheet">Cancelar</button>`; render(); },
    discardOk: (el) => { S.rounds = S.rounds.filter((x) => x.id !== el.dataset.id); UI.sheet = null; save(); render(); },
    undoBtn: () => undo(),
    openRound: (el) => { UI.viewRound = el.dataset.id; S.view = 'summary'; render(); },
    speakSummary: () => { const r = S.rounds.find((x) => x.id === UI.viewRound); if (r) speak(summaryText(r), true); },
    share: async () => { const r = S.rounds.find((x) => x.id === UI.viewRound); if (!r) return; const t = `Golf Pineda ${r.date}\n` + r.players.map((pp, i) => `${pname(r, i)}: ${r.results[i].points} pts, ${r.results[i].gross} golpes${r.results[i].diff != null ? ', dif. ' + fmt1(r.results[i].diff) : ''}`).join('\n'); try { if (navigator.share) await navigator.share({ text: t }); else { await navigator.clipboard.writeText(t); toast('Copiado.'); } } catch (e) {} },
    toggle: (el) => { const k = el.dataset.k; S.settings[k] = !S.settings[k]; save(); render(); },
    narr: (el) => { S.settings.narrator = el.dataset.k; save(); render(); },
    testVoice: () => speak('Hoyo 10, par 4, 375 metros. Hándicap del hoyo 1: recibes dos golpes.', true),
    osm: () => downloadOSM(),
    newCourse: () => { const id = 'c' + uid(); const c = { id, name: 'Campo nuevo', center: UI.pos ? { lat: UI.pos.lat, lng: UI.pos.lng } : null, verified: true, source: 'Añadido por ti', par: Array(18).fill(4), si: { M: range(1, 18), F: range(1, 18) }, tees: { amarillas: { label: 'Amarillas', color: '#f2d24b', m: Array(18).fill(null), rating: { M: null, F: null } }, rojas: { label: 'Rojas', color: '#d9534f', m: Array(18).fill(null), rating: { M: null, F: null } } } }; S.courses.push(c); S.courseId = id; save(); render(); toast(c.center ? 'Campo creado con tu ubicación como centro. Rellena la tarjeta y descarga el mapa.' : 'Campo creado. Pulsa «Centro = mi ubicación» cuando estés allí.', 5000); },
    centerHere: () => { if (!UI.pos) { startGPS(); toast('Buscando GPS… vuelve a pulsar en unos segundos.'); return; } COURSE.center = { lat: UI.pos.lat, lng: UI.pos.lng }; save(); render(); toast('Centro del campo guardado.'); },
    verifyCourse: () => { COURSE.verified = true; COURSE.source = (COURSE.source || '') + ' · verificado por ti ' + today(); save(); render(); },
    addTee: () => { const nm = ($('#newTee').value || '').trim(); if (!nm) return; const k = C.normalize(nm).replace(/\s+/g, '-'); COURSE.tees[k] = { label: nm, color: '#999', m: Array(18).fill(null), rating: { M: null, F: null } }; save(); render(); },
    delCourse: () => { UI.sheet = () => `<h2 style="margin-top:0">¿Eliminar ${esc(COURSE.name)}?</h2><p class="small mut">Se borra la tarjeta y las marcas GPS de este campo. Las vueltas jugadas se conservan.</p><button class="btn danger big" data-act="delCourseOk">Eliminar</button><button class="btn big" style="margin-top:8px" data-act="closeSheet">Cancelar</button>`; render(); },
    delCourseOk: () => { const id = COURSE.id; S.courses = S.courses.filter((c) => c.id !== id); delete S.geos[id]; S.courseId = 'pineda'; UI.sheet = null; save(); render(); },
    resetCourse: () => { const b = C.COURSES.find((x) => x.id === COURSE.id); if (!b) return; const i = S.courses.findIndex((x) => x.id === COURSE.id); S.courses[i] = JSON.parse(JSON.stringify(b)); save(); render(); toast('Tarjeta original restaurada.'); },
    addPlayer: () => { const nm = $('#add-name').value.trim(); const ix = parseFloat($('#add-idx').value.replace(',', '.')); if (!nm || isNaN(ix)) { toast('Nombre e índice, por favor.'); return; } S.players.push({ id: uid(), name: nm, index: C.r1(ix), sex: $('#add-sex').value, tee: 'amarillas', clubs: {}, shots: [], recResults: [], records: [], indexHistory: [{ date: today(), index: C.r1(ix), official: true }] }); save(); render(); },
    delPlayer: (el) => { S.players = S.players.filter((p) => p.id !== el.dataset.id); save(); render(); },
    addHist: (el) => { const p = player(el.dataset.id); const v = parseFloat(($('#hist-' + p.id).value || '').replace(',', '.')); if (isNaN(v)) return; p.records.unshift({ date: '2000-01-01', diff: C.r1(v), esr: 0 }); save(); render(); toast('Diferencial añadido.'); },
    export: () => { const blob = new Blob([JSON.stringify(S)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `golf-pineda-${today()}.json`; a.click(); },
    prLie: (el) => { S.practice.lie = el.dataset.l; save(); render(); },
    prStart: () => { if (!UI.pos) { toast('Esperando GPS…'); return; } S.practice.start = { lat: UI.pos.lat, lng: UI.pos.lng }; save(); toast('Marca guardada. Ve hasta la bola.'); updatePractice(); },
    prEnd: () => { const st = S.practice.start; if (!st || !UI.pos) { toast('Primero marca dónde golpeas.'); return; } const d = C.haversine(st, UI.pos); addPracticeShot(player(S.practice.pid) || primary(), S.practice.club, d); S.practice.start = null; save(); speak(`${S.practice.club}: ${Math.round(d)} metros.`, true); render(); },
    prAdd: () => { const v = parseFloat(($('#pr-dist').value || '').replace(',', '.')); if (!(v > 10)) return; addPracticeShot(player(S.practice.pid) || primary(), S.practice.club, v); }
  };
  const CHG = {
    setupCourse: (el) => { S.courseId = el.value; save(); render(); },
    setupT1: (el) => { UI.setup.t1 = el.value; render(); },
    setupT2: (el) => { UI.setup.t2 = el.value; render(); },
    setupP2: (el) => { UI.setup.p2 = el.value; UI.setup.t2 = null; render(); },
    setupNewSex: (el) => { UI.setup.newSex = el.value; render(); },
    clubsPid: (el) => { UI.clubsPid = el.value; render(); },
    clubDist: (el) => { const p = player(UI.clubsPid) || primary(); const v = parseInt(el.value, 10); if (v > 0) p.clubs[el.dataset.c] = v; else delete p.clubs[el.dataset.c]; save(); },
    addClub: (el) => { if (!el.value) return; const p = player(UI.clubsPid) || primary(); p.clubs[el.value] = el.value === 'Palo de salida' ? 210 : 100; save(); render(); },
    pIndex: (el) => { const p = player(el.dataset.id); const v = parseFloat(el.value.replace(',', '.')); if (!isNaN(v) && v !== p.index) { setOfficialIndex(p, v); toast('Índice oficial actualizado.'); render(); } },
    pTee: (el) => { player(el.dataset.id).tee = el.value; save(); },
    rate: (el) => { const t = el.dataset.t, s = el.dataset.s; const tt = COURSE.tees[t]; tt.rating = tt.rating || {}; const cur = Object.assign({}, tt.rating[s] || {}); const v = parseFloat(el.value.replace(',', '.')); if (isNaN(v)) { tt.rating[s] = null; save(); return; } if (el.dataset.f === 'cr') cur.cr = v; else cur.slope = Math.round(v); tt.rating[s] = cur; save(); },
    courseSel: (el) => { if (round()) { toast('Termina la vuelta en curso para cambiar de campo.'); render(); return; } S.courseId = el.value; save(); render(); },
    cName: (el) => { COURSE.name = el.value.trim() || COURSE.name; save(); },
    cEdit: (el) => { const k = el.dataset.k, h = +el.dataset.h - 1; const v = parseInt(el.value, 10); if (k === 'par') { if (v >= 3 && v <= 6) COURSE.par[h] = v; } else if (k === 'siM') { if (v >= 1 && v <= 18) COURSE.si.M[h] = v; } else if (k === 'siF') { if (v >= 1 && v <= 18) COURSE.si.F[h] = v; } else if (k.startsWith('m:')) { const t = COURSE.tees[k.slice(2)]; t.m = t.m || Array(18).fill(null); t.m[h] = v > 0 ? v : null; } save(); },
    allow: (el) => { S.settings.allowance = parseFloat(el.value); save(); },
    wa: (el) => { const v = parseFloat(el.value.replace(',', '.')); if (!isNaN(v)) { S.settings.windAgainst = v / 100; save(); } },
    wf: (el) => { const v = parseFloat(el.value.replace(',', '.')); if (!isNaN(v)) { S.settings.windFavor = v / 100; save(); } },
    prClub: (el) => { S.practice.club = el.value; save(); render(); },
    import: (el) => { const f = el.files[0]; if (!f) return; f.text().then((t) => { try { const d = JSON.parse(t); if (!d.players) throw 0; S = Object.assign(defaultState(), d); save(); render(); toast('Copia importada.'); } catch (e) { toast('Archivo no válido.'); } }); }
  };
  document.addEventListener('click', (e) => {
    // toque en el mapa
    const svg = e.target.closest('#holemap');
    if (svg && round()) {
      const r = round(); const T = mapTransform(r.hole); if (!T) return;
      const rect = svg.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * MAP_W, sy = ((e.clientY - rect.top) / rect.height) * MAP_H;
      UI.mapTap = { h: r.hole, pt: T.inv(sx, sy) };
      if (UI.mapTapLast && Date.now() - UI.mapTapLast < 400) { UI.sheet = sheetMapTap; render(); return; }
      UI.mapTapLast = Date.now();
      const mw = $('#mapwrap'); if (mw) mw.innerHTML = mapSVG(r.hole);
      return;
    }
    const el = e.target.closest('[data-act]'); if (!el) return;
    if (el.dataset.act === 'closeSheet' && el.classList.contains('sheet') && e.target !== el) return;
    const fn = A[el.dataset.act]; if (fn) fn(el, e);
  });
  document.addEventListener('change', (e) => { const el = e.target.closest('[data-chg]'); if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el); });

  // Inicio
  if (S.current && round()) {
    startGPS(); wake(true); S.view = 'play';
    setTimeout(() => toast(`Vuelta recuperada: hoyo ${round().hole}.`), 300);
  }
  // Botón «atrás» de Android: no cierra la app, vuelve a la vuelta o al inicio
  try {
    history.replaceState({ g: 0 }, ''); history.pushState({ g: 1 }, '');
    window.addEventListener('popstate', () => {
      if (UI.sheet) UI.sheet = null;
      else S.view = round() ? 'play' : 'home';
      save(); render(); history.pushState({ g: 1 }, '');
    });
  } catch (e) {}
  window.addEventListener('error', () => save());
  if (S.view === 'summary' && !UI.viewRound) S.view = 'home';
  try { speechSynthesis.getVoices(); } catch (e) {}
  render();
  window.__golf = { S: () => S, C, render, A, handleVoice, setPos: (lat, lng, acc) => { UI.pos = { lat, lng, acc: acc || 4, t: Date.now() }; onPosition(); } };
})();
