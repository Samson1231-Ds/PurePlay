import { buildPlainSleeveSVG } from './data.js';

const FALLBACK_SPINES = [
  { card: '#a5f3fc', onCard: '#0b0b0d', deep: '#164e63' },
  { card: '#fde68a', onCard: '#0b0b0d', deep: '#713f12' },
  { card: '#991b1b', onCard: '#ffffff', deep: '#450a0a' },
  { card: '#bae6fd', onCard: '#0b0b0d', deep: '#0c4a6e' },
  { card: '#e7e5e4', onCard: '#0b0b0d', deep: '#292524' },
  { card: '#6d28d9', onCard: '#ffffff', deep: '#2e1065' },
  { card: '#f9a8d4', onCard: '#0b0b0d', deep: '#831843' },
  { card: '#38bdf8', onCard: '#0b0b0d', deep: '#075985' }
];

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function fmtDur(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Continuous Record Shelf with Flip-to-View Album Songs
export function createRecordShelf(mountEl, { onPlayAlbum, onPlayTrack, onOpenAlbum, onFocusChange } = {}) {
  if (!mountEl) return { render() {}, jumpToYear() {}, destroy() {} };

  let albums = [];
  let spines = [];
  let lefts = [];
  let nodes = [];
  let pos = 0;
  let targetPos = 0;
  let rafId = 0;
  let lastStepTime = 0;
  let isDragging = false;
  let dragStartX = 0;
  let dragStartPos = 0;
  let dragMoved = false;
  let lastFocusedIdx = -1;

  const SPINE_GAP = 6;
  let OPEN_HEIGHT = 510;
  let SPINE_HEIGHT = 451;
  let OPEN_WIDTH = 340;

  mountEl.innerHTML = '';
  const track = document.createElement('div');
  track.className = 'rs-track';
  mountEl.appendChild(track);

  const clampPos = (p) => Math.max(0, Math.min(Math.max(0, albums.length - 1), p));

  function layout() {
    const n = albums.length;
    if (!n || !nodes.length) return;
    const width = mountEl.clientWidth || 960;
    const stageH = mountEl.clientHeight || 532;
    OPEN_HEIGHT = Math.max(330, Math.min(510, stageH - 18));
    SPINE_HEIGHT = Math.round(OPEN_HEIGHT * 0.884);
    OPEN_WIDTH = Math.round(340 * (OPEN_HEIGHT / 510));
    const floor = Math.floor(pos);

    const affected = [];
    for (let i = floor - 1; i <= floor + 2; i++) {
      if (i >= 0 && i < n) {
        const open = Math.min(Math.max(1 - Math.abs(i - pos), 0), 1);
        if (open > 0) affected.push([i, (OPEN_WIDTH - spines[i]) * open, open]);
      }
    }

    const extraAt = (idx) => affected.find(([i]) => i === idx)?.[1] || 0;
    const openAt = (idx) => affected.find(([i]) => i === idx)?.[2] || 0;
    const extraBefore = (idx) => {
      let sum = 0;
      for (const [i, ex] of affected) if (i < idx) sum += ex;
      return sum;
    };
    const centerAt = (idx) => lefts[idx] + extraBefore(idx) + (spines[idx] + extraAt(idx)) / 2;

    let anchor = 0;
    if (n === 1) {
      anchor = centerAt(0);
    } else {
      const lo = Math.min(Math.max(floor, 0), n - 2);
      const a = centerAt(lo);
      const b = centerAt(lo + 1);
      anchor = a + (b - a) * (pos - lo);
    }
    const anchorRatio = pos < 1.5 ? 0.42 + Math.min(1, pos / 1.5) * 0.08 : 0.5;
    const shift = width * anchorRatio - anchor;

    for (let i = 0; i < n; i++) {
      const node = nodes[i];
      const o = openAt(i);
      const w = spines[i] + extraAt(i);
      const h = SPINE_HEIGHT + (OPEN_HEIGHT - SPINE_HEIGHT) * o;
      const x = lefts[i] + extraBefore(i) + shift;
      const y = (OPEN_HEIGHT - h) / 2;

      if (x + w < -160 || x > width + 160) {
        node.style.visibility = 'hidden';
        continue;
      }
      node.style.visibility = 'visible';
      node.style.width = `${w.toFixed(1)}px`;
      node.style.height = `${h.toFixed(1)}px`;
      node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      node.style.zIndex = String(Math.round(10 + o * 50));

      const spineView = node.firstElementChild;
      const openView = node.lastElementChild;
      if (spineView) spineView.style.opacity = String(Math.max(0, 1 - o * 2.4).toFixed(2));
      if (openView) {
        openView.style.opacity = String(Math.max(0, (o - 0.18) / 0.82).toFixed(2));
        openView.style.pointerEvents = o > 0.55 ? 'auto' : 'none';
      }
      const isOpen = o > 0.65;
      node.classList.toggle('is-open', isOpen);
      if (!isOpen) {
        openView?.classList.remove('is-flipped');
      }
    }

    const activeIdx = Math.round(clampPos(pos));
    if (activeIdx !== lastFocusedIdx && albums[activeIdx]) {
      lastFocusedIdx = activeIdx;
      if (typeof onFocusChange === 'function') onFocusChange(albums[activeIdx], activeIdx);
    }
  }

  function step(now = performance.now()) {
    rafId = 0;
    if (isDragging) return;
    const dt = lastStepTime ? Math.min(0.06, (now - lastStepTime) / 1000) : 0.016;
    lastStepTime = now;
    const diff = targetPos - pos;
    if (Math.abs(diff) > 0.003) {
      const alpha = 1 - Math.exp(-18 * dt);
      pos += diff * alpha;
      layout();
      rafId = requestAnimationFrame(step);
    } else {
      pos = targetPos;
      lastStepTime = 0;
      layout();
    }
  }

  function schedule() {
    if (!rafId) {
      lastStepTime = performance.now();
      rafId = requestAnimationFrame(step);
    }
  }

  function goTo(idx) {
    if (!albums.length) return;
    targetPos = clampPos(idx);
    schedule();
  }

  function render(nextAlbums = [], { colors = {}, coverFor } = {}) {
    albums = nextAlbums;
    spines = [];
    lefts = [];
    nodes = [];
    track.innerHTML = '';
    lastFocusedIdx = -1;

    let x = 0;
    albums.forEach(([key, list], idx) => {
      const f = list[0];
      const sw = 46 + Math.min(24, list.length * 6);
      spines.push(sw);
      lefts.push(x);
      x += sw + SPINE_GAP;

      const cov = coverFor ? coverFor(f) : (f.coverUrl || buildPlainSleeveSVG(f.album, f.artist));
      const pal = colors[f.coverUrl || f.coverPath] || FALLBACK_SPINES[idx % FALLBACK_SPINES.length];

      const card = document.createElement('div');
      card.className = 'rs-record';
      card.dataset.idx = String(idx);
      card.dataset.year = f.year || '';

      const tracksHtml = list.map((t, ti) => `
        <button type="button" class="rs-back-row" data-back-tidx="${ti}">
          <span class="rs-back-num">${ti + 1}</span>
          <span class="rs-back-title">${esc(t.title)}</span>
          <span class="rs-back-dur">${fmtDur(t.durationSec)}</span>
        </button>
      `).join('');

      card.innerHTML = `
        <div class="rs-spine" style="background:${pal.card};color:${pal.onCard}">
          <div class="spine-text">${esc(f.album)} <span>${esc(f.artist)}</span></div>
          <img class="spine-thumb" src="${esc(cov)}" alt="" loading="lazy" />
        </div>
        <div class="rs-open">
          <div class="rs-flip-inner">
            <div class="rs-front" style="background:${pal.card};color:${pal.onCard}">
              <img class="rs-front-cover" src="${esc(cov)}" alt="" loading="lazy" />
              <div class="rs-open-meta">
                <div class="spine-exp-title">${esc(f.album)}</div>
                <div class="spine-exp-sub">${esc(f.artist)}${f.year ? ` · ${esc(f.year)}` : ''}</div>
                <div class="spine-exp-actions">
                  <button type="button" class="spine-exp-play" aria-label="Play album">
                    <svg viewBox="0 0 24 24" fill="currentColor" width="16" height="16"><path d="M8 5v14l11-7z"/></svg>
                  </button>
                  <button type="button" class="spine-exp-more" title="Open Album Details">···</button>
                  <span class="rs-hint">Click: flip tracks</span>
                </div>
              </div>
            </div>
            <div class="rs-back" style="background:${pal.card};color:${pal.onCard}">
              <div class="rs-back-head">
                <div>
                  <div class="rs-back-album">${esc(f.album)}</div>
                  <div class="rs-back-sub">${esc(f.artist)} · ${list.length} ${list.length === 1 ? 'track' : 'tracks'}</div>
                </div>
                <button type="button" class="spine-exp-more rs-flip-back" title="Flip back">↻</button>
              </div>
              <div class="rs-back-list">${tracksHtml}</div>
            </div>
          </div>
        </div>
      `;

      const openEl = card.querySelector('.rs-open');

      card.addEventListener('click', (e) => {
        if (dragMoved) return;
        if (e.target.closest('.spine-exp-play')) {
          e.stopPropagation();
          if (typeof onPlayAlbum === 'function') onPlayAlbum(list);
          return;
        }
        if (e.target.closest('.rs-flip-back')) {
          e.stopPropagation();
          openEl.classList.remove('is-flipped');
          return;
        }
        if (e.target.closest('.spine-exp-more')) {
          e.stopPropagation();
          if (typeof onOpenAlbum === 'function') onOpenAlbum(list, pal);
          return;
        }
        const backRow = e.target.closest('[data-back-tidx]');
        if (backRow) {
          e.stopPropagation();
          const ti = Number(backRow.dataset.backTidx);
          if (typeof onPlayTrack === 'function') onPlayTrack(list, ti);
          return;
        }
        if (Math.abs(idx - pos) > 0.45) {
          goTo(idx);
          return;
        }
        openEl.classList.toggle('is-flipped');
      });

      track.appendChild(card);
      nodes.push(card);
    });

    pos = clampPos(pos);
    targetPos = pos;
    layout();
  }

  mountEl.addEventListener('pointerdown', (e) => {
    if (!albums.length || e.target.closest('.rs-back-list')) return;
    isDragging = true;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartPos = pos;
  });

  window.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    if (Math.abs(dx) > 5) dragMoved = true;
    pos = Math.max(-0.25, Math.min(albums.length - 0.75, dragStartPos - dx / 115));
    layout();
  });

  window.addEventListener('pointerup', () => {
    if (!isDragging) return;
    isDragging = false;
    if (dragMoved) {
      targetPos = clampPos(Math.round(pos));
      schedule();
    }
    setTimeout(() => { dragMoved = false; }, 40);
  });

  let wheelSnapTimer = null;
  mountEl.addEventListener('wheel', (e) => {
    if (!albums.length || e.target.closest('.rs-back-list')) return;
    const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(raw) < 2) return;
    e.preventDefault();
    targetPos = clampPos(targetPos + raw / 140);
    schedule();
    clearTimeout(wheelSnapTimer);
    wheelSnapTimer = setTimeout(() => {
      targetPos = clampPos(Math.round(targetPos));
      schedule();
    }, 65);
  }, { passive: false });

  window.addEventListener('resize', layout);

  return {
    render,
    goTo,
    jumpToYear(year) {
      const idx = albums.findIndex(([, list]) => String(list[0]?.year || '') === String(year));
      if (idx >= 0) goTo(idx);
    },
    jumpToLetter(letter) {
      const ch = String(letter || '').toUpperCase();
      const idx = albums.findIndex(([, list]) => {
        const first = String(list[0]?.album || '#').trim().charAt(0).toUpperCase();
        return (/[A-Z]/.test(first) ? first : '#') === ch;
      });
      if (idx >= 0) goTo(idx);
    },
    destroy() {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', layout);
    }
  };
}
