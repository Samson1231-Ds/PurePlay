import { invoke as tauriInvoke, convertFileSrc as tauriConvert } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';

const isTauri = () => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);

export function coverSrc(coverPath) {
  if (!coverPath) return '';
  if (coverPath.startsWith('/api/') || coverPath.startsWith('http') || coverPath.startsWith('data:')) {
    return coverPath;
  }
  return isTauri() ? tauriConvert(coverPath) : coverPath;
}

async function httpJson(url, opts) {
  const res = await fetch(url, opts);
  return res.json();
}

export async function apiInvoke(cmd, args = {}) {
  if (isTauri()) return tauriInvoke(cmd, args);
  switch (cmd) {
    case 'get_settings': return httpJson('/api/settings');
    case 'update_settings': return httpJson('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args.patch || {}) });
    case 'get_library': return httpJson('/api/library');
    case 'scan_library': return httpJson('/api/library/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'pick_folder': return null;
    case 'get_colors': return httpJson('/api/colors');
    case 'save_colors': return httpJson('/api/colors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'get_cache_stats': return httpJson('/api/cache/stats');
    case 'clear_cache': return httpJson('/api/cache/clear', { method: 'POST' });
    case 'get_lyrics': return httpJson(`/api/lyrics?lrcPath=${encodeURIComponent(args.lrcPath || '')}&filePath=${encodeURIComponent(args.filePath || '')}`);
    case 'get_userdata': return httpJson('/api/userdata');
    case 'toggle_like': return httpJson('/api/userdata/like', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'create_playlist': return httpJson('/api/userdata/playlists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'create', ...args }) });
    case 'update_playlist': return httpJson('/api/userdata/playlists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'update', ...args }) });
    case 'delete_playlist': return httpJson('/api/userdata/playlists', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete', ...args }) });
    case 'player_status': return httpJson('/api/player/status');
    case 'player_play': return httpJson('/api/player/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'player_set_queue': return null;
    case 'player_get_queue': return { items: [], index: 0 };
    case 'player_pause': return httpJson('/api/player/pause', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'player_seek': return httpJson('/api/player/seek', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'player_volume': return httpJson('/api/player/volume', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    case 'get_plugins': return httpJson('/api/plugins');
    case 'toggle_plugin': return httpJson('/api/plugins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'toggle', ...args }) });
    case 'set_music_source': return httpJson('/api/plugins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set-source', ...args }) });
    case 'install_plugin': return httpJson('/api/plugins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'install', ...args }) });
    case 'open_plugins_folder': return httpJson('/api/plugins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'open-folder' }) });
    case 'call_plugin': return httpJson('/api/plugins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'call', id: args.id || args.pluginId, fn: args.fn || args.fnName, args: args.args || {} }) });
    case 'remove_plugin': return httpJson('/api/plugins', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'remove', ...args }) });
    case 'get_mcp': return httpJson('/api/mcp');
    case 'update_mcp': return httpJson('/api/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args.patch || {}) });
    default: return null;
  }
}

let sharedSse = null;
export async function apiListen(event, cb) {
  if (isTauri()) return tauriListen(event, cb);
  if (!sharedSse) sharedSse = new EventSource('/api/player/events');
  if (event === 'mpv:status') {
    sharedSse.addEventListener('message', (ev) => {
      try { cb({ payload: JSON.parse(ev.data) }); } catch (_) {}
    });
  } else if (event === 'mpv:track-ended') {
    sharedSse.addEventListener('track-ended', () => cb({ payload: null }));
  } else if (event === 'mpv:queue-index') {
    // Handled natively in Tauri
  }
}
