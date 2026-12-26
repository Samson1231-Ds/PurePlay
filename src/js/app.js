import gsap from 'gsap';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { apiInvoke as invoke, apiListen as listen, coverSrc } from './api.js';
import { initSmoothScroll, animateViewReveal, animateFromOrigin, animatePopoverOpen, animateHeartPop, animateToast, animateCardsStagger } from './motion.js';
import { createAlbumRail } from './album-rail.js';
import { createDiscCascadeCarousel } from './disc-cascade.js';
import { createInfiniteGallery } from './infinite-gallery.js';
import { createCurvedCarousel, createFerrisWheelGallery, createGlobeGallery } from './spatial-modes.js';
import { createFlexCarousel } from './flex-carousel.js';
import { createTurntable3D } from './turntable-3d.js';
import { createRecordShelf } from './record-shelf.js';
import { createShredder } from './shredder.js';
import { buildPlainSleeveSVG } from './data.js';

initSmoothScroll();

const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const EQ_PRESETS = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  rock: [4, 3, 1.5, 0, -1, 0, 2, 3.5, 4, 4],
  pop: [-1, 1.5, 3.5, 4, 2.5, 0, -1, 1, 2, 2.5],
  jazz: [3, 2, 1, 2, -1.5, -1.5, 0, 1.5, 3, 3.5],
  classical: [4, 3, 2, 1, -1, -1, 0, 2, 3.5, 4],
  bass: [6, 5, 3.5, 2, 0.5, 0, 0, 0, 0, 0],
  vocal: [-2, -1.5, 0, 2, 4, 4.5, 3, 1, 0, -1]
};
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

const HEART_OUTLINE = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M8 13.333 C8 13.333 2 9.733 2 5.933 C2 4.133 3.4 2.667 5.133 2.667 C6.4 2.667 7.467 3.4 8 4.533 C8.533 3.4 9.6 2.667 10.867 2.667 C12.6 2.667 14 4.133 14 5.933 C14 9.733 8 13.333 8 13.333 Z"/></svg>';
const HEART_FILLED = '<svg viewBox="0 0 16 16" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M8 13.333 C8 13.333 2 9.733 2 5.933 C2 4.133 3.4 2.667 5.133 2.667 C6.4 2.667 7.467 3.4 8 4.533 C8.533 3.4 9.6 2.667 10.867 2.667 C12.6 2.667 14 4.133 14 5.933 C14 9.733 8 13.333 8 13.333 Z"/></svg>';

const state = {
  allTracks: [],
  tracks: [],
  activeSource: localStorage.getItem('ypm_music_source') || 'all',
  colors: {},
  likedIds: new Set(),
  playlists: [],
  queue: [],
  queueIndex: -1,
  settings: {},
  shuffle: false,
  repeat: 'off',
  mutedPrevVol: 85,
  player: { playing: false, paused: true, timePos: 0, duration: 0, volume: 85, mpvReady: false },
  nav: 'library',
  libTab: 'songs',
  songSort: 'album',
  albumSort: 'year',
  playlistFilter: 'all',
  searchTab: 'all',
  pluginsTab: 'installed',
  pluginsData: null,
  driveTracks: [],
  cfOpen: false,
  cfMode: 'songs',
  cfSpatial: 'default',
  npOpen: false,
  npTab: 'lyrics',
  npVisual: 'sleeve',
  query: '',
  lyrics: [],
  activeLyricIdx: -1
};

let albumRail = null;
let discCascade = null;
let infiniteGallery = null;
let spatialCtrl = null;
let likedFlexCtrl = null;
let turntable3d = null;
let recordShelfCtrl = null;
let queueShredder = null;
let toastTimer = null;

const els = {
  viewLibrary: document.getElementById('viewLibrary'),
  viewDetail: document.getElementById('viewDetail'),
  viewSearch: document.getElementById('viewSearch'),
  viewSettings: document.getElementById('viewSettings'),
  libSongCount: document.getElementById('libSongCount'),
  libAlbumCount: document.getElementById('libAlbumCount'),
  libFolderCount: document.getElementById('libFolderCount'),
  libPlaylistCount: document.getElementById('libPlaylistCount'),
  libArtistCount: document.getElementById('libArtistCount'),
  foldersGrid: document.getElementById('foldersGrid'),
  songsSortBar: document.getElementById('songsSortBar'),
  albumsSortBar: document.getElementById('albumsSortBar'),
  playlistsFilterBar: document.getElementById('playlistsFilterBar'),
  songsListMount: document.getElementById('songsListMount'),
  azScrubber: document.getElementById('azScrubber'),
  recordShelf: document.getElementById('recordShelf'),
  shelfRuler: document.getElementById('shelfRuler'),
  shelfPointer: document.getElementById('shelfPointer'),
  libPlaylistsMount: document.getElementById('libPlaylistsMount'),
  artistsGrid: document.getElementById('artistsGrid'),
  albumRailMount: document.getElementById('albumRailMount'),
  searchInput: document.getElementById('searchInput'),
  searchClearBtn: document.getElementById('searchClearBtn'),
  searchResultsList: document.getElementById('searchResultsList'),
  srSongCount: document.getElementById('srSongCount'),
  srAlbumCount: document.getElementById('srAlbumCount'),
  srArtistCount: document.getElementById('srArtistCount'),
  coverflowOverlay: document.getElementById('coverflowOverlay'),
  cfSongCount: document.getElementById('cfSongCount'),
  cfAlbumCount: document.getElementById('cfAlbumCount'),
  cfPlaylistCount: document.getElementById('cfPlaylistCount'),
  cfArtistCount: document.getElementById('cfArtistCount'),
  nowPlayingOverlay: document.getElementById('nowPlayingOverlay'),
  npAlbumLine: document.getElementById('npAlbumLine'),
  npCodecBadge: document.getElementById('npCodecBadge'),
  npTitle: document.getElementById('npTitle'),
  npLikeBtn: document.getElementById('npLikeBtn'),
  npArtist: document.getElementById('npArtist'),
  npCoverImg: document.getElementById('npCoverImg'),
  npVinylGlowImg: document.getElementById('npVinylGlowImg'),
  npTurntableImg: document.getElementById('npTurntableImg'),
  npRightStage: document.getElementById('npRightStage'),
  npVinylGlow: document.getElementById('npVinylGlow'),
  npVinylGlowWrap: document.getElementById('npVinylGlowWrap'),
  npTurntableWrap: document.getElementById('npTurntableWrap'),
  npTurntable3dWrap: document.getElementById('npTurntable3dWrap'),
  npLyricsPane: document.getElementById('npLyricsPane'),
  npQueuePane: document.getElementById('npQueuePane'),
  barCover: document.getElementById('barCover'),
  barTitle: document.getElementById('barTitle'),
  barArtist: document.getElementById('barArtist'),
  dockLikeBtn: document.getElementById('dockLikeBtn'),
  shuffleBtn: document.getElementById('shuffleBtn'),
  repeatBtn: document.getElementById('repeatBtn'),
  playBtn: document.getElementById('playBtn'),
  playIconSvg: document.getElementById('playIconSvg'),
  timeCur: document.getElementById('timeCur'),
  timeDur: document.getElementById('timeDur'),
  dockProgressPill: document.getElementById('dockProgressPill'),
  dockProgressFill: document.getElementById('dockProgressFill'),
  dockSeekTooltip: document.getElementById('dockSeekTooltip'),
  volumeSlider: document.getElementById('volumeSlider'),
  mpvStatusBadge: document.getElementById('mpvStatusBadge'),
  playlistModal: document.getElementById('playlistModal'),
  playlistModalTitle: document.getElementById('playlistModalTitle'),
  playlistModalBody: document.getElementById('playlistModalBody'),
  clearCacheModal: document.getElementById('clearCacheModal'),
  ypmToast: document.getElementById('ypmToast')
};

const defaultCover = buildPlainSleeveSVG('PurePlay', 'Local');
els.npCoverImg.src = defaultCover;
els.barCover.src = defaultCover;

function coverFor(track) {
  if (track?.coverPath) return coverSrc(track.coverPath);
  if (track?.coverUrl) return coverSrc(track.coverUrl);
  return buildPlainSleeveSVG(track?.album || 'Vinyl', track?.artist || 'Local');
}

function colorKey(track) {
  return track?.coverUrl || track?.coverPath || '';
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function fmtTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fmtRelativeDate(ms) {
  if (!ms) return '';
  const days = Math.floor((Date.now() - ms) / 86400000);
  if (days <= 0) return 'today';
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

function fmtCount(n, unit) {
  return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

function fmtMonthYear(ms) {
  if (!ms) return 'Earlier';
  return new Date(ms).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function showToast(msg) {
  els.ypmToast.textContent = msg;
  els.ypmToast.hidden = false;
  animateToast(els.ypmToast);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.ypmToast.hidden = true; }, 2200);
}

function currentTrack() {
  return state.queue[state.queueIndex] || null;
}

function groupAlbums(tracks) {
  const map = new Map();
  for (const t of tracks) {
    const k = `${t.album}|||${t.artist}`;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  return Array.from(map.entries());
}

function groupArtists(tracks) {
  const map = new Map();
  for (const t of tracks) {
    const names = Array.isArray(t.artists) && t.artists.length ? t.artists : [t.artist || 'Local Artist'];
    for (const name of names) {
      if (!map.has(name)) map.set(name, []);
      map.get(name).push(t);
    }
  }
  return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

function groupFolders(tracks) {
  const map = new Map();
  for (const t of tracks) {
    const name = t.folderName || 'Music';
    if (!map.has(name)) map.set(name, []);
    map.get(name).push(t);
  }
  return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h * 360, s, l];
}

function yesplayPaletteFromRgb(r, g, b) {
  const [h, sat, l] = rgbToHsl(r, g, b);
  const colorful = sat > 0.10;
  const s = colorful ? Math.min(0.92, Math.max(sat * 1.25, 0.54)) : 0;
  const deepL = colorful ? 0.36 : 0.22;
  const deeperL = colorful ? 0.24 : 0.15;
  const cardL = Math.min(Math.max(l, 0.38), 0.78);
  const card = `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(cardL * 100)}%)`;
  const deep = `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(deepL * 100)}%)`;
  const deeper = `hsl(${Math.round(h)}, ${Math.round(s * 100)}%, ${Math.round(deeperL * 100)}%)`;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const onCard = lum > 0.48 ? '#0b0b0d' : '#ffffff';
  const onDeep = deepL > 0.52 ? '#111114' : '#ffffff';
  const onDeepDim = deepL > 0.52 ? 'rgba(17,17,20,0.68)' : 'rgba(255,255,255,0.72)';
  const onDeepChip = deepL > 0.52 ? 'rgba(17,17,20,0.12)' : 'rgba(255,255,255,0.16)';
  return { card, onCard, deep, deeper, onDeep, onDeepDim, onDeepChip, v: 5 };
}

function parseRgbString(str) {
  const m = String(str || '').match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/i);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function resolveTone(pal) {
  if (!pal) return null;
  const rgb = parseRgbString(pal.card);
  if (rgb) return yesplayPaletteFromRgb(rgb[0], rgb[1], rgb[2]);
  return pal;
}

// Adaptive-Backgrounds.js dominant color histogram extractor
function extractCoverPalette(imgUrl) {
  return new Promise((resolve) => {
    if (!imgUrl) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = 32; c.height = 32;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, 32, 32);
        const data = ctx.getImageData(0, 0, 32, 32).data;
        const colorCounts = new Map();
        const fallbackCounts = new Map();

        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 180) continue;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          const qr = Math.min(248, Math.round(r / 8) * 8);
          const qg = Math.min(248, Math.round(g / 8) * 8);
          const qb = Math.min(248, Math.round(b / 8) * 8);
          const key = `${qr},${qg},${qb}`;
          fallbackCounts.set(key, (fallbackCounts.get(key) || 0) + 1);
          // Exclude near-white, near-black, and flat grey (adaptive-backgrounds exclude rule)
          if (r > 236 && g > 236 && b > 236) continue;
          if (r < 18 && g < 18 && b < 18) continue;
          const max = Math.max(r, g, b), min = Math.min(r, g, b);
          if (max - min < 22) continue;
          colorCounts.set(key, (colorCounts.get(key) || 0) + 1);
        }

        const source = colorCounts.size ? colorCounts : fallbackCounts;
        if (!source.size) return resolve(null);
        let bestKey = '';
        let bestCount = -1;
        for (const [k, count] of source.entries()) {
          if (count > bestCount) { bestCount = count; bestKey = k; }
        }
        const [br, bg, bb] = bestKey.split(',').map(Number);
        resolve(yesplayPaletteFromRgb(br, bg, bb));
      } catch (_) {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imgUrl;
  });
}

async function hydrateMissingColors(tracks) {
  const patch = {};
  for (const t of tracks) {
    const key = colorKey(t);
    if (!key || state.colors[key]) continue;
    const pal = await extractCoverPalette(coverFor(t));
    if (pal) {
      state.colors[key] = pal;
      patch[key] = pal;
    }
  }
  if (Object.keys(patch).length) {
    invoke('save_colors', { colors: patch }).catch(() => {});
    renderLibrary();
  }
}

function applyUserData(ud) {
  state.likedIds = new Set(ud?.likedIds || []);
  state.playlists = Array.isArray(ud?.playlists) ? ud.playlists : [];
  syncLikeButtons();
}

async function toggleLikeTrack(trackId) {
  if (!trackId) return;
  const ud = await invoke('toggle_like', { trackId, liked: null });
  applyUserData(ud);
  showToast(state.likedIds.has(trackId) ? 'Added to Liked Songs' : 'Removed from Liked Songs');
  renderLibrary();
  if (state.nav === 'search') renderSearch();
  if (currentTrack()?.id === trackId) {
    animateHeartPop(els.dockLikeBtn);
    animateHeartPop(els.npLikeBtn);
  }
  document.querySelectorAll(`[data-like-id="${trackId}"]`).forEach((b) => animateHeartPop(b));
}

