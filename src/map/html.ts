/**
 * The map surface that runs inside the WebView.
 *
 * Why hand-rolled canvas instead of MapLibre: MapLibre needs a worker and
 * glyph PBFs, both of which want a network origin inside a WebView. A prop
 * that has to work in airplane mode from the first frame cannot depend on
 * either. Here the whole map is one affine transform over OSM geometry that
 * ships in the bundle, so it is offline by construction and the style can
 * match the app exactly.
 *
 * The camera is affine (tilt = vertical compression, not perspective) so
 * thousands of road segments draw through a single ctx.setTransform with no
 * per-point maths. At phone size and <=50 degrees of pitch the difference
 * from a true perspective camera is not visible on camera.
 */

export type MapCommand =
  | { t: 'data'; roads: unknown; areas: unknown }
  | { t: 'labels'; labels: unknown }
  | {
      t: 'cam';
      lat: number;
      lon: number;
      zoom: number;
      bearing?: number;
      pitch?: number;
      anchorY?: number;
      snap?: boolean;
    }
  | { t: 'route'; line: number[] | null; progress?: number }
  | { t: 'prog'; p: number }
  | { t: 'pins'; pins: { lat: number; lon: number; kind: string }[] }
  | { t: 'user'; lat: number; lon: number }
  | { t: 'user'; lat: null }
  | { t: 'car'; lat: number; lon: number; bearing: number }
  | { t: 'car'; lat: null }
  | { t: 'style'; night: boolean }
  | { t: 'gray'; on: boolean }
  | { t: 'resize' };

