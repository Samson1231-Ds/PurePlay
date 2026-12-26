// Vanilla ES Module port of Shredder for Walldrobe Expanded Player Queue

const FOLLOW = 30;
const SETTLE = 16;
const TUG = 2.4;
const TUG_DECAY = 0.14;
const SLIT = 6;
const OVER = 40;
const SLIVER = 2;
const STACK_K = 320;
const STACK_C = 22;
const STAGGER = 0.035;
const HYSTERESIS = 8;
const DEG = Math.PI / 180;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (from, to, dt, tau) => from + (to - from) * (1 - Math.exp(-dt / tau));
const smooth = (t) => {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
};
const pick = (lo, hi) => lo + Math.random() * (hi - lo);
const side = () => (Math.random() < 0.5 ? -1 : 1);
const reduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const spring = (p, v, target, dt, omega) => {
  const offset = p - target;
  const term = v + omega * offset;
  const decay = Math.exp(-omega * dt);
  return [target + (offset + term * dt) * decay, (v - omega * term * dt) * decay];
};

const urls = new Map();

const dataUrl = (src) => {
  if (!src || src.startsWith('data:') || src.startsWith('blob:')) return Promise.resolve(src);
  const hit = urls.get(src);
  if (hit) return hit;
  const job = fetch(src, { mode: 'cors' })
    .then((res) => res.blob())
    .then(
      (blob) =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        })
    );
  urls.set(src, job);
  job.catch(() => urls.delete(src));
  return job;
};

const snapshot = (node, W, H) => {
  const clone = node.cloneNode(true);
  const src = [node, ...node.querySelectorAll('*')];
  const dst = [clone, ...clone.querySelectorAll('*')];
  const images = [];
  for (let i = 0; i < src.length; i += 1) {
    const cs = getComputedStyle(src[i]);
    const style = dst[i].style;
    for (let j = 0; j < cs.length; j += 1) style.setProperty(cs[j], cs.getPropertyValue(cs[j]));
    if (dst[i].tagName === 'IMG') images.push([dst[i], src[i].currentSrc || src[i].src]);
  }
  Object.assign(clone.style, {
    position: 'relative',
    inset: 'auto',
    margin: '0',
    transform: 'none',
    filter: 'none',
    transition: 'none',
    width: `${W}px`,
    height: `${H}px`
  });
  clone.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const scale = Math.min(3, window.devicePixelRatio || 1);
  return Promise.all(
    images.map(async ([img, from]) => {
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      try {
        img.setAttribute('src', await dataUrl(from));
      } catch {
        img.removeAttribute('src');
        img.style.background = 'rgba(127, 127, 127, 0.25)';
      }
    })
  ).then(
    () =>
      new Promise((resolve, reject) => {
        const markup = new XMLSerializer().serializeToString(clone);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}">${markup}</foreignObject></svg>`;
        const img = new Image();
        img.onload = () => {
          const tex = document.createElement('canvas');
          tex.width = Math.ceil(W * scale);
          tex.height = Math.ceil(H * scale);
          tex.getContext('2d').drawImage(img, 0, 0, tex.width, tex.height);
          resolve({ tex, scale });
        };
        img.onerror = () => reject(new Error('snapshot'));
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      })
  );
};

const flat = (W, H, fill) => {
  const tex = document.createElement('canvas');
  tex.width = Math.max(1, W);
  tex.height = Math.max(1, H);
  const ctx = tex.getContext('2d');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, tex.width, tex.height);
  return { tex, scale: 1 };
};