function syncLikeButtons() {
  const cur = currentTrack();
  const liked = cur ? state.likedIds.has(cur.id) : false;
  [els.dockLikeBtn, els.npLikeBtn].forEach((btn) => {
    if (!btn) return;
    btn.classList.toggle('is-liked', liked);
    btn.innerHTML = liked ? HEART_FILLED : HEART_OUTLINE;
  });
}

function addToQueue(track, playNext = false) {
  if (!track) return;
  if (!state.queue.length) return playQueue([track], 0);
  if (playNext) {
    state.queue.splice(state.queueIndex + 1, 0, track);
    showToast(`Playing next: ${track.title}`);
  } else {
    state.queue.push(track);
    showToast(`Added to queue: ${track.title}`);
  }
  renderQueueShredder();
}

function openAddToPlaylistModal(track) {
  els.playlistModalTitle.textContent = `Add "${track.title}" to Playlist`;
  const itemsHtml = state.playlists.map((pl) => `
    <button type="button" class="ypm-modal-item" data-add-pl="${pl.id}">
      <span>${escapeHtml(pl.name)}</span>
      <span style="opacity:0.6">${pl.trackIds.length} tracks</span>
    </button>
  `).join('');
  els.playlistModalBody.innerHTML = `
    ${itemsHtml || '<div style="color:var(--text-dim);font-size:13px">No playlists yet.</div>'}
    <button type="button" class="pill-white" id="modalNewPlBtn" style="margin-top:8px;justify-content:center">+ Create New Playlist</button>
  `;
  els.playlistModal.hidden = false;

  els.playlistModalBody.querySelectorAll('[data-add-pl]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ud = await invoke('update_playlist', { id: btn.dataset.addPl, name: null, addTrackId: track.id, removeTrackId: null });
      applyUserData(ud);
      els.playlistModal.hidden = true;
      showToast('Added to playlist');
      renderLibrary();
    });
  });

  document.getElementById('modalNewPlBtn')?.addEventListener('click', async () => {
    const name = window.prompt('Playlist name:');
    if (!name || !name.trim()) return;
    const ud = await invoke('create_playlist', { name: name.trim(), trackIds: [track.id] });
    applyUserData(ud);
    els.playlistModal.hidden = true;
    showToast(`Created "${name.trim()}"`);
    renderLibrary();
  });
}

function switchNav(name) {
  state.nav = name;
  state.npOpen = false;
  state.cfOpen = false;
  els.nowPlayingOverlay.hidden = true;
  els.coverflowOverlay.hidden = true;
  els.viewDetail.hidden = true;
  els.viewLibrary.hidden = name !== 'library' && name !== 'playlists';
  els.viewSearch.hidden = name !== 'search';
  els.viewSettings.hidden = name !== 'settings';

  if (name === 'playlists') switchLibTab('playlists');
  else if (name === 'library' && state.libTab === 'playlists') switchLibTab('songs');

  document.querySelectorAll('.rail-btn[data-nav]').forEach((b) => b.classList.toggle('is-active', b.dataset.nav === name));
  const target = name === 'search' ? els.viewSearch : name === 'settings' ? els.viewSettings : els.viewLibrary;
  animateViewReveal(target);
  if (name === 'settings') refreshStorageStats();
  if (name === 'search') setTimeout(() => els.searchInput.focus(), 50);
}

function switchLibTab(tab) {
  state.libTab = tab;
  document.querySelectorAll('[data-ltab]').forEach((b) => b.classList.toggle('is-active', b.dataset.ltab === tab));
  document.getElementById('libSongsPane').hidden = tab !== 'songs';
  document.getElementById('libAlbumsPane').hidden = tab !== 'albums';
  document.getElementById('libFoldersPane').hidden = tab !== 'folders';
  document.getElementById('libPlaylistsPane').hidden = tab !== 'playlists';
  document.getElementById('libArtistsPane').hidden = tab !== 'artists';
  renderLibrary();
  if (tab === 'folders') animateCardsStagger(els.foldersGrid, '.rare-folder-item');
  else if (tab === 'artists') animateCardsStagger(els.artistsGrid, '.artist-circle-card');
  else if (tab === 'playlists') animateCardsStagger(els.libPlaylistsMount, '.playlist-card');
}

function openDetailPage({ title, subtitle, typeLabel, cover, deepColor, solidColor, list, isArtist = false, footerNote = '', extraButtons = '', onBack }) {
  if (likedFlexCtrl) { likedFlexCtrl.destroy(); likedFlexCtrl = null; }
  els.viewLibrary.hidden = true;
  els.viewSearch.hidden = true;
  els.viewDetail.hidden = false;
  const isLiked = title === 'Liked Songs' && list.length > 0;
  const totalMin = Math.max(1, Math.round(list.reduce((a, t) => a + (t.durationSec || 0), 0) / 60));
  els.viewDetail.classList.toggle('is-solid', false);
  els.viewDetail.style.color = 'var(--text)';
  els.viewDetail.style.background = 'var(--bg)';
  const cardBg = solidColor || deepColor || 'var(--surface)';

  els.viewDetail.innerHTML = `
    <button type="button" class="back-circle" id="detailBackBtn" aria-label="Back">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><polyline points="15 18 9 12 15 6"/></svg>
    </button>
    <div class="detail-split">
      <div class="detail-left-card" style="background:${escapeHtml(cardBg)}">
        <img class="detail-left-cover${isArtist ? ' is-artist' : ''}" src="${escapeHtml(cover)}" alt="" />
        <div class="detail-type-meta">${escapeHtml(typeLabel)}</div>
        <h1 class="detail-big-title">${escapeHtml(title)}</h1>
        <div class="detail-sub-meta">${escapeHtml(subtitle)}</div>
        <div class="detail-hero-actions">
          <button type="button" class="pill-white" id="detailPlayBtn">▶ Play</button>
          <button type="button" class="detail-shuffle-circle" id="detailShuffleBtn" title="Shuffle" aria-label="Shuffle">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>
          </button>
          ${extraButtons}
        </div>
      </div>
      <div>
        ${isLiked ? '<div id="likedGalleryMount" class="liked-gallery-mount"></div>' : ''}
        <div class="detail-tracks-head">
          <h3>Tracks</h3>
          <span style="font-size:12px;color:var(--text-dim)">${fmtCount(list.length, 'track')} · ${totalMin} min</span>
        </div>
        <div class="songs-list" id="detailSongsList">
          ${list.map((t, idx) => buildSongRowHtml(t, idx + 1, { showAlbum: isArtist, showAdded: false })).join('')}
        </div>
        ${footerNote ? `<div class="detail-footer-note">${escapeHtml(footerNote)}</div>` : ''}
      </div>
    </div>
  `;
  if (isLiked) {
    const likedMount = document.getElementById('likedGalleryMount');
    if (likedMount) {
      likedFlexCtrl = createFlexCarousel(likedMount, {
        items: list.map((t) => ({ ...t, img: coverFor(t), title: t.title, track: t.title, artist: t.artist })),
        onSelectTrack(item) {
          const idx = list.findIndex((t) => t.id === item.id);
          if (idx >= 0) playQueue(list, idx);
        }
      });
    }
  }
  animateViewReveal(els.viewDetail);
  document.getElementById('detailBackBtn').addEventListener('click', () => {
    if (likedFlexCtrl) { likedFlexCtrl.destroy(); likedFlexCtrl = null; }
    els.viewDetail.hidden = true;
    els.viewLibrary.hidden = false;
    if (typeof onBack === 'function') onBack();
  });
  document.getElementById('detailPlayBtn').addEventListener('click', () => playQueue(list, 0));
  document.getElementById('detailShuffleBtn').addEventListener('click', () => playQueue([...list].sort(() => Math.random() - 0.5), 0));
  bindSongRowEvents(document.getElementById('detailSongsList'), list);
}

function toggleNowPlaying(force, tab, originEl) {
  const wasOpen = state.npOpen;
  state.npOpen = typeof force === 'boolean' ? force : !state.npOpen;
  els.nowPlayingOverlay.hidden = !state.npOpen;
  document.body.classList.toggle('is-np-open', state.npOpen);
  if (state.npOpen && !wasOpen) {
    animateFromOrigin(els.nowPlayingOverlay, originEl);
  }
  if (state.npOpen && tab) {
    state.npTab = tab;
    document.querySelectorAll('[data-nptab]').forEach((b) => b.classList.toggle('is-active', b.dataset.nptab === tab));
    els.npLyricsPane.hidden = tab !== 'lyrics';
    els.npQueuePane.hidden = tab !== 'queue';
  }
  if (turntable3d) {
    turntable3d.setActive(state.npOpen && state.npVisual === 'turntable3d');
  }
}

function toggleCoverflow(force) {
  state.cfOpen = typeof force === 'boolean' ? force : !state.cfOpen;
  els.coverflowOverlay.hidden = !state.cfOpen;
  if (state.cfOpen) {
    renderCoverflow();
  } else {
    if (albumRail) { albumRail.destroy(); albumRail = null; }
    if (discCascade) { discCascade.destroy(); discCascade = null; }
    if (infiniteGallery) { infiniteGallery.destroy(); infiniteGallery = null; }
    if (spatialCtrl) { spatialCtrl.destroy(); spatialCtrl = null; }
  }
}

function openArtistByName(artistName) {
  if (!artistName) return;
  const list = state.tracks.filter((t) => t.artist === artistName || String(t.artist || '').toLowerCase() === artistName.toLowerCase());
  if (!list.length) return;
  if (state.npOpen) toggleNowPlaying(false);
  if (state.cfOpen) toggleCoverflow(false);
  switchNav('library');
  const pal = resolveTone(state.colors[colorKey(list[0])]);
  openDetailPage({
    title: list[0].artist,
    subtitle: fmtCount(list.length, 'song'),
    typeLabel: 'Artist',
    cover: coverFor(list[0]),
    deepColor: pal?.deep || '#27272a',
    list,
    isArtist: true
  });
}

function openAlbumByName(albumName) {
  if (!albumName) return;
  const list = state.tracks.filter((t) => t.album === albumName || String(t.album || '').toLowerCase() === albumName.toLowerCase());
  if (!list.length) return;
  if (state.npOpen) toggleNowPlaying(false);
  if (state.cfOpen) toggleCoverflow(false);
  switchNav('library');
  const pal = resolveTone(state.colors[colorKey(list[0])]);
  openDetailPage({
    title: list[0].album,
    subtitle: list[0].artist,
    typeLabel: list[0].year ? `Album · ${list[0].year}` : 'Album',
    cover: coverFor(list[0]),
    deepColor: pal?.deep || '#27272a',
    list
  });
}

function buildSongRowHtml(t, rowNum, { showAlbum = true, showAdded = true, dataAttr = 'data-song-id' } = {}) {
  const cov = coverFor(t);
  const cur = currentTrack();
  const isPlaying = cur && cur.id === t.id;
  const isPaused = state.player.paused;
  const liked = state.likedIds.has(t.id);
  const numHtml = isPlaying
    ? `<span class="eq-bars${isPaused ? ' is-paused' : ''}"><i></i><i></i><i></i></span>`
    : String(rowNum);
  const rowCls = !showAlbum && !showAdded ? ' is-compact' : (!showAdded && showAlbum ? ' is-artist-detail' : '');
  return `
    <div class="song-row${rowCls}${isPlaying ? ' is-active' : ''}" ${dataAttr}="${t.id}">
      <span class="song-num">${numHtml}</span>
      <img src="${escapeHtml(cov)}" alt="" loading="lazy" />
      <div style="min-width:0">
        <div class="song-title">${escapeHtml(t.title)}</div>
        <div class="song-artist ypm-link" data-nav-artist="${escapeHtml(t.artist)}">${escapeHtml(t.artist)}</div>
      </div>
      ${showAlbum ? `<div class="song-album ypm-link" data-nav-album="${escapeHtml(t.album)}">${escapeHtml(t.album)}</div>` : ''}
      ${showAdded ? `<div class="song-added">${fmtRelativeDate(t.addedAt)}</div>` : ''}
      <div class="song-row-actions${liked ? ' has-liked' : ''}">
        <button type="button" class="icon-mini-btn${liked ? ' is-liked' : ''}" data-like-id="${t.id}" title="Like">${liked ? HEART_FILLED : HEART_OUTLINE}</button>
        <button type="button" class="icon-mini-btn" data-qnext-id="${t.id}" title="Play Next">↳</button>
        <button type="button" class="icon-mini-btn" data-addpl-id="${t.id}" title="Add to Playlist">+</button>
      </div>
      <div class="song-dur">${fmtTime(t.durationSec)}</div>
    </div>
  `;
}

function bindSongRowEvents(container, list) {
  const byId = new Map(list.map((t) => [t.id, t]));
  container.querySelectorAll('[data-nav-artist]').forEach((el) => {
    el.addEventListener('click', (e) => { e.stopPropagation(); openArtistByName(el.dataset.navArtist); });
  });
  container.querySelectorAll('[data-nav-album]').forEach((el) => {
    el.addEventListener('click', (e) => { e.stopPropagation(); openAlbumByName(el.dataset.navAlbum); });
  });
  container.querySelectorAll('[data-like-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggleLikeTrack(btn.dataset.likeId); });
  });
  container.querySelectorAll('[data-qnext-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); addToQueue(byId.get(btn.dataset.qnextId), true); });
  });
  container.querySelectorAll('[data-addpl-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); const t = byId.get(btn.dataset.addplId); if (t) openAddToPlaylistModal(t); });
  });
  container.querySelectorAll('[data-song-id]').forEach((row) => {
    row.addEventListener('click', () => {
      const idx = list.findIndex((t) => t.id === row.dataset.songId);
      if (idx >= 0) playQueue(list, idx);
    });
  });
}

