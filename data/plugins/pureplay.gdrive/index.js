const AUDIO_EXT_RE = /\.(flac|mp3|m4a|aac|wav|ogg|opus|alac|aiff|wma|webm)$/i;

function parseDriveUrl(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return null;
  const folderMatch =
    s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/) ||
    s.match(/folderview\?[^#]*id=([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return { type: 'folder', id: folderMatch[1] };

  const fileMatch =
    s.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/) ||
    s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (fileMatch) return { type: 'file', id: fileMatch[1] };

  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) {
    return { type: 'folder', id: s };
  }
  return null;
}

function parseAudioMeta(filename = 'Track.mp3') {
  const clean = String(filename).replace(/\s+/g, ' ').trim();
  const extMatch = clean.match(AUDIO_EXT_RE);
  const codec = extMatch ? extMatch[1].toUpperCase() : 'STREAM';
  const base = clean.replace(AUDIO_EXT_RE, '').replace(/^\d{1,3}[\s._-]+/, '');
  const parts = base.split(/\s+-\s+/);
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim() || 'Google Drive',
      title: parts.slice(1).join(' - ').trim() || base,
      codec
    };
  }
  return {
    artist: 'Google Drive',
    title: base || clean,
    codec
  };
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function buildTrack(fileId, filename, folderName = 'Google Drive', thumb = '') {
  const meta = parseAudioMeta(filename);
  return {
    id: `gdrive:${fileId}`,
    source: 'pureplay.gdrive',
    driveFileId: fileId,
    title: meta.title,
    artist: meta.artist,
    album: folderName || 'Google Drive',
    codec: meta.codec,
    duration: 0,
    year: '',
    filePath: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}&confirm=t`,
    coverPath: thumb || ''
  };
}

async function enrichTrackMetadata(track, host) {
  try {
    const q = `${track.artist !== 'Google Drive' ? track.artist + ' ' : ''}${track.title}`.trim();
    if (!q) return track;
    const res = await host.fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&limit=1`);
    if (!res.ok) return track;
    const data = await res.json().catch(() => ({}));
    const hit = data?.results?.[0];
    if (!hit) return track;
    return {
      ...track,
      title: track.title || hit.trackName || track.title,
      artist: track.artist === 'Google Drive' && hit.artistName ? hit.artistName : track.artist,
      album: hit.collectionName || track.album,
      year: hit.releaseDate ? String(hit.releaseDate).slice(0, 4) : track.year,
      durationSec: hit.trackTimeMillis ? Math.round(hit.trackTimeMillis / 1000) : (track.durationSec || 0),
      coverPath: hit.artworkUrl100 ? String(hit.artworkUrl100).replace('100x100bb', '600x600bb') : track.coverPath
    };
  } catch (_) {
    return track;
  }
}

async function listPublicFolder(folderId, host) {
  const url = `https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(folderId)}#list`;
  const res = await host.fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) PurePlay/1.0' }
  });
  if (!res.ok) {
    throw new Error(`Google Drive folder returned HTTP ${res.status}. Ensure sharing is "Anyone with the link".`);
  }
  const html = await res.text();
  if (/accounts\.google\.com\/ServiceLogin/i.test(html)) {
    throw new Error('This Google Drive folder is private. Set sharing to "Anyone with the link" or sign in with an OAuth token.');
  }

  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const folderName = titleMatch ? decodeHtml(titleMatch[1]).replace(/\s*-\s*Google Drive\s*$/i, '').trim() : 'Google Drive';

  const tracks = [];
  const seen = new Set();

  // Primary pattern in embeddedfolderview #list
  const entryRe = /id="entry-([a-zA-Z0-9_-]{10,})"[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
  let m;
  while ((m = entryRe.exec(html))) {
    const fileId = m[1];
    const name = decodeHtml(m[2]);
    if (!seen.has(fileId) && AUDIO_EXT_RE.test(name)) {
      seen.add(fileId);
      tracks.push(buildTrack(fileId, name, folderName));
    }
  }

  // Fallback pattern for anchor links
  if (tracks.length === 0) {
    const linkRe = /href="https:\/\/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})\/[^"]*"[^>]*>[\s\S]*?<div class="flip-entry-title">([^<]+)<\/div>/g;
    while ((m = linkRe.exec(html))) {
      const fileId = m[1];
      const name = decodeHtml(m[2]);
      if (!seen.has(fileId) && AUDIO_EXT_RE.test(name)) {
        seen.add(fileId);
        tracks.push(buildTrack(fileId, name, folderName));
      }
    }
  }

  return { folderName, tracks };
}

