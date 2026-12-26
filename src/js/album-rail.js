import { buildPlainSleeveSVG } from './data.js';

// Exact port of YesPlayMusic coverflow.go geometry & spring physics
const FLOW_DESIGN_HEIGHT = 900;
const FLOW_DESIGN_SIZE = 487.2;
const FLOW_ANGLE = 75;
const FLOW_CAMERA = 2000;
const FLOW_GAP = 420;
const FLOW_DEPTH = 745;
const FLOW_STEP = 165;
const FLOW_PACE = 120;

export function createAlbumRail({
  layerEl,
  stageEl,
  trackEl,
  eyebrowEl,
  counterEl,
  albumInteractive = false,
  onSelectTrack,
  onPlayTrack,
  onFocusChange
}) {
  if (!layerEl || !stageEl || !trackEl) {
    return { render() {}, setVisible() {}, setFocus() {}, next() {}, previous() {}, goTo() {}, destroy() {} };
  }

  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  let items = [];
  let viewMode = 'coverflow'; // 'coverflow' | 'gallery'
  let focusPos = 0;
  let targetPos = 0;
  let vel = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartPos = 0;
  let lastDragX = 0;
  let lastDragTime = 0;
  let dragMoved = false;
  let rafId = 0;
  let cards = [];
  let lastNotifiedIdx = -1;

  stageEl.innerHTML = '';
  stageEl.classList.add('album-rail-stage');
  stageEl.appendChild(trackEl);
  trackEl.className = 'album-rail-track';

  const fadeEl = document.createElement('div');
  fadeEl.className = 'cf-bottom-fade';
  stageEl.appendChild(fadeEl);

  const captionEl = document.createElement('div');
  captionEl.className = 'album-rail-caption';
  captionEl.innerHTML = `<div class="album-rail-title"></div><div class="album-rail-sub"></div>`;
  stageEl.appendChild(captionEl);

  const wrapIndex = (idx) => {
    const n = items.length;
    if (!n) return 0;
    return ((Math.round(idx) % n) + n) % n;
  };

  function metrics() {
    const w = stageEl.clientWidth || 1000;
    const h = stageEl.clientHeight || 560;
    const k = Math.min(Math.max(Math.min(h / FLOW_DESIGN_HEIGHT, w / 780), 0.52), 1.45);
    const mult = albumInteractive ? 1.58 : 1;
    const size = Math.min(Math.round(FLOW_DESIGN_SIZE * k * mult), Math.round(h * 0.84));
    return {
      k,
      size,
      camera: FLOW_CAMERA * k * (albumInteractive ? 1.25 : 1),
      gap: FLOW_GAP * k * (albumInteractive ? 1.48 : 1),
      depth: FLOW_DEPTH * k * (albumInteractive ? 1.2 : 1),
      step: FLOW_STEP * k * (albumInteractive ? 1.35 : 1),
      pace: FLOW_PACE * k
    };
  }

  function updateCaption(activeIdx) {
    const n = items.length;
    if (counterEl) {
      counterEl.textContent = n ? `${String(activeIdx + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}` : '00 / 00';
    }
    const item = items[activeIdx];
    const titleEl = captionEl.querySelector('.album-rail-title');
    const subEl = captionEl.querySelector('.album-rail-sub');
    if (titleEl) titleEl.textContent = item ? (item.track || item.title || 'Untitled') : '';
    if (subEl) subEl.textContent = item ? (item.artist || '') : '';
    if (activeIdx !== lastNotifiedIdx && item) {
      lastNotifiedIdx = activeIdx;
      if (typeof onFocusChange === 'function') onFocusChange(item, activeIdx);
    }
  }

  function layout() {
    const n = items.length;
    if (!n || !cards.length) return;
    const m = metrics();
    if (viewMode === 'gallery') {
      stageEl.style.perspective = '1400px';
      const tile = Math.round(m.size * 0.66);
      const colStep = tile + 24;
      const half = Math.floor(n / 2);
      trackEl.style.height = `${tile * 2 + 44}px`;
      cards.forEach((card, i) => {
        let d = i - focusPos;
        if (n > 5) {
          if (d > half) d -= n;
          if (d < -half) d += n;
        }
        const ad = Math.abs(d);
        if (ad > 5.5) {
          card.style.opacity = '0';
          card.style.pointerEvents = 'none';
          return;
        }
        const row = i % 2 === 0 ? -1 : 1;
        const x = d * colStep * 0.58;
        const y = row * (tile * 0.54);
        const z = -ad * 58;
        const rotY = -Math.max(-28, Math.min(28, d * 6));
        card.style.width = `${tile}px`;
        card.style.height = `${tile}px`;
        card.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateY(${rotY.toFixed(1)}deg)`;
        card.style.opacity = String(Math.max(0.25, 1 - ad * 0.14).toFixed(2));
        card.style.filter = `brightness(${Math.max(0.55, 1 - ad * 0.08).toFixed(2)})`;
        card.style.zIndex = String(Math.round(1000 - ad * 10));
        card.style.pointerEvents = 'auto';
        card.classList.toggle('is-focused', ad < 0.5);
      });
      updateCaption(wrapIndex(focusPos));
      return;
    }

    stageEl.style.perspective = `${Math.round(m.camera)}px`;
    trackEl.style.height = `${m.size}px`;

    cards.forEach((card, i) => {
      const d = i - focusPos;
      const ad = Math.abs(d);
      if (ad > 8) {
        card.style.opacity = '0';
        card.style.pointerEvents = 'none';
        return;
      }
      const k = Math.min(ad, 1);
      const sign = d < 0 ? -1 : d > 0 ? 1 : 0;
      let off = k * m.gap;
      if (ad > 1) off += (ad - 1) * m.step;

      const x = sign * off;
      const z = -k * m.depth;
      const angle = -sign * FLOW_ANGLE * k;
      const shade = Math.min(0.08 * ad, 0.48);

      card.style.width = `${m.size}px`;
      card.style.height = `${m.size}px`;
      card.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${angle.toFixed(2)}deg)`;
      card.style.opacity = '1';
      card.style.filter = `brightness(${Math.max(0.54, 1 - ad * 0.1).toFixed(2)})`;
      card.style.zIndex = String(Math.round(1000 - ad * 10));
      card.style.pointerEvents = 'auto';
      const isFocused = ad < 0.42;
      card.classList.toggle('is-focused', isFocused);
      if (!isFocused) {
        card.classList.remove('is-vinyl-out', 'is-flipped');
      }
    });

    updateCaption(wrapIndex(focusPos));
  }

  let lastStepAt = 0;
  function step(now = performance.now()) {
    rafId = 0;
    if (isDragging) return;
    const dt = lastStepAt ? Math.min(0.05, (now - lastStepAt) / 1000) : 0.016;
    lastStepAt = now;
    const diff = targetPos - focusPos;
    if (reduced) {
      focusPos = targetPos;
      layout();
      return;
    }
    if (Math.abs(diff) > 0.002) {
      focusPos += diff * (1 - Math.exp(-16 * dt));
      layout();
      rafId = requestAnimationFrame(step);
    } else {
      focusPos = targetPos;
      lastStepAt = 0;
      layout();
    }
  }

  function scheduleAnim() {
    if (!rafId) {
      lastStepAt = performance.now();
      rafId = requestAnimationFrame(step);
    }
  }

  function goTo(idx) {
    if (!items.length) return;
    targetPos = Math.max(0, Math.min(items.length - 1, Math.round(idx)));
    scheduleAnim();
  }

  function next() {
    if (!items.length) return;
    targetPos = Math.min(items.length - 1, Math.round(targetPos) + 1);
    scheduleAnim();
  }

  function previous() {
    if (!items.length) return;
    targetPos = Math.max(0, Math.round(targetPos) - 1);
    scheduleAnim();
  }

  function render(nextItems = [], { label = 'From Your Collection' } = {}) {
    items = Array.isArray(nextItems) ? [...nextItems] : [];
    if (eyebrowEl) eyebrowEl.textContent = label;
    trackEl.innerHTML = '';
    cards = [];
    focusPos = 0;
    targetPos = 0;
    vel = 0;
    lastNotifiedIdx = -1;

    items.forEach((item, idx) => {
      const cov = item.img || buildPlainSleeveSVG(item.title || 'Album', item.artist || 'Local');
      if (albumInteractive && Array.isArray(item.tracks)) {
        const card = document.createElement('div');
        card.className = 'album-rail-card ar-album-card';
        card.setAttribute('aria-label', `${item.track || item.title || 'Album'} by ${item.artist || ''}`);
        const fmtDur = (sec) => {
          const s = Math.max(0, Math.floor(Number(sec) || 0));
          return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        };
        const esc = (s) => String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
        const tracksHtml = item.tracks.map((t, ti) => `
          <button type="button" class="rs-back-row" data-ar-tidx="${ti}">
            <span class="rs-back-num">${ti + 1}</span>
            <span class="rs-back-title">${esc(t.title)}</span>
            <span class="rs-back-dur">${fmtDur(t.durationSec)}</span>
          </button>
        `).join('');

        card.innerHTML = `
          <div class="ar-flip-inner">
            <div class="ar-front">
              <div class="ar-vinyl-disc" title="Click or drop to play">
                <div class="rs-vinyl-grooves"></div>
                <img class="rs-vinyl-label" src="${esc(cov)}" alt="" />
                <div class="rs-vinyl-hole"></div>
              </div>
              <img class="ar-front-img" src="${esc(cov)}" alt="${esc(item.title || '')}" loading="lazy" draggable="false" />
            </div>
            <div class="ar-back">
              <div class="rs-back-head">
                <div>
                  <div class="rs-back-album">${esc(item.title || item.album)}</div>
                  <div class="rs-back-sub">${esc(item.artist)} · ${item.tracks.length} ${item.tracks.length === 1 ? 'track' : 'tracks'}</div>
                </div>
                <button type="button" class="spine-exp-more ar-flip-back" title="Flip back">↻</button>
              </div>
              <div class="rs-back-list">${tracksHtml}</div>
            </div>
          </div>
        `;

        const vinylEl = card.querySelector('.ar-vinyl-disc');
        let clickTimer = null;
        let vDragY = 0;
        let vDragging = false;
        vinylEl.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          vDragging = true;
          vDragY = e.clientY;
        });
        vinylEl.addEventListener('pointermove', (e) => {
          if (!vDragging) return;
          const dy = Math.max(0, e.clientY - vDragY);
          if (dy > 4) vinylEl.style.transform = `translateX(64%) translateY(${Math.min(72, dy)}px) rotate(${32 + dy * 0.5}deg)`;
        });
        vinylEl.addEventListener('pointerup', (e) => {
          if (!vDragging) return;
          vDragging = false;
          const dy = e.clientY - vDragY;
          vinylEl.style.transform = '';
          if (dy > 24 || Math.abs(dy) < 6) {
            e.stopPropagation();
            if (typeof onSelectTrack === 'function') onSelectTrack(item, idx, items);
          }
        });
        vinylEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (typeof onSelectTrack === 'function') onSelectTrack(item, idx, items);
        });

        card.addEventListener('click', (e) => {
          if (dragMoved) return;
          if (e.target.closest('.ar-vinyl-disc')) return;
          if (e.target.closest('.ar-flip-back')) {
            e.stopPropagation();
            card.classList.remove('is-flipped');
            return;
          }
          const row = e.target.closest('[data-ar-tidx]');
          if (row) {
            e.stopPropagation();
            const ti = Number(row.dataset.arTidx);
            if (typeof onPlayTrack === 'function') onPlayTrack(item.tracks, ti);
            else if (typeof onSelectTrack === 'function') onSelectTrack(item, idx, items);
            return;
          }
          const active = wrapIndex(focusPos);
          if (idx !== active) {
            goTo(idx);
            return;
          }
          if (card.classList.contains('is-flipped')) return;
          clearTimeout(clickTimer);
          clickTimer = setTimeout(() => {
            card.classList.toggle('is-vinyl-out');
          }, 180);
        });

        card.addEventListener('dblclick', (e) => {
          if (e.target.closest('[data-ar-tidx]') || e.target.closest('.ar-vinyl-disc')) return;
          clearTimeout(clickTimer);
          const active = wrapIndex(focusPos);
          if (idx !== active) return;
          card.classList.remove('is-vinyl-out');
          card.classList.toggle('is-flipped');
        });

        trackEl.appendChild(card);
        cards.push(card);
        return;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'album-rail-card';
      btn.setAttribute('aria-label', `${item.track || item.title || 'Album'} by ${item.artist || ''}`);
      const img = document.createElement('img');
      img.src = cov;
      img.alt = item.track || item.title || '';
      img.loading = 'lazy';
      img.draggable = false;
      img.onerror = () => {
        img.onerror = null;
        img.src = buildPlainSleeveSVG(item.title || 'Album', item.artist || 'Local');
      };
      btn.appendChild(img);

      btn.addEventListener('click', () => {
        if (dragMoved) return;
        const active = wrapIndex(focusPos);
        if (idx !== active) {
          goTo(idx);
          return;
        }
        if (typeof onSelectTrack === 'function') onSelectTrack(item, idx, items);
      });

      trackEl.appendChild(btn);
      cards.push(btn);
    });

    layout();
  }

  stageEl.addEventListener('pointerdown', (e) => {
    if (!items.length) return;
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    lastDragX = e.clientX;
    lastDragTime = performance.now();
    dragStartPos = focusPos;
    vel = 0;
  });

  const onWinMove = (e) => {
    if (!isDragging) return;
    const m = metrics();
    const dx = e.clientX - dragStartX;
    if (!dragMoved && Math.abs(dx) <= 12) return;
    dragMoved = true;
    focusPos = Math.max(-0.3, Math.min(items.length - 0.7, dragStartPos - dx / m.pace));
    const now = performance.now();
    const dt = Math.max(8, now - lastDragTime);
    vel = -((e.clientX - lastDragX) / m.pace) * (16 / dt);
    lastDragX = e.clientX;
    lastDragTime = now;
    layout();
  };

  const onWinUp = (e) => {
    if (!isDragging) return;
    isDragging = false;
    if (dragMoved) {
      targetPos = Math.max(0, Math.min(items.length - 1, Math.round(focusPos + vel * 1.6)));
      scheduleAnim();
    } else if (items.length) {
      const active = wrapIndex(focusPos);
      let hitIdx = -1;
      let bestDist = Infinity;
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (r.width > 0 && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          const ad = Math.abs(i - focusPos);
          if (ad < bestDist) {
            bestDist = ad;
            hitIdx = i;
          }
        }
      }
      if (hitIdx >= 0 && hitIdx !== active) {
        goTo(hitIdx);
      }
    }
    window.setTimeout(() => { dragMoved = false; }, 50);
  };

  window.addEventListener('pointermove', onWinMove);
  window.addEventListener('pointerup', onWinUp);

  let wheelAccum = 0;
  let lastWheelStep = 0;
  stageEl.addEventListener('wheel', (e) => {
    if (!items.length) return;
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(raw) < 2) return;
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheelStep < 140) return;
    wheelAccum += raw;
    if (Math.abs(wheelAccum) >= 95) {
      if (wheelAccum > 0) next();
      else previous();
      wheelAccum = 0;
      lastWheelStep = now;
    }
  }, { passive: false });

  function setVisible(show) {
    layerEl.classList.toggle('is-visible', Boolean(show));
    layerEl.setAttribute('aria-hidden', String(!show));
    if (show) layout();
  }

  function destroy() {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('pointermove', onWinMove);
    window.removeEventListener('pointerup', onWinUp);
  }

  function setMode(mode) {
    viewMode = mode === 'gallery' ? 'gallery' : 'coverflow';
    stageEl.classList.toggle('is-gallery-mode', viewMode === 'gallery');
    layout();
  }

  return { render, setVisible, setFocus: goTo, next, previous, goTo, setMode, destroy };
}