function renderSongsPane() {
  const list = [...state.tracks];
  if (state.songSort === 'added') list.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  else if (state.songSort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));
  else if (state.songSort === 'artist') list.sort((a, b) => a.artist.localeCompare(b.artist));
  else list.sort((a, b) => a.album.localeCompare(b.album) || (a.trackNo - b.trackNo) || a.title.localeCompare(b.title));

  if (!list.length) {
    els.songsListMount.innerHTML = `<div style="color:var(--text-dim);padding:28px 0">No local tracks found. Add a folder in Settings.</div>`;
    els.azScrubber.innerHTML = '';
    return;
  }

  const keyFn = (t) => {
    if (state.songSort === 'added') return fmtMonthYear(t.addedAt);
    const raw = state.songSort === 'artist' ? t.artist : state.songSort === 'album' ? t.album : t.title;
    const ch = (raw || '#').trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(ch) ? ch : '#';
  };

  const groups = new Map();
  list.forEach((t) => {
    const k = keyFn(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  });

  let html = '';
  let rowNum = 1;
  const keys = [];
  for (const [grp, rows] of groups.entries()) {
    keys.push(grp);
    const anchor = `grp-${grp.replace(/[^a-zA-Z0-9]/g, '_')}`;
    html += `<div class="song-letter-head" id="${anchor}"><span>${escapeHtml(grp)}</span><span>${fmtCount(rows.length, 'track')}</span></div>`;
    for (const t of rows) html += buildSongRowHtml(t, rowNum++);
  }
  els.songsListMount.innerHTML = html;
  bindSongRowEvents(els.songsListMount, list);

  const totalSec = list.reduce((acc, t) => acc + (t.durationSec || 0), 0);
  const hrs = Math.max(1, Math.round(totalSec / 3600));
  const tickCount = 36;
  const letterMap = new Map();
  if (state.songSort !== 'added' && keys.length) {
    keys.forEach((l, i) => {
      const slot = Math.min(tickCount - 1, Math.round((i / Math.max(1, keys.length - 1)) * (tickCount - 1)));
      if (!letterMap.has(slot)) letterMap.set(slot, l);
    });
  }
  let rowsHtml = `<span class="az-scrubber-hdr">${hrs} hr</span>`;
  for (let i = 0; i < tickCount; i++) {
    const lbl = letterMap.get(i) || '';
    rowsHtml += `
      <div class="az-wave-row" data-widx="${i}" data-jump="${lbl ? `grp-${lbl.replace(/[^a-zA-Z0-9]/g, '_')}` : ''}">
        <span class="az-wave-ptr">▶</span>
        ${lbl ? `<span class="az-wave-lbl">${escapeHtml(lbl)}</span>` : ''}
        <span class="az-wave-bar"></span>
      </div>
    `;
  }
  els.azScrubber.innerHTML = rowsHtml;

  const waveRows = Array.from(els.azScrubber.querySelectorAll('.az-wave-row'));
  function paintWave(centerIdx) {
    waveRows.forEach((row, i) => {
      const dist = Math.abs(i - centerIdx);
      const bar = row.querySelector('.az-wave-bar');
      const w = dist <= 5 ? Math.round(6 + 14 * Math.exp(-(dist * dist) / 6.5)) : 6;
      if (bar) bar.style.width = `${w}px`;
      row.classList.toggle('is-active', i === Math.round(centerIdx));
    });
  }
  paintWave(0);

  const jumpAtIdx = (idx) => {
    paintWave(idx);
    const ratio = idx / Math.max(1, tickCount - 1);
    const targetY = ratio * Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: targetY, behavior: 'auto' });
  };
  let scrubbing = false;
  waveRows.forEach((row, idx) => {
    row.addEventListener('pointerdown', (e) => { scrubbing = true; e.preventDefault(); jumpAtIdx(idx); });
    row.addEventListener('pointerenter', () => { if (scrubbing) jumpAtIdx(idx); else paintWave(idx); });
  });
  window.addEventListener('pointerup', () => { scrubbing = false; });
  window.addEventListener('scroll', () => {
    if (scrubbing || state.libTab !== 'songs') return;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    paintWave(Math.round((window.scrollY / maxScroll) * (tickCount - 1)));
  }, { passive: true });

  document.getElementById('songsPlayAllBtn').onclick = () => playQueue(list, 0);
  document.getElementById('songsShuffleBtn').onclick = () => playQueue([...list].sort(() => Math.random() - 0.5), 0);
}

