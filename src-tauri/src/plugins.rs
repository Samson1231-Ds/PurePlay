use crate::library::load_library;
use crate::paths::data_dir;
use crate::settings::get_settings;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct PluginsState {
    #[serde(default = "default_local")]
    active_source: String,
    #[serde(default)]
    disabled: HashMap<String, bool>,
    #[serde(default)]
    origins: HashMap<String, String>,
}

fn default_local() -> String {
    "local".to_string()
}

fn plugins_dir() -> PathBuf {
    data_dir().join("plugins")
}

fn plugin_data_dir(id: &str) -> PathBuf {
    data_dir().join("plugin-data").join(id)
}

fn state_file() -> PathBuf {
    data_dir().join("plugins-state.json")
}

fn load_state() -> PluginsState {
    if let Ok(txt) = fs::read_to_string(state_file()) {
        if let Ok(st) = serde_json::from_str::<PluginsState>(&txt) {
            return st;
        }
    }
    PluginsState {
        active_source: "local".to_string(),
        disabled: HashMap::new(),
        origins: HashMap::new(),
    }
}

fn save_state(st: &PluginsState) {
    let _ = fs::create_dir_all(plugins_dir());
    if let Ok(txt) = serde_json::to_string_pretty(st) {
        let _ = fs::write(state_file(), txt);
    }
}

fn detect_exports(code: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in code.lines() {
        let t = line.trim();
        if let Some(rest) = t.strip_prefix("export ") {
            let rest = rest.strip_prefix("async ").unwrap_or(rest);
            if let Some(fn_rest) = rest.strip_prefix("function ") {
                if let Some(name) = fn_rest.split('(').next() {
                    let clean = name.trim();
                    if !clean.is_empty() {
                        out.push(clean.to_string());
                    }
                }
            }
        }
    }
    out
}

fn list_installed(st: &PluginsState) -> Vec<Value> {
    let _ = fs::create_dir_all(plugins_dir());
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(plugins_dir()) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let manifest_path = path.join("plugin.json");
            if !manifest_path.exists() {
                continue;
            }
            if let Ok(m_txt) = fs::read_to_string(&manifest_path) {
                if let Ok(m) = serde_json::from_str::<Value>(&m_txt) {
                    let id = m
                        .get("id")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| entry.file_name().to_string_lossy().to_string());
                    let main_name = m
                        .get("main")
                        .and_then(|v| v.as_str())
                        .unwrap_or("index.js");
                    let code = fs::read_to_string(path.join(main_name)).unwrap_or_default();
                    let exports = detect_exports(&code);
                    let is_source = exports.iter().any(|e| e == "search" || e == "stream" || e == "getLibrary");
                    let enabled = !st.disabled.get(&id).copied().unwrap_or(false);
                    out.push(json!({
                        "id": id,
                        "name": m.get("name").and_then(|v| v.as_str()).unwrap_or(&id),
                        "version": m.get("version").and_then(|v| v.as_str()).unwrap_or("1.0.0"),
                        "author": m.get("author").and_then(|v| v.as_str()).unwrap_or("Community"),
                        "description": m.get("description").and_then(|v| v.as_str()).unwrap_or(""),
                        "main": main_name,
                        "exports": exports,
                        "isSource": is_source,
                        "enabled": enabled,
                        "origin": st.origins.get(&id).cloned().unwrap_or_default()
                    }));
                }
            }
        }
    }
    out
}

