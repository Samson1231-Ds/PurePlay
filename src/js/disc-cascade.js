// Vanilla ES Module port of @kedhareswer/disc-cascade-carousel
// Two-spring Tilt Cascade engine: stiff slide spring + trailing depth/yaw/roll spring,
// spinning active disc with metallic hub & holographic conic sheen, editorial credits,
// drag/flick, horizontal wheel, keyboard arrows, and click-to-play / hold-to-preview.

import { buildPlainSleeveSVG } from './data.js';

function wrapIndex(i, n) {
  if (n <= 0) return 0;
  return ((i % n) + n) % n;
}

function indexAt(pos, n, loop) {
  if (n <= 0) return 0;
  const i = Math.round(pos);
  return loop ? wrapIndex(i, n) : Math.min(Math.max(i, 0), n - 1);
}

function offsetOf(i, pos, n, loop) {
  const d = i - pos;
  return loop && n > 0 ? d - n * Math.round(d / n) : d;
}

function rubber(pos, n) {
  if (pos < 0) return pos / 3;
  if (pos > n - 1) return n - 1 + (pos - (n - 1)) / 3;
  return pos;
}

function springOf(bounce, duration) {
  const b = Math.min(Math.max(bounce, 0), 0.9);
  return { omega: (2 * Math.PI) / Math.max(duration, 0.1), slide: 1 - b / 2, tilt: 1 - b };
}

function springStep(x, v, target, omega, zeta, dt) {
  const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / steps;
  for (let k = 0; k < steps; k++) {
    v += (-omega * omega * (x - target) - 2 * zeta * omega * v) * h;
    x += v * h;
  }
  return [x, v];
}

function releaseTarget(pos, velocity, n, loop) {
  const here = Math.round(pos);
  let t = Math.round(pos + velocity * 0.2);
  t = Math.min(Math.max(t, here - 3), here + 3);
  return loop ? t : Math.min(Math.max(t, 0), n - 1);
}

function targetFor(i, target, n, loop) {
  if (!loop) return Math.min(Math.max(i, 0), n - 1);
  const here = Math.round(target);
  let d = i - wrapIndex(here, n);
  d -= n * Math.round(d / n);
  return here + d;
}

function poseOf(dx, d, c) {
  const near = Math.min(d, 2.2);
  return {
    x: dx * c.spacing,
    y: -dx * c.rise,
    z: near * c.depth,
    yaw: c.yaw + d * c.fan,
    roll: d * c.roll,
    zIndex: 100 + Math.round(d * 10),
    opacity: d < -2.5 ? Math.max(0, 1 - (-d - 2.5) / 1.2) : 1,
    hidden: dx < -4 || dx > 2.8
  };
}

const pad = (n) => (n < 10 ? `0${n}` : `${n}`);