async function listWithDriveApi({ folderId, query, accessToken, apiKey }, host) {
  const clauses = ["trashed = false", "(mimeType contains 'audio/' or name contains '.flac' or name contains '.mp3' or name contains '.m4a' or name contains '.wav' or name contains '.ogg' or name contains '.opus')"];
  if (folderId) clauses.push(`'${folderId}' in parents`);
  if (query) clauses.push(`name contains '${String(query).replace(/'/g, "\\'")}'`);

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '200',
    fields: 'files(id,name,mimeType,size)',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true'
  });
  if (apiKey) params.set('key', apiKey);

  const headers = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await host.fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Google Drive API error (${res.status})`);
  }
  const files = Array.isArray(data.files) ? data.files : [];
  return files.map((f) => buildTrack(f.id, f.name, 'Google Drive'));
}

export async function getConfig(_args, host) {
  return {
    driveLink: host.storage.get('driveLink') || '',
    hasAccessToken: Boolean(host.storage.get('accessToken')),
    hasApiKey: Boolean(host.storage.get('apiKey')),
    folderName: host.storage.get('folderName') || 'Google Drive',
    tracks: host.storage.get('tracks') || []
  };
}

export async function configure(args = {}, host) {
  const driveLink = args.driveLink !== undefined ? String(args.driveLink).trim() : (host.storage.get('driveLink') || '');
  const accessToken = args.accessToken !== undefined ? String(args.accessToken).trim() : (host.storage.get('accessToken') || '');
  const apiKey = args.apiKey !== undefined ? String(args.apiKey).trim() : (host.storage.get('apiKey') || '');

  host.storage.set('driveLink', driveLink);
  if (args.accessToken !== undefined) host.storage.set('accessToken', accessToken);
  if (args.apiKey !== undefined) host.storage.set('apiKey', apiKey);

  const parsed = parseDriveUrl(driveLink);
  let folderName = 'Google Drive';
  let tracks = [];

  if (parsed?.type === 'file') {
    tracks = [buildTrack(parsed.id, args.fileName || 'Google Drive Audio.mp3', 'Google Drive')];
  } else if (accessToken || apiKey) {
    tracks = await listWithDriveApi({ folderId: parsed?.type === 'folder' ? parsed.id : '', accessToken, apiKey }, host);
  } else if (parsed?.type === 'folder') {
    const out = await listPublicFolder(parsed.id, host);
    folderName = out.folderName;
    tracks = out.tracks;
  } else if (!driveLink) {
    host.storage.set('tracks', []);
    return { ok: true, count: 0, folderName, tracks: [] };
  } else {
    throw new Error('Could not recognize Google Drive folder or file link.');
  }

  host.storage.set('folderName', folderName);
  const enriched = await Promise.all(tracks.slice(0, 40).map((t) => enrichTrackMetadata(t, host)));
  const finalTracks = [...enriched, ...tracks.slice(40)];
  host.storage.set('tracks', finalTracks);
  return { ok: true, count: finalTracks.length, folderName, tracks: finalTracks };
}

export async function getLibrary(_args, host) {
  const cached = host.storage.get('tracks');
  if (Array.isArray(cached) && cached.length > 0) {
    return { folderName: host.storage.get('folderName') || 'Google Drive', tracks: cached };
  }
  const driveLink = host.storage.get('driveLink') || '';
  const accessToken = host.storage.get('accessToken') || '';
  const apiKey = host.storage.get('apiKey') || '';
  if (!driveLink && !accessToken && !apiKey) {
    return { folderName: 'Google Drive', tracks: [] };
  }
  const res = await configure({}, host);
  return { folderName: res.folderName, tracks: res.tracks };
}

export async function search(args = {}, host) {
  const q = String(args.query || '').trim().toLowerCase();
  const lib = await getLibrary({}, host);
  const tracks = !q
    ? lib.tracks
    : lib.tracks.filter((t) => `${t.title} ${t.artist} ${t.album}`.toLowerCase().includes(q));
  return { tracks };
}

export async function stream(args = {}, _host) {
  const id = String(args.driveFileId || args.id || '').replace(/^gdrive:/, '');
  if (!id) throw new Error('Missing Google Drive file ID');
  return {
    url: `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}&confirm=t`
  };
}