pub fn get_plugins_payload() -> Value {
    let st = load_state();
    let installed = list_installed(&st);
    let installed_ids: HashSet<String> = installed
        .iter()
        .filter_map(|p| p.get("id").and_then(|v| v.as_str()).map(|s| s.to_string()))
        .collect();

    let mut sources = vec![json!({ "id": "local", "name": "Local Music", "builtin": true })];
    for p in &installed {
        if p.get("enabled").and_then(|v| v.as_bool()).unwrap_or(false)
            && p.get("isSource").and_then(|v| v.as_bool()).unwrap_or(false)
        {
            sources.push(json!({
                "id": p["id"],
                "name": p["name"],
                "builtin": false
            }));
        }
    }

    let active_valid = sources
        .iter()
        .any(|s| s.get("id").and_then(|v| v.as_str()) == Some(st.active_source.as_str()));
    let active_source = if active_valid {
        st.active_source.clone()
    } else {
        "local".to_string()
    };

    let lib = load_library();
    let folders_count = get_settings().folders.len();
    let albums_count = lib
        .tracks
        .iter()
        .map(|t| t.album.as_str())
        .collect::<HashSet<_>>()
        .len();
    let local_meta = format!("{} folders, {} albums", folders_count, albums_count);

    let official = vec![
        json!({
            "id": "pureplay.gdrive",
            "name": "Google Drive",
            "version": "1.0.0",
            "author": "PurePlay",
            "description": "Stream audio from any Google Drive link (Anyone with the link) or sign in with a Drive OAuth token / API key.",
            "repo": "pureplay/pureplay-plugin-gdrive",
            "iconBg": "#0f9d58",
            "installed": installed_ids.contains("pureplay.gdrive")
        }),
        json!({
            "id": "nzj.youtube-music",
            "name": "YouTube Music",
            "version": "0.1.2",
            "author": "NZJ-Jimmy",
            "description": "Search, browse and listen to YouTube Music in YesPlayMusic.",
            "repo": "NZJ-Jimmy/yesplaymusic-plugin-youtube-music",
            "iconBg": "#ef4444",
            "installed": installed_ids.contains("nzj.youtube-music")
        }),
        json!({
            "id": "yesplaymusic.jellyfin",
            "name": "Jellyfin",
            "version": "1.0.0",
            "author": "YesPlayMusic",
            "description": "Connect and stream your personal Jellyfin media server.",
            "repo": "qier222/yesplaymusic-plugin-jellyfin",
            "iconBg": "#8b5cf6",
            "installed": installed_ids.contains("yesplaymusic.jellyfin")
        }),
    ];

    json!({
        "activeSource": active_source,
        "pluginsDir": plugins_dir().to_string_lossy(),
        "sources": sources,
        "localMeta": local_meta,
        "installed": installed,
        "official": official
    })
}

pub fn toggle_plugin(id: &str, enabled: bool) -> Value {
    let mut st = load_state();
    if enabled {
        st.disabled.remove(id);
    } else {
        st.disabled.insert(id.to_string(), true);
        if st.active_source == id {
            st.active_source = "local".to_string();
        }
    }
    save_state(&st);
    get_plugins_payload()
}

pub fn set_music_source(id: &str) -> Value {
    let mut st = load_state();
    st.active_source = if id.trim().is_empty() {
        "local".to_string()
    } else {
        id.trim().to_string()
    };
    save_state(&st);
    get_plugins_payload()
}

pub fn remove_plugin(id: &str) -> Value {
    let mut st = load_state();
    let dir = plugins_dir().join(id);
    if dir.exists() {
        let _ = fs::remove_dir_all(dir);
    }
    let ddir = plugin_data_dir(id);
    if ddir.exists() {
        let _ = fs::remove_dir_all(ddir);
    }
    if st.active_source == id {
        st.active_source = "local".to_string();
    }
    st.disabled.remove(id);
    st.origins.remove(id);
    save_state(&st);
    get_plugins_payload()
}

pub fn open_plugins_folder() {
    let dir = plugins_dir();
    let _ = fs::create_dir_all(&dir);
    #[cfg(windows)]
    {
        let _ = Command::new("explorer.exe").arg(dir).spawn();
    }
}

fn read_plugin_storage(id: &str) -> Value {
    let file = plugin_data_dir(id).join("storage.json");
    if let Ok(txt) = fs::read_to_string(file) {
        if let Ok(v) = serde_json::from_str::<Value>(&txt) {
            return v;
        }
    }
    json!({})
}

