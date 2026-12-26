import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadLibrary, scanFolders, loadColors, saveColors, getCacheStats, clearCacheAndRescan, parseLrcFile, COVERS_DIR } = require('./_reference_node/server/library.js');
const { getSettings, updateSettings } = require('./_reference_node/server/settings.js');
const pluginHost = require('./_reference_node/server/plugin-host.js');
const mpv = require('./_reference_node/server/mpv-ipc.js');

const DATA_DIR = path.resolve('data');
const USERDATA_FILE = path.join(DATA_DIR, 'userdata.json');
const PLUGINS_FILE = path.join(DATA_DIR, 'plugins.json');
const MCP_FILE = path.join(DATA_DIR, 'mcp.json');
const PORT = 3199;

const DEFAULT_PLUGINS = [
  { id: 'local-metadata-lyrics', name: 'Local Metadata & Lyrics', version: '1.0.0', description: 'Extracts embedded USLT/SYLT/FLAC lyrics and sidecar .lrc files.', capability: 'lyrics', enabled: true, builtin: true },
  { id: 'wasapi-lavfi-dsp', name: 'WASAPI & lavfi Audio DSP', version: '1.0.0', description: 'Bit-perfect WASAPI output, 10-band EQ, and Vibe sound modes.', capability: 'audio', enabled: true, builtin: true }
];

function loadPlugins() {
  try {
    if (fs.existsSync(PLUGINS_FILE)) {
      const list = JSON.parse(fs.readFileSync(PLUGINS_FILE, 'utf8'));
      if (Array.isArray(list) && list.length) return list;
    }
  } catch (_) {}
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PLUGINS_FILE, JSON.stringify(DEFAULT_PLUGINS, null, 2));
  return DEFAULT_PLUGINS;
}

function savePlugins(list) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(PLUGINS_FILE, JSON.stringify(list, null, 2));
  return list;
}

let mcpHttpServer = null;
function loadMcp() {
  const def = { enabled: false, port: 30888, lazyMode: true, readOnly: false, requireToken: false, token: 'ypm-local-token', running: false };
  try {
    if (fs.existsSync(MCP_FILE)) {
      const cur = { ...def, ...JSON.parse(fs.readFileSync(MCP_FILE, 'utf8')) };
      cur.running = Boolean(mcpHttpServer);
      return cur;
    }
  } catch (_) {}
  return def;
}

function syncMcpServer(cfg) {
  if (mcpHttpServer) { try { mcpHttpServer.close(); } catch (_) {} mcpHttpServer = null; }
  if (!cfg.enabled) return { ...cfg, running: false };
  mcpHttpServer = http.createServer(async (req, res) => {
    if (cfg.requireToken && req.headers.authorization !== `Bearer ${cfg.token}`) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }
    const rpc = await readBody(req);
    const id = rpc.id ?? null;
    if (rpc.method === 'initialize') {
      return sendJson(res, 200, { jsonrpc: '2.0', id, result: { protocolVersion: '2024-11-05', serverInfo: { name: 'yesplaymusic-mcp', version: '3.2.0' }, capabilities: { tools: {} } } });
    }
    if (rpc.method === 'tools/list') {
      return sendJson(res, 200, {
        jsonrpc: '2.0', id,
        result: {
          tools: [
            { name: 'get_now_playing', description: 'Get current playback status and track' },
            { name: 'search_library', description: 'Search local music tracks' },
            { name: 'list_playlists', description: 'List playlists and liked songs count' },
            { name: 'player_play_pause', description: 'Toggle or set pause state' }
          ]
        }
      });
    }
    if (rpc.method === 'tools/call') {
      const name = rpc.params?.name;
      let out = { error: 'Unknown tool' };
      if (name === 'get_now_playing') out = mpv.getStatus();
      else if (name === 'search_library') {
        const q = String(rpc.params?.arguments?.query || '').toLowerCase();
        const lib = loadLibrary();
        out = { tracks: (lib.tracks || []).filter((t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)).slice(0, 20) };
      } else if (name === 'list_playlists') {
        const ud = loadUserData();
        out = { likedCount: ud.likedIds.length, playlists: ud.playlists };
      } else if (name === 'player_play_pause') {
        if (cfg.readOnly) out = { error: 'Read-Only Safe Mode is enabled' };
        else { mpv.setPaused(Boolean(rpc.params?.arguments?.paused)); out = { ok: true }; }
      }
      return sendJson(res, 200, { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out) }] } });
    }
    return sendJson(res, 200, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
  });
  mcpHttpServer.listen(Number(cfg.port) || 30888, '127.0.0.1');
  return { ...cfg, running: true };
}

function loadUserData() {
  try {
    if (fs.existsSync(USERDATA_FILE)) {
      const r = JSON.parse(fs.readFileSync(USERDATA_FILE, 'utf8'));
      return { likedIds: r.likedIds || [], playlists: r.playlists || [] };
    }
  } catch (_) {}
  return { likedIds: [], playlists: [] };
}

function saveUserData(d) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(USERDATA_FILE, JSON.stringify(d, null, 2), 'utf8');
  return d;
}