export const MAP_HTML = String.raw`<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<style>
  html,body { margin:0; padding:0; height:100%; overflow:hidden; background:#0B0F12; }
  canvas { display:block; touch-action:none; }
</style>
</head>
<body>
<canvas id="c"></canvas>
<script>
(function () {
  var cv = document.getElementById('c');
  var ctx = cv.getContext('2d');
  var DPR = Math.min(window.devicePixelRatio || 2, 3);
  var W = 0, H = 0;

  var THEME = {
    night: {
      bg: '#0B0F12', water: '#08131E', green: '#0E1A12',
      casing: '#090D10', road: '#333C42',
      major: '#5A686F', majorCasing: '#111820',
      label: '#94A2A9', labelStrong: '#C8D4D9', route: '#C9F24D',
      routeCasing: '#0C1206', pin: '#EEF2F1',
      user: '#4A90FF', userHalo: 'rgba(74,144,255,0.22)', userHaloStroke: 'rgba(74,144,255,0.42)', userRing: '#FFFFFF'
    },
    day: {
      bg: '#F2EFE8', water: '#C9DEE7', green: '#E3EED9',
      casing: '#CAC2B2', road: '#FFFFFF',
      major: '#FFFFFF', majorCasing: '#B9AF9D',
      label: '#5C686E', labelStrong: '#1D262A', route: '#3B6B00',
      routeCasing: '#FFFFFF', pin: '#14181A',
      user: '#1A73E8', userHalo: 'rgba(26,115,232,0.18)', userHaloStroke: 'rgba(26,115,232,0.35)', userRing: '#FFFFFF'
    }
  };
  var C = THEME.night;

  var S = {
    roads: null, areas: null, labels: null,
    route: null, routeProg: 1,
    pins: [], user: null, car: null,
    cam: { lat: 14.68, lon: 121.05, zoom: 14, bearing: 0, pitch: 0, anchorY: 0.64 },
    target: null
  };
  var raf = null;

  function post(o) {
    var s = JSON.stringify(o);
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
    else if (window.parent !== window) window.parent.postMessage(s, '*');
  }

  // --- projection -----------------------------------------------------------
  // Normalised web-mercator: x,y in 0..1 across the whole world.
  function norm(lat, lon) {
    var s = Math.sin(lat * Math.PI / 180);
    s = Math.max(-0.9999, Math.min(0.9999, s));
    return [ (lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) ];
  }

  function unnorm(x, y) {
    var lon = x * 360 - 180;
    var n = Math.PI - 2 * Math.PI * y;
    return [ 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lon ];
  }

  // The baked Greater Manila region. Panning stops at its edge.
  var BOX = { minLat: 14.18, minLon: 120.78, maxLat: 14.92, maxLon: 121.28 };
  var GRID_CELL = 0.0001; // ~4 km in normalised mercator at 14.5 N

  function matrix(cam) {
    var zk = 256 * Math.pow(2, cam.zoom);
    var cp = Math.cos(cam.pitch * Math.PI / 180);
    var b = cam.bearing * Math.PI / 180;
    var cosB = Math.cos(b), sinB = Math.sin(b);
    var a = zk * cosB, bb = -zk * sinB * cp;
    var c = zk * sinB, d = zk * cosB * cp;
    var o = norm(cam.lat, cam.lon);
    var cx = W / 2, cy = H * (cam.anchorY == null ? 0.64 : cam.anchorY);
    var m = {
      a: a * DPR, b: bb * DPR, c: c * DPR, d: d * DPR,
      e: (cx - (a * o[0] + c * o[1])) * DPR,
      f: (cy - (bb * o[0] + d * o[1])) * DPR,
      zk: zk, cp: cp
    };
    return m;
  }

  function unproject(m, sx, sy) {
    var X = sx * DPR - m.e, Y = sy * DPR - m.f;
    var det = m.a * m.d - m.b * m.c;
    return [ (X * m.d - Y * m.c) / det, (Y * m.a - X * m.b) / det ];
  }

  function toScreen(m, nx, ny) {
    return [ (m.a * nx + m.c * ny + m.e) / DPR, (m.b * nx + m.d * ny + m.f) / DPR ];
  }

  function gridKey(gx, gy) {
    return gx + ',' + gy;
  }

  function indexItems(items) {
    var grid = {};
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var gx0 = Math.floor(it.x0 / GRID_CELL);
      var gx1 = Math.floor(it.x1 / GRID_CELL);
      var gy0 = Math.floor(it.y0 / GRID_CELL);
      var gy1 = Math.floor(it.y1 / GRID_CELL);
      for (var gx = gx0; gx <= gx1; gx++) {
        for (var gy = gy0; gy <= gy1; gy++) {
          var k = gridKey(gx, gy);
          if (!grid[k]) grid[k] = [i];
          else grid[k].push(i);
        }
      }
    }
    return grid;
  }

  // --- data load ------------------------------------------------------------
  // Roads arrive as { n: name, c: class, p: [lon,lat,...] }. Convert once to
  // normalised mercator, precompute bounds and bucket into a spatial grid so
  // per-frame culling stays fast across Greater Manila.
  function prepare(data) {
    var roads = [], majorRoads = [], i, j, r, pts, p;
    var raw = data.roads || [];
    for (i = 0; i < raw.length; i++) {
      r = raw[i];
      pts = r.p;
      var count = pts.length / 2;
      if (count < 2) continue;
      var nx = new Float64Array(count), ny = new Float64Array(count);
      var x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (j = 0; j < count; j++) {
        p = norm(pts[j * 2 + 1], pts[j * 2]);
        nx[j] = p[0]; ny[j] = p[1];
        if (p[0] < x0) x0 = p[0];
        if (p[0] > x1) x1 = p[0];
        if (p[1] < y0) y0 = p[1];
        if (p[1] > y1) y1 = p[1];
      }
      var item = { n: r.n, c: r.c, x: nx, y: ny, x0: x0, x1: x1, y0: y0, y1: y1 };
      roads.push(item);
      if (isMajor(r.c)) majorRoads.push(item);
    }

    var areas = [];
    var rawAreas = data.areas || [];
    for (i = 0; i < rawAreas.length; i++) {
      r = rawAreas[i];
      pts = r.p;
      var an = pts.length / 2;
      if (an < 3) continue;
      var ax = new Float64Array(an), ay = new Float64Array(an);
      var ax0 = 9, ax1 = -9, ay0 = 9, ay1 = -9;
      for (j = 0; j < an; j++) {
        p = norm(pts[j * 2 + 1], pts[j * 2]);
        ax[j] = p[0]; ay[j] = p[1];
        if (p[0] < ax0) ax0 = p[0];
        if (p[0] > ax1) ax1 = p[0];
        if (p[1] < ay0) ay0 = p[1];
        if (p[1] > ay1) ay1 = p[1];
      }
      areas.push({ k: r.c, x: ax, y: ay, x0: ax0, x1: ax1, y0: ay0, y1: ay1 });
    }
    // water last so it paints over green on overlapping banks
    areas.sort(function (a, b) { return (a.k === 'water' ? 1 : 0) - (b.k === 'water' ? 1 : 0); });

    var named = [];
    for (i = 0; i < roads.length; i++) {
      if (!roads[i].n) continue;
      var mid = roads[i].x.length >> 1;
      named.push({ n: roads[i].n, c: roads[i].c, x: roads[i].x[mid], y: roads[i].y[mid] });
    }
    named.sort(function (a, b) { return rankOf(a.c) - rankOf(b.c); });
    var unique = [], seen = {};
    for (i = 0; i < named.length; i++) {
      // Allow the same street name to reappear in distant parts of Greater Manila
      var sk = named[i].n + '|' + Math.round(named[i].x * 2000) + ':' + Math.round(named[i].y * 2000);
      if (seen[sk]) continue;
      seen[sk] = 1;
      unique.push(named[i]);
    }

    S.roads = roads;
    S.majorRoads = majorRoads;
    S.roadGrid = indexItems(roads);
    S.roadMark = new Uint32Array(roads.length);
    S.roadStamp = 0;
    S.areas = areas;
    S.named = unique;
  }

  function rankOf(c) {
    if (c === 'motorway' || c === 'trunk') return 0;
    if (c === 'primary') return 1;
    if (c === 'secondary') return 2;
    if (c === 'tertiary') return 3;
    if (c === 'residential') return 4;
    return 5;
  }

  function prepareLabels(raw) {
    var labels = [], i, p;
    for (i = 0; i < raw.length; i++) {
      var L = raw[i];
      p = norm(L.lat, L.lon);
      labels.push({ n: L.n, k: L.k, r: L.r || 0, x: p[0], y: p[1] });
    }
    labels.sort(function (a, b) {
      return ((b.k === 'place' ? 1 : 0) - (a.k === 'place' ? 1 : 0)) || (b.r - a.r);
    });
    S.labels = labels;
  }

  // --- drawing --------------------------------------------------------------
  function widthFor(cls, zoom) {
    var boost = Math.max(0, Math.min(1, (zoom - 12) / 6)) * 0.6 + 0.7;
    switch (cls) {
      case 'motorway':
      case 'trunk': return 8.8 * boost;
      case 'primary': return 6.6 * boost;
      case 'secondary': return 5.2 * boost;
      case 'tertiary': return 3.8 * boost;
      case 'residential': return 2.6 * boost;
      case 'service': return 1.8 * boost;
      default: return 2.4 * boost;
    }
  }

  function isMajor(cls) {
    return cls === 'motorway' || cls === 'trunk' || cls === 'primary' || cls === 'secondary';
  }

  // 0 = everything, 1 = no local streets, 2 = arterials, 3 = highways/primary only
  function lodFor(zoom) {
    if (zoom >= 13.5) return 0;
    if (zoom >= 12.2) return 1;
    if (zoom >= 10.8) return 2;
    return 3;
  }

  function isHighway(cls) {
    return cls === 'motorway' || cls === 'trunk' || cls === 'primary';
  }

  function draw() {
    var m = matrix(S.cam);
    var zk = m.zk, zoom = S.cam.zoom;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, cv.width, cv.height);

    var c0 = unproject(m, 0, 0), c1 = unproject(m, W, 0);
    var c2 = unproject(m, 0, H), c3 = unproject(m, W, H);
    var vx0 = Math.min(c0[0], c1[0], c2[0], c3[0]);
    var vx1 = Math.max(c0[0], c1[0], c2[0], c3[0]);
    var vy0 = Math.min(c0[1], c1[1], c2[1], c3[1]);
    var vy1 = Math.max(c0[1], c1[1], c2[1], c3[1]);
    var padX = (vx1 - vx0) * 0.15, padY = (vy1 - vy0) * 0.15;
    vx0 -= padX; vx1 += padX; vy0 -= padY; vy1 += padY;

    var lod = lodFor(zoom);
    var i, j, a, w;

    if (S.areas) {
      for (i = 0; i < S.areas.length; i++) {
        a = S.areas[i];
        if (a.x1 < vx0 || a.x0 > vx1 || a.y1 < vy0 || a.y0 > vy1) continue;
        ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
        ctx.beginPath();
        ctx.moveTo(a.x[0], a.y[0]);
        for (j = 1; j < a.x.length; j++) ctx.lineTo(a.x[j], a.y[j]);
        ctx.closePath();
        ctx.fillStyle = a.k === 'water' ? C.water : C.green;
        ctx.fill();
      }
    }

    if (!S.roads) return;

    var visible = [];
    if (lod >= 2 && S.majorRoads) {
      for (i = 0; i < S.majorRoads.length; i++) {
        w = S.majorRoads[i];
        if (w.x1 < vx0 || w.x0 > vx1 || w.y1 < vy0 || w.y0 > vy1) continue;
        if (lod === 3 && !isHighway(w.c)) continue;
        visible.push(w);
      }
    } else if (S.roadGrid) {
      var stamp = ++S.roadStamp;
      var mark = S.roadMark;
      var gx0 = Math.floor(vx0 / GRID_CELL), gx1 = Math.floor(vx1 / GRID_CELL);
      var gy0 = Math.floor(vy0 / GRID_CELL), gy1 = Math.floor(vy1 / GRID_CELL);
      for (var gx = gx0; gx <= gx1; gx++) {
        for (var gy = gy0; gy <= gy1; gy++) {
          var bucket = S.roadGrid[gridKey(gx, gy)];
          if (!bucket) continue;
          for (var bi = 0; bi < bucket.length; bi++) {
            var idx = bucket[bi];
            if (mark[idx] === stamp) continue;
            mark[idx] = stamp;
            w = S.roads[idx];
            if (w.x1 < vx0 || w.x0 > vx1 || w.y1 < vy0 || w.y0 > vy1) continue;
            if (lod === 1 && (w.c === 'service' || w.c === 'residential' || w.c === 'living_street')) continue;
            visible.push(w);
          }
        }
      }
    }

    ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // casings first, then surfaces, so junctions merge instead of stacking
    for (var pass = 0; pass < 2; pass++) {
      for (i = 0; i < visible.length; i++) {
        w = visible[i];
        var lw = widthFor(w.c, zoom) + (pass === 0 ? 1.3 : 0);
        ctx.strokeStyle = pass === 0
          ? (isMajor(w.c) ? C.majorCasing : C.casing)
          : (isMajor(w.c) ? C.major : C.road);
        ctx.lineWidth = (lw * DPR) / zk;
        ctx.beginPath();
        ctx.moveTo(w.x[0], w.y[0]);
        for (j = 1; j < w.x.length; j++) ctx.lineTo(w.x[j], w.y[j]);
        ctx.stroke();
      }
    }

    if (S.route && S.route.length >= 4) {
      var rt = S.route;
      var n = rt.length / 2;
      var points = new Float64Array(n * 2);
      for (i = 0; i < n; i++) {
        var rp = norm(rt[i * 2 + 1], rt[i * 2]);
        points[i * 2] = rp[0];
        points[i * 2 + 1] = rp[1];
      }
      var stroke = function (from, to, style, px) {
        ctx.strokeStyle = style;
        ctx.lineWidth = (px * DPR) / zk;
        ctx.beginPath();
        for (var t = from; t < to; t++) {
          if (t === from) ctx.moveTo(points[t * 2], points[t * 2 + 1]);
          else ctx.lineTo(points[t * 2], points[t * 2 + 1]);
        }
        ctx.stroke();
      };
      // The travelled part keeps only its casing, which reads as "already
      // driven" without a second colour in the palette.
      var done = Math.max(1, Math.min(n - 1, Math.round(n * S.routeProg)));
      stroke(0, n, C.routeCasing, 13);
      stroke(S.routeProg < 0.999 ? done : 0, n, C.route, 9);
    }

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    for (i = 0; i < S.pins.length; i++) {
      var pin = S.pins[i];
      var pn = norm(pin.lat, pin.lon);
      var sp = toScreen(m, pn[0], pn[1]);
      if (sp[0] < -40 || sp[0] > W + 40 || sp[1] < -40 || sp[1] > H + 40) continue;
      ctx.beginPath();
      ctx.arc(sp[0], sp[1], 10, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(sp[0], sp[1], 6.5, 0, Math.PI * 2);
      ctx.fillStyle = pin.kind === 'dropoff' ? C.route : C.pin;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = C.bg;
      ctx.stroke();
    }

    if (S.user && S.user.lat != null) {
      var un = norm(S.user.lat, S.user.lon);
      var us = toScreen(m, un[0], un[1]);
      if (us[0] >= -40 && us[0] <= W + 40 && us[1] >= -40 && us[1] <= H + 40) {
        ctx.beginPath();
        ctx.arc(us[0], us[1], 22, 0, Math.PI * 2);
        ctx.fillStyle = C.userHalo;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = C.userHaloStroke;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(us[0], us[1] + 1, 10.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(us[0], us[1], 9.5, 0, Math.PI * 2);
        ctx.fillStyle = C.userRing;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(us[0], us[1], 6.5, 0, Math.PI * 2);
        ctx.fillStyle = C.user;
        ctx.fill();
      }
    }

    if (S.car && S.car.lat != null) {
      var crn = norm(S.car.lat, S.car.lon);
      var cs = toScreen(m, crn[0], crn[1]);
      var hd = (S.car.bearing - S.cam.bearing) * Math.PI / 180;
      ctx.save();
      ctx.translate(cs[0], cs[1]);
      ctx.beginPath();
      ctx.arc(0, 0, 24, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(201,242,77,0.12)';
      ctx.fill();
      ctx.rotate(hd);
      // Authored pointing up: rotate() then matches a compass bearing.
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(8.5, 8);
      ctx.lineTo(0, 3.5);
      ctx.lineTo(-8.5, 8);
      ctx.closePath();
      ctx.fillStyle = C.route;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = C.bg;
      ctx.stroke();
      ctx.restore();
    }

    drawLabels(m);
  }

  function drawLabels(m) {
    if (!S.labels) return;
    var zoom = S.cam.zoom;
    var placed = [];
    var counts = { point: 0, street: 0, poi: 0 };
    var i, L, sp, tw;

    function fits(x, y, w, h) {
      for (var f = 0; f < placed.length; f++) {
        var p = placed[f];
        if (x < p[0] + p[2] + 6 && x + w + 6 > p[0] && y < p[1] + p[3] + 3 && y + h + 3 > p[1]) return false;
      }
      return true;
    }

    function draw(text, x, y, size, weight, color, alpha, align) {
      ctx.font = weight + ' ' + size + 'px -apple-system, Roboto, sans-serif';
      tw = ctx.measureText(text).width;
      var left = align === 'center' ? x - tw / 2 : x;
      if (!fits(left, y - size, tw, size + 2)) return false;
      placed.push([left, y - size, tw, size + 2]);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.textAlign = align || 'left';
      ctx.fillText(text, x, y);
      ctx.globalAlpha = 1;
      return true;
    }

    // 1. cities/towns and districts always win the collision fight
    if (zoom >= 9.5) {
      var minPlaceRank = zoom >= 11.6 ? 0 : 3;
      for (i = 0; i < S.labels.length; i++) {
        L = S.labels[i];
        if (L.k !== 'place') continue;
        if (L.r < minPlaceRank) continue;
        sp = toScreen(m, L.x, L.y);
        if (sp[0] < -90 || sp[0] > W + 90 || sp[1] < -30 || sp[1] > H + 30) continue;
        if (counts.point >= 10) break;
        if (draw(L.n, sp[0], sp[1], L.r >= 3 ? 14 : L.r >= 2 ? 13 : 12, '600', C.label, 0.8, 'center')) counts.point++;
      }
    }

    // 2. street names, major first, at most a handful per frame
    if (zoom >= 14.4 && S.named) {
      var maxRank = zoom >= 16 ? 4 : zoom >= 15.2 ? 3 : 2;
      for (i = 0; i < S.named.length; i++) {
        L = S.named[i];
        if (rankOf(L.c) > maxRank) break;
        if (counts.street >= 10) break;
        sp = toScreen(m, L.x, L.y);
        if (sp[0] < -60 || sp[0] > W + 60 || sp[1] < -20 || sp[1] > H + 20) continue;
        if (draw(L.n, sp[0], sp[1], 10, '500', C.label, 0.62, 'center')) counts.street++;
      }
    }

    // 3. POIs only when there is room for them to read
    if (zoom >= 15.6) {
      for (i = 0; i < S.labels.length; i++) {
        L = S.labels[i];
        if (L.k === 'place') continue;
        if (counts.poi >= 5) break;
        sp = toScreen(m, L.x, L.y);
        if (sp[0] < -60 || sp[0] > W + 60 || sp[1] < -20 || sp[1] > H + 20) continue;
        if (draw(L.n, sp[0], sp[1], 9.5, '500', C.label, 0.5, 'center')) counts.poi++;
      }
    }
  }

  // --- loop -----------------------------------------------------------------
  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(tick);
  }

  function tick() {
    raf = null;
    var moving = false;
    if (S.target) {
      var c = S.cam, t = S.target;
      var keys = ['lat', 'lon', 'zoom', 'bearing', 'pitch', 'anchorY'];
      moving = true;
      for (var i = 0; i < keys.length; i++) {
        var key = keys[i];
        var d = t[key] - c[key];
        if (Math.abs(d) > 0.0004) {
          c[key] += d * 0.18;
          if (Math.abs(t[key] - c[key]) < 0.0004) c[key] = t[key];
        } else {
          c[key] = t[key];
        }
      }
      if (c.lat === t.lat && c.lon === t.lon && c.zoom === t.zoom &&
          c.bearing === t.bearing && c.pitch === t.pitch && c.anchorY === t.anchorY) {
        S.target = null;
        moving = false;
      }
    }
    draw();
    if (moving) schedule();
  }

  function resize() {
    W = window.innerWidth || document.documentElement.clientWidth;
    H = window.innerHeight || document.documentElement.clientHeight;
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    draw();
  }

  // --- pan and pinch ---------------------------------------------------------
  // The camera is dragged in projected space: the point under the fingers stays
  // under the fingers, and the same maths works at any bearing or pitch.
  var MIN_ZOOM = 9.5, MAX_ZOOM = 18.5;
  var gesture = null;
  var lastTap = null, lastTapAt = 0;

  function touchesOf(e) {
    var out = [];
    var list = e.touches;
    if (!list) return out;
    for (var i = 0; i < list.length; i++) out.push([list[i].clientX, list[i].clientY]);
    return out;
  }

  function clampCentre(lat, lon) {
    return [
      Math.max(BOX.minLat, Math.min(BOX.maxLat, lat)),
      Math.max(BOX.minLon, Math.min(BOX.maxLon, lon))
    ];
  }

  function startDrag(pt) {
    var m = matrix(S.cam);
    gesture = {
      mode: 'drag',
      x: pt[0], y: pt[1], m: m,
      center: norm(S.cam.lat, S.cam.lon),
      anchor: unproject(m, pt[0], pt[1]),
      moved: false
    };
    S.target = null;
  }

  function startPinch(pts) {
    var m = matrix(S.cam);
    var mid = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
    gesture = {
      mode: 'pinch',
      d0: Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) || 1,
      z0: S.cam.zoom,
      bearing: S.cam.bearing,
      pitch: S.cam.pitch,
      anchorY: S.cam.anchorY,
      center: norm(S.cam.lat, S.cam.lon),
      anchor: unproject(m, mid[0], mid[1]),
      moved: false
    };
    S.target = null;
  }

  function onTouchStart(e) {
    var pts = touchesOf(e);
    if (pts.length >= 2) startPinch(pts);
    else if (pts.length === 1) startDrag(pts[0]);
  }

  function onTouchMove(e) {
    if (!gesture) return;
    var pts = touchesOf(e);
    if (gesture.mode === 'pinch') {
      if (pts.length < 2) return;
      if (e.cancelable) e.preventDefault();
      var mid = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2];
      var dist = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) || 1;
      var z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM,
        gesture.z0 + Math.log(dist / gesture.d0) / Math.LN2));
      // Zoom about the midpoint: keep the world point under the initial
      // midpoint under the current one, at the new scale.
      var c0 = unnorm(gesture.center[0], gesture.center[1]);
      var mz = matrix({
        lat: c0[0], lon: c0[1], zoom: z,
        bearing: gesture.bearing, pitch: gesture.pitch, anchorY: gesture.anchorY
      });
      var p = unproject(mz, mid[0], mid[1]);
      var nc = [
        gesture.center[0] + gesture.anchor[0] - p[0],
        gesture.center[1] + gesture.anchor[1] - p[1]
      ];
      var ll0 = unnorm(nc[0], nc[1]);
      var ll = clampCentre(ll0[0], ll0[1]);
      var first = !gesture.moved;
      gesture.moved = true;
      S.cam.lat = ll[0];
      S.cam.lon = ll[1];
      S.cam.zoom = z;
      draw();
      if (first) post({ t: 'view', lat: S.cam.lat, lon: S.cam.lon });
      lastTapAt = 0;
      return;
    }
    if (!pts.length) return;
    var pt = pts[0];
    if (e.cancelable) e.preventDefault();
    var dx = pt[0] - gesture.x, dy = pt[1] - gesture.y;
    if (!gesture.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
    var firstDrag = !gesture.moved;
    gesture.moved = true;
    var cur = unproject(gesture.m, pt[0], pt[1]);
    // Un-normalise before the clamp: clampCentre compares lat/lon degrees.
    var latlon = unnorm(
      gesture.center[0] + gesture.anchor[0] - cur[0],
      gesture.center[1] + gesture.anchor[1] - cur[1]
    );
    var c = clampCentre(latlon[0], latlon[1]);
    S.cam.lat = c[0];
    S.cam.lon = c[1];
    draw();
    // Tell RN on the first move so its navigation camera stops chasing.
    if (firstDrag) post({ t: 'view', lat: S.cam.lat, lon: S.cam.lon });
    lastTapAt = 0;
  }

  function zoomAt(sx, sy, z) {
    z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
    var c = norm(S.cam.lat, S.cam.lon);
    var anchor = unproject(matrix(S.cam), sx, sy);
    var c0 = unnorm(c[0], c[1]);
    var mz = matrix({ lat: c0[0], lon: c0[1], zoom: z, bearing: S.cam.bearing, pitch: S.cam.pitch, anchorY: S.cam.anchorY });
    var p = unproject(mz, sx, sy);
    var ll0 = unnorm(c[0] + anchor[0] - p[0], c[1] + anchor[1] - p[1]);
    var ll = clampCentre(ll0[0], ll0[1]);
    S.cam.lat = ll[0];
    S.cam.lon = ll[1];
    S.cam.zoom = z;
    S.target = null;
    draw();
    post({ t: 'view', lat: S.cam.lat, lon: S.cam.lon });
  }

  function onTouchEnd(e) {
    if (!gesture) return;
    var was = gesture;
    if (was.moved) post({ t: 'view', lat: S.cam.lat, lon: S.cam.lon });

    // Lifting one finger of a pinch turns into a drag with the remaining one.
    var left = touchesOf(e);
    if (was.mode === 'pinch' && left.length === 1) {
      startDrag(left[0]);
      return;
    }
    gesture = null;

    if (was.mode === 'drag' && !was.moved) {
      var now = Date.now();
      if (lastTapAt && now - lastTapAt < 320 &&
          Math.hypot(was.x - lastTap[0], was.y - lastTap[1]) < 40) {
        zoomAt(was.x, was.y, S.cam.zoom + 1);
        lastTapAt = 0;
      } else {
        lastTap = [was.x, was.y];
        lastTapAt = now;
      }
    }
  }

  cv.addEventListener('touchstart', onTouchStart, { passive: true });
  cv.addEventListener('touchmove', onTouchMove, { passive: false });
  cv.addEventListener('touchend', onTouchEnd);
  cv.addEventListener('touchcancel', onTouchEnd);

  // --- bridge ---------------------------------------------------------------
  window.__rk = function (cmd) {
    try {
      if (cmd.t === 'data') {
        prepare(cmd);
        draw();
      } else if (cmd.t === 'labels') {
        prepareLabels(cmd.labels || []);
        draw();
      } else if (cmd.t === 'cam') {
        var ay = cmd.anchorY == null ? 0.64 : cmd.anchorY;
        if (cmd.snap) {
          S.cam.lat = cmd.lat; S.cam.lon = cmd.lon; S.cam.zoom = cmd.zoom;
          S.cam.bearing = cmd.bearing || 0; S.cam.pitch = cmd.pitch || 0;
          S.cam.anchorY = ay;
          S.target = null;
          draw();
        } else {
          S.target = {
            lat: cmd.lat, lon: cmd.lon, zoom: cmd.zoom,
            bearing: cmd.bearing || 0, pitch: cmd.pitch || 0,
            anchorY: ay
          };
          schedule();
        }
      } else if (cmd.t === 'route') {
        S.route = cmd.line;
        S.routeProg = cmd.progress == null ? 1 : cmd.progress;
        draw();
      } else if (cmd.t === 'prog') {
        S.routeProg = cmd.p;
        draw();
      } else if (cmd.t === 'pins') {
        S.pins = cmd.pins || [];
        draw();
      } else if (cmd.t === 'user') {
        S.user = cmd.lat == null ? null : cmd;
        draw();
      } else if (cmd.t === 'car') {
        S.car = cmd.lat == null ? null : cmd;
        draw();
      } else if (cmd.t === 'style') {
        C = cmd.night ? THEME.night : THEME.day;
        document.body.style.background = C.bg;
        draw();
      } else if (cmd.t === 'gray') {
        cv.style.filter = cmd.on ? 'grayscale(1) brightness(0.72)' : 'none';
      } else if (cmd.t === 'resize') {
        resize();
      }
    } catch (e) {
      post({ t: 'error', m: String((e && e.message) || e) });
    }
  };

  // The map payload is injected as raw JSON so 4 MB never becomes a JS object
  // literal that Hermes has to compile.
  window.__rkRaw = function (kind, text) {
    try {
      var payload = JSON.parse(text);
      if (kind === 'labels') window.__rk({ t: 'labels', labels: payload });
      else window.__rk({ t: 'data', roads: payload.roads, areas: payload.areas });
    } catch (e) {
      post({ t: 'error', m: kind + ': ' + String((e && e.message) || e) });
    }
  };

  // Large payloads are posted in chunks: a single multi-megabyte
  // evaluateJavascript call is not reliable on Android.
  var chunks = {};
  function onChunk(e) {
    var d = e && e.data;
    // The web bridge posts commands as objects; native sends RK| chunks.
    if (d && typeof d === 'object') { window.__rk(d); return; }
    if (typeof d !== 'string' || d.indexOf('RK|') !== 0) return;
    var rest = d.slice(3);
    var sep = rest.indexOf('|');
    var kind = rest.slice(0, sep);
    var part = rest.slice(sep + 1);
    if (!part) {
      var text = chunks[kind] || '';
      chunks[kind] = '';
      window.__rkRaw(kind, text);
    } else {
      chunks[kind] = (chunks[kind] || '') + part;
    }
  }
  window.addEventListener('message', onChunk);
  document.addEventListener('message', onChunk);

  window.addEventListener('resize', resize);
  resize();
  setTimeout(function () { post({ t: 'ready' }); }, 0);
})();
</script>
</body>
</html>`;
