// 3 Spatial Carousel Modes:
// 1. WebGL 3D Curved Lens Carousel (@kedhareswer/3d-curved-carousel)
// 2. Ferris Wheel Gallery (@dhxwhy/ferris-wheel-gallery)
// 3. Full-Bleed 3D Globe (Vinyl_Player style)
import { buildPlainSleeveSVG } from './data.js';

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function imgOf(item) {
  return item?.img || buildPlainSleeveSVG(item?.title || 'Music', item?.artist || 'Local');
}

function wrap(i, n) {
  return n > 0 ? ((i % n) + n) % n : 0;
}

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

/* ============================================================================
   1. WEBGL 3D CURVED LENS CAROUSEL (@kedhareswer/3d-curved-carousel)
============================================================================ */
const CLC_VERT =
  'attribute vec2 aPos;' +
  'uniform vec2 uRes;uniform vec2 uSize;uniform float uX;uniform float uBend;uniform float uVel;uniform float uIntro;uniform float uLift;' +
  'varying vec2 vUv;varying float vX;' +
  'void main(){' +
  'vec2 p=vec2(uX+(aPos.x-.5)*uSize.x,(aPos.y-.5)*uSize.y);' +
  'p.y-=(1.-uIntro)*uSize.y*.9;' +
  'vec2 n=p/(uRes*.5);' +
  'float x=clamp(n.x,-1.4,1.4);' +
  'n.y*=1.+uBend*x*x;' +
  'n.y+=uVel*.05*sin(aPos.x*3.14159)*(aPos.y-.5);' +
  'n.x*=1.-.06*uBend*x*x;n.y+=uLift;' +
  'vUv=aPos;vX=x;' +
  'gl_Position=vec4(n,0.,1.);}';

const CLC_FRAG =
  'precision highp float;' +
  'uniform sampler2D uTex;uniform vec2 uSize;uniform float uAspect;uniform float uVel;uniform float uIntro;uniform float uShift;uniform float uReady;' +
  'varying vec2 vUv;varying float vX;' +
  'float box(vec2 q,vec2 b,float r){vec2 d=abs(q)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}' +
  'void main(){' +
  'float a=uSize.x/uSize.y;vec2 uv=vUv-.5;' +
  'if(uAspect>a)uv.x*=a/uAspect;else uv.y*=uAspect/a;' +
  'uv=uv/1.12+.5;uv.x+=uShift;' +
  'float ca=(.0012+.0045*vX*vX)*(1.+abs(uVel)*1.2);' +
  'vec3 c=vec3(texture2D(uTex,uv+vec2(ca,0.)).r,texture2D(uTex,uv).g,texture2D(uTex,uv-vec2(ca,0.)).b);' +
  'c=mix(vec3(.11,.11,.12),c,uReady);' +
  'c*=1.-.42*min(1.,vX*vX);' +
  'float d=box((vUv-.5)*uSize,uSize*.5,14.);' +
  'float rim=smoothstep(-5.,0.,d);' +
  'c+=rim*.10;' +
  'c+=.07*smoothstep(.55,1.,vUv.y)*(1.-abs(vX));' +
  'float al=smoothstep(.75,-.75,d)*uIntro;' +
  'gl_FragColor=vec4(c*al,al);}';

function clcOffsetOf(i, pos, n) {
  if (n <= 0) return 0;
  return wrap(i - pos + n / 2, n) - n / 2;
}

function clcRestFor(pos, velocity, max = 3) {
  const throwTo = pos + Math.max(-max, Math.min(max, velocity * 0.18));
  return Math.round(throwTo);
}

function clcSpringStep(pos, vel, target, dt, omega = 11) {
  const a = (target - pos) * omega * omega - vel * 2 * omega;
  const v = vel + a * dt;
  return [pos + v * dt, v];
}

function clcCardSize(w, h) {
  const cw = Math.min(w < 640 ? w * 0.56 : w * 0.22, h * 0.34);
  return [Math.round(cw), Math.round(cw * 1.25)];
}