fn write_plugin_storage(id: &str, data: &Value) {
    let dir = plugin_data_dir(id);
    let _ = fs::create_dir_all(&dir);
    if let Ok(txt) = serde_json::to_string_pretty(data) {
        let _ = fs::write(dir.join("storage.json"), txt);
    }
}

fn curl_get(url: &str, bearer: Option<&str>) -> Result<String, String> {
    let mut cmd = Command::new("curl.exe");
    cmd.args(["-sL", "--max-time", "20", "-A", "Mozilla/5.0 PurePlay/1.0"]);
    if let Some(tok) = bearer {
        if !tok.is_empty() {
            cmd.args(["-H", &format!("Authorization: Bearer {}", tok)]);
        }
    }
    cmd.arg(url);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().map_err(|e| format!("curl failed: {}", e))?;
    if !out.status.success() {
        return Err(format!("Network request failed ({})", out.status));
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

fn is_audio_filename(name: &str) -> bool {
    let lower = name.to_lowercase();
    [".flac", ".mp3", ".m4a", ".aac", ".wav", ".ogg", ".opus", ".alac", ".aiff", ".wma", ".webm"]
        .iter()
        .any(|ext| lower.ends_with(ext))
}

fn build_gdrive_track(file_id: &str, filename: &str, folder_name: &str) -> Value {
    let clean = filename.trim();
    let codec = clean
        .rsplit('.')
        .next()
        .map(|s| s.to_uppercase())
        .unwrap_or_else(|| "STREAM".to_string());
    let base = match clean.rfind('.') {
        Some(idx) => &clean[..idx],
        None => clean,
    };
    let (artist, title) = if let Some((a, t)) = base.split_once(" - ") {
        (a.trim().to_string(), t.trim().to_string())
    } else {
        ("Google Drive".to_string(), base.trim().to_string())
    };
    json!({
        "id": format!("gdrive:{}", file_id),
        "source": "pureplay.gdrive",
        "driveFileId": file_id,
        "title": title,
        "artist": artist,
        "album": folder_name,
        "codec": codec,
        "durationSec": 0,
        "year": "",
        "filePath": format!("https://drive.google.com/uc?export=download&id={}&confirm=t", file_id),
        "coverPath": ""
    })
}

fn enrich_gdrive_track(track: &mut Value) {
    let title = track.get("title").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let artist = track.get("artist").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let q = if artist.is_empty() || artist == "Google Drive" {
        title.clone()
    } else {
        format!("{} {}", artist, title)
    };
    if q.trim().is_empty() {
        return;
    }
    let url = format!(
        "https://itunes.apple.com/search?term={}&media=music&limit=1",
        urlencoding_simple(&q)
    );
    if let Ok(body) = curl_get(&url, None) {
        if let Ok(parsed) = serde_json::from_str::<Value>(&body) {
            if let Some(hit) = parsed.get("results").and_then(|r| r.as_array()).and_then(|a| a.first()) {
                if artist == "Google Drive" {
                    if let Some(a) = hit.get("artistName").and_then(|v| v.as_str()) {
                        track["artist"] = json!(a);
                    }
                }
                if let Some(alb) = hit.get("collectionName").and_then(|v| v.as_str()) {
                    track["album"] = json!(alb);
                }
                if let Some(rel) = hit.get("releaseDate").and_then(|v| v.as_str()) {
                    if rel.len() >= 4 {
                        track["year"] = json!(&rel[..4]);
                    }
                }
                if let Some(ms) = hit.get("trackTimeMillis").and_then(|v| v.as_u64()) {
                    track["durationSec"] = json!(ms / 1000);
                }
                if let Some(art) = hit.get("artworkUrl100").and_then(|v| v.as_str()) {
                    track["coverPath"] = json!(art.replace("100x100bb", "600x600bb"));
                }
            }
        }
    }
}

fn parse_drive_url(raw: &str) -> Option<(&'static str, String)> {
    let s = raw.trim();
    if s.is_empty() {
        return None;
    }
    if let Some(pos) = s.find("/folders/") {
        let rest = &s[pos + 9..];
        let id: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .collect();
        if id.len() >= 10 {
            return Some(("folder", id));
        }
    }
    if let Some(pos) = s.find("/file/d/") {
        let rest = &s[pos + 8..];
        let id: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .collect();
        if id.len() >= 10 {
            return Some(("file", id));
        }
    }
    if let Some(pos) = s.find("id=") {
        let rest = &s[pos + 3..];
        let id: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
            .collect();
        if id.len() >= 10 {
            return Some(("file", id));
        }
    }
    if s.len() >= 20 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Some(("folder", s.to_string()));
    }
    None
}

fn parse_embedded_folder_html(html: &str) -> (String, Vec<Value>) {
    let folder_name = if let (Some(a), Some(b)) = (html.find("<title>"), html.find("</title>")) {
        if b > a + 7 {
            html[a + 7..b]
                .replace(" - Google Drive", "")
                .replace("&amp;", "&")
                .trim()
                .to_string()
        } else {
            "Google Drive".to_string()
        }
    } else {
        "Google Drive".to_string()
    };

    let mut tracks = Vec::new();
    let mut seen = HashSet::new();
    let mut cursor = 0;
    while let Some(pos) = html[cursor..].find("id=\"entry-") {
        let start = cursor + pos + 10;
        if let Some(end_q) = html[start..].find('"') {
            let file_id = &html[start..start + end_q];
            let chunk = &html[start..(start + 1200).min(html.len())];
            if let Some(tpos) = chunk.find("class=\"flip-entry-title\">") {
                let tstart = tpos + 25;
                if let Some(tend) = chunk[tstart..].find("</div>") {
                    let name = chunk[tstart..tstart + tend]
                        .replace("&amp;", "&")
                        .replace("&#39;", "'")
                        .replace("&quot;", "\"");
                    if !seen.contains(file_id) && is_audio_filename(&name) {
                        seen.insert(file_id.to_string());
                        tracks.push(build_gdrive_track(file_id, &name, &folder_name));
                    }
                }
            }
            cursor = start + end_q;
        } else {
            break;
        }
    }
    (folder_name, tracks)
}

fn call_gdrive(fn_name: &str, args: &Value) -> Result<Value, String> {
    let mut store = read_plugin_storage("pureplay.gdrive");
    match fn_name {
        "getConfig" => Ok(json!({
            "driveLink": store.get("driveLink").and_then(|v| v.as_str()).unwrap_or(""),
            "hasAccessToken": store.get("accessToken").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false),
            "hasApiKey": store.get("apiKey").and_then(|v| v.as_str()).map(|s| !s.is_empty()).unwrap_or(false),
            "folderName": store.get("folderName").and_then(|v| v.as_str()).unwrap_or("Google Drive"),
            "tracks": store.get("tracks").cloned().unwrap_or_else(|| json!([]))
        })),
        "configure" => {
            if let Some(v) = args.get("driveLink").and_then(|v| v.as_str()) {
                store["driveLink"] = json!(v.trim());
            }
            if let Some(v) = args.get("accessToken").and_then(|v| v.as_str()) {
                store["accessToken"] = json!(v.trim());
            }
            if let Some(v) = args.get("apiKey").and_then(|v| v.as_str()) {
                store["apiKey"] = json!(v.trim());
            }
            let drive_link = store.get("driveLink").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let access_token = store.get("accessToken").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let api_key = store.get("apiKey").and_then(|v| v.as_str()).unwrap_or("").to_string();

            let parsed = parse_drive_url(&drive_link);
            let mut folder_name = "Google Drive".to_string();
            let mut tracks: Vec<Value> = Vec::new();

            if let Some(("file", fid)) = parsed {
                tracks.push(build_gdrive_track(&fid, "Google Drive Audio.mp3", "Google Drive"));
            } else if !access_token.is_empty() || !api_key.is_empty() {
                let folder_clause = if let Some(("folder", ref fid)) = parsed {
                    format!(" and '{}' in parents", fid)
                } else {
                    String::new()
                };
                let q = format!("trashed = false and mimeType contains 'audio/'{}", folder_clause);
                let mut url = format!(
                    "https://www.googleapis.com/drive/v3/files?q={}&pageSize=200&fields=files(id,name,mimeType)&supportsAllDrives=true&includeItemsFromAllDrives=true",
                    urlencoding_simple(&q)
                );
                if !api_key.is_empty() {
                    url.push_str(&format!("&key={}", api_key));
                }
                let body = curl_get(&url, if access_token.is_empty() { None } else { Some(&access_token) })?;
                let parsed_json: Value = serde_json::from_str(&body).map_err(|_| "Invalid Drive API response".to_string())?;
                if let Some(err_msg) = parsed_json.pointer("/error/message").and_then(|v| v.as_str()) {
                    return Err(err_msg.to_string());
                }
                if let Some(files) = parsed_json.get("files").and_then(|v| v.as_array()) {
                    for f in files {
                        let id = f.get("id").and_then(|v| v.as_str()).unwrap_or("");
                        let name = f.get("name").and_then(|v| v.as_str()).unwrap_or("Track.mp3");
                        if !id.is_empty() {
                            tracks.push(build_gdrive_track(id, name, "Google Drive"));
                        }
                    }
                }
            } else if let Some(("folder", fid)) = parsed {
                let html = curl_get(
                    &format!("https://drive.google.com/embeddedfolderview?id={}#list", fid),
                    None,
                )?;
                let (fn_name, list) = parse_embedded_folder_html(&html);
                folder_name = fn_name;
                tracks = list;
            } else if !drive_link.is_empty() {
                return Err("Could not recognize Google Drive folder or file link.".to_string());
            }

            for t in tracks.iter_mut().take(30) {
                enrich_gdrive_track(t);
            }
            store["folderName"] = json!(folder_name);
            store["tracks"] = json!(tracks);
            write_plugin_storage("pureplay.gdrive", &store);
            Ok(json!({
                "ok": true,
                "count": tracks.len(),
                "folderName": folder_name,
                "tracks": tracks
            }))
        }
        "getLibrary" => {
            let tracks = store.get("tracks").cloned().unwrap_or_else(|| json!([]));
            if tracks.as_array().map(|a| !a.is_empty()).unwrap_or(false) {
                Ok(json!({
                    "folderName": store.get("folderName").and_then(|v| v.as_str()).unwrap_or("Google Drive"),
                    "tracks": tracks
                }))
            } else {
                call_gdrive("configure", &json!({}))
            }
        }
        "search" => {
            let q = args
                .get("query")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_lowercase();
            let lib = call_gdrive("getLibrary", &json!({}))?;
            let list = lib
                .get("tracks")
                .and_then(|v| v.as_array())
                .cloned()
                .unwrap_or_default();
            let filtered: Vec<Value> = if q.is_empty() {
                list
            } else {
                list.into_iter()
                    .filter(|t| {
                        let text = format!(
                            "{} {} {}",
                            t.get("title").and_then(|v| v.as_str()).unwrap_or(""),
                            t.get("artist").and_then(|v| v.as_str()).unwrap_or(""),
                            t.get("album").and_then(|v| v.as_str()).unwrap_or("")
                        )
                        .to_lowercase();
                        text.contains(&q)
                    })
                    .collect()
            };
            Ok(json!({ "tracks": filtered }))
        }
        "stream" => {
            let id = args
                .get("driveFileId")
                .or_else(|| args.get("id"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim_start_matches("gdrive:");
            Ok(json!({
                "url": format!("https://drive.google.com/uc?export=download&id={}&confirm=t", id)
            }))
        }
        _ => Err(format!("Unknown Google Drive method: {}", fn_name)),
    }
}

fn urlencoding_simple(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            b' ' => out.push_str("%20"),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub fn call_plugin(plugin_id: &str, fn_name: &str, args: Value) -> Value {
    if plugin_id == "pureplay.gdrive" {
        return match call_gdrive(fn_name, &args) {
            Ok(v) => json!({ "result": v }),
            Err(e) => json!({ "error": e }),
        };
    }
    json!({ "error": format!("Plugin {} is not supported in native mode", plugin_id) })
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| e.to_string())?;
    for entry in fs::read_dir(src).map_err(|e| e.to_string())?.flatten() {
        let p = entry.path();
        let target = dst.join(entry.file_name());
        if p.is_dir() {
            copy_dir_recursive(&p, &target)?;
        } else {
            fs::copy(&p, &target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn find_manifest_dir(root: &Path) -> Option<PathBuf> {
    if root.join("plugin.json").exists() {
        return Some(root.to_path_buf());
    }
    if let Ok(entries) = fs::read_dir(root) {
        for e in entries.flatten() {
            if e.path().is_dir() {
                if let Some(hit) = find_manifest_dir(&e.path()) {
                    return Some(hit);
                }
            }
        }
    }
    None
}

fn download_to_file(url: &str, dest: &Path) -> Result<(), String> {
    let mut cmd = Command::new("curl.exe");
    cmd.args([
        "-sL",
        "--fail",
        "--max-time",
        "45",
        "-A",
        "PurePlay-Tauri/1.0",
        "-o",
        &dest.to_string_lossy(),
        url,
    ]);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().map_err(|e| format!("curl failed: {}", e))?;
    if !out.status.success() {
        return Err(format!("Failed to download plugin ({})", out.status));
    }
    Ok(())
}

pub fn install_plugin(raw_input: &str) -> Value {
    let input = raw_input.trim();
    if input.is_empty() {
        return json!({ "error": "Missing plugin URL, GitHub repo, or local folder path" });
    }

    let _ = fs::create_dir_all(plugins_dir());

    // Local directory install
    let local_path = Path::new(input);
    if local_path.exists() && local_path.is_dir() {
        let manifest_path = local_path.join("plugin.json");
        if !manifest_path.exists() {
            return json!({ "error": "No plugin.json found in selected folder" });
        }
        let Ok(m_txt) = fs::read_to_string(&manifest_path) else {
            return json!({ "error": "Failed to read plugin.json" });
        };
        let Ok(manifest) = serde_json::from_str::<Value>(&m_txt) else {
            return json!({ "error": "Invalid plugin.json" });
        };
        let id = manifest
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("custom.plugin")
            .replace(|c: char| !c.is_ascii_alphanumeric() && c != '.' && c != '_' && c != '-', "_");
        let dest = plugins_dir().join(&id);
        let _ = fs::remove_dir_all(&dest);
        if let Err(e) = copy_dir_recursive(local_path, &dest) {
            return json!({ "error": e });
        }
        let mut st = load_state();
        st.origins.insert(id, input.to_string());
        save_state(&st);
        return get_plugins_payload();
    }

    // Direct plugin.json URL
    if input.ends_with("plugin.json") {
        let base = &input[..input.len() - "plugin.json".len()];
        let Ok(m_txt) = curl_get(input, None) else {
            return json!({ "error": "Failed to fetch plugin.json" });
        };
        let Ok(manifest) = serde_json::from_str::<Value>(&m_txt) else {
            return json!({ "error": "Invalid plugin.json" });
        };
        let main_name = manifest.get("main").and_then(|v| v.as_str()).unwrap_or("index.js");
        let Ok(code_txt) = curl_get(&format!("{}{}", base, main_name), None) else {
            return json!({ "error": format!("Failed to fetch {}", main_name) });
        };
        let id = manifest
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("custom.plugin")
            .replace(|c: char| !c.is_ascii_alphanumeric() && c != '.' && c != '_' && c != '-', "_");
        let dest = plugins_dir().join(&id);
        let _ = fs::remove_dir_all(&dest);
        let _ = fs::create_dir_all(&dest);
        let _ = fs::write(dest.join("plugin.json"), m_txt);
        let _ = fs::write(dest.join(main_name), code_txt);
        let mut st = load_state();
        st.origins.insert(id, input.to_string());
        save_state(&st);
        return get_plugins_payload();
    }

    // .zip URL or GitHub owner/repo
    let zip_url = if input.ends_with(".zip") {
        input.to_string()
    } else {
        let clean = input
            .trim_start_matches("https://github.com/")
            .trim_start_matches("http://github.com/")
            .trim_end_matches(".git");
        let parts: Vec<&str> = clean.split('/').filter(|s| !s.is_empty()).collect();
        if parts.len() < 2 {
            return json!({ "error": "Unsupported plugin link format" });
        }
        let repo = format!("{}/{}", parts[0], parts[1]);
        let mut candidate = String::new();
        if let Ok(rel_txt) = curl_get(&format!("https://api.github.com/repos/{}/releases/latest", repo), None) {
            if let Ok(rel) = serde_json::from_str::<Value>(&rel_txt) {
                if let Some(assets) = rel.get("assets").and_then(|a| a.as_array()) {
                    for a in assets {
                        if let (Some(name), Some(dl)) = (
                            a.get("name").and_then(|v| v.as_str()),
                            a.get("browser_download_url").and_then(|v| v.as_str()),
                        ) {
                            if name.ends_with(".zip") {
                                candidate = dl.to_string();
                                break;
                            }
                        }
                    }
                }
                if candidate.is_empty() {
                    if let Some(zb) = rel.get("zipball_url").and_then(|v| v.as_str()) {
                        candidate = zb.to_string();
                    }
                }
            }
        }
        if candidate.is_empty() {
            format!("https://github.com/{}/archive/refs/heads/main.zip", repo)
        } else {
            candidate
        }
    };

    let tmp_root = std::env::temp_dir().join(format!("ypm-plg-{}", std::process::id()));
    let _ = fs::remove_dir_all(&tmp_root);
    let unpack_dir = tmp_root.join("unpack");
    let _ = fs::create_dir_all(&unpack_dir);
    let zip_file = tmp_root.join("plugin.zip");

    if let Err(e) = download_to_file(&zip_url, &zip_file) {
        let _ = fs::remove_dir_all(&tmp_root);
        return json!({ "error": e });
    }

    let ps_cmd = format!(
        "Expand-Archive -LiteralPath '{}' -DestinationPath '{}' -Force",
        zip_file.to_string_lossy().replace('\'', "''"),
        unpack_dir.to_string_lossy().replace('\'', "''")
    );
    let mut ps = Command::new("powershell.exe");
    ps.args(["-NoProfile", "-Command", &ps_cmd]);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        ps.creation_flags(CREATE_NO_WINDOW);
    }
    if !ps.status().map(|s| s.success()).unwrap_or(false) {
        let _ = fs::remove_dir_all(&tmp_root);
        return json!({ "error": "Failed to extract plugin archive" });
    }

    let Some(src_dir) = find_manifest_dir(&unpack_dir) else {
        let _ = fs::remove_dir_all(&tmp_root);
        return json!({ "error": "Archive does not contain a plugin.json" });
    };

    let Ok(m_txt) = fs::read_to_string(src_dir.join("plugin.json")) else {
        let _ = fs::remove_dir_all(&tmp_root);
        return json!({ "error": "Failed to read plugin.json" });
    };
    let Ok(manifest) = serde_json::from_str::<Value>(&m_txt) else {
        let _ = fs::remove_dir_all(&tmp_root);
        return json!({ "error": "Invalid plugin.json" });
    };
    let id = manifest
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("custom.plugin")
        .replace(|c: char| !c.is_ascii_alphanumeric() && c != '.' && c != '_' && c != '-', "_");
    let dest = plugins_dir().join(&id);
    let _ = fs::remove_dir_all(&dest);
    if let Err(e) = copy_dir_recursive(&src_dir, &dest) {
        let _ = fs::remove_dir_all(&tmp_root);
        return json!({ "error": e });
    }
    let _ = fs::remove_dir_all(&tmp_root);

    let mut st = load_state();
    st.origins.insert(id, input.to_string());
    save_state(&st);
    get_plugins_payload()
}