const shape = (st, len, time, tear) => {
  const pts = st.pts;
  pts.length = 0;
  let x = st.ax;
  let y = st.ay;
  const steps = Math.ceil(len / SLIVER);
  const swing = (3 + 9 * st.rA) * tear;
  const pace = time * (1.6 + st.rA * 2.2) + st.rA * 6.2832;
  for (let j = 0; j <= steps; j += 1) {
    const d = Math.min(j * SLIVER, len);
    const a = st.th + st.curl * d + st.amp * Math.sin(d * st.freq + st.wave);
    const flutter = swing * Math.sin(d * 0.045 + pace);
    pts.push(x + flutter * Math.cos(a), y - flutter * Math.sin(a), a);
    const h = Math.min(SLIVER, len - d);
    x += Math.sin(a) * h;
    y += Math.cos(a) * h;
  }
};

const middle = (pts) => {
  let y = 0;
  for (let j = 1; j < pts.length; j += 3) y += pts[j];
  return (y * 3) / Math.max(1, pts.length);
};

const paintStrip = (ctx, st, len, dpr) => {
  const { tex, ts } = st.feed;
  if (!tex) return;
  const pts = st.pts;
  const wc = st.w * st.core;
  const half = wc / 2;
  const sx = (st.x + (st.w - wc) / 2) * ts;
  const v0 = st.H - len;
  ctx.globalAlpha = st.alpha;
  for (let j = 0; j + 3 < pts.length; j += 3) {
    const d = (j / 3) * SLIVER;
    const h = Math.min(SLIVER, len - d);
    if (h <= 0) break;
    const ca = Math.cos(pts[j + 2]);
    const sa = Math.sin(pts[j + 2]);
    ctx.setTransform(dpr * ca, -dpr * sa, dpr * sa, dpr * ca, dpr * (pts[j] + OVER), dpr * pts[j + 1]);
    ctx.drawImage(tex, sx, (v0 + d) * ts, wc * ts, h * ts, -half, 0, wc, h + 0.4);
  }
  ctx.globalAlpha = 1;
};

