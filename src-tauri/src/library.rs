use crate::paths::{colors_file, covers_dir, library_file};
use crate::settings::get_settings;
use lofty::config::ParseOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::picture::MimeType;
use lofty::probe::Probe;
use lofty::tag::{Accessor, ItemKey};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha1::{Digest, Sha1};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const AUDIO_EXTS: &[&str] = &[
    "flac", "mp3", "m4a", "wav", "aiff", "aif", "ogg", "opus", "ape", "aac",
];
const COVER_NAMES: &[&str] = &[
    "cover.jpg",
    "cover.png",
    "folder.jpg",
    "folder.png",
    "front.jpg",
    "album.jpg",
];

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    pub id: String,
    pub file_path: String,
    pub folder: String,
    pub folder_name: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub artists: Vec<String>,
    pub album: String,
    #[serde(default)]
    pub year: String,
    #[serde(default)]
    pub track_no: u32,
    #[serde(default = "default_disc")]
    pub disc_no: u32,
    #[serde(default)]
    pub duration_sec: u64,
    #[serde(default)]
    pub codec: String,
    #[serde(default)]
    pub sample_rate: u32,
    #[serde(default)]
    pub cover_url: String,
    #[serde(default)]
    pub cover_path: String,
    #[serde(default)]
    pub lrc_path: String,
    #[serde(default)]
    pub embedded_lyrics: String,
    #[serde(default)]
    pub added_at: u64,
    #[serde(default)]
    pub mtime_ms: u64,
    #[serde(default)]
    pub size: u64,
}

fn default_disc() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    pub scanned_at: Option<u64>,
    pub tracks: Vec<Track>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub covers_bytes: u64,
    pub index_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time: f64,
    pub text: String,
    pub translation: String,
}

fn sha1_16(input: &str) -> String {
    let mut h = Sha1::new();
    h.update(input.as_bytes());
    hex::encode(&h.finalize()[..8])
}

fn resolve_cover_path(track: &mut Track) {
    if !track.cover_path.is_empty() && Path::new(&track.cover_path).exists() {
        return;
    }
    if let Some(name) = track.cover_url.strip_prefix("/api/cover/") {
        let p = covers_dir().join(name);
        if p.exists() {
            track.cover_path = p.to_string_lossy().to_string();
        }
    }
}

pub fn load_library() -> Library {
    if let Ok(txt) = fs::read_to_string(library_file()) {
        if let Ok(mut lib) = serde_json::from_str::<Library>(&txt) {
            for t in &mut lib.tracks {
                resolve_cover_path(t);
            }
            return lib;
        }
    }
    Library::default()
}

fn save_library(lib: &Library) {
    let _ = fs::create_dir_all(covers_dir());
    if let Ok(json) = serde_json::to_string_pretty(lib) {
        let _ = fs::write(library_file(), json);
    }
}

pub fn load_colors() -> HashMap<String, Value> {
    fs::read_to_string(colors_file())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn save_colors(patch: HashMap<String, Value>) -> HashMap<String, Value> {
    let _ = fs::create_dir_all(covers_dir());
    let mut cur = load_colors();
    for (k, v) in patch {
        cur.insert(k, v);
    }
    if let Ok(json) = serde_json::to_string_pretty(&cur) {
        let _ = fs::write(colors_file(), json);
    }
    cur
}

fn split_artists(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut buf = String::new();
    for token in raw.split(&[',', '/', '&'][..]) {
        let t = token.trim();
        if !t.is_empty() {
            buf.clear();
            buf.push_str(t);
            out.push(buf.clone());
        }
    }
    if out.is_empty() {
        out.push("Local Artist".to_string());
    }
    out
}

fn walk_audio_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            walk_audio_files(&path, out);
        } else if path.is_file() {
            if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
                if AUDIO_EXTS.contains(&ext.to_ascii_lowercase().as_str()) {
                    out.push(path);
                }
            }
        }
    }
}

fn find_folder_cover(dir: &Path) -> (String, String) {
    for name in COVER_NAMES {
        let candidate = dir.join(name);
        if candidate.exists() {
            let hash = sha1_16(&candidate.to_string_lossy());
            let ext = candidate
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| format!(".{}", e.to_ascii_lowercase()))
                .unwrap_or_else(|| ".jpg".to_string());
            let file_name = format!("{}{}", hash, ext);
            let dest = covers_dir().join(&file_name);
            if !dest.exists() {
                let _ = fs::copy(&candidate, &dest);
            }
            return (
                format!("/api/cover/{}", file_name),
                dest.to_string_lossy().to_string(),
            );
        }
    }
    (String::new(), String::new())
}