function renderPlaylistsPane() {
  const byId = new Map(state.tracks.map((t) => [t.id, t]));
  const likedTracks = Array.from(state.likedIds).map((id) => byId.get(id)).filter(Boolean);
  const showLiked = state.playlistFilter === 'all' || state.playlistFilter === 'liked';
  const showCreated = state.playlistFilter === 'all' || state.playlistFilter === 'created';

  const cards = [];
  if (showLiked && likedTracks.length) {
    cards.push(`
      <div class="playlist-card playlist-card-liked" data-open-pl="__liked__">
        <div class="playlist-cover"><img src="${escapeHtml(coverFor(likedTracks[0]))}" alt="" /></div>
        <div class="playlist-name">Liked Songs</div>
        <div class="playlist-sub">${fmtCount(likedTracks.length, 'track')}</div>
      </div>
    `);
  }
  const YESPLAY_ACCENTS = ['#c084fc', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#fb923c'];
  if (showCreated) {
    state.playlists.forEach((pl, idx) => {
      const first = pl.trackIds.map((id) => byId.get(id)).find(Boolean);
      const cov = first ? coverFor(first) : buildPlainSleeveSVG(pl.name, 'Playlist');
      const bg = YESPLAY_ACCENTS[(idx + 1) % YESPLAY_ACCENTS.length];
      cards.push(`
        <div class="playlist-card" data-open-pl="${pl.id}" style="background:${bg};color:#0b0b0d">
          <div class="playlist-cover"><img src="${escapeHtml(cov)}" alt="" /></div>
          <div class="playlist-name">${escapeHtml(pl.name)}</div>
          <div class="playlist-sub" style="color:rgba(11,11,13,0.72)">${fmtCount(pl.trackIds.length, 'track')}</div>
        </div>
      `);
    });
    cards.push(`
      <button type="button" class="playlist-card playlist-card-create" id="plCreateCtaBtn">
        <div class="playlist-cover playlist-cover-create">+</div>
        <div class="playlist-name">New Playlist</div>
        <div class="playlist-sub">Curate local tracks</div>
      </button>
    `);
  }

  if (!cards.length) {
    els.libPlaylistsMount.innerHTML = `
      <div class="playlists-empty">
        <h3>No playlists yet</h3>
        <p>Like songs or create a playlist from any track row.</p>
        <div style="display:flex;gap:10px">
          <button type="button" class="pill-dark" id="emptyGoSearchBtn">Go to Search</button>
          <button type="button" class="pill-white" id="emptyNewPlBtn">+ New Playlist</button>
        </div>
      </div>
    `;
    document.getElementById('emptyGoSearchBtn')?.addEventListener('click', () => switchNav('search'));
    document.getElementById('emptyNewPlBtn')?.addEventListener('click', async () => {
      const name = window.prompt('New playlist name:');
      if (!name || !name.trim()) return;
      const ud = await invoke('create_playlist', { name: name.trim(), trackIds: [] });
      applyUserData(ud);
      renderLibrary();
    });
    return;
  }

  els.libPlaylistsMount.innerHTML = `<div class="playlists-grid">${cards.join('')}</div>`;
  document.getElementById('plCreateCtaBtn')?.addEventListener('click', async () => {
    const name = window.prompt('New playlist name:');
    if (!name || !name.trim()) return;
    const ud = await invoke('create_playlist', { name: name.trim(), trackIds: [] });
    applyUserData(ud);
    renderLibrary();
  });
  els.libPlaylistsMount.querySelectorAll('[data-open-pl]').forEach((card) => {
    card.addEventListener('click', () => {
      const pid = card.dataset.openPl;
      if (pid === '__liked__') {
        openDetailPage({
          title: 'Liked Songs',
          subtitle: `${likedTracks.length} favorite tracks`,
          typeLabel: 'Playlist',
          cover: coverFor(likedTracks[0]),
          solidColor: 'var(--accent)',
          list: likedTracks
        });
      } else {
        const plIdx = state.playlists.findIndex((p) => p.id === pid);
        const pl = state.playlists[plIdx];
        if (!pl) return;
        const list = pl.trackIds.map((id) => byId.get(id)).filter(Boolean);
        const bg = YESPLAY_ACCENTS[(Math.max(0, plIdx) + 1) % YESPLAY_ACCENTS.length];
        openDetailPage({
          title: pl.name,
          subtitle: `${list.length} tracks`,
          typeLabel: 'Playlist',
          cover: list[0] ? coverFor(list[0]) : buildPlainSleeveSVG(pl.name, 'Playlist'),
          solidColor: bg,
          list,
          extraButtons: `<button type="button" class="pill-ghost" id="delPlBtn">Delete</button>`
        });
        document.getElementById('delPlBtn')?.addEventListener('click', async () => {
          const ud = await invoke('delete_playlist', { id: pl.id });
          applyUserData(ud);
          els.viewDetail.hidden = true;
          els.viewLibrary.hidden = false;
          renderLibrary();
        });
      }
    });
  });
}

function updateShelfPointer(activeYear = '') {
  if (!els.shelfPointer || !els.shelfRuler) return;
  let year = activeYear;
  if (!year && els.recordShelf) {
    const center = els.recordShelf.scrollLeft + els.recordShelf.clientWidth / 2;
    let bestDist = Infinity;
    els.recordShelf.querySelectorAll('[data-year]').forEach((el) => {
      const mid = el.offsetLeft + el.offsetWidth / 2;
      const d = Math.abs(mid - center);
      if (d < bestDist) {
        bestDist = d;
        year = el.dataset.year;
      }
    });
  }
  if (year) {
    els.shelfRuler.querySelectorAll('.shelf-ruler-tick').forEach((t) => {
      t.classList.toggle('is-active', t.dataset.jumpYear === year);
    });
    const tick = els.shelfRuler.querySelector(`[data-jump-year="${CSS.escape(year)}"]`);
    if (tick) {
      const targetX = tick.offsetLeft + tick.offsetWidth / 2;
      els.shelfPointer.style.left = `${targetX}px`;
      const strip = document.getElementById('shelfWaveStrip');
      if (strip) {
        const ticks = strip.querySelectorAll('.shelf-wave-tick');
        const stripW = Math.max(1, strip.clientWidth - 8);
        let bestIdx = 0;
        let bestDist = Infinity;
        ticks.forEach((t, i) => {
          const tx = 4 + (i / Math.max(1, ticks.length - 1)) * stripW;
          const distPx = Math.abs(tx - targetX);
          if (distPx < bestDist) { bestDist = distPx; bestIdx = i; }
          const d = distPx / 14;
          const h = d <= 5 ? Math.round(6 + 14 * Math.exp(-(d * d) / 7.5)) : 6;
          t.style.height = `${h}px`;
        });
        ticks.forEach((t, i) => t.classList.toggle('is-active', i === bestIdx));
      }
      return;
    }
  }
}

function renderLibrary() {
  const albums = groupAlbums(state.tracks);
  if (state.albumSort === 'year') {
    albums.sort((a, b) => (Number(b[1][0]?.year || 0) - Number(a[1][0]?.year || 0)) || a[1][0].album.localeCompare(b[1][0].album));
  } else {
    albums.sort((a, b) => a[1][0].album.localeCompare(b[1][0].album));
  }
  const artists = groupArtists(state.tracks);
  const folders = groupFolders(state.tracks);
  const totalPlCount = state.playlists.length + (state.likedIds.size > 0 ? 1 : 0);

  els.libSongCount.textContent = String(state.tracks.length);
  els.libAlbumCount.textContent = String(albums.length);
  if (els.libFolderCount) els.libFolderCount.textContent = String(folders.length);
  els.libPlaylistCount.textContent = String(totalPlCount);
  els.libArtistCount.textContent = String(artists.length);
  els.cfSongCount.textContent = String(state.tracks.length);
  els.cfAlbumCount.textContent = String(albums.length);
  els.cfPlaylistCount.textContent = String(totalPlCount);
  els.cfArtistCount.textContent = String(artists.length);

  els.songsSortBar.hidden = state.libTab !== 'songs';
  els.albumsSortBar.hidden = state.libTab !== 'albums';
  els.playlistsFilterBar.hidden = state.libTab !== 'playlists';

  renderSongsPane();
  renderPlaylistsPane();

  if (!recordShelfCtrl) {
    recordShelfCtrl = createRecordShelf(els.recordShelf, {
      onPlayAlbum(list) { playQueue(list, 0); },
      onPlayTrack(list, ti) { playQueue(list, ti); },
      onOpenAlbum(list, pal) {
        const f = list[0];
        openDetailPage({
          title: f.album,
          subtitle: f.artist,
          typeLabel: f.year ? `Album · ${f.year}` : 'Album',
          cover: coverFor(f),
          deepColor: pal?.deep || '#27272a',
          list,
          footerNote: f.year ? `Released in ${f.year}` : ''
        });
      },
      onFocusChange([, list]) {
        const key = state.albumSort === 'year'
          ? (list[0]?.year || '')
          : (() => {
              const ch = String(list[0]?.album || '#').trim().charAt(0).toUpperCase();
              return /[A-Z]/.test(ch) ? ch : '#';
            })();
        updateShelfPointer(key);
      }
    });
  }
  const resolvedColors = Object.fromEntries(Object.entries(state.colors).map(([k, v]) => [k, resolveTone(v) || v]));
  recordShelfCtrl.render(albums, { colors: resolvedColors, coverFor });

  let waveStrip = document.getElementById('shelfWaveStrip');
  if (!waveStrip && els.shelfRuler.parentElement) {
    waveStrip = document.createElement('div');
    waveStrip.id = 'shelfWaveStrip';
    waveStrip.className = 'shelf-wave-strip';
    waveStrip.innerHTML = Array.from({ length: 96 }, (_, i) => `<span class="shelf-wave-tick" data-swi="${i}"></span>`).join('');
    els.shelfRuler.parentElement.insertBefore(waveStrip, els.shelfRuler);
  }

  const albumLetter = (name) => {
    const ch = String(name || '#').trim().charAt(0).toUpperCase();
    return /[A-Z]/.test(ch) ? ch : '#';
  };
  if (state.albumSort === 'year') {
    const years = Array.from(new Set(albums.map(([, l]) => l[0]?.year).filter(Boolean))).sort().reverse();
    els.shelfRuler.innerHTML = (years.length ? years : ['2026', '2025', '2024'])
      .map((y) => `<button type="button" class="shelf-ruler-tick" data-jump-year="${escapeHtml(y)}">${escapeHtml(y)}</button>`).join('');
    els.shelfRuler.querySelectorAll('[data-jump-year]').forEach((btn) => {
      btn.addEventListener('click', () => {
        recordShelfCtrl.jumpToYear(btn.dataset.jumpYear);
        updateShelfPointer(btn.dataset.jumpYear);
      });
    });
    setTimeout(() => updateShelfPointer(albums[0]?.[1]?.[0]?.year || ''), 10);
  } else {
    const letters = Array.from(new Set(albums.map(([, l]) => albumLetter(l[0]?.album))));
    els.shelfRuler.innerHTML = (letters.length ? letters : ['A', 'Z'])
      .map((ch) => `<button type="button" class="shelf-ruler-tick" data-jump-year="${escapeHtml(ch)}">${escapeHtml(ch)}</button>`).join('');
    els.shelfRuler.querySelectorAll('[data-jump-year]').forEach((btn) => {
      btn.addEventListener('click', () => {
        recordShelfCtrl.jumpToLetter(btn.dataset.jumpYear);
        updateShelfPointer(btn.dataset.jumpYear);
      });
    });
    setTimeout(() => updateShelfPointer(albumLetter(albums[0]?.[1]?.[0]?.album)), 10);
  }

  // Rare-UI 3D Glass Folder Grid (swamimalode07/rare-ui/folder-component)
  if (els.foldersGrid) {
    const FLAP_PATH = 'M0 25C0 11.1929 11.1929 0 25 0H136.084C143.044 0 149.689 2.90139 154.42 8.00608L178.08 33.5343C182.811 38.639 189.456 41.5404 196.416 41.5404H296C309.807 41.5404 321 52.7333 321 66.5404V216C321 229.807 309.807 241 296 241H25C11.1929 241 0 229.807 0 216V25Z';
    els.foldersGrid.innerHTML = folders.map(([name, list], idx) => {
      const fid = `rf-f-${idx}`;
      const c1 = escapeHtml(coverFor(list[0]));
      const c2 = escapeHtml(coverFor(list[1] || list[0]));
      const c3 = escapeHtml(coverFor(list[2] || list[0]));
      return `
        <div class="rare-folder-item" data-folder-idx="${idx}">
          <div class="rare-folder-box">
            <div class="rare-folder-stage">
              <div class="rare-folder-back"></div>
              <div class="rare-folder-cards">
                <div class="rare-folder-card rf-c1"><img src="${c1}" alt="" loading="lazy" /></div>
                <div class="rare-folder-card rf-c2"><img src="${c2}" alt="" loading="lazy" /></div>
                <div class="rare-folder-card rf-c3"><img src="${c3}" alt="" loading="lazy" /></div>
              </div>
              <div class="rare-folder-flap">
                <div class="rare-folder-flap-blur" style="clip-path:path('${FLAP_PATH}');-webkit-clip-path:path('${FLAP_PATH}')"></div>
                <svg class="rare-folder-flap-svg" width="321" height="241" viewBox="0 0 321 241" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <g filter="url(#${fid})">
                    <path class="rf-flap-fill" d="${FLAP_PATH}"/>
                    <path class="rf-flap-stroke" d="M25 0.5H136.084C142.905 0.5 149.417 3.3431 154.054 8.3457L177.713 33.874C182.539 39.0808 189.317 42.04 196.416 42.04H296C309.531 42.04 320.5 53.0092 320.5 66.54V216C320.5 229.531 309.531 240.5 296 240.5H25C11.469 240.5 0.5 229.531 0.5 216V25C0.5 11.469 11.469 0.5 25 0.5Z"/>
                  </g>
                  <defs>
                    <filter id="${fid}" x="-25.4" y="-25.4" width="371.8" height="291.8" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
                      <feFlood flood-opacity="0" result="BackgroundImageFix"/>
                      <feBlend mode="normal" in="SourceGraphic" in2="BackgroundImageFix" result="shape"/>
                      <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
                      <feOffset/>
                      <feGaussianBlur stdDeviation="2.65"/>
                      <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1"/>
                      <feColorMatrix class="rf-flap-inset" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.08 0"/>
                      <feBlend mode="normal" in2="shape" result="effect1_innerShadow"/>
                    </filter>
                  </defs>
                </svg>
              </div>
            </div>
          </div>
          <div class="rare-folder-name">${escapeHtml(name)}</div>
          <div class="rare-folder-sub">${fmtCount(list.length, 'track')}</div>
        </div>
      `;
    }).join('');
    els.foldersGrid.querySelectorAll('[data-folder-idx]').forEach((card) => {
      card.addEventListener('click', () => {
        const [name, list] = folders[Number(card.dataset.folderIdx)];
        openDetailPage({
          title: name,
          subtitle: fmtCount(list.length, 'track'),
          typeLabel: 'Folders',
          cover: coverFor(list[0]),
          deepColor: resolveTone(state.colors[colorKey(list[0])])?.deep || '#27272a',
          list,
          isArtist: true
        });
      });
    });
  }

  // Artists Grid
  els.artistsGrid.innerHTML = artists.map(([name, list], idx) => {
    const fb = escapeHtml(buildPlainSleeveSVG(name, 'Artist'));
    return `
      <div class="artist-card-box" data-artist-idx="${idx}">
        <img src="${escapeHtml(coverFor(list[0]))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${fb}'" />
        <div class="artist-card-name">${escapeHtml(name)}</div>
      </div>
    `;
  }).join('');
  els.artistsGrid.querySelectorAll('[data-artist-idx]').forEach((card) => {
    card.addEventListener('click', () => {
      const [name, list] = artists[Number(card.dataset.artistIdx)];
      const pal = resolveTone(state.colors[colorKey(list[0])]);
      openDetailPage({
        title: name,
        subtitle: fmtCount(list.length, 'song'),
        typeLabel: 'Artist',
        cover: coverFor(list[0]),
        deepColor: pal?.deep || '#27272a',
        list,
        isArtist: true
      });
    });
  });
}

function renderCoverflow() {
  if (!els.albumRailMount) return;
  if (albumRail) { albumRail.destroy(); albumRail = null; }
  if (discCascade) { discCascade.destroy(); discCascade = null; }
  if (infiniteGallery) { infiniteGallery.destroy(); infiniteGallery = null; }
  if (spatialCtrl) { spatialCtrl.destroy(); spatialCtrl = null; }
  els.coverflowOverlay.classList.toggle('cf-is-artists', state.cfSpatial === 'default' && state.cfMode === 'artists');
  els.coverflowOverlay.classList.toggle('cf-is-fullbleed', state.cfSpatial === 'globe' || state.cfSpatial === 'infinite');
  if (state.cfSpatial !== 'default') {
    document.documentElement.style.setProperty('--cf-bg', '#000000');
  }
  const cfSel = document.getElementById('cfSpatialSelect');
  if (cfSel) cfSel.value = state.cfSpatial;

  let items = [];
  if (state.cfMode === 'songs') {
    items = state.tracks.map((t, idx) => ({
      shelfIndex: idx, img: coverFor(t), colorKey: colorKey(t), title: t.title, track: t.title, artist: t.artist, album: t.album, year: t.year, tracks: [t]
    }));
  } else if (state.cfMode === 'artists') {
    items = groupArtists(state.tracks).map(([name, list], idx) => ({
      shelfIndex: idx, img: coverFor(list[0]), colorKey: colorKey(list[0]), title: name, track: name, artist: fmtCount(list.length, 'song'), album: list[0].album, year: list[0].year, tracks: list
    }));
  } else if (state.cfMode === 'playlists') {
    const byId = new Map(state.tracks.map((t) => [t.id, t]));
    items = state.playlists.map((pl, idx) => {
      const list = pl.trackIds.map((id) => byId.get(id)).filter(Boolean);
      return {
        shelfIndex: idx, img: list[0] ? coverFor(list[0]) : buildPlainSleeveSVG(pl.name, 'Playlist'),
        colorKey: list[0] ? colorKey(list[0]) : '', title: pl.name, track: pl.name, artist: `${list.length} songs`, album: pl.name, year: '', tracks: list
      };
    });
  } else {
    items = groupAlbums(state.tracks).map(([, list], idx) => ({
      shelfIndex: idx, img: coverFor(list[0]), colorKey: colorKey(list[0]), title: list[0].album, track: list[0].album, artist: list[0].artist, album: list[0].album, year: list[0].year, tracks: list
    }));
  }

  const updateCfColor = (item) => {
    if (state.cfSpatial !== 'default') {
      document.documentElement.style.setProperty('--cf-bg', '#000000');
      return;
    }
    const pal = resolveTone(state.colors[item?.colorKey]);
    if (pal?.deep) document.documentElement.style.setProperty('--cf-bg', pal.deep);
  };
  const onSelectItem = (item) => {
    if (item?.tracks?.length) playQueue(item.tracks, 0);
    updateCfColor(item);
  };

  if (state.cfSpatial === 'infinite') {
    els.albumRailMount.innerHTML = '';
    infiniteGallery = createInfiniteGallery(els.albumRailMount, { items, onSelectTrack: onSelectItem });
    if (items[0]) updateCfColor(items[0]);
    return;
  }
  if (state.cfSpatial === 'curved') {
    els.albumRailMount.innerHTML = '';
    spatialCtrl = createCurvedCarousel(els.albumRailMount, { items, onSelectTrack: onSelectItem, onFocusChange: updateCfColor });
    if (items[0]) updateCfColor(items[0]);
    return;
  }
  if (state.cfSpatial === 'ferris') {
    els.albumRailMount.innerHTML = '';
    spatialCtrl = createFerrisWheelGallery(els.albumRailMount, { items, onSelectTrack: onSelectItem, onFocusChange: updateCfColor });
    if (items[0]) updateCfColor(items[0]);
    return;
  }
  if (state.cfSpatial === 'globe') {
    els.albumRailMount.innerHTML = '';
    spatialCtrl = createGlobeGallery(els.albumRailMount, { items, onSelectTrack: onSelectItem, onFocusChange: updateCfColor });
    if (items[0]) updateCfColor(items[0]);
    return;
  }

  if (state.cfMode === 'songs') {
    els.albumRailMount.innerHTML = '';
    discCascade = createDiscCascadeCarousel(els.albumRailMount, {
      tracks: items,
      loop: items.length > 4,
      onSelectTrack: onSelectItem
    });
    if (items[0]) updateCfColor(items[0]);
    return;
  }

  els.albumRailMount.innerHTML = `<div class="album-rail-stage"><div class="album-rail-track"></div></div>`;
  const stageEl = els.albumRailMount.querySelector('.album-rail-stage');
  const trackEl = els.albumRailMount.querySelector('.album-rail-track');

  albumRail = createAlbumRail({
    layerEl: els.albumRailMount,
    stageEl,
    trackEl,
    albumInteractive: state.cfMode === 'albums',
    onFocusChange: updateCfColor,
    onSelectTrack: onSelectItem,
    onPlayTrack(tracks, ti) {
      if (tracks?.length) playQueue(tracks, ti);
    }
  });
  albumRail.render(items);
  albumRail.setVisible(true);
  if (items[0]) updateCfColor(items[0]);
}

function renderSearch() {
  const q = state.query.trim().toLowerCase();
  els.searchClearBtn.hidden = !q;

  const allArtists = groupArtists(state.tracks);
  const allAlbums = groupAlbums(state.tracks);
  const trackHits = q
    ? state.tracks.filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q) || t.album.toLowerCase().includes(q))
    : state.tracks.slice(0, 20);
  const artistHits = q ? allArtists.filter(([name]) => name.toLowerCase().includes(q)) : [];
  const albumHits = q ? allAlbums.filter(([, list]) => list[0].album.toLowerCase().includes(q) || list[0].artist.toLowerCase().includes(q)) : [];

  els.srSongCount.textContent = String(q ? trackHits.length : state.tracks.length);
  els.srAlbumCount.textContent = String(q ? albumHits.length : allAlbums.length);
  els.srArtistCount.textContent = String(q ? artistHits.length : allArtists.length);

  let html = '';
  if ((state.searchTab === 'all' || state.searchTab === 'artists') && artistHits.length) {
    html += `<div class="search-section-title">Artists</div><div class="artists-card-grid">` + artistHits.slice(0, 12).map(([name, list], i) => `
      <div class="artist-card-box" data-sa-idx="${i}">
        <img src="${escapeHtml(coverFor(list[0]))}" alt="" />
        <div class="artist-card-name">${escapeHtml(name)}</div>
      </div>
    `).join('') + `</div>`;
  } else if (state.searchTab === 'artists' && !artistHits.length) {
    html += `<div class="playlists-empty"><h3>No artists found</h3></div>`;
  }

  if ((state.searchTab === 'all' || state.searchTab === 'albums') && albumHits.length) {
    html += `<div class="search-section-title">Albums</div><div class="search-albums-grid">` + albumHits.slice(0, 12).map(([, list], i) => `
      <div class="search-album-card" data-salb-idx="${i}">
        <img src="${escapeHtml(coverFor(list[0]))}" alt="" />
        <div class="song-title">${escapeHtml(list[0].album)}</div>
        <div class="song-artist">${escapeHtml(list[0].artist)}</div>
      </div>
    `).join('') + `</div>`;
  } else if (state.searchTab === 'albums' && !albumHits.length) {
    html += `<div class="playlists-empty"><h3>No albums found</h3></div>`;
  }

  if (state.searchTab === 'all' || state.searchTab === 'songs') {
    html += `<div class="search-section-title">${q ? 'Songs' : 'Local Tracks'}</div>`;
    html += trackHits.length
      ? trackHits.map((t, i) => buildSongRowHtml(t, i + 1)).join('')
      : `<div class="playlists-empty"><h3>No songs found</h3></div>`;
  }

  els.searchResultsList.innerHTML = html;
  bindSongRowEvents(els.searchResultsList, trackHits);
  els.searchResultsList.querySelectorAll('[data-sa-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const [name, list] = artistHits[Number(el.dataset.saIdx)];
      openDetailPage({
        title: name, subtitle: `${list.length} songs`, typeLabel: 'Artist',
        cover: coverFor(list[0]), deepColor: state.colors[colorKey(list[0])]?.deep, list, isArtist: true
      });
    });
  });
  els.searchResultsList.querySelectorAll('[data-salb-idx]').forEach((el) => {
    el.addEventListener('click', () => {
      const [, list] = albumHits[Number(el.dataset.salbIdx)];
      openDetailPage({
        title: list[0].album, subtitle: list[0].artist, typeLabel: list[0].year ? `Album · ${list[0].year}` : 'Album',
        cover: coverFor(list[0]), deepColor: state.colors[colorKey(list[0])]?.deep, list
      });
    });
  });
}

