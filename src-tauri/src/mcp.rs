use crate::library::load_library;
use crate::mpv::{get_status, set_paused};
use crate::paths::data_dir;
use crate::userdata::load_userdata;
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpConfig {
    pub enabled: bool,
    pub port: u16,
    pub lazy_mode: bool,
    pub read_only: bool,
    pub require_token: bool,
    pub token: String,
    #[serde(default)]
    pub running: bool,
}

impl Default for McpConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            port: 30888,
            lazy_mode: true,
            read_only: false,
            require_token: false,
            token: "ypm-local-token".to_string(),
            running: false,
        }
    }
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct McpPatch {
    pub enabled: Option<bool>,
    pub port: Option<u16>,
    pub lazy_mode: Option<bool>,
    pub read_only: Option<bool>,
    pub require_token: Option<bool>,
    pub token: Option<String>,
}

fn mcp_file() -> PathBuf {
    data_dir().join("mcp.json")
}

static STOP_FLAG: Lazy<Mutex<Option<Arc<AtomicBool>>>> = Lazy::new(|| Mutex::new(None));

pub fn load_mcp() -> McpConfig {
    let mut cfg = fs::read_to_string(mcp_file())
        .ok()
        .and_then(|s| serde_json::from_str::<McpConfig>(&s).ok())
        .unwrap_or_default();
    cfg.running = STOP_FLAG.lock().unwrap().is_some();
    cfg
}

fn save_mcp(cfg: &McpConfig) {
    let _ = fs::create_dir_all(data_dir());
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = fs::write(mcp_file(), json);
    }
}

fn handle_json_rpc(req: &Value, cfg: &McpConfig) -> Value {
    let id = req.get("id").cloned().unwrap_or(Value::Null);
    let method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");
    match method {
        "initialize" => json!({
            "jsonrpc": "2.0", "id": id,
            "result": { "protocolVersion": "2024-11-05", "serverInfo": { "name": "yesplaymusic-mcp", "version": "3.2.0" }, "capabilities": { "tools": {} } }
        }),
        "tools/list" => json!({
            "jsonrpc": "2.0", "id": id,
            "result": {
                "tools": [
                    { "name": "get_now_playing", "description": "Get current playback status and track" },
                    { "name": "search_library", "description": "Search local music tracks" },
                    { "name": "list_playlists", "description": "List playlists and liked songs count" },
                    { "name": "player_play_pause", "description": "Toggle or set pause state" }
                ]
            }
        }),
        "tools/call" => {
            let name = req.pointer("/params/name").and_then(|v| v.as_str()).unwrap_or("");
            let res = match name {
                "get_now_playing" => json!(get_status()),
                "search_library" => {
                    let q = req.pointer("/params/arguments/query").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
                    let lib = load_library();
                    let hits: Vec<_> = lib.tracks.into_iter().filter(|t| t.title.to_lowercase().contains(&q) || t.artist.to_lowercase().contains(&q)).take(20).collect();
                    json!({ "tracks": hits })
                }
                "list_playlists" => {
                    let ud = load_userdata();
                    json!({ "likedCount": ud.liked_ids.len(), "playlists": ud.playlists })
                }
                "player_play_pause" => {
                    if cfg.read_only {
                        json!({ "error": "Read-Only Safe Mode is enabled" })
                    } else {
                        let paused = req.pointer("/params/arguments/paused").and_then(|v| v.as_bool()).unwrap_or(false);
                        set_paused(paused);
                        json!({ "ok": true, "paused": paused })
                    }
                }
                _ => json!({ "error": "Unknown tool" }),
            };
            json!({ "jsonrpc": "2.0", "id": id, "result": { "content": [{ "type": "text", "text": res.to_string() }] } })
        }
        _ => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "Method not found" } }),
    }
}

pub fn apply_mcp(patch: McpPatch) -> McpConfig {
    let mut cfg = load_mcp();
    if let Some(v) = patch.enabled { cfg.enabled = v; }
    if let Some(v) = patch.port { cfg.port = v; }
    if let Some(v) = patch.lazy_mode { cfg.lazy_mode = v; }
    if let Some(v) = patch.read_only { cfg.read_only = v; }
    if let Some(v) = patch.require_token { cfg.require_token = v; }
    if let Some(v) = patch.token { cfg.token = v; }
    save_mcp(&cfg);

    if let Some(flag) = STOP_FLAG.lock().unwrap().take() {
        flag.store(true, Ordering::Relaxed);
    }
    if cfg.enabled {
        let stop = Arc::new(AtomicBool::new(false));
        *STOP_FLAG.lock().unwrap() = Some(stop.clone());
        let cfg_clone = cfg.clone();
        std::thread::spawn(move || {
            if let Ok(listener) = TcpListener::bind(("127.0.0.1", cfg_clone.port)) {
                let _ = listener.set_nonblocking(true);
                while !stop.load(Ordering::Relaxed) {
                    if let Ok((mut stream, _)) = listener.accept() {
                        let mut buf = [0u8; 8192];
                        if let Ok(n) = stream.read(&mut buf) {
                            let raw = String::from_utf8_lossy(&buf[..n]);
                            let body = raw.split("\r\n\r\n").nth(1).unwrap_or("{}");
                            let val: Value = serde_json::from_str(body).unwrap_or(json!({}));
                            let resp_json = handle_json_rpc(&val, &cfg_clone).to_string();
                            let http = format!(
                                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                                resp_json.len(),
                                resp_json
                            );
                            let _ = stream.write_all(http.as_bytes());
                        }
                    }
                    std::thread::sleep(std::time::Duration::from_millis(50));
                }
            }
        });
        cfg.running = true;
    } else {
        cfg.running = false;
    }
    cfg
}