function discSrc(track, idx) {
  if (track && track.img) return track.img;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildPlainSleeveSVG(track || {}, `dcc-${idx}`))}`;
}

export function createDiscCascadeCarousel(container, options = {}) {
  if (!container) return { setTracks() {}, destroy() {} };

  const cfg = {
    spacing: options.spacing ?? 1.02,
    rise: options.rise ?? 0.24,
    depth: options.depth ?? 0.42,
    yaw: options.yaw ?? 22,
    fan: options.fan ?? -10,
    tilt: options.tilt ?? -6,
    roll: options.roll ?? 110,
    spin: options.spin ?? 24,
    sheen: options.sheen ?? 0.6,
    bounce: options.bounce ?? 0.22,
    duration: options.duration ?? 0.9,
    loop: options.loop ?? false,
    autoplay: options.autoplay ?? 0,
    onSelectTrack: options.onSelectTrack,
    onHoldTrack: options.onHoldTrack
  };

  let items = Array.isArray(options.tracks) ? options.tracks.filter(Boolean) : [];
  let active = Math.min(2, Math.max(0, items.length - 1));
  let slideEls = [];
  let holdTimer = 0;
  let wheelAccum = 0;
  let wheelAt = 0;
  let stepAt = 0;
  let autoTimer = 0;

  const E = {
    a: active,
    va: 0,
    b: active,
    vb: 0,
    target: active,
    raf: 0,
    last: 0,
    size: 300,
    reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    drag: null,
    clickBlock: false
  };

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'dcc-root';
  root.tabIndex = 0;
  root.setAttribute('role', 'region');
  root.setAttribute('aria-roledescription', 'carousel');
  root.setAttribute('aria-label', 'Disc Cascade Catalogue');
  root.style.setProperty('--dcc-sheen', String(cfg.sheen));
  root.style.setProperty('--dcc-spin', `${cfg.spin}s`);
  if (cfg.spin > 0) root.setAttribute('data-spin', '');

  const headEl = document.createElement('div');
  headEl.className = 'dcc-head';

  const stageEl = document.createElement('div');
  stageEl.className = 'dcc-stage';

  const hintEl = document.createElement('div');
  hintEl.className = 'dcc-hint';
  hintEl.hidden = true;

  const ctlEl = document.createElement('div');
  ctlEl.className = 'dcc-ctl';
  ctlEl.setAttribute('data-dcc-ui', '');

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'dcc-btn';
  prevBtn.setAttribute('aria-label', 'Previous record');
  prevBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5m6-6-6 6 6 6"/></svg>';

  const countEl = document.createElement('span');
  countEl.className = 'dcc-count';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'dcc-btn';
  nextBtn.setAttribute('aria-label', 'Next record');
  nextBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>';

  ctlEl.append(prevBtn, countEl, nextBtn);
  root.append(headEl, stageEl, hintEl, ctlEl);
  container.appendChild(root);

  const ro = new ResizeObserver(() => {
    E.size = stageEl.offsetWidth || 300;
  });
  ro.observe(stageEl);

  function renderHeader() {
    const cur = items[active];
    if (!cur) {
      headEl.innerHTML = '';
      countEl.innerHTML = '<b>00</b> / 00';
      return;
    }
    const title = cur.track || cur.title || 'Untitled';
    const artist = cur.artist || 'Artist';
    const album = cur.album || cur.title || 'Single';
    const year = cur.year || 2024;
    headEl.innerHTML = `
      <h2 class="dcc-title dcc-in">${title.replace(/</g, '&lt;')}</h2>
      <dl class="dcc-dl">
        <div class="dcc-row dcc-in" style="--i:1"><dt>Artist</dt><dd><span>${artist.replace(/</g, '&lt;')}</span></dd></div>
        <div class="dcc-row dcc-in" style="--i:2"><dt>Record</dt><dd><span>${album.replace(/</g, '&lt;')}</span></dd></div>
        <div class="dcc-row dcc-in" style="--i:3"><dt>Year</dt><dd><span>${year}</span></dd></div>
      </dl>
    `;
    countEl.innerHTML = `<b>${pad(active + 1)}</b> / ${pad(items.length)}`;
    prevBtn.disabled = !cfg.loop && active <= 0;
    nextBtn.disabled = !cfg.loop && active >= items.length - 1;
  }

  function paint() {
    const n = items.length;
    for (let i = 0; i < slideEls.length; i++) {
      const el = slideEls[i];
      if (!el) continue;
      const p = poseOf(offsetOf(i, E.a, n, cfg.loop), offsetOf(i, E.b, n, cfg.loop), cfg);
      el.style.transform =
        `translate3d(calc(${p.x.toFixed(4)} * var(--dcc-s)), calc(${p.y.toFixed(4)} * var(--dcc-s)), calc(${p.z.toFixed(4)} * var(--dcc-s))) ` +
        `rotateZ(${cfg.tilt}deg) rotateY(${p.yaw.toFixed(3)}deg) rotateX(8deg)`;
      el.style.zIndex = String(p.zIndex);
      el.style.opacity = p.opacity < 1 ? p.opacity.toFixed(3) : '';
      el.style.visibility = p.hidden || p.opacity <= 0 ? 'hidden' : '';
      el.style.setProperty('--dcc-roll', `${p.roll.toFixed(2)}deg`);
      el.style.setProperty('--dcc-glint', `${(p.yaw * 3 + p.x * 40).toFixed(1)}deg`);
      if (i === active) el.setAttribute('data-active', '');
      else el.removeAttribute('data-active');
    }
  }

  function frame(now) {
    const dt = Math.min((now - (E.last || now)) / 1000, 1 / 20);
    E.last = now;
    const s = springOf(cfg.bounce, cfg.duration);
    if (E.reduced && !E.drag) {
      E.a = E.b = E.target;
      E.va = E.vb = 0;
    } else {
      if (!E.drag) [E.a, E.va] = springStep(E.a, E.va, E.target, s.omega, s.slide, dt);
      [E.b, E.vb] = springStep(E.b, E.vb, E.a, s.omega * 1.05, s.tilt, dt);
    }
    paint();
    const settled =
      !E.drag &&
      Math.abs(E.a - E.target) < 1e-3 &&
      Math.abs(E.va) < 1e-2 &&
      Math.abs(E.b - E.a) < 1e-3 &&
      Math.abs(E.vb) < 1e-2;
    if (settled) {
      E.a = E.b = E.target;
      E.va = E.vb = 0;
      paint();
      E.raf = 0;
      E.last = 0;
      return;
    }
    E.raf = requestAnimationFrame(frame);
  }

  function kick() {
    if (!E.raf) E.raf = requestAnimationFrame(frame);
  }

  function setTarget(t) {
    const n = items.length;
    if (!n) return;
    E.target = cfg.loop ? t : Math.min(Math.max(t, 0), n - 1);
    const nextIdx = indexAt(E.target, n, cfg.loop);
    if (nextIdx !== active) {
      active = nextIdx;
      renderHeader();
    }
    kick();
  }

  const goTo = (i) => setTarget(targetFor(i, E.target, items.length, cfg.loop));
  const step = (by) => setTarget(Math.round(E.target) + by);

  function buildSlides() {
    stageEl.innerHTML = '';
    slideEls = [];
    const n = items.length;
    if (!n) {
      renderHeader();
      return;
    }
    active = Math.min(Math.max(active, 0), n - 1);
    E.a = E.b = E.target = active;

    items.forEach((item, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dcc-slide';
      btn.setAttribute('aria-label', `${i + 1} of ${n}: ${item.track || item.title || 'Track'}`);

      const uid = `dcc${i}-${Math.random().toString(36).slice(2, 6)}`;
      btn.innerHTML = `
        <span class="dcc-tilt">
          <span class="dcc-shade"></span>
          <span class="dcc-edge"></span>
          <span class="dcc-disc">
            <span class="dcc-roll">
              <span class="dcc-idle">
                <img src="${discSrc(item, i)}" alt="${(item.title || '').replace(/"/g, '&quot;')}" draggable="false" />
              </span>
            </span>
            <svg class="dcc-hub" viewBox="0 0 200 200" aria-hidden="true">
              <defs>
                <linearGradient id="${uid}m" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stop-color="#fbfbfc"/>
                  <stop offset=".45" stop-color="#a9adb3"/>
                  <stop offset=".55" stop-color="#eef0f2"/>
                  <stop offset="1" stop-color="#8f949a"/>
                </linearGradient>
              </defs>
              <circle cx="100" cy="100" r="35.5" fill="none" stroke="url(#${uid}m)" stroke-width="4"/>
              <circle cx="100" cy="100" r="25.5" fill="rgba(232,235,239,.82)" stroke="rgba(232,235,239,.82)" stroke-width="16"/>
              <circle cx="100" cy="100" r="17.6" fill="none" stroke="rgba(255,255,255,.95)" stroke-width="1.4"/>
              <circle cx="100" cy="100" r="27" fill="none" stroke="rgba(255,255,255,.75)" stroke-width="1.6"/>
              <circle cx="100" cy="100" r="99.3" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="1.2"/>
            </svg>
            <span class="dcc-sheen"></span>
          </span>
        </span>
      `;

      btn.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || typeof cfg.onHoldTrack !== 'function') return;
        clearTimeout(holdTimer);
        holdTimer = window.setTimeout(() => {
          if (!E.drag?.moved) {
            E.clickBlock = true;
            cfg.onHoldTrack(item);
          }
        }, 420);
      });
      btn.addEventListener('pointerup', () => clearTimeout(holdTimer));
      btn.addEventListener('pointercancel', () => clearTimeout(holdTimer));

      btn.addEventListener('click', () => {
        if (E.clickBlock) {
          E.clickBlock = false;
          return;
        }
        if (i === active) {
          if (typeof cfg.onSelectTrack === 'function') cfg.onSelectTrack(item, items);
        } else {
          goTo(i);
        }
      });

      stageEl.appendChild(btn);
      slideEls.push(btn);
    });

    renderHeader();
    paint();
  }

  prevBtn.addEventListener('click', () => step(-1));
  nextBtn.addEventListener('click', () => step(1));

  root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !items.length) return;
    if (e.target.closest('[data-dcc-ui]')) return;
    E.drag = { id: e.pointerId, x0: e.clientX, pos0: E.a, moved: false, samples: [{ t: e.timeStamp, x: e.clientX }] };
  });

  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !E.drag?.moved) {
      const st = stageEl.getBoundingClientRect();
      if (st.width && st.height) {
        const cx = Math.max(-1, Math.min(1, (e.clientX - (st.left + st.width / 2)) / st.width));
        const cy = Math.max(-1, Math.min(1, (e.clientY - (st.top + st.height / 2)) / st.height));
        root.style.setProperty('--dcc-px', cx.toFixed(3));
        root.style.setProperty('--dcc-py', cy.toFixed(3));
      }
    }
    const d = E.drag;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0;
    if (!d.moved) {
      if (Math.abs(dx) < 6) return;
      d.moved = true;
      d.x0 = e.clientX;
      d.pos0 = E.a;
      E.va = 0;
      clearTimeout(holdTimer);
      root.setAttribute('data-dragging', '');
      try { root.setPointerCapture(e.pointerId); } catch (_) {}
    }
    const raw = d.pos0 - (e.clientX - d.x0) / (E.size * cfg.spacing);
    E.a = cfg.loop ? raw : rubber(raw, items.length);
    d.samples.push({ t: e.timeStamp, x: e.clientX });
    if (d.samples.length > 6) d.samples.shift();
    const nextIdx = indexAt(E.a, items.length, cfg.loop);
    if (nextIdx !== active) {
      active = nextIdx;
      renderHeader();
    }
    kick();
  });

  const onPointerEnd = (e) => {
    clearTimeout(holdTimer);
    const d = E.drag;
    if (!d || d.id !== e.pointerId) return;
    E.drag = null;
    if (!d.moved) return;
    root.removeAttribute('data-dragging');
    E.clickBlock = true;
    setTimeout(() => { E.clickBlock = false; }, 0);
    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const ms = Math.max(last.t - first.t, 1);
    const v = e.type === 'pointercancel' ? 0 : (-(last.x - first.x) / ms / (E.size * cfg.spacing)) * 1000;
    E.va = v;
    setTarget(releaseTarget(E.a, v, items.length, cfg.loop));
  };
  root.addEventListener('pointerup', onPointerEnd);
  root.addEventListener('pointercancel', onPointerEnd);
  root.addEventListener('pointerleave', () => {
    root.style.setProperty('--dcc-px', '0');
    root.style.setProperty('--dcc-py', '0');
  });

  root.addEventListener('wheel', (e) => {
    const isHoriz = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
    if (!isHoriz) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const now = performance.now();
    if (now - wheelAt > 160) wheelAccum = 0;
    wheelAt = now;
    wheelAccum += delta;
    if (Math.abs(wheelAccum) > 50 && now - stepAt > 260) {
      step(Math.sign(wheelAccum));
      wheelAccum = 0;
      stepAt = now;
    }
  }, { passive: false });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'Home') { e.preventDefault(); goTo(0); }
    else if (e.key === 'End') { e.preventDefault(); goTo(items.length - 1); }
  });

  buildSlides();

  return {
    setTracks(next) {
      items = Array.isArray(next) ? next.filter(Boolean) : [];
      buildSlides();
    },
    destroy() {
      cancelAnimationFrame(E.raf);
      clearTimeout(autoTimer);
      clearTimeout(holdTimer);
      ro.disconnect();
      container.innerHTML = '';
    }
  };
}