export function createShredder(container, options = {}) {
  if (!container) return { destroy() {} };

  const cfg = {
    items: options.items || [],
    renderItem: options.renderItem,
    onShred: options.onShred,
    onReorder: options.onReorder,
    onItemClick: options.onItemClick,
    inset: options.inset ?? 10,
    gap: options.gap ?? 8,
    slitHeight: options.slitHeight ?? 4,
    fallHeight: options.fallHeight ?? 116,
    feedSpeed: options.feedSpeed ?? 160,
    bite: options.bite ?? 14,
    autoFeed: options.autoFeed ?? true,
    stripWidth: options.stripWidth ?? 10,
    curl: options.curl ?? 1,
    dragTilt: options.dragTilt ?? 5,
    lift: options.lift ?? 1.02
  };

  container.innerHTML = '';

  const root = document.createElement('div');
  root.className = 'shredder-root';
  root.style.setProperty('--sh-inset', `${cfg.inset}px`);
  root.style.setProperty('--sh-gap', `${cfg.gap}px`);
  root.style.setProperty('--sh-slit-h', `${cfg.slitHeight}px`);
  root.style.setProperty('--sh-fall', `${cfg.fallHeight}px`);
  root.style.setProperty('--sh-slit-inset', `${Math.max(0, cfg.inset - SLIT)}px`);
  root.style.setProperty('--sh-over', `${OVER}px`);

  const listEl = document.createElement('ul');
  listEl.className = 'shredder-list';

  const slitEl = document.createElement('div');
  slitEl.className = 'shredder-slit';
  slitEl.setAttribute('aria-hidden', 'true');

  const fallWrap = document.createElement('div');
  fallWrap.className = 'shredder-fall';
  fallWrap.setAttribute('aria-hidden', 'true');

  const canvas = document.createElement('canvas');
  canvas.className = 'shredder-canvas';
  fallWrap.appendChild(canvas);

  root.appendChild(listEl);
  root.appendChild(slitEl);
  root.appendChild(fallWrap);
  container.appendChild(root);

  const slotEls = new Map();
  const itemEls = new Map();
  let orderedItems = [...cfg.items];

  const sim = {
    raf: 0,
    last: 0,
    t: 0,
    drag: null,
    feeds: [],
    strips: [],
    shifts: new Map(),
    tops: new Map(),
    dpr: 1,
    cw: 0,
    ch: 0
  };

  const metrics = () => {
    const r = root.getBoundingClientRect();
    const k = r.width / (root.offsetWidth || r.width || 1) || 1;
    const h = root.offsetHeight || r.height || 420;
    const lip = h - cfg.fallHeight - cfg.slitHeight;
    return { left: r.left, top: r.top, k, rw: root.offsetWidth || r.width || 320, lip, exit: lip + cfg.slitHeight };
  };

  const at = (el, m) => {
    const r = el.getBoundingClientRect();
    return { x: (r.left - m.left) / m.k, y: (r.top - m.top) / m.k };
  };

  const local = (e, m) => ({ x: (e.clientX - m.left) / m.k, y: (e.clientY - m.top) / m.k });

  const shiftOf = (slot) => {
    let sh = sim.shifts.get(slot);
    if (!sh) {
      sh = { el: slot, y: 0, v: 0, target: 0, delay: 0 };
      sim.shifts.set(slot, sh);
    }
    return sh;
  };

  const isLive = (key) => {
    const slot = slotEls.get(key);
    return !!slot && slot.dataset.gone === undefined;
  };

  const liveKeys = () => orderedItems.map((it) => it.id).filter(isLive);

  const settle = (origin) => {
    const m = metrics();
    const next = new Map();
    const still = reduced();
    const active = sim.drag ? sim.drag.slot : null;
    const slots = orderedItems.map((it) => slotEls.get(it.id));
    const from = origin ? slots.indexOf(origin) : -1;

    orderedItems.forEach((item, idx) => {
      const slot = slots[idx];
      if (!slot) return;
      const sh = sim.shifts.get(slot);
      const top = at(slot, m).y - (sh ? sh.y : 0);
      const prev = sim.tops.get(slot);
      next.set(slot, top);
      if (slot === active || still || prev === undefined) return;
      const delta = prev - top;
      if (Math.abs(delta) < 0.5) return;
      const rec = shiftOf(slot);
      rec.y += delta;
      if (from >= 0) rec.delay = Math.max(0, from - 1 - idx) * STAGGER;
      slot.style.transform = `translateY(${rec.y}px)`;
    });
    sim.tops = next;
    run();
  };

  const collapse = (f) => {
    f.consumed = true;
    f.el.style.visibility = 'hidden';
    delete f.slot.dataset.active;
    sim.shifts.forEach((sh) => { sh.target = 0; });
    f.slot.dataset.gone = '';
    f.slot.style.height = '0px';
    f.slot.style.marginBottom = '0px';
    settle(f.slot);
    if (typeof cfg.onShred === 'function') {
      window.setTimeout(() => cfg.onShred(f.item), 220);
    }
  };

  const grab = (d, m) => {
    sim.drag = null;
    sim.shifts.forEach((sh) => { sh.target = 0; });
    if (reduced()) {
      collapse({ key: d.key, item: d.item, el: d.el, slot: d.slot });
      return;
    }
    const over = d.ry + d.H - m.lip;
    const ry = over > cfg.bite * 1.5 ? m.lip + cfg.bite * 1.5 - d.H : d.ry;
    const lo = cfg.inset - SLIT;
    const hi = m.rw - cfg.inset + SLIT - d.W;
    const n = Math.max(1, Math.round(d.W / Math.max(4, cfg.stripWidth)));
    const sw = Math.floor(d.W / n);
    const f = {
      key: d.key,
      item: d.item,
      el: d.el,
      slot: d.slot,
      W: d.W,
      H: d.H,
      rx: d.rx,
      ry,
      tx: clamp(d.rx, Math.min(lo, hi), Math.max(lo, hi)),
      tilt: d.tilt,
      lift: d.lift,
      v: cfg.feedSpeed * TUG,
      age: 0,
      tex: null,
      ts: 1,
      consumed: false,
      strips: n
    };
    let settled = false;
    const use = ({ tex, scale }) => {
      if (settled) return;
      settled = true;
      f.tex = tex;
      f.ts = scale;
      run();
    };
    d.snap.then(use, () => use(flat(d.W, d.H, d.fill)));
    setTimeout(() => use(flat(d.W, d.H, d.fill)), 350);
    d.el.dataset.state = 'feed';
    sim.feeds.push(f);
    for (let i = 0; i < n; i += 1) {
      sim.strips.push({
        feed: f,
        x: i * sw,
        w: i === n - 1 ? d.W - sw * (n - 1) : sw,
        H: d.H,
        phase: 'attached',
        curl: side() * pick(0.35, 0.9) * DEG * cfg.curl,
        amp: pick(1.5, 4) * DEG * cfg.curl,
        freq: (Math.PI * 2) / pick(34, 60),
        wave: pick(0, Math.PI * 2),
        rA: Math.random(),
        rB: Math.random(),
        speed: 0,
        splay: 0,
        core: 1,
        rest: 0,
        alpha: 1,
        th: 0,
        ax: 0,
        ay: 0,
        vx: 0,
        vy: 0,
        hang: 0,
        pts: []
      });
    }
  };

  const place = (d, sp) => {
    d.el.style.transform = `translate(${d.rx - sp.x}px, ${d.ry - sp.y}px) rotate(${d.tilt}deg) scale(${d.lift})`;
  };

  const aim = (d, m) => {
    const rows = [];
    orderedItems.forEach((item) => {
      if (item.id === d.key) return;
      const slot = slotEls.get(item.id);
      if (!slot || slot.dataset.gone !== undefined) return;
      const top = sim.tops.get(slot);
      if (top === undefined) return;
      rows.push({ slot, mid: top + slot.offsetHeight / 2 });
    });
    let j = -1;
    if (d.moved && d.ry + d.H < m.lip - 8) {
      const cy = d.ry + d.H / 2;
      let n = 0;
      rows.forEach((row) => {
        if (row.mid < cy) n += 1;
      });
      if (d.j >= 0 && n !== d.j) {
        const edge = rows[n > d.j ? n - 1 : n];
        if (edge && Math.abs(edge.mid - cy) < HYSTERESIS) n = d.j;
      }
      j = n;
    }
    if (j === d.j) return;
    d.j = j;
    rows.forEach((row, k) => {
      shiftOf(row.slot).target = j >= 0 && k < j ? -(d.H + cfg.gap) : 0;
    });
  };

  const drop = (d) => {
    const live = liveKeys().filter((key) => key !== d.key);
    const targetIdx = clamp(d.j >= 0 ? d.j : d.from, 0, live.length);
    sim.shifts.forEach((sh) => { sh.target = 0; });
    const fromIdx = orderedItems.findIndex((it) => it.id === d.key);
    if (fromIdx !== -1 && targetIdx !== d.from) {
      const [movedItem] = orderedItems.splice(fromIdx, 1);
      orderedItems.splice(targetIdx, 0, movedItem);
      const slot = slotEls.get(d.key);
      if (slot) {
        const refSlot = slotEls.get(orderedItems[targetIdx + 1]?.id);
        listEl.insertBefore(slot, refSlot || null);
      }
      if (typeof cfg.onReorder === 'function') cfg.onReorder(d.from, targetIdx);
    }
    d.slot.style.height = `${d.H}px`;
    d.slot.style.marginBottom = '';
    settle(null);
    d.phase = 'return';
  };

  const tick = (now) => {
    const dt = clamp((now - sim.last) / 1000, 0, 0.05);
    sim.last = now;
    sim.t += dt;
    const m = metrics();
    const d = sim.drag;

    if (d) {
      if (!d.el.isConnected) {
        sim.drag = null;
      } else {
        const sp = at(d.slot, m);
        const ceiling = m.lip + cfg.bite - d.H;
        if (d.phase === 'drag') {
          d.tx = d.px - d.gx;
          d.ty = Math.min(d.py - d.gy, ceiling);
          if (!d.moved && Math.hypot(d.px - d.ox, d.py - d.oy) > 6) d.moved = true;
          aim(d, m);
        } else if (d.phase === 'carry') {
          d.tx = (m.rw - d.W) / 2;
          d.ty = ceiling;
        } else {
          d.tx = sp.x;
          d.ty = sp.y;
        }
        const omega = d.phase === 'drag' ? FOLLOW : SETTLE;
        [d.rx, d.vx] = spring(d.rx, d.vx, d.tx, dt, omega);
        [d.ry, d.vy] = spring(d.ry, d.vy, d.ty, dt, omega);
        const lean = d.phase === 'drag' ? clamp(d.vx * 0.012, -cfg.dragTilt, cfg.dragTilt) : 0;
        d.tilt = ease(d.tilt, lean, dt, 0.09);
        d.lift = ease(d.lift, d.phase === 'return' ? 1 : cfg.lift, dt, 0.12);
        const over = d.ry + d.H - m.lip;
        const bites = d.phase === 'carry' || (d.phase === 'drag' && cfg.autoFeed && d.item.canShred !== false);
        if (bites && over >= cfg.bite - 0.5) {
          grab(d, m);
        } else {
          place(d, sp);
          const still = Math.abs(d.rx - d.tx) < 0.2 && Math.abs(d.ry - d.ty) < 0.2 && Math.abs(d.vy) < 2 && Math.abs(d.vx) < 2;
          if (d.phase === 'return' && still && Math.abs(d.lift - 1) < 0.002 && Math.abs(d.tilt) < 0.05) {
            d.el.style.transform = '';
            delete d.el.dataset.state;
            delete d.slot.dataset.active;
            d.slot.style.height = '';
            sim.drag = null;
          }
        }
      }
    }

    let pulling = false;
    for (let i = sim.feeds.length - 1; i >= 0; i -= 1) {
      const f = sim.feeds[i];
      if (!f.consumed) {
        if (!f.el.isConnected) {
          sim.feeds.splice(i, 1);
          continue;
        }
        pulling = true;
        const sp = at(f.slot, m);
        if (f.tex) {
          f.age += dt;
          f.v = cfg.feedSpeed * (1 + (TUG - 1) * Math.exp(-f.age / TUG_DECAY));
          f.ry += f.v * dt;
        }
        f.rx = ease(f.rx, f.tx, dt, 0.1);
        f.tilt = ease(f.tilt, 0, dt, 0.08);
        f.lift = ease(f.lift, 1, dt, 0.1);
        if (f.ry >= m.lip) {
          collapse(f);
        } else {
          const jitter = Math.sin(sim.t * 150) * 0.5;
          f.el.style.transform = `translate(${f.rx - sp.x + jitter}px, ${f.ry - sp.y}px) rotate(${f.tilt}deg) scale(${f.lift})`;
        }
      } else {
        f.ry += f.v * dt;
        if (f.strips === 0) sim.feeds.splice(i, 1);
      }
    }

    let moving = false;
    sim.shifts.forEach((sh, el) => {
      if (!el.isConnected) {
        sim.shifts.delete(el);
        return;
      }
      if (sh.delay > 0) {
        sh.delay -= dt;
        moving = true;
        return;
      }
      const n = Math.ceil(dt * 240);
      const h = dt / n;
      for (let k = 0; k < n; k += 1) {
        sh.v += (-STACK_K * (sh.y - sh.target) - STACK_C * sh.v) * h;
        sh.y += sh.v * h;
      }
      if (Math.abs(sh.y - sh.target) < 0.15 && Math.abs(sh.v) < 4) {
        sh.y = sh.target;
        sh.v = 0;
        if (sh.target === 0) {
          el.style.transform = '';
          sim.shifts.delete(el);
        } else {
          el.style.transform = `translateY(${sh.y}px)`;
        }
      } else {
        el.style.transform = `translateY(${sh.y}px)`;
        moving = true;
      }
    });

    const ctx = canvas.getContext('2d');
    if (sim.strips.length) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    for (let i = sim.strips.length - 1; i >= 0; i -= 1) {
      const st = sim.strips[i];
      const f = st.feed;
      let len = st.H;
      if (st.phase === 'attached') {
        const top = f.ry - m.exit;
        st.hang = top + st.H;
        if (st.hang <= 0) {
          moving = true;
          continue;
        }
        st.ax = f.rx + st.x + st.w / 2;
        st.th = Math.sin(sim.t * 6 + st.wave) * 0.03 * smooth(st.hang / 40);
        if (top >= 0) {
          st.phase = 'free';
          st.ay = top;
          st.vy = f.v;
          st.vx = pick(-20, 20);
          st.speed = 150 + st.rA * 230;
          st.splay = (st.rA - 0.5) * 320;
          st.rest = side() * pick(0.15, 0.6);
          f.strips -= 1;
        } else {
          st.ay = 0;
          len = st.hang;
        }
      }
      if (st.phase === 'free') {
        const tear = Math.pow(clamp(middle(st.pts) / cfg.fallHeight, 0, 1), 1.2);
        const breath = 0.85 + 0.15 * Math.sin(sim.t * (1 + st.rB * 2) + st.rA * 6.2832);
        st.vy = ease(st.vy, st.speed * breath, dt, 0.25);
        st.vx = ease(st.vx, st.splay * tear + (st.ax - m.rw / 2) * 0.25, dt, 0.4);
        st.ax += st.vx * dt;
        st.ay += st.vy * dt;
        st.th = ease(st.th, st.rest, dt, 0.5);
        st.core = 1 - smooth(tear / 0.85) * (0.8 - st.rA * 0.16);
        shape(st, st.H, sim.t, tear);
        st.alpha = 1 - smooth((tear - 0.6) / 0.4);
        if (st.alpha <= 0.01 || st.pts[1] > cfg.fallHeight) {
          sim.strips.splice(i, 1);
          continue;
        }
      } else {
        st.core = 1;
        shape(st, len, sim.t, 0);
        st.alpha = 1;
      }
      paintStrip(ctx, st, len, sim.dpr);
      moving = true;
    }

    const near = sim.drag?.phase === 'drag' && sim.drag.item.canShred !== false && sim.drag.ry + sim.drag.H > m.lip - 36;
    slitEl.toggleAttribute('data-hot', pulling || near);
    slitEl.style.transform = pulling ? `translate(${Math.sin(sim.t * 140) * 0.5}px, ${Math.cos(sim.t * 97) * 0.35}px)` : '';

    if (sim.drag || sim.feeds.length || moving) {
      sim.raf = requestAnimationFrame(tick);
    } else {
      sim.raf = 0;
    }
  };

  const run = () => {
    if (sim.raf) return;
    sim.last = performance.now();
    sim.raf = requestAnimationFrame(tick);
  };

  const begin = (item, phase, e) => {
    const key = item.id;
    const el = itemEls.get(key);
    const slot = slotEls.get(key);
    if (sim.drag || !el || !slot || slot.dataset.gone !== undefined) return;
    if (sim.feeds.some((f) => f.key === key)) return;
    const m = metrics();
    const sp = at(slot, m);
    const W = slot.offsetWidth;
    const H = slot.offsetHeight;
    const p = e ? local(e, m) : { x: sp.x, y: sp.y };
    const face = el.firstElementChild || el;
    const fill = getComputedStyle(face).backgroundColor;
    let snap;
    try {
      snap = snapshot(el, W, H);
    } catch {
      snap = Promise.reject(new Error('snapshot'));
    }
    snap.catch(() => {});
    const d = {
      key,
      item,
      el,
      slot,
      W,
      H,
      rx: sp.x,
      ry: sp.y,
      tx: sp.x,
      ty: sp.y,
      vx: 0,
      vy: 0,
      tilt: 0,
      lift: 1,
      gx: p.x - sp.x,
      gy: p.y - sp.y,
      px: p.x,
      py: p.y,
      ox: p.x,
      oy: p.y,
      moved: false,
      from: liveKeys().indexOf(key),
      j: -1,
      phase,
      id: e ? e.pointerId : null,
      snap,
      fill: fill === 'rgba(0, 0, 0, 0)' || fill === 'transparent' ? 'rgba(127, 127, 127, 0.35)' : fill
    };
    sim.drag = d;
    sim.shifts.delete(slot);
    slot.style.transform = '';
    slot.dataset.active = '';
    el.dataset.state = 'drag';
    slot.style.height = '0px';
    slot.style.marginBottom = '0px';
    settle(slot);
    place(d, at(slot, m));
    run();
  };

  orderedItems.forEach((item, index) => {
    const slot = document.createElement('li');
    slot.className = 'shredder-slot';
    slotEls.set(item.id, slot);

    const el = document.createElement('div');
    el.className = 'shredder-item';
    el.tabIndex = 0;
    el.setAttribute('aria-keyshortcuts', 'Delete Backspace');
    itemEls.set(item.id, el);

    const content = cfg.renderItem(item, index);
    el.appendChild(content);

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      try { el.setPointerCapture(e.pointerId); } catch {}
      begin(item, 'drag', e);
    });
    el.addEventListener('pointermove', (e) => {
      const d = sim.drag;
      if (!d || d.id !== e.pointerId) return;
      const p = local(e, metrics());
      d.px = p.x;
      d.py = p.y;
    });
    const finishPointer = (e) => {
      const d = sim.drag;
      if (!d || d.id !== e.pointerId) return;
      d.id = null;
      try {
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      } catch {}
      const m = metrics();
      if (!d.moved && e.type === 'pointerup') {
        d.j = d.from;
        drop(d);
        if (typeof cfg.onItemClick === 'function') cfg.onItemClick(item, index);
        return;
      }
      if (e.type !== 'pointerup') {
        d.j = d.from;
        drop(d);
      } else if (item.canShred !== false && d.ry + d.H > m.lip + 0.5) {
        grab(d, m);
      } else {
        drop(d);
      }
      run();
    };
    el.addEventListener('pointerup', finishPointer);
    el.addEventListener('pointercancel', finishPointer);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (typeof cfg.onItemClick === 'function') cfg.onItemClick(item, index);
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && item.canShred !== false) {
        e.preventDefault();
        if (e.repeat) return;
        if (reduced()) {
          collapse({ key: item.id, item, el, slot });
          return;
        }
        begin(item, 'carry', null);
      }
    });
    el.addEventListener('dragstart', (e) => e.preventDefault());

    slot.appendChild(el);
    listEl.appendChild(slot);
  });

  const fit = () => {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const cw = (root.offsetWidth || 320) + OVER * 2;
    const ch = cfg.fallHeight;
    if (cw === sim.cw && ch === sim.ch && dpr === sim.dpr) return;
    if (sim.cw) sim.tops = new Map();
    sim.cw = cw;
    sim.ch = ch;
    sim.dpr = dpr;
    canvas.width = Math.ceil(cw * dpr);
    canvas.height = Math.ceil(ch * dpr);
  };
  const ro = new ResizeObserver(fit);
  ro.observe(root);
  fit();
  settle(null);

  return {
    destroy() {
      cancelAnimationFrame(sim.raf);
      ro.disconnect();
      container.innerHTML = '';
    }
  };
}
