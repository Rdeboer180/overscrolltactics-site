// ⌘ Taste brain bake, run in a Web Worker by brain.js.
//
// A line-for-line port of the app's geometry, so the page draws the same brain the app does:
//   CommandTasteMac/NightMesh.swift   procedural fold field, cerebellum, stem
//   CommandTasteMac/GreyMatter.swift  contour slicing into beads, Lattice room layout, feathering
//   TasteKit/Taste/BrainAtlas.swift   Lattice regions to rooms, RoomFeather
// Same seed, same resolution (384 x 240 per hemisphere), same slicing constants. Nothing here comes
// from a scanned or third-party model. If the app's shape changes, port the change here too.
'use strict';

// ---------- Perlin (seeded, Ken Perlin 2002 gradients) ----------
const P = new Int32Array(512);
{
  let s = 11;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
function grad(hash, x, y, z) {
  const h = hash & 15, u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14) ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
}
function noise(x, y, z) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const xi = fx & 255, yi = fy & 255, zi = fz & 255;
  x -= fx; y -= fy; z -= fz;
  const u = fade(x), v = fade(y), w = fade(z);
  const A = P[xi] + yi, AA = P[A] + zi, AB = P[A + 1] + zi;
  const B = P[xi + 1] + yi, BA = P[B] + zi, BB = P[B + 1] + zi;
  return lerp(lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u),
                   lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
              lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u),
                   lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}

// ---------- NightMesh ----------
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function fields(x, y, lat) {
  const wob = (a, b) => 0.04 * noise(x * 2.6 + a, y * 2.6 + b, lat * 2.6);
  const f = {};
  const lw = sm(0.02, 0.3, lat), big = (1 - lw) * 2;
  f.lw = lw;
  f.dS = (y - (-0.33 + 0.45 * (x + 0.5) - 0.10 * (x + 0.5) * (x - 0.42))) * 0.9 + wob(11, 3);
  f.dT = Math.max(f.dS, (-0.55 - x) + wob(5, 9));
  f.dC = x - (-0.15 + 0.24 * y + 0.05 * Math.sin(y * 7)) + wob(2, 7);
  f.dO = x - (0.64 - 0.16 * (y - 0.1)) + wob(8, 1);
  f.dP = x - (-0.52 + 0.12 * y) + wob(4, 4);
  const el = (cx, cy, rx, ry, k) => (Math.hypot((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry) + 0.5 * wob(k, k * 2) + big;
  f.dB = el(-0.34, -0.05, 0.15, 0.12, 13);
  f.dW = el(0.25, -0.08, 0.15, 0.10, 17);
  f.dM = el(0.50, -0.21, 0.10, 0.10, 19);
  return f;
}

// Lattice.Region raw values: none 0, broca 1, occipitalUpper 2, parietalUpper 3, mt 4, wernicke 5,
// temporal 6, prefrontal 7, cerebellum 8, orbitofrontal 9, insula 10, premotor 11, parietalLower 12, occipitalLower 13
function region(f, X, Y) {
  if (f.dO > 0) return Y + 0.06 * Math.sin(X * 9) + 0.02 < 0 ? 13 : 2;
  if (f.dT < 0) return f.dM < 0 ? 4 : f.dW < 0 ? 5 : 6;
  if (f.dC > 0) return Y + 0.06 * Math.sin(X * 8) - 0.30 < 0 ? 12 : 3;
  if (f.dB < 0) return 1;
  if (f.dP < 0) return Y + 0.08 * Math.sin(X * 7) + 0.10 < 0 ? 9 : 7;
  return f.dT - 0.16 < 0 ? 10 : 11;
}

function sphereIndices(ws, hs, offset) {
  const out = [], row = ws + 1;
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < ws; ix++) {
    const a = iy * row + ix + 1 + offset, b = iy * row + ix + offset;
    const c = (iy + 1) * row + ix + offset, d = (iy + 1) * row + ix + 1 + offset;
    if (iy !== 0) out.push(a, b, d);
    if (iy !== hs - 1) out.push(b, c, d);
  }
  return out;
}

function normals(p, idx) {
  const n = new Float64Array(p.length);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[c] - p[b], uy = p[c + 1] - p[b + 1], uz = p[c + 2] - p[b + 2];
    const vx = p[a] - p[b], vy = p[a + 1] - p[b + 1], vz = p[a + 2] - p[b + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i] += fx; n[i + 1] += fy; n[i + 2] += fz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]);
    if (l > 0) { n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } else { n[i] = 0; n[i + 1] = 1; n[i + 2] = 0; }
  }
  return n;
}