async function playQueue(list, index = 0) {
  if (!list.length) return;
  state.queue = [...list];
  state.queueIndex = Math.max(0, Math.min(list.length - 1, index));
  const track = state.queue[state.queueIndex];
  if (!track) return;

  await invoke('player_play', { filePath: track.filePath });
  invoke('player_set_queue', {
    items: state.queue.map((t) => ({ filePath: t.filePath, title: t.title || '', artist: t.artist || '' })),
    index: state.queueIndex,
    repeat: state.repeat,
    shuffle: state.shuffle
  }).catch(() => {});
  updateNowPlayingMeta(track);
  renderQueueShredder();
  renderSongsPane();
  await loadLyrics(track);
}

function playNextTrack() {
  if (!state.queue.length) return;
  if (state.repeat === 'one') return playQueue(state.queue, state.queueIndex);
  if (state.shuffle && state.queue.length > 1) {
    let nextIdx = state.queueIndex;
    while (nextIdx === state.queueIndex) nextIdx = Math.floor(Math.random() * state.queue.length);
    return playQueue(state.queue, nextIdx);
  }
  const next = state.queueIndex + 1;
  if (next < state.queue.length) return playQueue(state.queue, next);
  if (state.repeat === 'all') return playQueue(state.queue, 0);
}

function playPrevTrack() {
  if (!state.queue.length) return;
  if (state.player.timePos > 3) return invoke('player_seek', { seconds: 0 });
  const prev = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
  playQueue(state.queue, prev);
}

function updateNowPlayingMeta(track) {
  const cov = coverFor(track);
  els.npCoverImg.src = cov;
  if (els.npVinylGlowImg) els.npVinylGlowImg.src = cov;
  if (els.npTurntableImg) els.npTurntableImg.src = cov;
  els.barCover.src = cov;
  els.npAlbumLine.textContent = `From ${track.album}`;
  els.npTitle.textContent = track.title;
  els.npArtist.textContent = track.artist;
  els.barTitle.textContent = track.title;
  els.barArtist.textContent = track.artist;
  if (track.codec) {
    const khz = track.sampleRate ? ` · ${(track.sampleRate / 1000).toFixed(1)}kHz` : '';
    els.npCodecBadge.textContent = `${track.codec}${khz}`;
    els.npCodecBadge.hidden = false;
  } else {
    els.npCodecBadge.hidden = true;
  }
  const applyNpPal = (pal) => {
    if (!pal) return;
    if (pal.card) {
      document.documentElement.style.setProperty('--ambience-color', pal.card);
      document.documentElement.style.setProperty('--lib-ambience', pal.card);
      document.documentElement.style.setProperty('--vinyl-rim-color', `${pal.card}88`);
      if (turntable3d?.setAccentColor) turntable3d.setAccentColor(pal.card);
    }
    if (pal.deep) {
      document.documentElement.style.setProperty('--ambience-deep', pal.deep);
      document.documentElement.style.setProperty('--np-bg', pal.deep);
      document.documentElement.style.setProperty('--np-bg-2', pal.deeper || pal.deep);
    }
    if (pal.onDeep) document.documentElement.style.setProperty('--np-ink', pal.onDeep);
    if (pal.onDeepDim) document.documentElement.style.setProperty('--np-ink-dim', pal.onDeepDim);
    if (pal.onDeepChip) document.documentElement.style.setProperty('--np-chip-bg', pal.onDeepChip);
  };
  if (turntable3d) turntable3d.setTrack({ title: track.title, artist: track.artist, img: cov });
  const cached = state.colors[colorKey(track)];
  const pal = cached?.v === 5 ? resolveTone(cached) : null;
  if (pal) {
    applyNpPal(pal);
  } else {
    extractCoverPalette(cov).then((p) => {
      if (!p) return;
      if (colorKey(track)) {
        state.colors[colorKey(track)] = p;
        invoke('save_colors', { colors: { [colorKey(track)]: p } }).catch(() => {});
      }
      applyNpPal(p);
    });
  }
  syncLikeButtons();
}

function renderQueueShredder() {
  if (queueShredder) { queueShredder.destroy(); queueShredder = null; }
  els.npQueuePane.innerHTML = '';
  if (!state.queue.length) {
    els.npQueuePane.innerHTML = `<div style="opacity:0.65">Queue is empty.</div>`;
    return;
  }
  const items = state.queue.map((t, idx) => ({ id: `${idx}-${t.id}`, idx, track: t, canShred: idx !== state.queueIndex }));
  queueShredder = createShredder(els.npQueuePane, {
    items,
    renderItem(entry) {
      const t = entry.track;
      const row = document.createElement('div');
      row.className = `track-row${entry.idx === state.queueIndex ? ' is-active' : ''}`;
      row.innerHTML = `
        <img src="${escapeHtml(coverFor(t))}" alt="" />
        <div style="flex:1;min-width:0">
          <div class="song-title">${escapeHtml(t.title)}</div>
          <div class="song-artist">${escapeHtml(t.artist)}</div>
        </div>
        <span style="font-size:12px;opacity:0.7">${fmtTime(t.durationSec)}</span>
      `;
      return row;
    },
    onShred(entry) {
      const cur = state.queue[state.queueIndex];
      const idx = state.queue.indexOf(entry.track);
      if (idx < 0 || idx === state.queueIndex) return;
      state.queue.splice(idx, 1);
      state.queueIndex = Math.max(0, state.queue.indexOf(cur));
      invoke('player_set_queue', {
        items: state.queue.map((t) => ({ filePath: t.filePath, title: t.title || '', artist: t.artist || '' })),
        index: state.queueIndex,
        repeat: state.repeat,
        shuffle: state.shuffle
      }).catch(() => {});
    },
    onReorder(fromIdx, toIdx) {
      const cur = state.queue[state.queueIndex];
      const [m] = state.queue.splice(fromIdx, 1);
      state.queue.splice(toIdx, 0, m);
      state.queueIndex = Math.max(0, state.queue.indexOf(cur));
      invoke('player_set_queue', {
        items: state.queue.map((t) => ({ filePath: t.filePath, title: t.title || '', artist: t.artist || '' })),
        index: state.queueIndex,
        repeat: state.repeat,
        shuffle: state.shuffle
      }).catch(() => {});
    },
    onItemClick(entry) {
      const idx = state.queue.indexOf(entry.track);
      if (idx >= 0) playQueue(state.queue, idx);
    }
  });
}

async function loadLyrics(track) {
  state.lyrics = [];
  state.activeLyricIdx = -1;
  if (!track) return;
  const lines = await invoke('get_lyrics', { lrcPath: track.lrcPath || '', filePath: track.filePath || '' });
  state.lyrics = Array.isArray(lines) ? lines : [];
  if (!state.lyrics.length) {
    const nextT = state.queue[state.queueIndex + 1];
    els.npLyricsPane.innerHTML = `
      <div class="np-no-lyrics-card">
        <div class="np-nl-title">No Synced Lyrics</div>
        <div class="np-nl-sub">No embedded or .lrc lyrics found for this track.</div>
        ${nextT ? `<div class="np-nl-next"><span>Up Next</span><strong>${escapeHtml(nextT.title)} · ${escapeHtml(nextT.artist)}</strong></div>` : ''}
      </div>
    `;
    return;
  }
  const showTrans = (localStorage.getItem('ypm_lyric_display') || 'both') === 'both';
  let lyricLineEls = [];
  const updateLyricActive = (idx) => {
    const prev = state.activeLyricIdx;
    if (prev === idx) return;
    state.activeLyricIdx = idx;
    const touch = new Set([prev - 1, prev, prev + 1, idx - 1, idx, idx + 1]);
    touch.forEach((i) => {
      const node = lyricLineEls[i];
      if (!node) return;
      node.classList.toggle('is-active', i === idx);
      node.classList.toggle('is-near', Math.abs(i - idx) === 1);
    });
    const activeEl = lyricLineEls[idx];
    if (activeEl) {
      const targetTop = Math.max(0, activeEl.offsetTop - Math.max(48, els.npLyricsPane.clientHeight * 0.36));
      gsap.to(els.npLyricsPane, { scrollTop: targetTop, duration: 0.45, ease: 'power3.out', overwrite: 'auto' });
    }
  };
  window.__setActiveLyricIdx = updateLyricActive;

  els.npLyricsPane.innerHTML = state.lyrics.map((l, i) => `
    <div class="lyric-line${l.time < 0 ? ' is-near' : ''}" data-lidx="${i}">
      <div>${escapeHtml(l.text)}</div>
      ${showTrans && l.translation ? `<div class="lyric-trans">${escapeHtml(l.translation)}</div>` : ''}
    </div>
  `).join('');
  lyricLineEls = Array.from(els.npLyricsPane.querySelectorAll('.lyric-line'));

  lyricLineEls.forEach((el) => {
    el.addEventListener('click', () => {
      const idx = Number(el.dataset.lidx);
      const line = state.lyrics[idx];
      if (line && line.time >= 0) {
        updateLyricActive(idx);
        invoke('player_seek', { seconds: line.time });
      }
    });
  });
}

async function refreshStorageStats() {
  const s = await invoke('get_cache_stats');
  const totalMb = ((s.totalBytes || 0) / (1024 * 1024)).toFixed(1);
  const covMb = ((s.coversBytes || 0) / (1024 * 1024)).toFixed(1);
  const idxKb = Math.round((s.indexBytes || 0) / 1024);
  document.getElementById('storageTotalLabel').textContent = `${totalMb} MB`;
  document.getElementById('storageCoversLabel').textContent = `${covMb} MB`;
  document.getElementById('storageIndexLabel').textContent = `${idxKb} KB`;
  document.getElementById('modalCovBytes').textContent = `${covMb} MB`;
  document.getElementById('modalIdxBytes').textContent = `${idxKb} KB`;
  const limitBytes = 5 * 1024 * 1024 * 1024;
  document.getElementById('storageBarCovers').style.width = `${Math.max(s.coversBytes ? 1 : 0, Math.round(((s.coversBytes || 0) / limitBytes) * 100))}%`;
  document.getElementById('storageBarIndex').style.width = `${Math.max(s.indexBytes ? 0.4 : 0, Math.round(((s.indexBytes || 0) / limitBytes) * 100))}%`;
  return totalMb;
}

function handlePlayerStatus(p) {
  const wasPaused = state.player.paused;
  state.player = p;
  const playing = Boolean(p.playing && !p.paused);
  document.body.classList.toggle('is-playing', playing);
  els.playIconSvg.innerHTML = playing ? '<path d="M6 5h4v14H6zm8 0h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
  document.getElementById('npVinylDisc')?.classList.toggle('is-spinning', playing);
  if (turntable3d) turntable3d.setPlaying(playing);
  if (wasPaused !== p.paused) {
    document.querySelectorAll('.eq-bars').forEach((b) => b.classList.toggle('is-paused', !playing));
  }
  els.mpvStatusBadge.classList.toggle('is-ready', Boolean(p.mpvReady));
  els.mpvStatusBadge.title = p.mpvReady ? `mpv ready (${p.wasapiExclusive ? 'WASAPI Exclusive' : 'WASAPI Shared'})` : 'mpv starting';
  const cur = Number(p.timePos || 0);
  const dur = Number(p.duration || 0);
  els.timeCur.textContent = fmtTime(cur);
  els.timeDur.textContent = fmtTime(dur);
  els.dockProgressFill.style.width = dur > 0 ? `${Math.min(100, (cur / dur) * 100)}%` : '0%';
  if (state.lyrics.length && state.lyrics[0]?.time >= 0) {
    let idx = -1;
    for (let i = 0; i < state.lyrics.length; i++) if (cur >= state.lyrics[i].time) idx = i;
    if (idx !== state.activeLyricIdx && typeof window.__setActiveLyricIdx === 'function') {
      window.__setActiveLyricIdx(idx);
    }
  }
}

