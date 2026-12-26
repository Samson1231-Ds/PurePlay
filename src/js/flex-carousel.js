// Vanilla ES Module port of @react-bits/FlexCarousel-JS-TW for Explore shelves
import { buildPlainSleeveSVG, hashColor } from './data.js';

export function createFlexCarousel(container, options = {}) {
  if (!container) return { setItems() {}, destroy() {} };

  const isLiquid = (options.preset ?? 'default') === 'liquid';
  const cfg = {
    preset: options.preset ?? 'default',
    intro: options.intro ?? 'rise',
    fit: options.fit ?? 'natural',
    autoplay: options.autoplay ?? !isLiquid,
    intervalMs: (options.interval ?? 4) * 1000,
    tilt: options.tilt ?? (isLiquid ? 62 : 48),
    gap: options.gap ?? (isLiquid ? 12 : 14),
    cardHeight: options.cardHeight ?? (isLiquid ? 0.5 : 0.46),
    radius: options.radius ?? (isLiquid ? 0 : 14),
    lensWidth: options.lensWidth ?? 0.74,
    lensHeight: options.lensHeight ?? 1.18,
    roundness: options.roundness ?? 1,
    bend: options.bend ?? (isLiquid ? 0.34 : 0),
    reach: options.reach ?? (isLiquid ? 0.38 : 0),
    curl: options.curl ?? (isLiquid ? 'twist' : 'none'),
    dispersion: options.dispersion ?? (isLiquid ? 0.45 : 0),
    liquid: options.liquid ?? 0,
    followCursor: Boolean(options.followCursor),
    squeeze: options.squeeze ?? (isLiquid ? 0.2 : 0),
    focusOnClick: options.focusOnClick ?? true,
    captions: options.captions ?? true,
    diagonal45: Boolean(options.diagonal45),
    captureWheel: options.captureWheel ?? isLiquid,
    onSelectTrack: options.onSelectTrack,
    onHoldTrack: options.onHoldTrack
  };

  let items = Array.isArray(options.items) ? [...options.items] : [];
  let focusIndex = 0;
  let timer = 0;
  let hovered = false;
  let dragState = null;
  let suppressClick = false;
  let holdTimer = 0;
  let wheelAccum = 0;
  let wheelResetTimer = 0;
  let cards = [];

  container.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'flex-carousel-root';

  const stage = document.createElement('div');
  stage.className = 'flex-carousel-stage';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'flex-carousel-nav is-prev';
  prevBtn.setAttribute('aria-label', 'Previous slide');
  prevBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'flex-carousel-nav is-next';
  nextBtn.setAttribute('aria-label', 'Next slide');
  nextBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>';

  root.appendChild(stage);
  root.appendChild(prevBtn);
  root.appendChild(nextBtn);
  container.appendChild(root);

  function layout() {
    if (!cards.length) return;
    const vw = container.clientWidth || window.innerWidth;
    const ch = container.clientHeight || 460;
    const size = Math.round(Math.min(260, Math.max(150, ch * cfg.cardHeight)));
    const cardW = cfg.fit === 'portrait' ? Math.round(size * 0.74) : size;
    const cardH = size;
    const pitch = cardW + cfg.gap;

    cards.forEach((card, idx) => {
      let offset = idx - focusIndex;
      const count = cards.length;
      if (offset > count / 2) offset -= count;
      if (offset < -count / 2) offset += count;

      const abs = Math.abs(offset);
      const sign = offset === 0 ? 0 : Math.sign(offset);
      const tx = cfg.diagonal45
        ? -offset * pitch * 0.78
        : offset * pitch * (0.86 + cfg.dispersion * 0.22);
      const ty = cfg.diagonal45
        ? offset * pitch * 0.56 + (cfg.bend * abs * 16)
        : Math.pow(abs, 1.35) * cfg.bend * 28;
      const tz = -Math.pow(abs, 0.78) * (95 + cfg.reach * 110);
      const rotY = -sign * Math.min(cfg.tilt, abs * (cfg.tilt * 0.42));
      const rotZ = cfg.curl === 'twist'
        ? sign * Math.min(18, abs * 6.5)
        : (cfg.diagonal45 ? -sign * Math.min(14, abs * 5) : 0);
      const rotX = cfg.curl === 'twist' ? abs * 4.2 : 0;
      const scaleY = abs === 0 ? 1.04 : Math.max(0.72, 1 - abs * 0.08);
      const scaleX = abs === 0 ? 1.04 : Math.max(0.62, scaleY * (1 - Math.min(0.28, abs * cfg.squeeze * 0.5)));
      const opacity = abs > 3 ? 0 : 1;
      const brightness = Math.max(0.58, 1 - abs * 0.14);

      card.style.width = `${cardW}px`;
      card.style.height = `${cardH}px`;
      card.style.borderRadius = `${cfg.radius}px`;
      card.style.transform = `translate3d(calc(-50% + ${tx.toFixed(1)}px), calc(-50% + ${ty.toFixed(1)}px), ${tz.toFixed(1)}px) rotateX(${rotX.toFixed(1)}deg) rotateY(${rotY.toFixed(1)}deg) rotateZ(${rotZ.toFixed(1)}deg) scale3d(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)}, 1)`;
      card.style.opacity = String(opacity);
      card.style.filter = `brightness(${brightness.toFixed(2)})`;
      card.style.zIndex = String(100 - Math.round(abs * 10));
      card.style.pointerEvents = abs > 3 ? 'none' : 'auto';
      card.classList.toggle('is-focused', offset === 0);
    });
  }

  function step(delta) {
    if (!cards.length) return;
    focusIndex = ((focusIndex + delta) % cards.length + cards.length) % cards.length;
    layout();
  }

  function schedule() {
    clearInterval(timer);
    if (!cfg.autoplay || cards.length < 2) return;
    timer = window.setInterval(() => {
      if (!hovered && !document.hidden) step(1);
    }, cfg.intervalMs);
  }

  function build() {
    stage.innerHTML = '';
    cards = [];
    focusIndex = 0;

    items.forEach((item, idx) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'flex-carousel-card';
      card.setAttribute('aria-label', `${item.track || item.title} by ${item.artist || 'Unknown'}`);

      if (item.img) {
        const img = document.createElement('img');
        img.src = item.img;
        img.alt = item.track || item.title || '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.draggable = false;
        img.onerror = () => {
          img.onerror = null;
          card.insertAdjacentHTML(
            'afterbegin',
            buildPlainSleeveSVG({ title: item.title, artist: item.artist, color: hashColor(item.title || '') }, `fc-${idx}`)
          );
          img.remove();
        };
        card.appendChild(img);
      } else {
        card.insertAdjacentHTML(
          'afterbegin',
          buildPlainSleeveSVG({ title: item.title, artist: item.artist, color: hashColor(item.title || '') }, `fc-${idx}`)
        );
      }

      const cap = document.createElement('div');
      cap.className = 'flex-carousel-cap';
      cap.innerHTML = `<span class="flex-cap-title"></span><span class="flex-cap-sub"></span>`;
      cap.querySelector('.flex-cap-title').textContent = item.track || item.title || 'Untitled';
      cap.querySelector('.flex-cap-sub').textContent = item.artist || item.subtitle || '';
      card.appendChild(cap);

      card.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || typeof cfg.onHoldTrack !== 'function') return;
        clearTimeout(holdTimer);
        holdTimer = window.setTimeout(() => {
          suppressClick = true;
          cfg.onHoldTrack(item, items);
        }, 420);
      });
      card.addEventListener('pointerup', () => clearTimeout(holdTimer));
      card.addEventListener('pointerleave', () => clearTimeout(holdTimer));
      card.addEventListener('pointercancel', () => clearTimeout(holdTimer));

      card.addEventListener('click', () => {
        if (suppressClick) {
          suppressClick = false;
          return;
        }
        if (cfg.focusOnClick && focusIndex !== idx) {
          focusIndex = idx;
          layout();
          schedule();
          return;
        }
        if (typeof cfg.onSelectTrack === 'function') cfg.onSelectTrack(item, items);
      });

      stage.appendChild(card);
      cards.push(card);
    });

    layout();
    schedule();
  }

  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    suppressClick = false;
    dragState = { id: e.pointerId, startX: e.clientX, moved: false };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dx = e.clientX - dragState.startX;
    if (!dragState.moved && Math.abs(dx) > 8) {
      dragState.moved = true;
      suppressClick = true;
      clearTimeout(holdTimer);
    }
    if (Math.abs(dx) >= 52) {
      step(dx < 0 ? 1 : -1);
      dragState.startX = e.clientX;
      schedule();
    }
  });
  const endDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const wasMoved = dragState.moved;
    dragState = null;
    if (wasMoved) setTimeout(() => { suppressClick = false; }, 40);
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);

  stage.addEventListener('wheel', (e) => {
    if (!cards.length) return;
    const isHoriz = Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey;
    if (!isHoriz) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    wheelAccum += delta;
    clearTimeout(wheelResetTimer);
    wheelResetTimer = setTimeout(() => { wheelAccum = 0; }, 160);
    if (Math.abs(wheelAccum) >= 44) {
      step(wheelAccum > 0 ? 1 : -1);
      wheelAccum = 0;
      schedule();
    }
  }, { passive: false });

  prevBtn.addEventListener('click', () => { step(-1); schedule(); });
  nextBtn.addEventListener('click', () => { step(1); schedule(); });
  root.addEventListener('pointerenter', () => { hovered = true; });
  root.addEventListener('pointerleave', () => { hovered = false; });

  const onResize = () => layout();
  window.addEventListener('resize', onResize, { passive: true });

  build();

  return {
    setItems(next) {
      items = Array.isArray(next) ? [...next] : [];
      build();
    },
    destroy() {
      clearInterval(timer);
      window.removeEventListener('resize', onResize);
      container.innerHTML = '';
    }
  };
}