function hemispheres(ws, hs) {
  const rowLen = ws + 1, n = rowLen * (hs + 1);
  const pos = new Float64Array(n * 2 * 3), cavA = new Float64Array(n * 2), reg = new Uint8Array(n * 2);
  let idx = [];
  [1, -1].forEach((side, h) => {
    const base = h * n, phiStart = side > 0 ? Math.PI * 1.5 : Math.PI * 0.5, so = side * 7.3;
    for (let iy = 0; iy <= hs; iy++) {
      const theta = iy / hs * Math.PI;
      for (let ix = 0; ix <= ws; ix++) {
        const phi = phiStart + ix / ws * 2 * Math.PI;
        const x = -Math.cos(phi) * Math.sin(theta), y = Math.cos(theta), z = Math.sin(phi) * Math.sin(theta);
        const lat = z * side, f = fields(x, y, lat), lw = f.lw;
        const tz = sm(-0.6, -0.28, x) * (1 - sm(0.3, 0.7, x)), lz = sm(0.05, 0.5, lat);
        const belly = Math.exp(-Math.pow((y + 0.15) / 0.6, 2));
        const wid = 1.02 * (1 + 0.10 * x) * (1 - 0.20 * sm(-0.45, -1, x)) * (0.84 + 0.16 * belly) * (1 + 0.07 * tz * sm(0.25, -0.6, y));
        let L = (lat > 0 ? lat : lat * 0.04) * wid;
        const top = 0.80 * (1 - Math.pow(Math.max(0, 1 - y), 1.3)) * (1 - 0.08 * sm(0.3, 1, Math.abs(x)));
        const bottom = -(0.42 + 0.24 * tz * lz + 0.05 * sm(0.5, 0.9, x)) * (1 - Math.pow(Math.max(0, 1 + y), 1.6));
        let Y = y > 0 ? top : bottom;
        const lip = 0.18 * (1 + 0.25 * noise(x * 3 + so, 5, 2));
        Y -= 0.075 * Math.exp(-Math.pow(Math.max(L, 0) / lip, 2)) * sm(0.05, 0.55, y);
        let X = (x < 0 ? -1.17 * Math.pow(-x, 0.8) : 1.22 * x) - 0.08 * tz * lz * sm(0, -0.6, y);
        const wx = 0.22 * noise(x * 2.3 + 31 + so, y * 2.3, lat * 2.3);
        const wy = 0.22 * noise(x * 2.3, y * 2.3 + 47 + so, lat * 2.3);
        const xs = x + wx, ys = y + wy, ls = lat + 0.5 * wx;
        const wT = 1 - sm(-0.10, 0.02, f.dT);
        const wC = (1 - sm(0.07, 0.26, Math.abs(f.dC))) * (1 - wT) * (1 - sm(-0.1, 0.1, f.dO));
        const wF = sm(0.05, 0.3, -f.dC) * (1 - wT) * (1 - wC);
        const wI = Math.max(0, 1 - wT - wC - wF);
        const fold = (q) => Math.pow(Math.abs(Math.sin(Math.PI * q)), 0.65);
        const det = 0.16 * noise(xs * 9 + so, ys * 9, ls * 9);
        let gy = 0;
        if (wT > 0) gy += wT * fold(f.dS * 6.2 + 1.5 * noise(xs * 3 + 9 + so, ys * 3, ls * 3) + det);
        if (wC > 0) gy += wC * fold(f.dC * 7.5 + 0.8 * noise(x * 2.2 + 3, y * 3.6 + so, lat * 3.6) + det);
        const up = sm(0.45, 0.85, y);
        if (wF > 0) gy += wF * fold((ys * 3.4) * (1 - up) + ls * 4.2 * up + 1.6 * noise(xs * 3.0 + 17 + so, ys * 3.0, ls * 3.0) + det);
        if (wI > 0) gy += wI * fold(3.4 * noise(xs * 2.3 + 23 + so, ys * 2.3, ls * 2.3) + ys * 1.2 + det);
        const sv = sm(-0.72, -0.5, x) * (1 - sm(0.36, 0.52, x)) * lw;
        const gS = Math.exp(-Math.pow(f.dS / 0.045, 2)) * sv;
        const gC = Math.exp(-Math.pow(f.dC / 0.026, 2)) * sm(0.05, 0.22, f.dS) * lw;
        let cav = gy * (1 - 0.97 * gS) * (1 - 0.6 * gC);
        const amp = 0.075 * (0.12 + 0.88 * lw);
        const d = amp * (cav - 0.7) - 0.075 * gS * (1 + 0.8 * sm(-0.2, -0.6, x)) - 0.005 * gC;
        const r = Math.sqrt(X * X + Y * Y + L * L), k = 1 + d / (r > 0 ? r : 1);
        X *= k; Y *= k; L *= k;
        cav *= 0.35 + 0.65 * lw;
        const i = base + iy * rowLen + ix;
        const gap = 0.002 + 0.008 * sm(-0.05, 0.45, y);
        pos[i * 3] = X; pos[i * 3 + 1] = Y; pos[i * 3 + 2] = side * (L + gap);
        cavA[i] = cav;
        reg[i] = region(f, X, Y);
      }
    }
    idx = idx.concat(sphereIndices(ws, hs, base));
  });
  return { pos, cav: cavA, reg, idx, nrm: normals(pos, idx) };
}