pub fn scan_folders(folders: Vec<String>, full: bool) -> Library {
    let _ = fs::create_dir_all(covers_dir());
    let prev = load_library();
    let prev_map: HashMap<String, Track> = prev
        .tracks
        .into_iter()
        .map(|t| (t.file_path.clone(), t))
        .collect();

    let mut tracks = Vec::new();
    let mut seen = HashSet::new();

    for root in folders {
        let root_path = PathBuf::from(&root);
        if !root_path.exists() {
            continue;
        }
        let mut files = Vec::new();
        walk_audio_files(&root_path, &mut files);

        for file_path in files {
            let file_str = file_path.to_string_lossy().to_string();
            if !seen.insert(file_str.clone()) {
                continue;
            }

            let meta_fs = fs::metadata(&file_path).ok();
            let mtime_ms = meta_fs
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);
            let size = meta_fs.as_ref().map(|m| m.len()).unwrap_or(0);

            if !full {
                if let Some(mut existing) = prev_map.get(&file_str).cloned() {
                    if existing.mtime_ms == mtime_ms && existing.size == size {
                        resolve_cover_path(&mut existing);
                        tracks.push(existing);
                        continue;
                    }
                }
            }

            let dir = file_path.parent().unwrap_or_else(|| Path::new("."));
            let base_name = file_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Track");
            let lrc_candidate = dir.join(format!("{}.lrc", base_name));
            let lrc_path = if lrc_candidate.exists() {
                lrc_candidate.to_string_lossy().to_string()
            } else {
                String::new()
            };

            let tagged = Probe::open(&file_path)
                .ok()
                .and_then(|p| p.options(ParseOptions::new()).read().ok());

            let mut title = base_name.to_string();
            let mut artist = dir
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|s| s.to_str())
                .unwrap_or("Local Artist")
                .to_string();
            let mut album = dir
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or("Local Album")
                .to_string();
            let mut year = String::new();
            let mut track_no = 0;
            let mut disc_no = 1;
            let mut duration_sec = 0;
            let mut codec = file_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("AUDIO")
                .to_ascii_uppercase();
            let mut sample_rate = 0;
            let mut cover_url = String::new();
            let mut cover_path = String::new();
            let mut embedded_lyrics = String::new();

            if let Some(ref tf) = tagged {
                let props = tf.properties();
                duration_sec = props.duration().as_secs();
                sample_rate = props.sample_rate().unwrap_or(0);
                codec = format!("{:?}", tf.file_type()).to_ascii_uppercase();

                if let Some(tag) = tf.primary_tag().or_else(|| tf.first_tag()) {
                    if let Some(t) = tag.title() {
                        if !t.trim().is_empty() {
                            title = t.trim().to_string();
                        }
                    }
                    if let Some(a) = tag.artist() {
                        if !a.trim().is_empty() {
                            artist = a.trim().to_string();
                        }
                    }
                    if let Some(al) = tag.album() {
                        if !al.trim().is_empty() {
                            album = al.trim().to_string();
                        }
                    }
                    if let Some(y) = tag.year() {
                        year = y.to_string();
                    }
                    track_no = tag.track().unwrap_or(0);
                    disc_no = tag.disk().unwrap_or(1);

                    if let Some(lyr) = extract_lyrics_from_file(tf) {
                        embedded_lyrics = lyr;
                    }

                    if let Some(pic) = tag.pictures().first() {
                        let key = format!("{}|{}", artist, album).to_ascii_lowercase();
                        let hash = sha1_16(&key);
                        let ext = match pic.mime_type() {
                            Some(MimeType::Png) => ".png",
                            _ => ".jpg",
                        };
                        let file_name = format!("{}{}", hash, ext);
                        let dest = covers_dir().join(&file_name);
                        if !dest.exists() {
                            let _ = fs::write(&dest, pic.data());
                        }
                        cover_url = format!("/api/cover/{}", file_name);
                        cover_path = dest.to_string_lossy().to_string();
                    }
                }
            }

            if cover_path.is_empty() {
                let (cu, cp) = find_folder_cover(dir);
                cover_url = cu;
                cover_path = cp;
            }

            tracks.push(Track {
                id: sha1_16(&file_str),
                file_path: file_str,
                folder: dir.to_string_lossy().to_string(),
                folder_name: dir
                    .file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Music")
                    .to_string(),
                title,
                artists: split_artists(&artist),
                artist,
                album,
                year,
                track_no,
                disc_no,
                duration_sec,
                codec,
                sample_rate,
                cover_url,
                cover_path,
                lrc_path,
                embedded_lyrics,
                added_at: mtime_ms,
                mtime_ms,
                size,
            });
        }
    }

    tracks.sort_by(|a, b| {
        a.album
            .cmp(&b.album)
            .then(a.disc_no.cmp(&b.disc_no))
            .then(a.track_no.cmp(&b.track_no))
            .then(a.title.cmp(&b.title))
    });

    let now = std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);
    let lib = Library {
        scanned_at: Some(now),
        tracks,
    };
    save_library(&lib);
    lib
}

