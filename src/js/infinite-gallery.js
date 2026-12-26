// Vanilla ES Module port of @reactbits-starter/infinite-gallery-tw (3D Spatial Infinite Gallery)
import { buildPlainSleeveSVG } from './data.js';

export function createInfiniteGallery(container, options = {}) {
  if (!container) return { setItems() {}, resize() {}, destroy() {} };

  let items = Array.isArray(options.items) ? [...options.items] : [];
  const onSelectTrack = options.onSelectTrack;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  const CFG = {
    density: 6,
    imageSize: 12,
    cellSize: 100,
    fogNear: 90,
    fogFar: 300,
    imageRadius: 0.06,
    focusDim: 0.65,
    hoverClarity: 1.0,
    driftAmount: 1.0,
    friction: 0.93,
    dragSpeed: 1.0,
    autoZoom: true,
    autoZoomSpeed: 0.35
  };

  let camX = 0;
  let camY = 0;
  let camZ = 40;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  let mouseX = 0;
  let mouseY = 0;
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;
  let focusedIdx = null;
  let rafId = 0;
  let destroyed = false;

  container.innerHTML = '';
  const stage = document.createElement('div');
  stage.className = 'infinite-gallery-stage';
  stage.tabIndex = 0;
  stage.setAttribute('role', 'region');
  stage.setAttribute('aria-label', 'Infinite gallery. Drag to pan, scroll to fly, click an item to focus.');

  const focusHud = document.createElement('div');
  focusHud.className = 'infinite-gallery-hud';
  focusHud.innerHTML = `
    <div class="infinite-gallery-hud-meta">
      <strong class="infinite-gallery-hud-title">Infinite Gallery</strong>
      <span class="infinite-gallery-hud-sub"></span>
    </div>
    <div class="infinite-gallery-hud-actions" hidden>
      <button type="button" class="pill-white infinite-gallery-play-btn">Play</button>
      <button type="button" class="pill-ghost infinite-gallery-back-btn">Back</button>
    </div>
  `;

  container.append(stage, focusHud);

  const hudTitle = focusHud.querySelector('.infinite-gallery-hud-title');
  const hudSub = focusHud.querySelector('.infinite-gallery-hud-sub');
  const hudActions = focusHud.querySelector('.infinite-gallery-hud-actions');
  const hudPlayBtn = focusHud.querySelector('.infinite-gallery-play-btn');
  const hudBackBtn = focusHud.querySelector('.infinite-gallery-back-btn');

  let planes = [];

  function hash3(ix, iy, iz, slot) {
    let h = (ix * 374761393 + iy * 668265263 + iz * 2147483647 + slot * 1274126177) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  }

  function buildWorld() {
    stage.innerHTML = '';
    planes = [];
    if (!items.length) return;

    let idx = 0;
    for (let cx = -1; cx <= 1; cx++) {
      for (let cy = -1; cy <= 1; cy++) {
        for (let cz = -2; cz <= 1; cz++) {
          for (let s = 0; s < CFG.density; s++) {
            const track = items[idx % items.length];
            const rx = (hash3(cx, cy, cz, s * 3) - 0.5) * CFG.cellSize * 0.92;
            const ry = (hash3(cx, cy, cz, s * 3 + 1) - 0.5) * CFG.cellSize * 0.92;
            const rz = (hash3(cx, cy, cz, s * 3 + 2) - 0.5) * CFG.cellSize * 0.92;
            const wx = cx * CFG.cellSize + rx;
            const wy = cy * CFG.cellSize + ry;
            const wz = cz * CFG.cellSize + rz;
            const sizeScale = 0.72 + hash3(cx, cy, cz, s * 5) * 0.62;

            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'infinite-gallery-plane';
            card.setAttribute('aria-label', `${track.track || track.title || 'Album'} by ${track.artist || ''}`);
            if (track.img) {
              const img = document.createElement('img');
              img.src = track.img;
              img.alt = track.track || track.title || '';
              img.loading = 'lazy';
              img.draggable = false;
              img.onerror = () => {
                img.onerror = null;
                img.src = buildPlainSleeveSVG(track.title || '', track.artist || '');
              };
              card.appendChild(img);
            } else {
              const img = document.createElement('img');
              img.src = buildPlainSleeveSVG(track.title || '', track.artist || '');
              img.alt = track.track || track.title || '';
              img.draggable = false;
              card.appendChild(img);
            }

            const planeIdx = planes.length;
            card.addEventListener('pointerenter', () => {
              card.classList.add('is-hovered');
              if (focusedIdx === null) {
                hudTitle.textContent = track.track || track.title || 'Untitled';
                hudSub.textContent = `${track.artist || ''}`;
              }
            });
            card.addEventListener('pointerleave', () => {
              card.classList.remove('is-hovered');
            });
            card.addEventListener('click', (e) => {
              e.stopPropagation();
              if (moved) return;
              if (focusedIdx === planeIdx) {
                if (typeof onSelectTrack === 'function') onSelectTrack(track, items);
              } else {
                focusPlane(planeIdx);
              }
            });

            stage.appendChild(card);
            planes.push({ el: card, wx, wy, wz, sizeScale, track });
            idx++;
          }
        }
      }
    }
    project();
  }

  function focusPlane(planeIdx) {
    focusedIdx = planeIdx;
    const p = planes[planeIdx];
    if (!p) return;
    hudTitle.textContent = p.track.track || p.track.title || 'Untitled';
    hudSub.textContent = `${p.track.artist || 'Unknown Artist'} · Click again to play`;
    hudActions.hidden = false;
    vx = 0;
    vy = 0;
    vz = 0;
    mouseX = 0;
    mouseY = 0;
    const spanZ = CFG.cellSize * 4;
    camX = p.wx;
    camY = p.wy;
    camZ = p.wz + 26 - spanZ * 0.28;
    project();
  }

  function clearFocus() {
    focusedIdx = null;
    hudActions.hidden = true;
    hudTitle.textContent = 'Infinite Gallery';
    hudSub.textContent = '';
    project();
  }

  if (hudPlayBtn) {
    hudPlayBtn.addEventListener('click', () => {
      const p = focusedIdx !== null ? planes[focusedIdx] : null;
      if (p && typeof onSelectTrack === 'function') onSelectTrack(p.track, items);
    });
  }
  if (hudBackBtn) {
    hudBackBtn.addEventListener('click', clearFocus);
  }

  const wrapCoord = (val, span) => {
    const half = span * 0.5;
    return ((((val + half) % span) + span) % span) - half;
  };

  function project() {
    if (destroyed) return;
    const w = stage.clientWidth || window.innerWidth || 800;
    const h = stage.clientHeight || window.innerHeight || 540;
    const fov = Math.min(w, h) * 0.92;
    const spanX = CFG.cellSize * 3;
    const spanY = CFG.cellSize * 3;
    const spanZ = CFG.cellSize * 4;

    const driftX = reduced ? 0 : mouseX * CFG.driftAmount;
    const driftY = reduced ? 0 : mouseY * CFG.driftAmount;

    planes.forEach((p, idx) => {
      const dx = wrapCoord(p.wx - camX - driftX, spanX);
      const dy = wrapCoord(p.wy - camY - driftY, spanY);
      const dz = wrapCoord(camZ - p.wz, spanZ) + spanZ * 0.28;

      if (dz <= 8 || dz > CFG.fogFar) {
        p.el.style.opacity = '0';
        p.el.style.pointerEvents = 'none';
        return;
      }

      const scale = fov / dz;
      const px = w * 0.5 + dx * scale;
      const py = h * 0.5 + dy * scale;
      const baseSize = CFG.imageSize * p.sizeScale * scale * 0.85;

      if (px < -baseSize || px > w + baseSize || py < -baseSize || py > h + baseSize) {
        p.el.style.opacity = '0';
        p.el.style.pointerEvents = 'none';
        return;
      }

      let fogAlpha = 1;
      if (dz > CFG.fogNear) {
        fogAlpha = Math.max(0, 1 - (dz - CFG.fogNear) / (CFG.fogFar - CFG.fogNear));
      }
      if (focusedIdx !== null && focusedIdx !== idx) {
        fogAlpha *= 1 - CFG.focusDim;
      }

      const isFocused = focusedIdx === idx;
      const maxFocusSize = Math.min(Math.round(Math.min(w, h) * 0.72), 620);
      const clampedSize = isFocused
        ? Math.min(maxFocusSize, Math.max(360, baseSize))
        : Math.min(340, Math.max(28, baseSize));
      const isHovered = p.el.classList.contains('is-hovered');
      if (isHovered && CFG.hoverClarity > 0) {
        fogAlpha = fogAlpha + (1 - fogAlpha) * CFG.hoverClarity;
      }
      if (isFocused) {
        fogAlpha = 1;
        p.el.style.zIndex = '1150';
      } else {
        p.el.style.zIndex = String(Math.round(1000 - dz));
      }
      p.el.style.width = `${clampedSize.toFixed(1)}px`;
      p.el.style.height = `${clampedSize.toFixed(1)}px`;
      p.el.style.borderRadius = `${Math.max(4, Math.round(clampedSize * 0.5 * CFG.imageRadius))}px`;
      p.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -50%)`;
      p.el.style.opacity = fogAlpha.toFixed(3);
      p.el.style.pointerEvents = fogAlpha > 0.05 ? 'auto' : 'none';
      p.el.classList.toggle('is-focused', isFocused);
    });
  }

  function tick() {
    rafId = 0;
    if (destroyed || document.hidden) return;
    if (!dragging) {
      if (CFG.autoZoom && focusedIdx === null && !reduced) {
        camZ -= CFG.autoZoomSpeed;
      }
      camX += vx;
      camY += vy;
      camZ += vz;
      vx *= CFG.friction;
      vy *= CFG.friction;
      vz *= CFG.friction;
      project();
      const stillMoving = Math.abs(vx) > 0.01 || Math.abs(vy) > 0.01 || Math.abs(vz) > 0.01;
      const keepFlythrough = CFG.autoZoom && focusedIdx === null && !reduced && container.offsetParent !== null;
      if (stillMoving || keepFlythrough) {
        rafId = requestAnimationFrame(tick);
      }
    }
  }

  function kick() {
    if (!destroyed && !rafId) rafId = requestAnimationFrame(tick);
  }

  const onPointerMove = (e) => {
    const rect = stage.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      mouseX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      mouseY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    }
    if (!dragging) {
      if (!rafId && rect.width > 0 && container.offsetParent !== null) project();
      return;
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    if (Math.hypot(dx, dy) > 4) moved = true;
    vx = -dx * 0.16 * CFG.dragSpeed;
    vy = -dy * 0.16 * CFG.dragSpeed;
    camX += vx;
    camY += vy;
    lastX = e.clientX;
    lastY = e.clientY;
    project();
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    stage.classList.remove('is-grabbing');
    kick();
  };

  stage.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = false;
    lastX = e.clientX;
    lastY = e.clientY;
    stage.classList.add('is-grabbing');
  });

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);

  stage.addEventListener('click', () => {
    if (!moved && focusedIdx !== null) clearFocus();
  });

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    vz -= e.deltaY * 0.12 * CFG.dragSpeed;
    kick();
  }, { passive: false });

  stage.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && focusedIdx !== null) clearFocus();
    if (e.key === 'ArrowLeft') { vx -= 2.4; kick(); }
    if (e.key === 'ArrowRight') { vx += 2.4; kick(); }
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { vz -= 3.2; kick(); }
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { vz += 3.2; kick(); }
  });

  function setItems(nextItems) {
    items = Array.isArray(nextItems) ? [...nextItems] : [];
    buildWorld();
  }

  function resize() {
    project();
    kick();
  }

  function destroy() {
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    container.innerHTML = '';
  }

  buildWorld();
  kick();
  return { setItems, resize, destroy };
}