function finish(pos, cav, idx, s, a, t) {
  const out = new Float64Array(pos.length);
  for (let i = 0; i < pos.length; i += 3) {
    const qx = pos[i] * s[0], qy = pos[i + 1] * s[1], qz = pos[i + 2] * s[2];
    out[i] = qx * Math.cos(a) - qy * Math.sin(a) + t[0];
    out[i + 1] = qx * Math.sin(a) + qy * Math.cos(a) + t[1];
    out[i + 2] = qz + t[2];
  }
  return { pos: out, cav: Float64Array.from(cav), idx, nrm: normals(out, idx) };
}

function cerebellum(ws, hs) {
  const pos = [], cav = [];
  for (let iy = 0; iy <= hs; iy++) {
    const theta = iy / hs * Math.PI;
    for (let ix = 0; ix <= ws; ix++) {
      const phi = ix / ws * 2 * Math.PI;
      const x = -Math.cos(phi) * Math.sin(theta), y = Math.cos(theta), z = Math.sin(phi) * Math.sin(theta);
      const fo = Math.abs(Math.sin(y * 30 + 1.6 * noise(x * 1.6, y * 1.6, z * 1.6 + 4) + 0.9 * Math.abs(z)));
      const c = Math.pow(fo, 0.55);
      const k = (1 + 0.045 * (c - 0.6)) * (1 - 0.13 * Math.exp(-Math.pow(z / 0.17, 2)));
      pos.push(x * k, y * k, z * k); cav.push(c);
    }
  }
  return finish(pos, cav, sphereIndices(ws, hs, 0), [0.46, 0.33, 0.78], -0.26, [0.68, -0.60, 0]);
}

function stem(rs, hs) {
  const pos = [], cav = [], idx = [];
  const shape = (x, y, z) => {
    const t = y + 0.5, rr = Math.sqrt(x * x + z * z);
    if (rr < 1e-4) return [[x, y, z], 0.8];
    const pons = Math.exp(-Math.pow((t - 0.70) / 0.17, 2));
    const R = (0.105 + 0.035 * t + 0.085 * pons * (0.6 + 0.4 * Math.max(0, -x / rr))) * rr;
    const c = 0.55 + 0.45 * Math.pow(Math.abs(Math.sin(t * 26 * pons + x * 2)), 0.5) * pons + 0.45 * (1 - pons);
    return [[x / rr * R, y, z / rr * R * 1.1], Math.min(c, 1)];
  };
  for (let iy = 0; iy <= hs; iy++) {
    const v = iy / hs;
    for (let ix = 0; ix <= rs; ix++) {
      const th = ix / rs * 2 * Math.PI;
      const [p, c] = shape(Math.sin(th), 0.5 - v, Math.cos(th));
      pos.push(...p); cav.push(c);
    }
  }
  const row = rs + 1;
  for (let iy = 0; iy < hs; iy++) for (let ix = 0; ix < rs; ix++) {
    const a = iy * row + ix, b = (iy + 1) * row + ix, c = (iy + 1) * row + ix + 1, d = iy * row + ix + 1;
    idx.push(a, b, d, b, c, d);
  }
  const center = pos.length / 3;
  { const [p, c] = shape(0, -0.5, 0); pos.push(...p); cav.push(c); }
  const ring = pos.length / 3;
  for (let ix = 0; ix <= rs; ix++) { const th = ix / rs * 2 * Math.PI; const [p, c] = shape(Math.sin(th), -0.5, Math.cos(th)); pos.push(...p); cav.push(c); }
  for (let ix = 0; ix < rs; ix++) idx.push(center, ring + ix + 1, ring + ix);
  return finish(pos, cav, idx, [1, 0.8, 1], 0.25, [0.35, -0.86, 0]);
}