function clcGrid(segX, segY) {
  const out = [];
  for (let y = 0; y < segY; y++) {
    for (let x = 0; x < segX; x++) {
      const x0 = x / segX, x1 = (x + 1) / segX, y0 = y / segY, y1 = (y + 1) / segY;
      out.push(x0, y0, x1, y0, x0, y1, x0, y1, x1, y0, x1, y1);
    }
  }
  return new Float32Array(out);
}

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  return s;
}

function renderTitleChars(title) {
  const words = String(title || 'Untitled').split(' ');
  let offset = 0;
  return words.map((word) => {
    const chars = word.split('').map((ch, i) => {
      const delay = 60 + (offset + i) * 24;
      return `<span class="clc-ch" aria-hidden="true" style="transition-delay:${delay}ms">${esc(ch)}</span>`;
    }).join('');
    offset += word.length + 1;
    return `<span aria-hidden="true" style="display:inline-block;white-space:nowrap">${chars}</span>`;
  }).join(' ');
}

export function createCurvedCarousel(container, { items = [], onSelectTrack, onFocusChange } = {}) {
  if (!container) return { destroy() {} };
  const n = items.length;
  if (!n) {
    container.innerHTML = '';
    return { destroy() {} };
  }

  const bend = 0.55;
  container.innerHTML = `
    <div class="clc-root" tabindex="0" role="region" aria-roledescription="carousel" aria-label="3D Curved Carousel">
      <div class="clc-glow" aria-hidden="true"></div>
      <canvas class="clc-canvas" aria-hidden="true"></canvas>
      <img class="clc-fallback" hidden alt="" />
      <div class="clc-grain" aria-hidden="true"></div>
      <div class="clc-top"><b>Curved Lens</b><span>Drag or scroll · Click center to play</span></div>
      <div class="clc-copy clc-in" aria-live="polite">
        <span class="clc-kicker"></span>
        <h2 class="clc-title"><span class="clc-line"></span></h2>
        <span class="clc-cap"></span>
      </div>
      <div class="clc-ctl">
        <span class="clc-count">01 <i>/ ${pad2(n)}</i></span>
        <span class="clc-bar" aria-hidden="true"><span></span></span>
        <div class="clc-btns">
          <button type="button" class="clc-btn clc-prev" aria-label="Previous slide">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>
          </button>
          <button type="button" class="clc-btn clc-next" aria-label="Next slide">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>
          </button>
        </div>
      </div>
    </div>
  `;

  const root = container.querySelector('.clc-root');
  const canvas = container.querySelector('.clc-canvas');
  const fallbackImg = container.querySelector('.clc-fallback');
  const copyEl = container.querySelector('.clc-copy');
  const kickerEl = container.querySelector('.clc-kicker');
  const lineEl = container.querySelector('.clc-line');
  const capEl = container.querySelector('.clc-cap');
  const countEl = container.querySelector('.clc-count');
  const barFill = container.querySelector('.clc-bar > span');

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let current = 0;

  function updateCopy(idx) {
    const item = items[idx] || items[0];
    if (!item) return;
    kickerEl.textContent = item.album || item.year || 'Collection';
    const fullTitle = item.track || item.title || 'Untitled';
    lineEl.setAttribute('aria-label', fullTitle);
    lineEl.innerHTML = renderTitleChars(fullTitle);
    capEl.textContent = item.artist || '';
    countEl.innerHTML = `${pad2(idx + 1)} <i>/ ${pad2(n)}</i>`;
    barFill.style.transform = `scaleX(${(idx + 1) / n})`;
    copyEl.classList.remove('clc-in');
    requestAnimationFrame(() => requestAnimationFrame(() => copyEl.classList.add('clc-in')));
    if (typeof onFocusChange === 'function') onFocusChange(item, idx);
  }

  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: true, alpha: true });
  if (!gl) {
    fallbackImg.hidden = false;
    fallbackImg.src = imgOf(items[0]);
    updateCopy(0);
    return { destroy() { container.innerHTML = ''; } };
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, CLC_VERT));
  gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, CLC_FRAG));
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const mesh = clcGrid(36, 12);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const u = {};
  for (const k of ['uRes', 'uSize', 'uX', 'uBend', 'uVel', 'uIntro', 'uTex', 'uAspect', 'uShift', 'uReady', 'uLift']) {
    u[k] = gl.getUniformLocation(prog, k);
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);

  let disposed = false;
  let W = 1, H = 1, dpr = 1, cw = 1, ch = 1, gap = 1;
  let pos = 0, vel = 0, target = 0;
  let intro = reduced ? 1 : 0;
  let introStart = -1;
  let dragging = false, moved = false, dragX = 0, dragPos = 0, lastX = 0, lastT = 0, flick = 0;
  let raf = 0, last = 0;

  const tex = items.map((s) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([28, 28, 30, 255]));
    for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, p, v);
    }
    const entry = { t, aspect: 1.0, ready: false };
    const img = new Image();
    const src = imgOf(s);
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      entry.aspect = (img.naturalWidth || 1) / (img.naturalHeight || 1);
      entry.ready = true;
      kick();
    };
    img.src = src;
    return entry;
  });

  function resize(w, h) {
    W = Math.max(1, w);
    H = Math.max(1, h);
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    [cw, ch] = clcCardSize(W, H);
    gap = cw * 0.14;
    gl.viewport(0, 0, canvas.width, canvas.height);
    kick();
  }

  function draw() {
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform2f(u.uSize, cw, ch);
    gl.uniform1f(u.uBend, bend);
    gl.uniform1f(u.uVel, reduced ? 0 : Math.max(-1, Math.min(1, vel * 0.12)));
    gl.uniform1f(u.uLift, W < 640 ? 0.3 : 0.15);
    const step = cw + gap;
    for (let i = 0; i < n; i++) {
      const d = clcOffsetOf(i, pos, n);
      const x = d * step;
      if (Math.abs(x) > W * 0.5 + step * 1.5) continue;
      const order = Math.abs(d);
      const t = Math.max(0, Math.min(1, (intro - order * 0.12) / 0.6));
      const e = 1 - Math.pow(1 - t, 3);
      gl.bindTexture(gl.TEXTURE_2D, tex[i].t);
      gl.uniform1f(u.uX, x);
      gl.uniform1f(u.uIntro, e);
      gl.uniform1f(u.uAspect, tex[i].aspect);
      gl.uniform1f(u.uReady, tex[i].ready ? 1 : 0);
      gl.uniform1f(u.uShift, Math.max(-0.05, Math.min(0.05, -d * 0.035)));
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 2);
    }
  }

  function frame(now) {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    if (intro < 1) {
      if (introStart < 0) introStart = now;
      intro = Math.min(1.5, (now - introStart) / 1100);
      if (intro >= 1.5) intro = 1;
    }
    if (!dragging) {
      if (reduced) { pos = target; vel = 0; }
      else [pos, vel] = clcSpringStep(pos, vel, target, dt);
    }
    const idx = wrap(Math.round(pos), n);
    if (idx !== current) {
      current = idx;
      updateCopy(idx);
    }
    draw();
    const settled = !dragging && Math.abs(target - pos) < 0.0005 && Math.abs(vel) < 0.001 && (intro >= 1 || reduced);
    if (settled) {
      pos = target;
      draw();
      last = 0;
    } else {
      raf = requestAnimationFrame(frame);
    }
  }

  function kick() {
    if (!raf && !disposed) raf = requestAnimationFrame(frame);
  }

  const go = (dir) => { target = Math.round(target) + dir; kick(); };
  container.querySelector('.clc-prev')?.addEventListener('click', () => go(-1));
  container.querySelector('.clc-next')?.addEventListener('click', () => go(1));

  const onDown = (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    dragX = lastX = e.clientX;
    lastT = e.timeStamp;
    dragPos = pos;
    flick = 0;
    canvas.setPointerCapture(e.pointerId);
    kick();
  };
  const onMove = (e) => {
    if (!dragging) return;
    const step = cw + gap;
    const dx = e.clientX - dragX;
    if (Math.abs(dx) > 5) moved = true;
    const p = dragPos - dx / step;
    const dts = Math.max(1, e.timeStamp - lastT) / 1000;
    flick = flick * 0.6 + (-(e.clientX - lastX) / step / dts) * 0.4;
    vel = flick;
    lastX = e.clientX;
    lastT = e.timeStamp;
    pos = p;
    kick();
  };
  const onUp = (e) => {
    if (!dragging) return;
    dragging = false;
    if (!moved && typeof onSelectTrack === 'function') {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      if (Math.abs(e.clientX - cx) < cw * 0.6) {
        onSelectTrack(items[current], current, items);
      } else {
        go(e.clientX > cx ? 1 : -1);
      }
    } else {
      target = clcRestFor(pos, flick);
      vel = flick;
    }
    kick();
  };
  const onWheel = (e) => {
    e.preventDefault();
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(raw) > 8) go(raw > 0 ? 1 : -1);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else return;
    e.preventDefault();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  root.addEventListener('keydown', onKey);

  const ro = new ResizeObserver((entries) => {
    const r = entries[0].contentRect;
    resize(r.width, r.height);
  });
  ro.observe(root);
  updateCopy(0);
  resize(container.clientWidth || 1000, container.clientHeight || 560);

  return {
    destroy() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
      root.removeEventListener('keydown', onKey);
      for (const t of tex) gl.deleteTexture(t.t);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      container.innerHTML = '';
    }
  };
}