const eqInputs = [];
const setEqGrid = document.getElementById('setEqGrid');
EQ_FREQS.forEach((f) => {
  const col = document.createElement('div');
  col.className = 'eq-col';
  const input = document.createElement('input');
  input.type = 'range'; input.min = '-12'; input.max = '12'; input.step = '0.5'; input.value = '0';
  input.addEventListener('change', () => saveSettingsPatch({ eqGains: eqInputs.map((i) => Number(i.value)) }));
  eqInputs.push(input);
  const lbl = document.createElement('span');
  lbl.textContent = f >= 1000 ? `${f / 1000}k` : String(f);
  col.append(input, lbl);
  setEqGrid.appendChild(col);
});

function syncPlaybackModesUi() {
  els.shuffleBtn.classList.toggle('is-active', state.shuffle);
  els.repeatBtn.classList.toggle('is-active', state.repeat !== 'off');
  els.repeatBtn.classList.toggle('is-one', state.repeat === 'one');
  els.repeatBtn.title = `Repeat: ${state.repeat}`;
}

function applySettingsUi(s) {
  state.settings = s;
  state.shuffle = Boolean(s.shuffle);
  state.repeat = s.repeat || 'off';
  syncPlaybackModesUi();
  document.documentElement.setAttribute('data-theme', s.theme === 'light' ? 'light' : 'dark');
  document.documentElement.setAttribute('data-accent', s.accent || 'lilac');
  document.querySelectorAll('.accent-dot').forEach((d) => d.classList.toggle('is-active', d.dataset.accent === (s.accent || 'lilac')));
  document.getElementById('setWasapiExclusive').checked = Boolean(s.wasapiExclusive);
  document.getElementById('setGapless').checked = s.gapless !== false;
  document.getElementById('setReplayGain').value = s.replaygain || 'track';
  document.getElementById('setVibeMode').value = s.vibeMode || 'normal';
  document.getElementById('setEqPreset').value = s.eqPreset || 'flat';
  document.getElementById('setEqEnabled').checked = Boolean(s.eqEnabled);
  document.getElementById('setEqGrid')?.classList.toggle('is-disabled', !s.eqEnabled);
  if (Array.isArray(s.eqGains)) s.eqGains.forEach((g, i) => { if (eqInputs[i]) eqInputs[i].value = String(g); });
  els.volumeSlider.value = String(s.volume ?? 85);

  const foldersList = document.getElementById('foldersList');
  foldersList.innerHTML = (s.folders || []).map((f, i) => `
    <div class="folder-item">
      <span>${escapeHtml(f)}</span>
      <button type="button" class="pill-ghost" data-rm-folder="${i}">Remove</button>
    </div>
  `).join('') || '<div style="color:var(--text-dim);font-size:13px">No folders added yet.</div>';
  foldersList.querySelectorAll('[data-rm-folder]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const nextFolders = (state.settings.folders || []).filter((_, i) => i !== Number(btn.dataset.rmFolder));
      await saveSettingsPatch({ folders: nextFolders });
      const lib = await invoke('scan_library', { folders: nextFolders, full: false });
      state.tracks = lib.tracks || [];
      renderLibrary(); renderSearch();
    });
  });
}

async function saveSettingsPatch(patch) {
  const s = await invoke('update_settings', { patch });
  if (s) applySettingsUi(s);
}

// Listeners
document.querySelectorAll('[data-nav]').forEach((btn) => btn.addEventListener('click', () => switchNav(btn.dataset.nav)));
document.getElementById('openSettingsBtn').addEventListener('click', () => switchNav('settings'));
document.getElementById('closeSettingsBtn').addEventListener('click', () => switchNav('library'));
function applyActiveSource() {
  if (state.activeSource === 'pureplay.gdrive') {
    state.tracks = [...(state.driveTracks || [])];
    return;
  }
  if (state.activeSource === 'all' || state.activeSource === 'local') {
    state.tracks = [...state.allTracks];
    return;
  }
  const prefix = state.activeSource.toLowerCase();
  const filtered = state.allTracks.filter((t) => String(t.filePath || '').toLowerCase().startsWith(prefix));
  if (filtered.length || (state.settings.folders || []).includes(state.activeSource)) {
    state.tracks = filtered;
  } else {
    state.activeSource = 'local';
    localStorage.setItem('ypm_music_source', 'local');
    state.tracks = [...state.allTracks];
  }
}

async function openGdriveModal() {
  const modal = document.getElementById('gdriveModal');
  if (!modal) return;
  const statusEl = document.getElementById('gdriveStatusLine');
  const linkInput = document.getElementById('gdriveLinkInput');
  const tokInput = document.getElementById('gdriveTokenInput');
  const keyInput = document.getElementById('gdriveApiKeyInput');
  statusEl.textContent = '';
  try {
    const res = await invoke('call_plugin', { pluginId: 'pureplay.gdrive', fnName: 'getConfig', args: {} });
    const cfg = res?.result || res || {};
    linkInput.value = cfg.driveLink || '';
    tokInput.value = '';
    keyInput.value = '';
    if (cfg.tracks?.length) {
      statusEl.textContent = `Loaded ${cfg.tracks.length} audio tracks from ${cfg.folderName || 'Google Drive'}.`;
    }
  } catch (_) {}
  modal.hidden = false;
  linkInput.focus();
}

async function loadGdriveLibrary(openIfEmpty = false) {
  try {
    const res = await invoke('call_plugin', { pluginId: 'pureplay.gdrive', fnName: 'getLibrary', args: {} });
    const payload = res?.result || res;
    if (res?.error) {
      showToast(res.error);
      if (openIfEmpty) openGdriveModal();
      return;
    }
    const tracks = Array.isArray(payload?.tracks) ? payload.tracks : [];
    state.driveTracks = tracks;
    if (!tracks.length && openIfEmpty) {
      openGdriveModal();
    }
    applyActiveSource();
    renderLibrary();
    renderSearch();
  } catch (_) {
    if (openIfEmpty) openGdriveModal();
  }
}

function openMusicSourceModal() {
  const modal = document.getElementById('sourceModal');
  const listEl = document.getElementById('sourceModalList');
  const folders = state.settings.folders || [];
  const options = [
    { id: 'all', label: 'All Local Music', sub: `${state.allTracks.length} tracks` },
    ...folders.map((f) => {
      const count = state.allTracks.filter((t) => String(t.filePath || '').toLowerCase().startsWith(f.toLowerCase())).length;
      const name = f.split(/[\\/]/).filter(Boolean).pop() || f;
      return { id: f, label: name, sub: `${f} · ${count} tracks` };
    })
  ];
  listEl.innerHTML = options.map((opt) => {
    const selected = state.activeSource === opt.id;
    return `
      <button type="button" class="source-radio-row${selected ? ' is-selected' : ''}" role="radio" aria-checked="${selected}" data-source-id="${escapeHtml(opt.id)}">
        <div class="source-radio-left">
          <span class="source-radio-dot"></span>
          <div style="min-width:0">
            <div style="font-size:13px;font-weight:700">${escapeHtml(opt.label)}</div>
            <div style="font-size:11px;color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:270px">${escapeHtml(opt.sub)}</div>
          </div>
        </div>
      </button>
    `;
  }).join('');
  modal.hidden = false;

  listEl.querySelectorAll('[data-source-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeSource = btn.dataset.sourceId;
      localStorage.setItem('ypm_music_source', state.activeSource);
      applyActiveSource();
      modal.hidden = true;
      renderLibrary();
      renderSearch();
      const label = state.activeSource === 'all' ? 'All Local Music' : (state.activeSource.split(/[\\/]/).pop() || state.activeSource);
      showToast(`Switched source: ${label}`);
    });
  });
}

function renderMusicSourcePopover() {
  const pop = document.getElementById('musicSourcePopover');
  const listEl = document.getElementById('msPopoverList');
  if (!pop || !listEl) return;
  const data = state.pluginsData;
  const albumsCount = groupAlbums(state.allTracks?.length ? state.allTracks : state.tracks).length;
  const items = [
    { id: 'local', name: 'Local Music', sub: `${albumsCount} albums`, icon: '🎵' },
    ...((data?.installed || []).map((p) => ({
      id: p.id, name: p.name, sub: p.enabled ? `v${p.version}` : 'Disabled', icon: '🔌'
    })))
  ];
  listEl.innerHTML = items.map((it) => {
    const active = state.activeSource === it.id;
    return `
      <button type="button" class="ms-item${active ? ' is-active' : ''}" data-ms-pick="${escapeHtml(it.id)}">
        <span class="ms-item-icon">${it.icon}</span>
        <span class="ms-item-meta">
          <div class="ms-item-name">${escapeHtml(it.name)}</div>
          <div class="ms-item-sub">${escapeHtml(it.sub)}</div>
        </span>
        ${active ? '<span style="color:var(--accent);font-weight:800">✓</span>' : ''}
      </button>
    `;
  }).join('');
  listEl.querySelectorAll('[data-ms-pick]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.msPick;
      const next = await invoke('set_music_source', { id });
      refreshPluginsUi(next);
      pop.hidden = true;
      showToast(`Music source: ${btn.querySelector('.ms-item-name')?.textContent || ''}`);
      if (id === 'pureplay.gdrive') await loadGdriveLibrary(true);
      else { applyActiveSource(); renderLibrary(); renderSearch(); }
    });
  });
}

document.getElementById('musicSourceBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const pop = document.getElementById('musicSourcePopover');
  if (!pop) return;
  if (pop.hidden) {
    renderMusicSourcePopover();
    pop.hidden = false;
    animatePopoverOpen(pop, e.currentTarget);
  } else {
    pop.hidden = true;
  }
});
document.getElementById('msManagePluginsBtn')?.addEventListener('click', () => {
  document.getElementById('musicSourcePopover').hidden = true;
  switchNav('settings');
  document.querySelector('[data-stab="plugins"]')?.click();
});
document.addEventListener('click', (e) => {
  const pop = document.getElementById('musicSourcePopover');
  if (pop && !pop.hidden && !e.target.closest('#musicSourcePopover') && !e.target.closest('#musicSourceBtn')) {
    pop.hidden = true;
  }
});

document.getElementById('cfSpatialSelect')?.addEventListener('change', (e) => {
  state.cfSpatial = e.target.value || 'default';
  renderCoverflow();
});

document.getElementById('npVisualSelect')?.addEventListener('change', (e) => {
  const mode = e.target.value || 'sleeve';
  state.npVisual = mode;
  if (els.npRightStage) els.npRightStage.setAttribute('data-np-visual', mode);
  if (els.npVinylGlowWrap) els.npVinylGlowWrap.hidden = mode !== 'sleeve' && mode !== 'vinyl';
  if (els.npTurntableWrap) els.npTurntableWrap.hidden = mode !== 'turntable';
  if (els.npTurntable3dWrap) els.npTurntable3dWrap.hidden = mode !== 'turntable3d';
  if (mode === 'turntable3d' && els.npTurntable3dWrap) {
    if (!turntable3d) {
      turntable3d = createTurntable3D(els.npTurntable3dWrap, {
        onTogglePlay: () => invoke('player_pause', { paused: !state.player.paused })
      });
    }
    turntable3d.setActive(true);
    turntable3d.setPlaying(Boolean(state.player.playing && !state.player.paused));
    const cur = currentTrack();
    if (cur) turntable3d.setTrack({ title: cur.title, artist: cur.artist, img: coverFor(cur) });
  } else if (turntable3d) {
    turntable3d.setActive(false);
  }
});
document.getElementById('closeSourceModalBtn').addEventListener('click', () => { document.getElementById('sourceModal').hidden = true; });
document.getElementById('sourceModal').addEventListener('click', (e) => { if (e.target.id === 'sourceModal') e.target.hidden = true; });

async function rescanLocalMusic() {
  showToast('Scanning local music…');
  const lib = await invoke('scan_library', { folders: null, full: false });
  state.allTracks = lib.tracks || [];
  applyActiveSource();
  renderLibrary();
  renderSearch();
  showToast(`Loaded ${state.tracks.length} tracks`);
}
document.getElementById('rescanGeneralBtn')?.addEventListener('click', rescanLocalMusic);

document.querySelectorAll('[data-ltab]').forEach((btn) => btn.addEventListener('click', () => switchLibTab(btn.dataset.ltab)));
document.querySelectorAll('[data-ssort]').forEach((btn) => btn.addEventListener('click', () => {
  state.songSort = btn.dataset.ssort;
  document.querySelectorAll('[data-ssort]').forEach((b) => b.classList.toggle('is-active', b === btn));
  renderSongsPane();
}));
document.querySelectorAll('[data-asort]').forEach((btn) => btn.addEventListener('click', () => {
  state.albumSort = btn.dataset.asort;
  document.querySelectorAll('[data-asort]').forEach((b) => b.classList.toggle('is-active', b === btn));
  renderLibrary();
}));
document.querySelectorAll('[data-pfilter]').forEach((btn) => btn.addEventListener('click', () => {
  state.playlistFilter = btn.dataset.pfilter;
  document.querySelectorAll('[data-pfilter]').forEach((b) => b.classList.toggle('is-active', b === btn));
  renderPlaylistsPane();
}));