// ---------- Grey Matter: slicing into beads ----------
const Y0 = -1.40, STEP = 0.0352, SPACING = 0.0175, PUSH = 0.010;
const key = (reg, left) => reg + (left ? 14 : 0);

function slice(part, keys, skipMedial, out) {
  const p = part.pos, n = part.nrm, idx = part.idx, cav = part.cav;
  const other = Uint8Array.from(keys);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    for (const [x, y] of [[a, b], [b, c], [c, a]]) if (keys[x] !== keys[y]) { other[x] = keys[y]; other[y] = keys[x]; }
  }
  let maxY = -Infinity; for (let i = 1; i < p.length; i += 3) maxY = Math.max(maxY, p[i]);
  const slices = Math.floor((maxY - Y0) / STEP) + 2;
  const segs = Array.from({ length: Math.max(slices, 1) }, () => []);
  const edge = (a, b) => a < b ? a * 4294967296 + b : b * 4294967296 + a;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ya = p[a * 3 + 1], yb = p[b * 3 + 1], yc = p[c * 3 + 1];
    const k0 = Math.max(Math.ceil((Math.min(ya, yb, yc) - Y0) / STEP), 0);
    const k1 = Math.min(Math.floor((Math.max(ya, yb, yc) - Y0) / STEP), segs.length - 1);
    for (let k = k0; k <= k1; k++) {
      const yk = Y0 + k * STEP;
      const sa = ya >= yk, sb = yb >= yk, sc = yc >= yk;
      let e0 = -1, e1 = -1;
      for (const [s, e] of [[sa !== sb, edge(a, b)], [sb !== sc, edge(b, c)], [sc !== sa, edge(c, a)]]) if (s) { if (e0 === -1) e0 = e; else e1 = e; }
      if (e1 !== -1) segs[k].push([e0, e1]);
    }
  }
  const h = SPACING / 2;
  for (let k = 0; k < segs.length; k++) {
    const list = segs[k]; if (!list.length) continue;
    const yk = Y0 + k * STEP, major = k % 8 === 0 ? 1 : 0;
    const adj = new Map();
    list.forEach((s, i) => { for (const e of s) { const v = adj.get(e); if (v) adj.set(e, [v[0], i]); else adj.set(e, [i, -1]); } });
    const used = new Uint8Array(list.length);
    const point = (e) => {
      const a = Math.floor(e / 4294967296), b = e % 4294967296;
      const f = (yk - p[a * 3 + 1]) / (p[b * 3 + 1] - p[a * 3 + 1]);
      const near = f < 0.5 ? a : b;
      const border = keys[a] !== keys[b] || other[a] !== keys[a] || other[b] !== keys[b];
      const across = keys[a] !== keys[b] ? (near === a ? keys[b] : keys[a]) : (other[near] !== keys[near] ? other[near] : (other[a] !== keys[a] ? other[a] : other[b]));
      let nx = n[a * 3] + (n[b * 3] - n[a * 3]) * f, ny = n[a * 3 + 1] + (n[b * 3 + 1] - n[a * 3 + 1]) * f, nz = n[a * 3 + 2] + (n[b * 3 + 2] - n[a * 3 + 2]) * f;
      const l = Math.hypot(nx, ny, nz) || 1;
      return { p: [p[a * 3] + (p[b * 3] - p[a * 3]) * f, p[a * 3 + 1] + (p[b * 3 + 1] - p[a * 3 + 1]) * f, p[a * 3 + 2] + (p[b * 3 + 2] - p[a * 3 + 2]) * f],
               n: [nx / l, ny / l, nz / l], cav: cav[a] + (cav[b] - cav[a]) * f, key: keys[near], other: border ? across : keys[near], border };
    };
    const walk = (start, e) => {
      const chain = [e];
      let cur = start, at = list[start][0] === e ? list[start][1] : list[start][0];
      used[cur] = 1; chain.push(at);
      for (;;) {
        const pair = adj.get(at); if (!pair) break;
        const next = pair[0] === cur ? pair[1] : pair[0];
        if (next < 0 || used[next]) break;
        used[next] = 1;
        at = list[next][0] === at ? list[next][1] : list[next][0];
        chain.push(at); cur = next;
      }
      return chain;
    };
    const place = (chain) => {
      const pts = chain.map(point);
      let next = h * 0.5, parity = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const L = Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
        let s = next;
        while (s <= L) {
          const f = L > 0 ? s / L : 0, q = f < 0.5 ? a : b;
          const pos = [0, 1, 2].map((j) => a.p[j] + (b.p[j] - a.p[j]) * f);
          let nr = [0, 1, 2].map((j) => a.n[j] + (b.n[j] - a.n[j]) * f);
          const nl = Math.hypot(...nr) || 1; nr = nr.map((v) => v / nl);
          const hidden = skipMedial && Math.abs(pos[2]) < 0.16 && nr[2] * (pos[2] >= 0 ? 1 : -1) < -0.5;
          if (!hidden) {
            const border = a.border || b.border;
            out.push({ p: pos, n: nr, cav: a.cav + (b.cav - a.cav) * f, key: q.key,
                       other: a.border ? a.other : b.border ? b.other : q.key,
                       flags: major | (parity === 1 ? 2 : 0) | (border ? 4 : 0) });
          }
          parity ^= 1; s += h;
        }
        next = s - L;
      }
    };
    list.forEach((s, i) => {
      if (used[i]) return;
      if (adj.get(s[0])[1] === -1) place(walk(i, s[0])); else if (adj.get(s[1])[1] === -1) place(walk(i, s[1]));
    });
    list.forEach((s, i) => { if (!used[i]) place(walk(i, s[0])); });
  }
}

