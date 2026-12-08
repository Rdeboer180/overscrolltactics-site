// ⌘ Taste Grey Matter brain, drawn live with WebGL.
//
// Geometry comes from brain-bake.js (a port of the app's NightMesh + GreyMatter code). The shaders
// below port the app's GreyMatterShaders.swift bead and body programs, night plate, so the beads are
// bright on gyral crests and fade into the sulci the same way. Two additions for the web page:
// the brain revolves slowly, and the key light leans toward the cursor.
// Hovering or focusing a room in #ct-roomlist fires it the way the app does: a wave from the
// room's nucleus, a thin Flare front, the rest of the brain ghosting down.
(() => {
  const canvas = document.getElementById('ct-brain-gl');
  if (!canvas) return;
  const plate = canvas.parentElement;
  const list = document.getElementById('ct-roomlist');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false }) ||
             canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl || (!(gl instanceof WebGL2RenderingContext) && !gl.getExtension('OES_element_index_uint'))) {
    plate.classList.add('no-gl');
    return;
  }

  // Plate colours (sRGB), from NightBrainView: bone on warm black, Flare-light for the front.
  const INK = [0.929, 0.925, 0.910], BG = [0.051, 0.051, 0.047], FLARE = [1.0, 0.698, 0.478];
  // Firing (BrainAtlas.swift).
  const SPEED = 1.15, RAMP = 0.10, FLASH = 0.055, GHOST = 0.30, REACH = 0.05;
  // Lobe colours per room slot (BrainView.swift Lobe.of). Slot order is GMLayout.slots.
  const LOBE = { frontal: [1.0, 0.310, 0.545], parietal: [0.122, 0.722, 1.0], temporal: [1.0, 0.769, 0.0],
                 occipital: [0.180, 0.878, 0.416], insula: [0.0, 0.851, 0.753], cerebellum: [0.608, 0.420, 1.0] };
  const ROOM_LOBE = { voice: 'frontal', product: 'frontal', prototypes: 'frontal', private: 'frontal',
                      interface: 'parietal', references: 'parietal', story: 'temporal', motion: 'temporal', type: 'temporal',
                      imagery: 'occipital', color: 'occipital', brand: 'insula', code: 'cerebellum' };

  const HEAD = `precision highp float;
    uniform mat4 uProj, uView; uniform vec3 uKey, uInk, uBg, uFlare, uNucleus;
    uniform vec4 uRoomColor[16]; uniform float uSel, uT, uGhost, uDpr, uReduce;
    const float SPEED = ${SPEED.toFixed(4)}; const float RAMP = ${RAMP.toFixed(4)}; const float FLASHW = ${FLASH.toFixed(4)};
    const float GHOST = ${GHOST.toFixed(4)}; const float REACH = ${REACH.toFixed(4)};
    mat3 rot(mat4 m) { return mat3(m[0].xyz, m[1].xyz, m[2].xyz); }
    vec4 roomColor(float s) { vec4 c = vec4(0.0); for (int i = 0; i < 16; i++) { if (abs(float(i) - s) < 0.5) c = uRoomColor[i]; } return c; }
  `;

  const BEAD_V = HEAD + `
    attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aA; attribute vec2 aB;
    varying vec4 vColor;
    void main() {
      vec4 vp = uView * vec4(aPos, 1.0);
      gl_Position = uProj * vp;
      vec3 N = normalize(rot(uView) * aNrm);
      float facing = dot(N, normalize(-vp.xyz));
      float light = clamp(dot(N, uKey) * 0.5 + 0.5, 0.0, 1.0);
      float room = aA.y;
      float border = aB.x >= 1.0 ? 1.0 : 0.0, major = aB.y;
      float feather = smoothstep(0.0, REACH, aB.x - border);
      float c = smoothstep(0.30, 0.88, aA.x);
      float face = 0.5 + 0.5 * smoothstep(-0.25, 0.55, facing);
      float alpha = mix(0.015, 0.72, c * c) * (0.30 + 0.70 * light) * face;
      alpha *= 1.0 + 0.25 * major;
      if (border > 0.5) { alpha = max(alpha, 0.8 * light); }
      float size = (1.15 + 1.15 * c) * (1.0 + 0.35 * border);
      vec4 rc = roomColor(room);
      vec3 col = mix(uInk, rc.rgb, rc.a);
      float sel = (uSel > 0.0 && abs(room - uSel) < 0.5) ? 1.0 : 0.0;
      float lit = 0.0, flash = 0.0;
      if (sel > 0.5) {
        float f = uT * SPEED - distance(aPos, uNucleus);
        lit = clamp(f / RAMP, 0.0, 1.0);
        flash = uReduce > 0.5 ? 0.0 : exp(-(f / FLASHW) * (f / FLASHW));
      }
      col = mix(col, rc.rgb, 0.55 * lit * mix(0.45, 1.0, feather));
      alpha *= 1.0 + 0.45 * lit;
      float ghost = uGhost * (1.0 - sel);
      alpha *= mix(1.0, GHOST, ghost);
      col = mix(col, uInk, 0.8 * ghost);
      col = mix(col, uFlare, 0.65 * flash);
      alpha = max(alpha, 0.65 * flash * face);
      size *= 1.0 + 0.9 * flash;
      gl_PointSize = size * uDpr * clamp(8.4 / max(-vp.z, 0.1), 0.6, 1.8);
      vColor = vec4(col, clamp(alpha, 0.0, 1.0));
    }`;
  const BEAD_F = `precision highp float; varying vec4 vColor;
    void main() {
      float r = length(gl_PointCoord - 0.5) * 2.0;
      float a = vColor.a * (1.0 - smoothstep(0.45, 1.0, r));
      if (a < 0.004) discard;
      gl_FragColor = vec4(vColor.rgb * a, a);
    }`;

  const BODY_V = HEAD + `
    attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aA;
    varying vec3 vN; varying vec3 vM; varying float vRoom; varying float vFeather;
    void main() {
      gl_Position = uProj * uView * vec4(aPos, 1.0);
      vN = rot(uView) * aNrm; vM = aPos; vRoom = aA.x; vFeather = aA.y;
    }`;
  const BODY_F = HEAD + `
    varying vec3 vN; varying vec3 vM; varying float vRoom; varying float vFeather;
    void main() {
      vec3 N = normalize(vN);
      float light = clamp(dot(N, uKey) * 0.5 + 0.5, 0.0, 1.0);
      float k = 0.02 + 0.08 * light * light;
      vec3 c = mix(uBg, uInk, k);
      float sel = (uSel > 0.0 && abs(vRoom - uSel) < 0.5) ? 1.0 : 0.0;
      float lit = sel > 0.5 ? clamp((uT * SPEED - distance(vM, uNucleus)) / RAMP, 0.0, 1.0) : 0.0;
      c = mix(c, roomColor(vRoom).rgb, 0.10 * lit * (0.35 + 0.65 * light) * smoothstep(0.0, REACH, vFeather));
      gl_FragColor = vec4(c, 1.0);
    }`;

  function program(vs, fs) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name.replace('[0]', ''); u[name] = gl.getUniformLocation(p, name.endsWith('Color') ? name + '[0]' : name); }
    return { p, u, a: (name) => gl.getAttribLocation(p, name) };
  }
  function buffer(data, target = gl.ARRAY_BUFFER) { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }

  let beadProg, bodyProg;
  try { beadProg = program(BEAD_V, BEAD_F); bodyProg = program(BODY_V, BODY_F); }
  catch (e) { plate.classList.add('no-gl'); console.warn('brain: shader error', e); return; }

  let geo = null, slots = [], nuclei = null;
  const roomColors = new Float32Array(64);

  // ---------- Camera: pivot (pan) → yaw → tilt → dolly, as in NightBrainView ----------
  // The app's home pose, dollied in from 8.4 so the brain fills a wide page plate.
  const HOME = { yaw: -14, tilt: 9, dist: 6.0, pan: [0.05, -0.18, 0] };
  let yaw = HOME.yaw, yawTarget = null, glideFrom = 0, glideStart = 0;
  const TURN = 360 / 90;   // one revolution every 90 seconds

  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function viewMatrix(yawDeg, tiltDeg) {
    // view = T(0,0,-dist) · Rx(tilt) · Ry(-yaw) · T(-pan)
    const y = -yawDeg * Math.PI / 180, t = tiltDeg * Math.PI / 180;
    const cy = Math.cos(y), sy = Math.sin(y), ct = Math.cos(t), st = Math.sin(t);
    const r = [cy, st * sy, -ct * sy, 0, ct, st, sy, -st * cy, ct * cy]; // columns of Rx·Ry
    const m = new Float32Array([r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, 0, 0, 0, 1]);
    const [px, py, pz] = HOME.pan;
    m[12] = -(m[0] * px + m[4] * py + m[8] * pz);
    m[13] = -(m[1] * px + m[5] * py + m[9] * pz);
    m[14] = -(m[2] * px + m[6] * py + m[10] * pz) - HOME.dist;
    return m;
  }

  // ---------- Light: the app's key, leaning toward the cursor ----------
  const KEY0 = [-0.55, 0.72, 0.42];
  let lean = [0, 0], leanTarget = [0, 0];
  window.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = ((e.clientY - r.top) / r.height) * 2 - 1;
    leanTarget = [Math.max(-1.5, Math.min(1.5, nx)), Math.max(-1.5, Math.min(1.5, ny))];
  }, { passive: true });

  // ---------- Selection: fire a room ----------
  let sel = -1, firedAt = 0, ghost = 0, ghostTarget = 0;
  const slotOf = (id) => slots.indexOf(id);
  function fire(id) {
    const s = slotOf(id);
    if (s <= 0 || !nuclei) return;
    if (s !== sel) { sel = s; firedAt = performance.now(); }
    ghostTarget = 1;
    // Glide to face the room: its direction from the centre, 30% toward that side's profile.
    const x = nuclei[s * 6], y = nuclei[s * 6 + 1], z = nuclei[s * 6 + 2];
    const side = z >= 0 ? 1 : -1;
    const dx = 0.7 * x, dz = 0.7 * z + 0.3 * side * Math.hypot(x, z);
    let target = Math.atan2(dx, dz) * 180 / Math.PI;
    while (target - yaw > 180) target -= 360;
    while (target - yaw < -180) target += 360;
    yawTarget = target; glideFrom = yaw; glideStart = performance.now();
    wake();
  }
  function release() { ghostTarget = 0; yawTarget = null; wake(); }
  if (list) {
    const pick = (e) => { const li = e.target.closest('li[data-room]'); if (li) fire(li.dataset.room); };
    list.addEventListener('mouseover', pick);
    list.addEventListener('focusin', pick);
    list.addEventListener('mouseleave', release);
    list.addEventListener('focusout', (e) => { if (!list.contains(e.relatedTarget)) release(); });
  }

  // ---------- Size ----------
  let dpr = 1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    wake();
  }
  new ResizeObserver(resize).observe(canvas);

  // ---------- Loop: runs only while the plate is on screen ----------
  let visible = true, raf = 0, last = performance.now();
  new IntersectionObserver((es) => { visible = es[0].isIntersecting; wake(); }).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  function wake() { if (!raf && geo && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(frame); } }

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const still = reduce.matches;
    if (yawTarget !== null) {
      const t = still ? 1 : Math.min(1, (now - glideStart) / 800);
      yaw = glideFrom + (yawTarget - glideFrom) * ease(t);
    } else if (!still) {
      yaw += TURN * dt;
    }
    const k = 1 - Math.exp(-dt * 6);
    lean[0] += (leanTarget[0] - lean[0]) * k; lean[1] += (leanTarget[1] - lean[1]) * k;
    ghost += (ghostTarget - ghost) * (still ? 1 : 1 - Math.exp(-dt / 0.07));
    if (ghostTarget === 0 && ghost < 0.01) { ghost = 0; sel = -1; }
    draw(now);
    const settling = Math.abs(lean[0] - leanTarget[0]) > 0.002 || Math.abs(lean[1] - leanTarget[1]) > 0.002 || Math.abs(ghost - ghostTarget) > 0.01;
    if (visible && !document.hidden && (!still || settling || sel > 0 || yawTarget !== null)) raf = requestAnimationFrame(frame);
  }
  window.addEventListener('pointermove', wake, { passive: true });

  function uniforms(P0, view, now) {
    const P = { u: new Proxy(P0.u, { get: (o, k) => (k in o ? o[k] : null) }) };
    const kx = KEY0[0] + 0.55 * lean[0], ky = KEY0[1] - 0.45 * lean[1], kz = KEY0[2] + 0.15;
    const kl = Math.hypot(kx, ky, kz);
    gl.uniformMatrix4fv(P.u.uProj, false, perspective(32 * Math.PI / 180, canvas.width / canvas.height, 1, 40));
    gl.uniformMatrix4fv(P.u.uView, false, view);
    gl.uniform3f(P.u.uKey, kx / kl, ky / kl, kz / kl);
    gl.uniform3fv(P.u.uInk, INK); gl.uniform3fv(P.u.uBg, BG); gl.uniform3fv(P.u.uFlare, FLARE);
    gl.uniform3f(P.u.uNucleus, sel > 0 ? nuclei[sel * 6] : 0, sel > 0 ? nuclei[sel * 6 + 1] : 0, sel > 0 ? nuclei[sel * 6 + 2] : 0);
    gl.uniform4fv(P.u.uRoomColor, roomColors);
    gl.uniform1f(P.u.uSel, sel);
    gl.uniform1f(P.u.uT, sel > 0 ? (reduce.matches ? 100 : (now - firedAt) / 1000) : 0);
    gl.uniform1f(P.u.uGhost, ghost);
    if (P.u.uDpr) gl.uniform1f(P.u.uDpr, dpr);
    if (P.u.uReduce) gl.uniform1f(P.u.uReduce, reduce.matches ? 1 : 0);
  }
  function attrib(P, name, buf, size) {
    const loc = P.a(name); if (loc < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }
  function draw(now) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(BG[0], BG[1], BG[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const view = viewMatrix(yaw, HOME.tilt);
    // Body: opaque, writes depth, back faces culled.
    gl.useProgram(bodyProg.p);
    uniforms(bodyProg, view, now);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    attrib(bodyProg, 'aPos', geo.body.pos, 3); attrib(bodyProg, 'aNrm', geo.body.nrm, 3); attrib(bodyProg, 'aA', geo.body.a, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.body.idx);
    gl.drawElements(gl.TRIANGLES, geo.body.count, gl.UNSIGNED_INT, 0);
    for (const n of ['aPos', 'aNrm', 'aA']) { const l = bodyProg.a(n); if (l >= 0) gl.disableVertexAttribArray(l); }
    // Beads: premultiplied alpha, read depth, don't write it.
    gl.useProgram(beadProg.p);
    uniforms(beadProg, view, now);
    gl.disable(gl.CULL_FACE); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    attrib(beadProg, 'aPos', geo.beads.pos, 3); attrib(beadProg, 'aNrm', geo.beads.nrm, 3);
    attrib(beadProg, 'aA', geo.beads.a, 2); attrib(beadProg, 'aB', geo.beads.b, 2);
    gl.drawArrays(gl.POINTS, 0, geo.beads.count);
    for (const n of ['aPos', 'aNrm', 'aA', 'aB']) { const l = beadProg.a(n); if (l >= 0) gl.disableVertexAttribArray(l); }
    gl.depthMask(true);
  }

  // ---------- Bake in a worker, then upload ----------
  const src = document.currentScript && document.currentScript.src;
  const workerURL = src ? src.replace(/brain\.js(\?.*)?$/, 'brain-bake.js') : 'assets/js/brain-bake.js';
  const worker = new Worker(workerURL);
  worker.onmessage = ({ data }) => {
    worker.terminate();
    slots = data.slots; nuclei = data.nuclei;
    slots.forEach((id, s) => {
      const lobe = LOBE[ROOM_LOBE[id]];
      if (lobe) roomColors.set([lobe[0], lobe[1], lobe[2], 0.2], s * 4);
    });
    geo = {
      beads: { pos: buffer(data.beads.pos), nrm: buffer(data.beads.nrm), a: buffer(data.beads.a), b: buffer(data.beads.b), count: data.beads.count },
      body: { pos: buffer(data.body.pos), nrm: buffer(data.body.nrm), a: buffer(data.body.a),
              idx: buffer(data.body.idx, gl.ELEMENT_ARRAY_BUFFER), count: data.body.idx.length },
    };
    plate.classList.add('ready');
    resize(); wake();
  };
  worker.onerror = () => plate.classList.add('no-gl');
  worker.postMessage(0);
})();