function sendJson(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch (_) { resolve({}); } });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const p = decodeURIComponent(url.pathname);

  if (p === '/api/settings') {
    if (req.method === 'GET') return sendJson(res, 200, getSettings());
    const patch = await readBody(req);
    const next = updateSettings(patch);
    mpv.applyAudioSettings(next);
    return sendJson(res, 200, next);
  }
  if (p === '/api/library') {
    const lib = loadLibrary();
    lib.tracks = (lib.tracks || []).map((t) => ({
      ...t,
      coverPath: t.coverUrl ? `/api/cover/${path.basename(t.coverUrl)}` : ''
    }));
    return sendJson(res, 200, lib);
  }
  if (p === '/api/library/scan') {
    const body = await readBody(req);
    const lib = await scanFolders(body.folders || getSettings().folders, { full: Boolean(body.full) });
    lib.tracks = (lib.tracks || []).map((t) => ({
      ...t,
      coverPath: t.coverUrl ? `/api/cover/${path.basename(t.coverUrl)}` : ''
    }));
    return sendJson(res, 200, lib);
  }
  if (p === '/api/colors') {
    if (req.method === 'GET') return sendJson(res, 200, loadColors());
    const body = await readBody(req);
    return sendJson(res, 200, saveColors(body.colors || {}));
  }
  if (p === '/api/cache/stats') return sendJson(res, 200, getCacheStats());
  if (p === '/api/cache/clear') {
    const lib = await clearCacheAndRescan();
    return sendJson(res, 200, lib);
  }
  if (p === '/api/lyrics') {
    return sendJson(res, 200, await parseLrcFile(url.searchParams.get('lrcPath') || '', url.searchParams.get('filePath') || ''));
  }
  if (p === '/api/plugins') {
    if (req.method === 'GET') {
      const lib = loadLibrary();
      const albums = new Set((lib.tracks || []).map((t) => `${t.album}|${t.artist}`)).size;
      const folders = (getSettings().folders || []).length;
      return sendJson(res, 200, pluginHost.getPluginsPayload({ folders, albums }));
    }
    const body = await readBody(req);
    try {
      if (body.action === 'toggle') pluginHost.togglePluginEnabled(body.id, Boolean(body.enabled));
      else if (body.action === 'set-source') pluginHost.setActiveSource(body.id);
      else if (body.action === 'install') await pluginHost.installPluginFromInput(body.input);
      else if (body.action === 'remove') pluginHost.uninstallPlugin(body.id);
      else if (body.action === 'open-folder') pluginHost.openPluginsFolderWindows();
      else if (body.action === 'call') {
        const result = await pluginHost.callPlugin(body.id, body.fn, body.args || {});
        return sendJson(res, 200, { ok: true, result });
      }
      const lib = loadLibrary();
      const albums = new Set((lib.tracks || []).map((t) => `${t.album}|${t.artist}`)).size;
      const folders = (getSettings().folders || []).length;
      return sendJson(res, 200, pluginHost.getPluginsPayload({ folders, albums }));
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }
  if (p === '/api/mcp') {
    if (req.method === 'GET') return sendJson(res, 200, loadMcp());
    const patch = await readBody(req);
    const next = { ...loadMcp(), ...patch };
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(MCP_FILE, JSON.stringify(next, null, 2));
    return sendJson(res, 200, syncMcpServer(next));
  }
  if (p === '/api/userdata') return sendJson(res, 200, loadUserData());
  if (p === '/api/userdata/like') {
    const body = await readBody(req);
    const ud = loadUserData();
    const set = new Set(ud.likedIds);
    if (set.has(body.trackId)) set.delete(body.trackId); else set.add(body.trackId);
    ud.likedIds = Array.from(set);
    return sendJson(res, 200, saveUserData(ud));
  }
  if (p === '/api/userdata/playlists') {
    const body = await readBody(req);
    const ud = loadUserData();
    if (body.action === 'create') {
      ud.playlists.unshift({ id: Date.now().toString(36), name: body.name || 'Playlist', trackIds: body.trackIds || [], createdAt: Date.now() });
    } else if (body.action === 'update') {
      const pl = ud.playlists.find((x) => x.id === body.id);
      if (pl && body.addTrackId && !pl.trackIds.includes(body.addTrackId)) pl.trackIds.push(body.addTrackId);
    } else if (body.action === 'delete') {
      ud.playlists = ud.playlists.filter((x) => x.id !== body.id);
    }
    return sendJson(res, 200, saveUserData(ud));
  }
  if (p.startsWith('/api/cover/')) {
    const file = path.join(COVERS_DIR, path.basename(p));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': file.endsWith('.png') ? 'image/png' : 'image/jpeg' });
    return fs.createReadStream(file).pipe(res);
  }
  if (p === '/api/player/status') return sendJson(res, 200, mpv.getStatus());
  if (p === '/api/player/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    mpv.ensureMpv();
    mpv.addSseClient(res);
    return;
  }
  if (p === '/api/player/play') { const b = await readBody(req); mpv.playFile(b.filePath); return sendJson(res, 200, { ok: true }); }
  if (p === '/api/player/pause') { const b = await readBody(req); mpv.setPaused(Boolean(b.paused)); return sendJson(res, 200, { ok: true }); }
  if (p === '/api/player/seek') { const b = await readBody(req); mpv.seekTo(b.seconds); return sendJson(res, 200, { ok: true }); }
  if (p === '/api/player/volume') { const b = await readBody(req); const v = Math.max(0, Math.min(100, Number(b.volume) || 0)); updateSettings({ volume: v }); mpv.setVolume(v); return sendJson(res, 200, v); }

  res.writeHead(404);
  res.end('Not found');
});

mpv.ensureMpv();
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Dev bridge running at http://127.0.0.1:${PORT}`);
});