/* ============================================================================
   2. FERRIS WHEEL GALLERY (@dhxwhy/ferris-wheel-gallery)
============================================================================ */
export function createFerrisWheelGallery(container, { items = [], onSelectTrack, onFocusChange } = {}) {
  if (!container) return { destroy() {} };
  const pool = items.slice(0, 12);
  const total = pool.length;
  if (!total) {
    container.innerHTML = '';
    return { destroy() {} };
  }

  const TURN_MS = 650;
  const SWAY_MS = 340;
  const slot = 360 / total;
  let selected = 0;
  let shown = 0;
  let target = 0;
  let currentAngle = 0;
  let frame = 0;
  let sways = [];
  let disposed = false;

  const rimLightsHtml = Array.from({ length: 24 }, (_, light) =>
    `<span class="fw-rim-light" style="left:${(50 + Math.sin((light * Math.PI) / 12) * 50).toFixed(2)}%;top:${(50 - Math.cos((light * Math.PI) / 12) * 50).toFixed(2)}%"></span>`
  ).join('');

  const gondolasHtml = pool.map((item, idx) => {
    const rad = (-idx * slot * Math.PI) / 180;
    const left = (50 + Math.sin(rad) * 50).toFixed(2);
    const top = (50 - Math.cos(rad) * 50).toFixed(2);
    const fb = esc(buildPlainSleeveSVG(item.track || item.title || 'Track', item.artist || 'Local'));
    return `
      <span class="fw-spoke" style="transform:rotate(${(-90 - idx * slot).toFixed(2)}deg)"></span>
      <div class="fw-gondola-anchor" data-fw-anchor="${idx}" style="left:${left}%;top:${top}%;z-index:${idx === 0 ? 20 : 10}">
        <div class="fw-counter" data-fw-counter="${idx}">
          <div class="fw-gondola-wrap">
            <div class="fw-pendulum" data-fw-pendulum="${idx}">
              <span class="fw-hanger"></span>
              <button type="button" class="fw-gondola${idx === 0 ? ' is-active' : ''}" data-fw-gondola="${idx}" aria-label="View ${esc(item.track || item.title)}">
                <span class="fw-gondola-thumb"><img src="${esc(imgOf(item))}" alt="" draggable="false" onerror="this.onerror=null;this.src='${fb}'" /></span>
                <span class="fw-gondola-num">${pad2(idx + 1)}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = `
    <div class="ferris-stage fw-root">
      <div class="fw-grid">
        <div class="fw-wheel-col">
          <div class="fw-stage" tabindex="0" aria-label="Browse the collection">
            <div class="fw-onview"><span>ON VIEW</span><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 6l4 4 4-4"/></svg></div>
            <svg class="fw-stand" viewBox="0 0 400 400" fill="none" aria-hidden="true">
              <path d="M200 184 146 362M200 184 254 362M124 362H276" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
            </svg>
            <div class="fw-wheel">
              <div class="fw-wheel-inner"></div>
              ${rimLightsHtml}
              ${gondolasHtml}
            </div>
            <div class="fw-hub" aria-hidden="true">
              <span class="fw-hub-num">${pad2(total)}</span>
              <span class="fw-hub-lbl">TRACKS</span>
            </div>
          </div>
          <p class="fw-help"></p>
        </div>

        <div class="fw-detail">
          <button type="button" class="fw-preview-btn" title="Click to play">
            <img class="fw-preview-img" src="${esc(imgOf(pool[0]))}" alt="" />
          </button>
          <div class="fw-caption">
            <p class="fw-eyebrow">TRACK 01</p>
            <h3 class="fw-title">${esc(pool[0].track || pool[0].title || 'Untitled')}</h3>
            <p class="fw-sub">${esc(pool[0].artist || '')}${pool[0].year ? ` · ${esc(pool[0].year)}` : ''}</p>
          </div>
          <div class="fw-controls">
            <button type="button" class="fw-nav-btn fw-prev" aria-label="Previous">←</button>
            <button type="button" class="fw-nav-btn fw-next" aria-label="Next">→</button>
            <span class="fw-counter-lbl">01 / ${pad2(total)}</span>
          </div>
        </div>
      </div>
    </div>
  `;

  const wheelEl = container.querySelector('.fw-wheel');
  const stageEl = container.querySelector('.fw-stage');
  const counterEls = [...container.querySelectorAll('[data-fw-counter]')];
  const pendulumEls = [...container.querySelectorAll('[data-fw-pendulum]')];
  const gondolaBtns = [...container.querySelectorAll('[data-fw-gondola]')];
  const anchorEls = [...container.querySelectorAll('[data-fw-anchor]')];
  const previewBtn = container.querySelector('.fw-preview-btn');
  const previewImg = container.querySelector('.fw-preview-img');
  const eyebrowEl = container.querySelector('.fw-eyebrow');
  const titleEl = container.querySelector('.fw-title');
  const subEl = container.querySelector('.fw-sub');
  const counterLbl = container.querySelector('.fw-counter-lbl');

  function paint(val) {
    currentAngle = val;
    wheelEl.style.transform = `rotate(${val}deg)`;
    counterEls.forEach((n) => { n.style.transform = `rotate(${-val}deg)`; });
  }

  function updateDetail(idx) {
    const item = pool[idx];
    if (!item) return;
    previewImg.src = imgOf(item);
    eyebrowEl.textContent = `TRACK ${pad2(idx + 1)}`;
    titleEl.textContent = item.track || item.title || 'Untitled';
    subEl.textContent = `${item.artist || ''}${item.year ? ` · ${item.year}` : ''}`;
    counterLbl.textContent = `${pad2(idx + 1)} / ${pad2(total)}`;
    gondolaBtns.forEach((b, i) => b.classList.toggle('is-active', i === idx));
    anchorEls.forEach((a, i) => { a.style.zIndex = i === idx ? '20' : '10'; });
    if (typeof onFocusChange === 'function') onFocusChange(item, idx);
  }

  function stopSway() {
    sways.forEach((a) => a.cancel());
    sways = [];
  }

  function sway(turn) {
    const swing = [0, -2.6, 0, 1.7, 0, -0.9, 0, 0.35, 0];
    sways = pendulumEls.map((node) => node.animate(
      swing.map((v) => ({ transform: `rotate(${v * turn}deg)` })),
      { duration: SWAY_MS, easing: 'ease-in-out' }
    ));
  }

  function begin() {
    if (shown === target || total < 2) return;
    stopSway();
    let dist = wrap(target - shown, total);
    if (dist > total / 2) dist -= total;
    const step = Math.sign(dist);
    const next = wrap(shown + step, total);
    const from = currentAngle;
    const to = from + step * slot;
    const started = performance.now();
    updateDetail(next);

    const tick = (now) => {
      if (disposed) return;
      const p = Math.min(1, (now - started) / TURN_MS);
      const tail = p - 1;
      const spring = 1 + 2.2 * tail ** 3 + 1.2 * tail ** 2;
      paint(from + (to - from) * spring);
      if (p < 1) {
        frame = requestAnimationFrame(tick);
        return;
      }
      frame = 0;
      paint(to);
      shown = next;
      if (shown !== target) begin();
      else sway(step);
    };
    frame = requestAnimationFrame(tick);
  }

  function request(idx) {
    const next = wrap(idx, total);
    if (next === selected || total < 2) return;
    selected = next;
    target = next;
    if (!frame) begin();
  }

  gondolaBtns.forEach((btn, i) => btn.addEventListener('click', () => {
    if (i === selected && typeof onSelectTrack === 'function') onSelectTrack(pool[i], i, pool);
    else request(i);
  }));
  previewBtn?.addEventListener('click', () => {
    if (typeof onSelectTrack === 'function') onSelectTrack(pool[selected], selected, pool);
  });
  container.querySelector('.fw-prev')?.addEventListener('click', () => request(selected - 1));
  container.querySelector('.fw-next')?.addEventListener('click', () => request(selected + 1));

  let dragStart = null;
  stageEl.addEventListener('pointerdown', (e) => { dragStart = { x: e.clientX, y: e.clientY }; });
  stageEl.addEventListener('pointerup', (e) => {
    if (!dragStart) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    dragStart = null;
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    if (Math.abs(delta) >= 28) request(selected - Math.sign(delta));
  });

  let lastWheel = 0;
  stageEl.addEventListener('wheel', (e) => {
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheel < TURN_MS + 60) return;
    const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(raw) > 8) {
      request(selected + Math.sign(raw));
      lastWheel = now;
    }
  }, { passive: false });

  stageEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); request(selected + 1); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); request(selected - 1); }
  });

  paint(0);
  updateDetail(0);

  return {
    destroy() {
      disposed = true;
      cancelAnimationFrame(frame);
      stopSway();
      container.innerHTML = '';
    }
  };
}

/* ============================================================================
   3. FULL-BLEED 3D GLOBE (Covers All Edges Like Hovering Over a Real Globe)
============================================================================ */
export function createGlobeGallery(container, { items = [], onSelectTrack, onFocusChange } = {}) {
  if (!container) return { destroy() {} };
  let rotY = 0;
  let rotX = 0.08;
  let velY = 0.0024;
  let velX = 0;
  let rafId = 0;
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;
  let hovered = false;
  let focusedIdx = -1;

  // Tile up to 48 nodes across the Fibonacci sphere so front-hemisphere fills center cleanly
  const count = Math.min(56, Math.max(items.length, 48));
  const pool = items.length ? Array.from({ length: count }, (_, i) => items[i % items.length]) : [];
  const n = pool.length;

  container.innerHTML = `
    <div class="globe-stage">
      <div class="globe-hud">
        <div class="globe-title">3D Globe</div>
        <div class="globe-sub"></div>
      </div>
    </div>
  `;
  const stage = container.querySelector('.globe-stage');
  const titleEl = container.querySelector('.globe-title');
  const subEl = container.querySelector('.globe-sub');

  const golden = Math.PI * (3 - Math.sqrt(5));
  const nodes = pool.map((item, i) => {
    const y = n > 1 ? 1 - (i / (n - 1)) * 2 : 0;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'globe-card';
    btn.setAttribute('aria-label', `${item.track || item.title || 'Album'} by ${item.artist || ''}`);
    const fb = esc(buildPlainSleeveSVG(item.track || item.title || 'Music', item.artist || 'Local'));
    btn.innerHTML = `<img src="${esc(imgOf(item))}" alt="" draggable="false" onerror="this.onerror=null;this.src='${fb}'" />`;
    btn.addEventListener('pointerenter', () => {
      hovered = true;
      titleEl.textContent = item.track || item.title || 'Untitled';
      subEl.textContent = item.artist || '';
    });
    btn.addEventListener('pointerleave', () => { hovered = false; });
    btn.addEventListener('click', () => {
      if (moved) return;
      focusedIdx = i;
      if (typeof onFocusChange === 'function') onFocusChange(item, i);
      if (typeof onSelectTrack === 'function') onSelectTrack(item, i, pool);
    });
    stage.appendChild(btn);
    return { el: btn, x: Math.cos(theta) * r, y, z: Math.sin(theta) * r, item };
  });

  function layout() {
    const w = stage.clientWidth || 1000;
    const h = stage.clientHeight || 560;
    const R = Math.min(w, h) * 0.72;
    const camDist = R * 2.5;
    const fov = Math.min(w, h) * 1.65;
    const cy = Math.cos(rotY), sy = Math.sin(rotY);
    const cx = Math.cos(rotX), sx = Math.sin(rotX);

    nodes.forEach((nd, i) => {
      const x1 = nd.x * cy - nd.z * sy;
      const z1 = nd.x * sy + nd.z * cy;
      const y2 = nd.y * cx - z1 * sx;
      const z2 = nd.y * sx + z1 * cx;

      // Only show front hemisphere hovering toward the viewer
      if (z2 < -0.1) {
        nd.el.style.opacity = '0';
        nd.el.style.pointerEvents = 'none';
        return;
      }

      const dz = Math.max(120, camDist - z2 * R);
      const scale = fov / dz;
      const px = x1 * R * scale;
      const py = y2 * R * scale * 0.88;
      const size = Math.round(Math.max(72, Math.min(260, 124 * scale)) * (focusedIdx === i ? 1.16 : 1));
      const tiltY = Math.max(-36, Math.min(36, x1 * 36));
      const tiltX = Math.max(-36, Math.min(36, -y2 * 36));
      const alpha = Math.max(0.22, Math.min(1, (z2 + 0.1) / 0.5));

      nd.el.style.width = `${size}px`;
      nd.el.style.height = `${size}px`;
      nd.el.style.transform = `translate(-50%, -50%) translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) rotateY(${tiltY.toFixed(1)}deg) rotateX(${tiltX.toFixed(1)}deg)`;
      nd.el.style.opacity = alpha.toFixed(2);
      nd.el.style.zIndex = String(Math.round((z2 + 1) * 500));
      nd.el.style.pointerEvents = alpha > 0.2 ? 'auto' : 'none';
      nd.el.classList.toggle('is-focused', focusedIdx === i);
    });
  }

  function tick() {
    if (!dragging) {
      if (!hovered) rotY += velY;
      rotX = Math.max(-1.1, Math.min(1.1, rotX + velX));
      velY += (0.0024 - velY) * 0.04;
      velX *= 0.92;
    }
    layout();
    rafId = requestAnimationFrame(tick);
  }

  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 3) moved = true;
    rotY += dx * 0.005;
    rotX = Math.max(-1.1, Math.min(1.1, rotX + dy * 0.004));
    velY = dx * 0.0022;
    velX = dy * 0.0018;
    lastX = e.clientX;
    lastY = e.clientY;
    layout();
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    setTimeout(() => { moved = false; }, 40);
  };
  stage.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = false;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    velY += (e.deltaY > 0 ? 1 : -1) * 0.012;
  }, { passive: false });
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  rafId = requestAnimationFrame(tick);
  return {
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      container.innerHTML = '';
    }
  };
}