// Horizontal LineSidebar proximity wave on #shelfRuler
els.shelfRuler.addEventListener('pointermove', (e) => {
  const radius = 100;
  els.shelfRuler.querySelectorAll('.shelf-ruler-tick').forEach((tick) => {
    const rect = tick.getBoundingClientRect();
    const dist = Math.abs(e.clientX - (rect.left + rect.width / 2));
    const t = Math.max(0, 1 - dist / radius);
    const smooth = t * t * (3 - 2 * t);
    const line = tick.querySelector('.shelf-tick-line');
    if (line) line.style.transform = `scaleY(${1 + smooth * 1.4})`;
    tick.style.transform = `translateY(${(-smooth * 4).toFixed(1)}px)`;
  });
});
els.shelfRuler.addEventListener('pointerleave', () => {
  els.shelfRuler.querySelectorAll('.shelf-ruler-tick').forEach((tick) => {
    const line = tick.querySelector('.shelf-tick-line');
    if (line) line.style.transform = '';
    tick.style.transform = '';
  });
});

document.getElementById('openCoverflowBtn').addEventListener('click', () => toggleCoverflow(true));
document.getElementById('closeCoverflowBtn').addEventListener('click', () => toggleCoverflow(false));
document.querySelectorAll('[data-cfmode]').forEach((btn) => btn.addEventListener('click', () => {
  state.cfMode = btn.dataset.cfmode;
  document.querySelectorAll('[data-cfmode]').forEach((b) => b.classList.toggle('is-active', b === btn));
  renderCoverflow();
}));

document.querySelectorAll('[data-nptab]').forEach((btn) => btn.addEventListener('click', () => {
  state.npTab = btn.dataset.nptab;
  document.querySelectorAll('[data-nptab]').forEach((b) => b.classList.toggle('is-active', b === btn));
  els.npLyricsPane.hidden = state.npTab !== 'lyrics';
  els.npQueuePane.hidden = state.npTab !== 'queue';
}));

document.querySelectorAll('[data-stab]').forEach((btn) => btn.addEventListener('click', () => {
  const tab = btn.dataset.stab;
  document.querySelectorAll('[data-stab]').forEach((b) => b.classList.toggle('is-active', b === btn));
  document.querySelectorAll('[data-spane]').forEach((p) => { p.hidden = p.dataset.spane !== tab; });
}));

document.querySelectorAll('[data-searchtab]').forEach((btn) => btn.addEventListener('click', () => {
  state.searchTab = btn.dataset.searchtab;
  document.querySelectorAll('[data-searchtab]').forEach((b) => b.classList.toggle('is-active', b === btn));
  renderSearch();
}));
els.searchClearBtn.addEventListener('click', () => {
  state.query = '';
  els.searchInput.value = '';
  renderSearch();
  els.searchInput.focus();
});

document.getElementById('closePlaylistModalBtn').addEventListener('click', () => { els.playlistModal.hidden = true; });
els.playlistModal.addEventListener('click', (e) => { if (e.target === els.playlistModal) els.playlistModal.hidden = true; });

document.getElementById('openClearCacheModalBtn').addEventListener('click', async () => {
  await refreshStorageStats();
  els.clearCacheModal.hidden = false;
});
['closeClearCacheModalBtn', 'cancelClearCacheBtn'].forEach((id) => {
  document.getElementById(id).addEventListener('click', () => { els.clearCacheModal.hidden = true; });
});
document.getElementById('confirmClearCacheBtn').addEventListener('click', async () => {
  const before = await refreshStorageStats();
  const lib = await invoke('clear_cache');
  state.colors = {};
  state.tracks = lib.tracks || [];
  els.clearCacheModal.hidden = true;
  renderLibrary(); renderSearch(); await refreshStorageStats();
  hydrateMissingColors(state.tracks);
  showToast(`Cleared ${before} MB of cache`);
});

document.getElementById('addFolderSettingsBtn').addEventListener('click', async () => {
  const folder = await invoke('pick_folder');
  if (!folder) return;
  const nextFolders = [...(state.settings.folders || []), folder];
  await saveSettingsPatch({ folders: nextFolders });
  const lib = await invoke('scan_library', { folders: nextFolders, full: false });
  state.tracks = lib.tracks || [];
  renderLibrary(); renderSearch();
});
document.getElementById('rescanFoldersBtn').addEventListener('click', async () => {
  const lib = await invoke('scan_library', { folders: null, full: false });
  state.tracks = lib.tracks || [];
  renderLibrary(); renderSearch();
});

const savedAmbience = localStorage.getItem('ypm_ambience') !== 'off';
document.documentElement.setAttribute('data-ambience', savedAmbience ? 'on' : 'off');
const ambienceCheckbox = document.getElementById('setAmbienceMode');
if (ambienceCheckbox) {
  ambienceCheckbox.checked = savedAmbience;
  ambienceCheckbox.addEventListener('change', (e) => {
    const on = e.target.checked;
    localStorage.setItem('ypm_ambience', on ? 'on' : 'off');
    document.documentElement.setAttribute('data-ambience', on ? 'on' : 'off');
  });
}

function applyCustomFont(name, dataUrl) {
  if (!dataUrl) return;
  let styleEl = document.getElementById('ypmCustomFontStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'ypmCustomFontStyle';
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@font-face { font-family: "YPMCustomFont"; src: url("${dataUrl}"); font-display: swap; }`;
  const opt = document.getElementById('customFontOpt');
  if (opt) {
    opt.hidden = false;
    opt.textContent = `Custom: ${name || 'Uploaded'}`;
  }
}

try {
  const savedCustomFont = JSON.parse(localStorage.getItem('ypm_custom_font') || 'null');
  if (savedCustomFont?.dataUrl) applyCustomFont(savedCustomFont.name, savedCustomFont.dataUrl);
} catch (_) {}

const savedLyricFont = localStorage.getItem('ypm_lyric_font') || 'display';
document.documentElement.setAttribute('data-lyric-font', savedLyricFont);
document.getElementById('setLyricFont').value = savedLyricFont;
document.getElementById('setLyricFont').addEventListener('change', (e) => {
  const val = e.target.value;
  localStorage.setItem('ypm_lyric_font', val);
  document.documentElement.setAttribute('data-lyric-font', val);
});

document.getElementById('uploadCustomFontBtn')?.addEventListener('click', () => {
  document.getElementById('customFontInput')?.click();
});
document.getElementById('customFontInput')?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = String(reader.result || '');
    const name = file.name.replace(/\.[^.]+$/, '');
    try {
      localStorage.setItem('ypm_custom_font', JSON.stringify({ name, dataUrl }));
      localStorage.setItem('ypm_lyric_font', 'custom');
    } catch (_) {}
    applyCustomFont(name, dataUrl);
    document.getElementById('setLyricFont').value = 'custom';
    document.documentElement.setAttribute('data-lyric-font', 'custom');
    showToast(`Font loaded: ${name}`);
  };
  reader.readAsDataURL(file);
});

document.getElementById('themeToggleBtn').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const nextTheme = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  const apply = () => saveSettingsPatch({ theme: nextTheme });
  if (!document.startViewTransition) return apply();
  const rect = btn.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const maxR = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const vt = document.startViewTransition(apply);
  await vt.ready;
  document.documentElement.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxR}px at ${x}px ${y}px)`] },
    { duration: 420, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' }
  );
});
document.querySelectorAll('.accent-dot').forEach((d) => d.addEventListener('click', () => saveSettingsPatch({ accent: d.dataset.accent })));
document.getElementById('setWasapiExclusive').addEventListener('change', (e) => saveSettingsPatch({ wasapiExclusive: e.target.checked }));
document.getElementById('setGapless').addEventListener('change', (e) => saveSettingsPatch({ gapless: e.target.checked }));
document.getElementById('setReplayGain').addEventListener('change', (e) => saveSettingsPatch({ replaygain: e.target.value }));
document.getElementById('setVibeMode').addEventListener('change', (e) => saveSettingsPatch({ vibeMode: e.target.value }));
document.getElementById('setEqEnabled').addEventListener('change', (e) => saveSettingsPatch({ eqEnabled: e.target.checked }));
document.getElementById('setEqPreset').addEventListener('change', (e) => {
  const preset = e.target.value;
  const gains = EQ_PRESETS[preset] || EQ_PRESETS.flat;
  saveSettingsPatch({ eqPreset: preset, eqGains: gains, eqEnabled: preset !== 'flat' });
});

els.searchInput.addEventListener('input', (e) => { state.query = e.target.value; renderSearch(); });

document.getElementById('dockExpandBtn').addEventListener('click', (e) => toggleNowPlaying(undefined, undefined, e.currentTarget));
document.getElementById('closeNowPlayingBtn').addEventListener('click', () => toggleNowPlaying(false));
document.getElementById('dockQueueBtn').addEventListener('click', (e) => toggleNowPlaying(true, 'queue', e.currentTarget));
document.getElementById('barTrackClick').addEventListener('click', (e) => {
  if (e.target.closest('#dockLikeBtn')) return;
  if (e.target.closest('#barArtist')) {
    e.stopPropagation();
    const cur = currentTrack();
    if (cur?.artist) openArtistByName(cur.artist);
    return;
  }
  toggleNowPlaying(undefined, undefined, e.currentTarget);
});
els.npArtist?.classList.add('ypm-link');
els.npAlbumLine?.classList.add('ypm-link');
els.barArtist?.classList.add('ypm-link');
els.npArtist?.addEventListener('click', () => {
  const cur = currentTrack();
  if (cur?.artist) openArtistByName(cur.artist);
});
els.npAlbumLine?.addEventListener('click', () => {
  const cur = currentTrack();
  if (cur?.album) openAlbumByName(cur.album);
});
els.dockLikeBtn.addEventListener('click', (e) => { e.stopPropagation(); const t = currentTrack(); if (t) toggleLikeTrack(t.id); });
els.npLikeBtn.addEventListener('click', () => { const t = currentTrack(); if (t) toggleLikeTrack(t.id); });

els.shuffleBtn.addEventListener('click', () => saveSettingsPatch({ shuffle: !state.shuffle }));
els.repeatBtn.addEventListener('click', () => {
  const order = ['off', 'all', 'one'];
  const next = order[(order.indexOf(state.repeat) + 1) % order.length];
  saveSettingsPatch({ repeat: next });
});
els.playBtn.addEventListener('click', () => invoke('player_pause', { paused: !state.player.paused }));
document.getElementById('nextBtn').addEventListener('click', playNextTrack);
document.getElementById('prevBtn').addEventListener('click', playPrevTrack);

els.volumeSlider.addEventListener('input', (e) => invoke('player_volume', { volume: Number(e.target.value) }));
document.getElementById('volMuteBtn').addEventListener('click', () => {
  const curVol = Number(els.volumeSlider.value);
  const nextVol = curVol > 0 ? (state.mutedPrevVol = curVol, 0) : (state.mutedPrevVol || 85);
  els.volumeSlider.value = String(nextVol);
  invoke('player_volume', { volume: nextVol });
});

let isSeeking = false;
function seekAtPointer(clientX) {
  const rect = els.dockProgressPill.getBoundingClientRect();
  const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  if (state.player.duration > 0) {
    els.dockSeekTooltip.hidden = false;
    els.dockSeekTooltip.style.left = `${ratio * 100}%`;
    els.dockSeekTooltip.textContent = fmtTime(ratio * state.player.duration);
  }
  if (isSeeking && state.player.duration > 0) {
    els.dockProgressFill.style.width = `${ratio * 100}%`;
  }
  return ratio * (state.player.duration || 0);
}
els.dockProgressPill.addEventListener('pointerdown', (e) => { isSeeking = true; seekAtPointer(e.clientX); });
els.dockProgressPill.addEventListener('pointermove', (e) => { seekAtPointer(e.clientX); });
els.dockProgressPill.addEventListener('pointerleave', () => { if (!isSeeking) els.dockSeekTooltip.hidden = true; });
window.addEventListener('pointermove', (e) => { if (isSeeking) seekAtPointer(e.clientX); });
window.addEventListener('pointerup', (e) => {
  if (!isSeeking) return;
  isSeeking = false;
  els.dockSeekTooltip.hidden = true;
  const sec = seekAtPointer(e.clientX);
  if (state.player.duration > 0 && Number.isFinite(sec)) invoke('player_seek', { seconds: sec });
});

document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  if (e.key === 'Escape') {
    if (!els.playlistModal.hidden) els.playlistModal.hidden = true;
    else if (!els.clearCacheModal.hidden) els.clearCacheModal.hidden = true;
    else if (state.npOpen) toggleNowPlaying(false);
    else if (state.cfOpen) toggleCoverflow(false);
  }
  if (e.code === 'Space') { e.preventDefault(); els.playBtn.click(); }
  if (e.key === 'ArrowRight') { if (state.cfOpen && albumRail) albumRail.next(); else playNextTrack(); }
  if (e.key === 'ArrowLeft') { if (state.cfOpen && albumRail) albumRail.previous(); else playPrevTrack(); }
  if (e.key === 'l' || e.key === 'L') { const t = currentTrack(); if (t) toggleLikeTrack(t.id); }
  if (e.key === 'n' || e.key === 'N') toggleNowPlaying();
  if (e.key === 'c' || e.key === 'C') toggleCoverflow();
  if (e.key === '/') { e.preventDefault(); switchNav('search'); }
});