// ---------- Lattice: regions → rooms ----------
const SLOTS = ['', 'voice', 'interface', 'type', 'color', 'brand', 'motion', 'code', 'prototypes', 'story', 'product', 'imagery', 'references', 'private'];
function latticeRoom(reg, left) {
  if (reg === 0) return null;
  if (reg === 9) return left ? 'product' : 'brand';
  if (reg === 8) return left ? 'code' : null;
  if (left) {
    if (reg === 7) return 'product';
    if (reg === 11 || reg === 3) return 'prototypes';
    if (reg === 1 || reg === 10) return 'voice';
    if (reg === 5 || reg === 6 || reg === 4) return 'story';
    if (reg === 12 || reg === 2 || reg === 13) return 'references';
    return null;
  }
  if (reg === 7 || reg === 1 || reg === 10) return 'brand';
  if (reg === 11 || reg === 3 || reg === 12) return 'interface';
  if (reg === 6) return 'type';
  if (reg === 4 || reg === 5) return 'motion';
  if (reg === 2) return 'imagery';
  if (reg === 13) return 'color';
  return null;
}
const keyRoom = Array.from({ length: 28 }, (_, k) => { const r = latticeRoom(k % 14, k >= 14); return r ? SLOTS.indexOf(r) : 0; });

const REACH = 0.05;
function feather(points, seeds) {
  const out = new Float32Array(points.length / 3).fill(REACH);
  const cell = (x, y, z) => `${Math.floor(x / REACH)},${Math.floor(y / REACH)},${Math.floor(z / REACH)}`;
  const grid = new Map();
  for (let i = 0; i < seeds.length; i += 3) { const c = cell(seeds[i], seeds[i + 1], seeds[i + 2]); (grid.get(c) || grid.set(c, []).get(c)).push(i); }
  for (let i = 0; i < out.length; i++) {
    const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2];
    const cx = Math.floor(x / REACH), cy = Math.floor(y / REACH), cz = Math.floor(z / REACH);
    let best = REACH * REACH;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`); if (!list) continue;
      for (const j of list) { const ex = x - seeds[j], ey = y - seeds[j + 1], ez = z - seeds[j + 2]; const dd = ex * ex + ey * ey + ez * ez; if (dd < best) best = dd; }
    }
    out[i] = Math.sqrt(best);
  }
  return out;
}

// ---------- Bake ----------
function bake() {
  const H = hemispheres(384, 240), C = cerebellum(160, 120), S = stem(48, 40);
  const half = H.reg.length / 2;
  const hKeys = Uint8Array.from(H.reg, (r, i) => key(r, i >= half));
  const cKeys = Uint8Array.from({ length: C.cav.length }, (_, i) => key(8, C.pos[i * 3 + 2] < 0));
  const sKeys = Uint8Array.from({ length: S.cav.length }, (_, i) => key(0, S.pos[i * 3 + 2] < 0));
  const raw = [];
  slice(H, hKeys, true, raw); slice(C, cKeys, false, raw); slice(S, sKeys, false, raw);

  // GMLayout: half-step beads stay only on a room border, which draws borders denser.
  const beads = [];
  for (const b of raw) {
    const room = keyRoom[b.key], across = keyRoom[b.other];
    const roomBorder = (b.flags & 4) !== 0 && room !== across;
    if ((b.flags & 2) && !roomBorder) continue;
    b.room = room; b.roomBorder = roomBorder;
    beads.push(b);
  }
  const n = beads.length;
  const bPos = new Float32Array(n * 3), bNrm = new Float32Array(n * 3), bA = new Float32Array(n * 2), bB = new Float32Array(n * 2);
  const seeds = [];
  beads.forEach((b, i) => {
    bPos.set(b.p, i * 3); bNrm.set(b.n, i * 3);
    bA[i * 2] = b.cav; bA[i * 2 + 1] = b.room; bB[i * 2 + 1] = b.flags & 1;
    if (b.roomBorder) seeds.push(b.p[0], b.p[1], b.p[2]);
  });
  const bf = feather(bPos, seeds);
  beads.forEach((b, i) => { bB[i * 2] = (b.roomBorder ? 1 : 0) + bf[i]; });

  // Nuclei: per room, the crest bead nearest the mean of its full-step beads.
  const sums = new Map(), crest = new Map();
  for (const b of beads) {
    if (!b.room || (b.flags & 2)) continue;
    const s = sums.get(b.room) || { p: [0, 0, 0], n: [0, 0, 0], c: 0 };
    for (let j = 0; j < 3; j++) { s.p[j] += b.p[j]; s.n[j] += b.n[j]; }
    s.c++; sums.set(b.room, s);
    if (b.cav > 0.5 && !(b.flags & 4)) { if (!crest.has(b.room)) crest.set(b.room, []); crest.get(b.room).push(b); }
  }
  const nuclei = new Float32Array(16 * 6);
  for (const [room, s] of sums) {
    const mean = s.p.map((v) => v / s.c);
    let near = null, best = Infinity;
    for (const c of crest.get(room) || []) {
      const d = (c.p[0] - mean[0]) ** 2 + (c.p[1] - mean[1]) ** 2 + (c.p[2] - mean[2]) ** 2;
      if (d < best) { best = d; near = c; }
    }
    if (!near) continue;
    const nl = Math.hypot(s.n[0], s.n[1], s.n[2]) || 1;
    nuclei.set([near.p[0], near.p[1], near.p[2], s.n[0] / nl, s.n[1] / nl, s.n[2] / nl], room * 6);
  }

  // Body: the surface pushed in along its normal; room and feather for the lit-room tint.
  let nv = 0, ni = 0;
  for (const p of [H, C, S]) { nv += p.cav.length; ni += p.idx.length; }
  const yPos = new Float32Array(nv * 3), yNrm = new Float32Array(nv * 3), yA = new Float32Array(nv * 2), yIdx = new Uint32Array(ni);
  let v = 0, t = 0;
  const midline = [];
  [[H, (i) => keyRoom[hKeys[i]]], [C, (i) => keyRoom[cKeys[i]]], [S, () => 0]].forEach(([p, roomOf]) => {
    const base = v;
    for (let i = 0; i < p.cav.length; i++, v++) {
      for (let j = 0; j < 3; j++) { yPos[v * 3 + j] = p.pos[i * 3 + j] - p.nrm[i * 3 + j] * PUSH; yNrm[v * 3 + j] = p.nrm[i * 3 + j]; }
      yA[v * 2] = roomOf(i);
    }
    for (const k of p.idx) yIdx[t++] = k + base;
  });
  let mc = 0;
  for (let i = 0; i < nv; i++) if (Math.abs(yPos[i * 3 + 2]) < 0.03 && (mc++ % 6 === 0)) midline.push(yPos[i * 3], yPos[i * 3 + 1], yPos[i * 3 + 2]);
  const yf = feather(yPos, seeds.concat(midline));
  for (let i = 0; i < nv; i++) yA[i * 2 + 1] = yf[i];

  return { beads: { pos: bPos, nrm: bNrm, a: bA, b: bB, count: n },
           body: { pos: yPos, nrm: yNrm, a: yA, idx: yIdx },
           nuclei, slots: SLOTS };
}

self.onmessage = () => {
  const r = bake();
  self.postMessage(r, [r.beads.pos.buffer, r.beads.nrm.buffer, r.beads.a.buffer, r.beads.b.buffer,
                       r.body.pos.buffer, r.body.nrm.buffer, r.body.a.buffer, r.body.idx.buffer, r.nuclei.buffer]);
};