pub fn get_cache_stats() -> CacheStats {
    let mut covers_bytes = 0u64;
    if let Ok(entries) = fs::read_dir(covers_dir()) {
        for e in entries.flatten() {
            if let Ok(m) = e.metadata() {
                covers_bytes += m.len();
            }
        }
    }
    let mut index_bytes = 0u64;
    if let Ok(m) = fs::metadata(library_file()) {
        index_bytes += m.len();
    }
    if let Ok(m) = fs::metadata(colors_file()) {
        index_bytes += m.len();
    }
    CacheStats {
        covers_bytes,
        index_bytes,
        total_bytes: covers_bytes + index_bytes,
    }
}

pub fn clear_cache_and_rescan() -> Library {
    let _ = fs::remove_dir_all(covers_dir());
    let _ = fs::remove_file(colors_file());
    let _ = fs::remove_file(library_file());
    scan_folders(get_settings().folders, true)
}

fn extract_lyrics_from_tag(tag: &lofty::tag::Tag) -> Option<String> {
    if let Some(lyr) = tag.get_string(&ItemKey::Lyrics) {
        if !lyr.trim().is_empty() {
            return Some(lyr.trim().to_string());
        }
    }
    let mut fallback: Option<String> = None;
    for item in tag.items() {
        let is_lyric_key = match item.key() {
            ItemKey::Lyrics => true,
            ItemKey::Unknown(k) => matches!(
                k.to_ascii_uppercase().as_str(),
                "LYRICS" | "UNSYNCEDLYRICS" | "SYNCEDLYRICS" | "UNSYNCED LYRICS" | "USLT" | "SYLT"
            ),
            _ => false,
        };
        if is_lyric_key {
            if let Some(val) = item.value().text() {
                let t = val.trim();
                if !t.is_empty() {
                    if t.contains('[') && t.contains(':') {
                        return Some(t.to_string());
                    }
                    if fallback.is_none() {
                        fallback = Some(t.to_string());
                    }
                }
            }
        }
    }
    fallback
}

fn extract_lyrics_from_file(tf: &lofty::file::TaggedFile) -> Option<String> {
    if let Some(pt) = tf.primary_tag() {
        if let Some(lyr) = extract_lyrics_from_tag(pt) {
            return Some(lyr);
        }
    }
    for tag in tf.tags() {
        if let Some(lyr) = extract_lyrics_from_tag(tag) {
            return Some(lyr);
        }
    }
    None
}

pub fn parse_lrc_text(text: &str) -> Vec<LyricLine> {
    let mut raw_lines: Vec<(f64, String)> = Vec::new();
    for line in text.lines() {
        let mut rest = line.trim();
        let mut times = Vec::new();
        while rest.starts_with('[') {
            if let Some(end) = rest.find(']') {
                let tag = &rest[1..end];
                if let Some((mm, ss)) = tag.split_once(':') {
                    if let (Ok(m), Ok(s)) = (mm.parse::<f64>(), ss.parse::<f64>()) {
                        times.push(m * 60.0 + s);
                        rest = &rest[end + 1..];
                        continue;
                    }
                }
            }
            break;
        }
        let body = rest.trim();
        if !times.is_empty() && !body.is_empty() {
            for t in times {
                raw_lines.push((t, body.to_string()));
            }
        }
    }
    if raw_lines.is_empty() {
        return text
            .lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .map(|l| LyricLine {
                time: -1.0,
                text: l.to_string(),
                translation: String::new(),
            })
            .collect();
    }
    raw_lines.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut grouped: Vec<LyricLine> = Vec::new();
    for (time, body) in raw_lines {
        if let Some(prev) = grouped.last_mut() {
            if (prev.time - time).abs() < 0.08 {
                if prev.translation.is_empty() {
                    prev.translation = body;
                } else {
                    prev.translation.push(' ');
                    prev.translation.push_str(&body);
                }
                continue;
            }
        }
        grouped.push(LyricLine {
            time,
            text: body,
            translation: String::new(),
        });
    }
    grouped
}

pub fn parse_lrc_file(lrc_path: &str, file_path: &str) -> Vec<LyricLine> {
    if !lrc_path.is_empty() && Path::new(lrc_path).exists() {
        if let Ok(text) = fs::read_to_string(lrc_path) {
            let lines = parse_lrc_text(&text);
            if !lines.is_empty() {
                return lines;
            }
        }
    }
    if !file_path.is_empty() && Path::new(file_path).exists() {
        if let Ok(tf) = Probe::open(file_path).and_then(|p| p.options(ParseOptions::new()).read()) {
            if let Some(lyr) = extract_lyrics_from_file(&tf) {
                return parse_lrc_text(&lyr);
            }
        }
    }
    vec![]
}