async function refreshPluginsUi(overridePayload) {
  const data = overridePayload || await invoke('get_plugins');
  if (!data || !Array.isArray(data.installed)) return;
  state.pluginsData = data;
  state.activeSource = data.activeSource || 'local';

  const pillsEl = document.getElementById('musicSourcePills');
  pillsEl.innerHTML = (data.sources || []).map((s) => `
    <button type="button" class="source-pill${s.id === state.activeSource ? ' is-active' : ''}" data-src-id="${escapeHtml(s.id)}">
      <span class="source-pill-dot">${s.id === state.activeSource ? '✓' : ''}</span>
      <span>${escapeHtml(s.name)}</span>
    </button>
  `).join('');
  pillsEl.querySelectorAll('[data-src-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.srcId;
      const next = await invoke('set_music_source', { id });
      refreshPluginsUi(next);
      showToast(`Music source: ${btn.textContent.trim()}`);
      if (id === 'pureplay.gdrive') await loadGdriveLibrary(true);
      else { applyActiveSource(); renderLibrary(); renderSearch(); }
    });
  });

  document.getElementById('plgInstalledCount').textContent = String(1 + data.installed.length);
  document.getElementById('plgOfficialCount').textContent = String((data.official || []).length);

  const mount = document.getElementById('pluginsListMount');
  if (state.pluginsTab === 'official') {
    mount.innerHTML = (data.official || []).map((o) => `
      <div class="plugin-card">
        <div class="plugin-card-head">
          <div class="plugin-card-icon" style="background:${escapeHtml(o.iconBg || '#27272a')};color:#fff">${escapeHtml(o.name.slice(0, 2).toUpperCase())}</div>
          <div>
            <div class="plugin-card-title">${escapeHtml(o.name)} <span class="plugin-badge">v${escapeHtml(o.version)}</span></div>
            <div class="plugin-card-author">${escapeHtml(o.author)}</div>
          </div>
        </div>
        <div class="plugin-card-desc">${escapeHtml(o.description)}</div>
        <div class="plugin-card-foot">
          <span class="plugin-card-status">${o.installed ? 'Installed' : 'GitHub Official'}</span>
          <button type="button" class="${o.installed ? 'pill-dark' : 'pill-white'}" data-inst-repo="${escapeHtml(o.repo)}">${o.installed ? 'Reinstall' : 'Install'}</button>
        </div>
      </div>
    `).join('');
    mount.querySelectorAll('[data-inst-repo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        showToast('Installing plugin from GitHub…');
        const res = await invoke('install_plugin', { input: btn.dataset.instRepo });
        if (res.error) showToast(res.error);
        else { showToast('Plugin installed'); refreshPluginsUi(res); }
      });
    });
    return;
  }

  const localCard = `
    <div class="plugin-card">
      <div class="plugin-card-head">
        <div class="plugin-card-icon">🎵</div>
        <div>
          <div class="plugin-card-title">Local Music <span class="plugin-badge">Built-in</span>${state.activeSource === 'local' ? '<span class="plugin-badge plugin-badge-active">Active</span>' : ''}</div>
          <div class="plugin-card-author">PurePlay</div>
        </div>
      </div>
      <div class="plugin-card-desc">Play audio files stored on your computer</div>
      <div class="plugin-card-foot">
        <span class="plugin-card-status">${escapeHtml(data.localMeta || 'Local folders')}</span>
        <button type="button" class="pill-dark" id="localPlgSettingsBtn">Settings</button>
      </div>
    </div>
  `;

  const extCards = data.installed.map((p) => `
    <div class="plugin-card">
      <div class="plugin-card-head">
        <div class="plugin-card-icon">${escapeHtml(p.name.slice(0, 2).toUpperCase())}</div>
        <div>
          <div class="plugin-card-title">${escapeHtml(p.name)} <span class="plugin-badge">v${escapeHtml(p.version)}</span>${state.activeSource === p.id ? '<span class="plugin-badge plugin-badge-active">Active</span>' : ''}</div>
          <div class="plugin-card-author">${escapeHtml(p.author)}</div>
        </div>
      </div>
      <div class="plugin-card-desc">${escapeHtml(p.description || 'Community plugin')}</div>
      <div class="plugin-card-foot">
        <span class="plugin-card-status">${p.enabled ? (p.exports?.join(', ') || 'Enabled') : 'Disabled'}</span>
        <div style="display:flex;gap:8px;align-items:center">
          ${p.id === 'pureplay.gdrive' ? `<button type="button" class="pill-dark" data-cfg-plg="pureplay.gdrive">Configure</button>` : ''}
          <button type="button" class="pill-dark" data-tog-plg="${escapeHtml(p.id)}" data-next-en="${!p.enabled}">${p.enabled ? 'Disable' : 'Enable'}</button>
          <button type="button" class="pill-ghost" data-rm-plg="${escapeHtml(p.id)}">Uninstall</button>
        </div>
      </div>
    </div>
  `).join('');

  mount.innerHTML = localCard + extCards;
  document.getElementById('localPlgSettingsBtn')?.addEventListener('click', () => {
    document.querySelector('[data-stab="folders"]')?.click();
  });
  mount.querySelectorAll('[data-cfg-plg="pureplay.gdrive"]').forEach((btn) => {
    btn.addEventListener('click', () => openGdriveModal());
  });
  mount.querySelectorAll('[data-tog-plg]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = await invoke('toggle_plugin', { id: btn.dataset.togPlg, enabled: btn.dataset.nextEn === 'true' });
      refreshPluginsUi(next);
    });
  });
  mount.querySelectorAll('[data-rm-plg]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = await invoke('remove_plugin', { id: btn.dataset.rmPlg });
      refreshPluginsUi(next);
      showToast('Plugin uninstalled');
    });
  });
}

function renderMcpUi(cfg) {
  if (!cfg) return;
  document.getElementById('setMcpEnabled').checked = Boolean(cfg.enabled);
  document.getElementById('setMcpPort').value = String(cfg.port || 30888);
  document.getElementById('setMcpLazy').checked = Boolean(cfg.lazyMode);
  document.getElementById('setMcpReadOnly').checked = Boolean(cfg.readOnly);
  document.getElementById('setMcpTokenReq').checked = Boolean(cfg.requireToken);
  document.getElementById('mcpStatusLine').textContent = cfg.running ? `● Running on http://127.0.0.1:${cfg.port}/mcp` : 'Stopped';
  document.getElementById('mcpTokenPreview').textContent = `Token: ${cfg.token || 'ypm-local-token'}`;
  const httpCfg = { mcpServers: { pureplay: { url: `http://127.0.0.1:${cfg.port || 30888}/mcp` } } };
  const stdioCfg = { mcpServers: { pureplay: { command: 'npx', args: ['-y', 'mcp-remote', `http://127.0.0.1:${cfg.port || 30888}/mcp`] } } };
  document.getElementById('mcpHttpConfigBox').textContent = JSON.stringify(httpCfg, null, 2);
  document.getElementById('mcpStdioConfigBox').textContent = JSON.stringify(stdioCfg, null, 2);
}

async function refreshMcpUi() {
  const cfg = await invoke('get_mcp');
  renderMcpUi(cfg);
}

async function patchMcp(patch) {
  const cfg = await invoke('update_mcp', { patch });
  renderMcpUi(cfg);
}

document.querySelectorAll('[data-plgtab]').forEach((btn) => btn.addEventListener('click', () => {
  state.pluginsTab = btn.dataset.plgtab;
  document.querySelectorAll('[data-plgtab]').forEach((b) => b.classList.toggle('is-active', b === btn));
  refreshPluginsUi(state.pluginsData);
}));
document.getElementById('findPluginsBtn').addEventListener('click', () => {
  document.querySelector('[data-plgtab="official"]')?.click();
});
document.getElementById('openPluginsFolderBtn').addEventListener('click', () => invoke('open_plugins_folder'));
document.getElementById('reloadPluginsBtn').addEventListener('click', async () => {
  await refreshPluginsUi();
  showToast('Plugins reloaded');
});
document.getElementById('openInstallPluginBtn').addEventListener('click', () => {
  document.getElementById('installPluginModal').hidden = false;
  document.getElementById('installPluginInput').focus();
});
['closeInstallPluginBtn', 'cancelInstallPluginBtn'].forEach((id) => {
  document.getElementById(id).addEventListener('click', () => { document.getElementById('installPluginModal').hidden = true; });
});
document.getElementById('confirmInstallPluginBtn').addEventListener('click', async () => {
  const input = document.getElementById('installPluginInput').value.trim();
  if (!input) return;
  showToast('Installing plugin…');
  const res = await invoke('install_plugin', { input });
  if (res?.error) { showToast(res.error); return; }
  document.getElementById('installPluginModal').hidden = true;
  document.getElementById('installPluginInput').value = '';
  refreshPluginsUi(res);
  showToast('Plugin installed');
});
document.getElementById('setMcpEnabled').addEventListener('change', (e) => patchMcp({ enabled: e.target.checked }));
document.getElementById('applyMcpPortBtn').addEventListener('click', () => patchMcp({ port: Number(document.getElementById('setMcpPort').value) || 30888 }));
document.getElementById('setMcpLazy').addEventListener('change', (e) => patchMcp({ lazyMode: e.target.checked }));
document.getElementById('setMcpReadOnly').addEventListener('change', (e) => patchMcp({ readOnly: e.target.checked }));
document.getElementById('setMcpTokenReq').addEventListener('change', (e) => patchMcp({ requireToken: e.target.checked }));
document.getElementById('copyMcpHttpBtn').addEventListener('click', () => {
  navigator.clipboard?.writeText(document.getElementById('mcpHttpConfigBox').textContent);
  showToast('Copied HTTP MCP config');
});
document.getElementById('copyMcpStdioBtn').addEventListener('click', () => {
  navigator.clipboard?.writeText(document.getElementById('mcpStdioConfigBox').textContent);
  showToast('Copied Stdio MCP config');
});

document.getElementById('closeGdriveModalBtn')?.addEventListener('click', () => {
  document.getElementById('gdriveModal').hidden = true;
});
document.getElementById('cancelGdriveBtn')?.addEventListener('click', () => {
  document.getElementById('gdriveModal').hidden = true;
});
document.getElementById('connectGdriveBtn')?.addEventListener('click', async () => {
  const driveLink = document.getElementById('gdriveLinkInput').value.trim();
  const accessToken = document.getElementById('gdriveTokenInput').value.trim();
  const apiKey = document.getElementById('gdriveApiKeyInput').value.trim();
  const statusEl = document.getElementById('gdriveStatusLine');
  statusEl.textContent = 'Connecting to Google Drive…';
  const args = { driveLink };
  if (accessToken) args.accessToken = accessToken;
  if (apiKey) args.apiKey = apiKey;
  const res = await invoke('call_plugin', { pluginId: 'pureplay.gdrive', fnName: 'configure', args });
  if (res?.error) {
    statusEl.textContent = res.error;
    return;
  }
  const payload = res?.result || res || {};
  state.driveTracks = Array.isArray(payload.tracks) ? payload.tracks : [];
  const next = await invoke('set_music_source', { id: 'pureplay.gdrive' });
  refreshPluginsUi(next);
  applyActiveSource();
  renderLibrary();
  renderSearch();
  document.getElementById('gdriveModal').hidden = true;
  showToast(`Google Drive: loaded ${state.driveTracks.length} tracks`);
});

async function boot() {
  if (typeof window !== 'undefined' && window.__TAURI_INTERNALS__) {
    const wc = document.getElementById('windowControls');
    if (wc) wc.hidden = false;
    const appWin = getCurrentWindow();
    document.getElementById('winMinBtn')?.addEventListener('click', () => appWin.minimize());
    document.getElementById('winMaxBtn')?.addEventListener('click', () => appWin.toggleMaximize());
    document.getElementById('winCloseBtn')?.addEventListener('click', () => appWin.close());
  }

  const [s, lib, colors, ud, pStatus, plgData, qSnap] = await Promise.all([
    invoke('get_settings'),
    invoke('get_library'),
    invoke('get_colors'),
    invoke('get_userdata'),
    invoke('player_status'),
    invoke('get_plugins'),
    invoke('player_get_queue').catch(() => null)
  ]);
  if (s) applySettingsUi(s);
  state.colors = colors || {};
  state.allTracks = lib?.tracks || [];
  if (plgData?.activeSource) state.activeSource = plgData.activeSource;
  if (state.activeSource === 'pureplay.gdrive') {
    await loadGdriveLibrary(false);
  }
  applyActiveSource();
  applyUserData(ud);
  if (pStatus) handlePlayerStatus(pStatus);

  // Restore active track & queue when reopened from System Tray
  if (pStatus?.filePath) {
    const allKnown = [...state.allTracks, ...state.driveTracks];
    if (qSnap?.items?.length) {
      state.queue = qSnap.items.map((qi) => allKnown.find((t) => t.filePath === qi.filePath) || qi);
      state.queueIndex = Math.max(0, Math.min(state.queue.length - 1, qSnap.index || 0));
    }
    const activeTrack = state.queue[state.queueIndex] || allKnown.find((t) => t.filePath === pStatus.filePath);
    if (activeTrack) {
      updateNowPlayingMeta(activeTrack);
      loadLyrics(activeTrack);
    }
  }

  renderLibrary();
  renderSearch();
  hydrateMissingColors(state.tracks);

  await listen('mpv:status', (ev) => handlePlayerStatus(ev.payload));
  await listen('mpv:track-ended', playNextTrack);
  await listen('mpv:queue-index', (ev) => {
    const idx = Number(ev.payload);
    if (Number.isFinite(idx) && state.queue[idx]) {
      state.queueIndex = idx;
      updateNowPlayingMeta(state.queue[idx]);
      renderQueueShredder();
      renderSongsPane();
      loadLyrics(state.queue[idx]);
    }
  });
  refreshPluginsUi(plgData);
  refreshMcpUi();
}

boot();
