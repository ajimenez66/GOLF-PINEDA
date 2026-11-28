/* Golf Pineda — núcleo de cálculo (sin interfaz). Se puede probar con Node. */
(function (root) {
  'use strict';

  // ---------- Datos oficiales Real Club Pineda (tarjeta del recorrido + tablas Slope 16/10/2025) ----------
  const PINEDA = {
    id: 'pineda',
    name: 'Real Club Pineda de Sevilla',
    verified: true,
    source: 'Tarjeta oficial del recorrido y tablas Slope del club (rcpineda.com)',
    center: { lat: 37.352, lng: -5.964 },
    dataDate: '2025-10-16',
    par: [4, 4, 4, 5, 3, 4, 4, 5, 3, 4, 4, 5, 3, 4, 4, 3, 5, 4],
    si: {
      M: [8, 4, 14, 10, 12, 18, 2, 6, 16, 1, 7, 13, 17, 15, 3, 11, 9, 5],
      F: [8, 6, 12, 14, 10, 16, 2, 4, 18, 1, 7, 13, 15, 17, 3, 11, 9, 5]
    },
    tees: {
      negras:    { label: 'Negras',    color: '#333333', m: [329,350,301,477,150,328,440,529,168,389,378,502,153,268,363,170,473,412], rating: { M: { cr: 73.3, slope: 140 }, F: null } },
      blancas:   { label: 'Blancas',   color: '#f4f4f4', m: [323,342,293,463,144,326,436,509,162,387,347,488,122,267,348,155,471,403], rating: { M: { cr: 72.3, slope: 138 }, F: null } },
      amarillas: { label: 'Amarillas', color: '#f2d24b', m: [316,330,276,424,139,302,394,435,145,375,314,454,115,241,320,143,461,375], rating: { M: { cr: 70.3, slope: 132 }, F: null } },
      azules:    { label: 'Azules',    color: '#6f9fd8', m: [295,302,270,416,138,298,370,432,138,360,308,418,112,235,313,134,435,348], rating: { M: null, F: null } },
      rojas:     { label: 'Rojas',     color: '#d9534f', m: [253,294,265,388,134,283,322,429,125,355,278,390,108,217,290,130,395,323], rating: { M: null, F: null } },
      doradas:   { label: 'Doradas',   color: '#c9a063', m: [235,262,209,380,91,236,262,394,79,294,234,348,73,192,253,84,333,290], rating: { M: null, F: null } }
    }
  };


  // Royal Country Club de Tanger — datos de AllSquare (no oficiales): verificar con la tarjeta del club
  const TANGER = {
    id: 'tanger',
    name: 'Royal Country Club de Tanger',
    center: { lat: 35.774886, lng: -5.848447 },
    dataDate: null,
    verified: false,
    source: 'AllSquare Golf (no oficial). Algunas fuentes dan par 70: revisa con la tarjeta del club.',
    par: [4, 5, 3, 4, 4, 4, 5, 4, 3, 4, 3, 5, 4, 3, 4, 4, 4, 4],
    si: {
      M: [11, 3, 5, 13, 1, 15, 7, 17, 9, 12, 18, 4, 14, 2, 16, 8, 6, 10],
      F: [11, 3, 5, 13, 1, 15, 7, 17, 9, 12, 18, 4, 14, 2, 16, 8, 6, 10]
    },
    tees: {
      negras:    { label: 'Negras',    color: '#333333', m: [373,592,195,315,385,390,461,276,126,406,144,503,368,197,310,360,344,283], rating: { M: { cr: 73.0, slope: 137 }, F: null } },
      blancas:   { label: 'Blancas',   color: '#f4f4f4', m: [373,592,195,315,385,390,461,276,126,406,144,478,368,197,310,360,344,283], rating: { M: { cr: 72.9, slope: 135 }, F: null } },
      amarillas: { label: 'Amarillas', color: '#f2d24b', m: [340,535,183,279,355,365,429,262,117,379,134,445,342,183,267,332,327,269], rating: { M: { cr: 70.4, slope: 128 }, F: null } },
      azules:    { label: 'Azules',    color: '#6f9fd8', m: [324,484,173,262,329,340,408,222,104,351,123,422,324,174,264,321,327,253], rating: { M: null, F: { cr: 74.5, slope: 138 } } },
      rojas:     { label: 'Rojas',     color: '#d9534f', m: [306,423,148,235,307,311,358,208,97,326,110,379,300,161,248,296,309,214], rating: { M: null, F: { cr: 71.6, slope: 128 } } }
    }
  };
  const COURSES = [PINEDA, TANGER];

  const CLUB_ORDER = ['Driver', 'Madera 3', 'Madera 5', 'Palo de salida', 'Híbrido 22', 'Híbrido 4', 'Hierro 4', 'Hierro 5', 'Hierro 6', 'Hierro 7', 'Hierro 8', 'Hierro 9', 'PW', 'GW', 'SW', 'LW'];
  const DEFAULT_CLUBS = { 'Driver': 220, 'Híbrido 22': 180, 'Hierro 5': 165, 'Hierro 6': 155, 'Hierro 7': 145, 'Hierro 8': 133, 'Hierro 9': 120, 'PW': 105, 'SW': 80 };

  const r1 = (x) => Math.round(x * 10) / 10;
  const sum = (a) => a.reduce((s, x) => s + x, 0);

  // ---------- WHS ----------
  function courseHandicapRaw(index, slope, cr, par) { return index * (slope / 113) + (cr - par); }
  function courseHandicap(index, slope, cr, par) { return Math.round(courseHandicapRaw(index, slope, cr, par)); }
  function playingHandicap(index, slope, cr, par, allowance) {
    return Math.round(courseHandicapRaw(index, slope, cr, par) * (allowance == null ? 0.95 : allowance));
  }
  // Golpes recibidos en un hoyo según el índice de dificultad (SI 1..18)
  function strokesOnHole(hcp, si) {
    if (hcp >= 0) return Math.floor(hcp / 18) + (si <= hcp % 18 ? 1 : 0);
    const plus = -hcp; // hándicap plus: devuelve golpes en los hoyos más fáciles
    return -(Math.floor(plus / 18) + ((19 - si) <= plus % 18 ? 1 : 0));
  }
  function stablefordPoints(par, strokes, gross) {
    if (gross == null || gross === 'X') return 0;
    return Math.max(0, par + strokes - gross + 2);
  }
  function netDoubleBogey(par, strokesCH) { return par + 2 + strokesCH; }
  function adjustedHoleScore(par, strokesCH, gross) {
    const ndb = netDoubleBogey(par, strokesCH);
    if (gross == null || gross === 'X') return ndb;
    return Math.min(gross, ndb);
  }
  function differential(ags, cr, slope, pcc) { return r1((113 / slope) * (ags - cr - (pcc || 0))); }

  const COUNT_TABLE = { 3: [1, -2], 4: [1, -1], 5: [1, 0], 6: [2, -1], 7: [2, 0], 8: [2, 0], 9: [3, 0], 10: [3, 0], 11: [3, 0], 12: [4, 0], 13: [4, 0], 14: [4, 0], 15: [5, 0], 16: [5, 0], 17: [6, 0], 18: [6, 0], 19: [7, 0], 20: [8, 0] };

  // records: [{date:'YYYY-MM-DD', diff:Number, esr:0|1|2}] en orden cronológico
  // Devuelve {index, used:[...], n} o null si hay menos de 3
  function computeIndex(records, opts) {
    opts = opts || {};
    const recs = records.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    // ESR: la reducción se aplica a las 20 últimas puntuaciones existentes al registrar la vuelta excepcional
    const eff = recs.map((r) => r.diff);
    recs.forEach((r, j) => {
      if (r.esr) for (let i = Math.max(0, j - 19); i <= j; i++) eff[i] -= r.esr;
    });
    const lastIdx = recs.map((_, i) => i).slice(-20);
    const n = lastIdx.length;
    if (n < 3) return null;
    const [count, adj] = COUNT_TABLE[n];
    const sorted = lastIdx.map((i) => ({ i, d: eff[i] })).sort((a, b) => a.d - b.d).slice(0, count);
    let idx = sum(sorted.map((s) => s.d)) / count + adj;
    // Topes suave/duro respecto al índice más bajo de los últimos 365 días
    if (opts.lowIndex != null && n >= 20) {
      const low = opts.lowIndex;
      if (idx - low > 3) idx = low + 3 + (idx - low - 3) * 0.5;
      if (idx - low > 5) idx = low + 5;
    }
    idx = Math.min(54, idx);
    return { index: r1(idx), used: sorted.map((s) => recs[s.i]), n };
  }
  function esrFor(diff, indexBefore) {
    if (indexBefore == null) return 0;
    const gap = indexBefore - diff;
    if (gap >= 10) return 2;
    if (gap >= 7) return 1;
    return 0;
  }

  // Resumen completo de una vuelta para un jugador
  // p: {index, sex, tee}, scores: [gross|'X'|null x18], course
  function roundCalc(course, p, scores, allowance) {
    const tee = course.tees[p.tee];
    const rating = tee && tee.rating[p.sex || 'M'];
    const par = course.par;
    const si = course.si[p.sex || 'M'];
    const parTotal = sum(par);
    const out = { holes: [], rating, hasRating: !!rating };
    let ch = null, ph = null;
    if (rating) {
      ch = courseHandicap(p.index, rating.slope, rating.cr, parTotal);
      ph = playingHandicap(p.index, rating.slope, rating.cr, parTotal, allowance);
    } else {
      // sin valoración: aproximación con slope 113 y CR = par
      ch = Math.round(p.index);
      ph = Math.round(p.index * (allowance == null ? 0.95 : allowance));
    }
    out.ch = ch; out.ph = ph;
    let pts = 0, gross = 0, ags = 0, played = 0, complete = true, net = 0;
    for (let h = 0; h < 18; h++) {
      const sPH = strokesOnHole(ph, si[h]);
      const sCH = strokesOnHole(ch, si[h]);
      const g = scores[h];
      const hp = stablefordPoints(par[h], sPH, g);
      const adj = adjustedHoleScore(par[h], sCH, g);
      const entered = g != null;
      if (!entered) complete = false;
      if (entered) { played++; pts += hp; ags += adj; if (g !== 'X') { gross += g; net += g - sPH; } }
      out.holes.push({ h: h + 1, par: par[h], si: si[h], strokes: sPH, strokesCH: sCH, gross: g, points: entered ? hp : null, adjusted: entered ? adj : null });
    }
    out.points = pts; out.gross = gross; out.ags = ags; out.played = played; out.complete = complete; out.net = net;
    out.pickedUp = scores.some((s) => s === 'X');
    if (complete && rating) out.diff = differential(ags, rating.cr, rating.slope, 0);
    return out;
  }

  // Match play neto entre dos jugadores (golpes = diferencia de hándicaps de juego, por índice del jugador que recibe)
  function matchPlay(course, a, b, scoresA, scoresB, phA, phB) {
    const diff = Math.abs(phA - phB);
    const receiver = phA > phB ? 0 : phB > phA ? 1 : -1;
    let up = 0, played = 0; // positivo: gana A
    const holes = [];
    for (let h = 0; h < 18; h++) {
      const ga = scoresA[h], gb = scoresB[h];
      if (ga == null || gb == null) { holes.push(null); continue; }
      const siR = receiver === 0 ? course.si[a.sex || 'M'][h] : course.si[(b.sex || 'M')][h];
      const s = receiver === -1 ? 0 : strokesOnHole(diff, siR);
      let na = ga === 'X' ? 99 : ga, nb = gb === 'X' ? 99 : gb;
      if (receiver === 0) na -= s; else if (receiver === 1) nb -= s;
      const r = na < nb ? 1 : nb < na ? -1 : 0;
      up += r; played++;
      holes.push(r);
    }
    return { up, played, remaining: 18 - played, holes };
  }

  // ---------- Geometría ----------
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;
  function haversine(a, b) {
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  }
  function bearing(a, b) {
    const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
    const x = Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) - Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
    return (toDeg(Math.atan2(y, x)) + 360) % 360;
  }
  // Proyección local en metros respecto a un origen
  function toXY(o, p) {
    return { x: toRad(p.lng - o.lng) * R * Math.cos(toRad(o.lat)), y: toRad(p.lat - o.lat) * R };
  }
  function centroid(poly) {
    let lat = 0, lng = 0;
    poly.forEach((p) => { lat += p.lat; lng += p.lng; });
    return { lat: lat / poly.length, lng: lng / poly.length };
  }
  function pointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].lng, yi = poly[i].lat, xj = poly[j].lng, yj = poly[j].lat;
      if (((yi > pt.lat) !== (yj > pt.lat)) && pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  // Distancias a entrada, bandera y fondo del green desde el jugador
  function greenDistances(player, green) {
    const target = green.pin || green.center;
    const center = haversine(player, target);
    if (!green.poly || green.poly.length < 3) return { front: null, center, back: null };
    const o = player, t = toXY(o, target);
    const len = Math.hypot(t.x, t.y) || 1;
    const ux = t.x / len, uy = t.y / len;
    const ts = [];
    const pts = green.poly.map((p) => toXY(o, p));
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
      const ex = p2.x - p1.x, ey = p2.y - p1.y;
      const den = ux * ey - uy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const tt = (p1.x * ey - p1.y * ex) / den; // distancia a lo largo del rayo
      const s = (p1.x * uy - p1.y * ux) / den;  // posición en el segmento
      if (s >= 0 && s <= 1 && tt > 0) ts.push(tt);
    }
    if (ts.length < 2) return { front: null, center, back: null };
    return { front: Math.min(...ts), center, back: Math.max(...ts) };
  }

  // Obstáculos entre el jugador y la bandera: distancia para llegar y para superar
  function hazardsAhead(player, target, features, maxLateral) {
    const t = toXY(player, target); const L = Math.hypot(t.x, t.y) || 1; const ux = t.x / L, uy = t.y / L;
    const out = [];
    (features || []).forEach((f) => {
      if (f.k !== 'bunker' && f.k !== 'water') return;
      let mn = Infinity, mx = -Infinity, hit = false;
      f.g.forEach((p) => { const q = toXY(player, p); const along = q.x * ux + q.y * uy; const lat = -q.x * uy + q.y * ux; if (Math.abs(lat) <= (maxLateral || 30) && along > 15 && along < L + 15) { hit = true; mn = Math.min(mn, along); mx = Math.max(mx, along); } });
      if (hit) out.push({ k: f.k, reach: Math.round(mn), carry: Math.round(mx) });
    });
    return out.sort((a, b) => a.reach - b.reach).slice(0, 4);
  }

  // ---------- Viento ----------
  // windFrom: dirección de la que viene el viento (grados), holeBearing: dirección de juego
  function windEffect(speedKmh, windFrom, holeBearing) {
    const rel = toRad(windFrom - holeBearing);
    const head = speedKmh * Math.cos(rel);  // + en contra, - a favor
    const cross = speedKmh * Math.sin(rel); // + viene de la derecha
    let label;
    if (speedKmh < 5) label = 'calma';
    else if (Math.abs(head) >= Math.abs(cross)) label = head > 0 ? 'en contra' : 'a favor';
    else label = cross > 0 ? 'cruzado de derecha' : 'cruzado de izquierda';
    return { head, cross, label };
  }
  function playsLike(distance, head, factors) {
    const f = factors || { against: 0.01, favor: 0.005 };
    return head >= 0 ? distance * (1 + f.against * head) : distance * (1 + f.favor * head);
  }

  // ---------- Palos y aprendizaje ----------
  function median(a) { const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  // shots: [{club, dist, lie, date}] ; devuelve estadísticas por palo
  function clubStats(shots, club, lie) {
    let arr = shots.filter((s) => s.club === club && (!lie || (s.lie || 'calle') === lie) && s.dist > 0);
    if (!arr.length) return null;
    const med = median(arr.map((s) => s.dist));
    arr = arr.filter((s) => s.dist >= med * 0.6 && s.dist <= med * 1.3); // fuera topes y raros
    if (!arr.length) return null;
    // más peso a los recientes
    const n = arr.length;
    let w = 0, ws = 0;
    arr.forEach((s, i) => { const wi = 1 + i / n; w += wi; ws += wi * s.dist; });
    const mean = ws / w;
    const sd = Math.sqrt(arr.reduce((s, x) => s + (x.dist - mean) ** 2, 0) / n);
    const sorted = arr.map((s) => s.dist).sort((a, b) => a - b);
    const p20 = sorted[Math.floor(0.2 * (n - 1))]; // distancia superada en 8 de cada 10
    return { n, mean: Math.round(mean), sd: Math.round(sd), p80: Math.round(p20) };
  }
  // Distancia efectiva de cada palo: aprendida si hay >=5 golpes, si no la manual
  function effectiveClubs(manual, shots, lie) {
    const out = {};
    Object.keys(manual).forEach((c) => {
      if (!manual[c]) return;
      const st = clubStats(shots || [], c);
      let d = st && st.n >= 5 ? st.mean : manual[c];
      if (lie && lie !== 'calle' && lie !== 'tee') {
        const sl = clubStats(shots || [], c, lie);
        if (sl && sl.n >= 3 && st && st.n >= 5) d = Math.round(d * (sl.mean / st.mean));
        else if (lie === 'rough') d = Math.round(d * 0.92);
        else if (lie === 'bunker') d = Math.round(d * 0.85);
      }
      out[c] = { dist: d, learned: !!(st && st.n >= 5), n: st ? st.n : 0 };
    });
    return out;
  }
  // Recomienda: el palo de distancia más cercana sin quedarse corto; alternativa = el siguiente más corto
  function recommendClub(clubs, target, opts) {
    opts = opts || {};
    let list = Object.keys(clubs).map((c) => ({ club: c, dist: clubs[c].dist }));
    if (opts.fromTee && opts.preferTeeClub && clubs['Palo de salida']) list = list.filter((c) => c.club !== 'Driver');
    if (!opts.fromTee) list = list.filter((c) => c.club !== 'Driver' || target > 230);
    list.sort((a, b) => a.dist - b.dist);
    if (!list.length) return null;
    const longer = list.filter((c) => c.dist >= target - 3);
    const pick = longer.length ? longer[0] : list[list.length - 1];
    const idx = list.indexOf(pick);
    const alt = idx > 0 ? list[idx - 1] : null;
    return { club: pick.club, dist: pick.dist, alt: alt && alt.club, altDist: alt && alt.dist, short: !longer.length };
  }
  // Tendencia: si con un palo recomendado sueles quedarte corto, sube un palo
  function shortBias(results, club) {
    const r = results.filter((x) => x.club === club).slice(-8);
    if (r.length < 4) return 0;
    const shorts = r.filter((x) => x.res === 'corto').length, longs = r.filter((x) => x.res === 'largo').length;
    if (shorts / r.length >= 0.6) return 1;
    if (longs / r.length >= 0.6) return -1;
    return 0;
  }

  // ---------- Voz: números en español ----------
  const NUMS = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30 };
  function normalize(t) {
    return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/(\d)[.,](\d)/g, '$1§$2').replace(/[.,;:¡!¿?]/g, ' ').replace(/§/g, '.')
      .replace(/\s+/g, ' ').trim();
  }
  function wordToNum(w) { if (/^\d+([.,]\d+)?$/.test(w)) return parseFloat(w.replace(',', '.')); return NUMS[w] != null ? NUMS[w] : null; }
  // Interpreta una orden; players: [{name}]
  function parseCommand(text, players) {
    const t = normalize(text);
    const w = t.split(' ');
    const has = (re) => re.test(t);
    // hándicap nuevo
    let m = t.match(/handicap (?:ahora )?es (?:de )?([\d]+(?:[.,]\d)?|\w+(?: coma \w+)?)/);
    if (m) {
      let v = m[1];
      if (/coma/.test(v)) { const [a, b] = v.split(' coma '); v = (wordToNum(a) || 0) + (wordToNum(b) || 0) / 10; } else v = wordToNum(v);
      if (v != null) return { type: 'setIndex', value: v };
    }
    m = t.match(/explica(?:me)? (?:el )?hoyo (\w+)/);
    if (m) return { type: 'explain', hole: wordToNum(m[1]) };
    if (has(/(que|cual) slope|el slope|course rating|valor de campo/)) return { type: 'slope' };
    if (has(/obstaculo|bunker|agua|lago/)) return { type: 'hazards' };
    if (has(/viento/)) return { type: 'wind' };
    if (has(/(que|cual) palo|recomienda/)) return { type: 'club' };
    if (has(/distancia|cuanto (falta|queda)|a que distancia/)) return { type: 'distance' };
    if (has(/como (voy|vamos|va)|resultado|puntos llevo/)) return { type: 'status' };
    if (has(/siguiente hoyo|proximo hoyo/)) return { type: 'next' };
    if (has(/hoyo anterior/)) return { type: 'prev' };
    if (has(/deshacer|corrige|borra/)) return { type: 'undo' };
    m = t.match(/cuanto le pego (?:al |a la |con el |con la )?(.+)/);
    if (m) return { type: 'clubDist', club: m[1] };
    // golpe [con palo]
    m = t.match(/^golpe(?: con (?:el |la )?(.+))?$/);
    if (m) return { type: 'shot', club: m[1] || null };
    // levanto bola [nombre]
    if (has(/levanto|levanta|recojo/)) {
      const p = players.findIndex((pl) => t.includes(normalize(pl.name)));
      return { type: 'pickup', player: p < 0 ? 0 : p };
    }
    // <nombre> <n> [, <n> putts]
    const entries = [];
    players.forEach((pl, i) => {
      const nm = normalize(pl.name).split(' ')[0];
      const k = w.indexOf(nm);
      if (k >= 0) {
        const g = wordToNum(w[k + 1] || '');
        if (g != null) {
          let putts = null;
          const rest = w.slice(k + 2, k + 5);
          const pi = rest.indexOf('putts') >= 0 ? rest.indexOf('putts') : rest.indexOf('put');
          if (pi > 0) putts = wordToNum(rest[pi - 1]);
          entries.push({ player: i, gross: g, putts });
        }
      }
    });
    if (entries.length) return { type: 'score', entries };
    // solo número → jugador principal
    if (w.length <= 4) {
      const g = wordToNum(w[0]);
      if (g != null) {
        let putts = null; const pi = w.indexOf('putts'); if (pi > 0) putts = wordToNum(w[pi - 1]);
        return { type: 'score', entries: [{ player: 0, gross: g, putts }] };
      }
    }
    return { type: 'unknown', text: t };
  }

  const api = { PINEDA, TANGER, COURSES, CLUB_ORDER, DEFAULT_CLUBS, courseHandicap, courseHandicapRaw, playingHandicap, strokesOnHole, stablefordPoints, netDoubleBogey, adjustedHoleScore, differential, computeIndex, esrFor, roundCalc, matchPlay, haversine, bearing, toXY, centroid, pointInPoly, greenDistances, hazardsAhead, windEffect, playsLike, clubStats, effectiveClubs, recommendClub, shortBias, parseCommand, normalize, wordToNum, r1 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof window !== 'undefined' ? window : globalThis);
