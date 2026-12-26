use crate::paths::{data_dir, settings_file};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub theme: String,
    pub accent: String,
    pub wasapi_exclusive: bool,
    pub gapless: bool,
    pub replaygain: String,
    pub eq_enabled: bool,
    pub eq_preset: String,
    pub eq_gains: Vec<f64>,
    pub vibe_mode: String,
    pub volume: u8,
    pub shuffle: bool,
    pub repeat: String,
    pub folders: Vec<String>,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub theme: Option<String>,
    pub accent: Option<String>,
    pub wasapi_exclusive: Option<bool>,
    pub gapless: Option<bool>,
    pub replaygain: Option<String>,
    pub eq_enabled: Option<bool>,
    pub eq_preset: Option<String>,
    pub eq_gains: Option<Vec<f64>>,
    pub vibe_mode: Option<String>,
    pub volume: Option<f64>,
    pub shuffle: Option<bool>,
    pub repeat: Option<String>,
    pub folders: Option<Vec<String>>,
}

fn default_music_folders() -> Vec<String> {
    if let Some(dir) = dirs::audio_dir() {
        if dir.exists() {
            return vec![dir.to_string_lossy().to_string()];
        }
    }
    vec![]
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent: "lilac".to_string(),
            wasapi_exclusive: false,
            gapless: true,
            replaygain: "track".to_string(),
            eq_enabled: false,
            eq_preset: "flat".to_string(),
            eq_gains: vec![0.0; 10],
            vibe_mode: "normal".to_string(),
            volume: 85,
            shuffle: false,
            repeat: "off".to_string(),
            folders: default_music_folders(),
        }
    }
}

fn sanitize(mut s: Settings) -> Settings {
    if !matches!(s.theme.as_str(), "dark" | "light" | "auto") {
        s.theme = "dark".to_string();
    }
    if !matches!(
        s.accent.as_str(),
        "lilac" | "sky" | "mint" | "sun" | "rose" | "flame"
    ) {
        s.accent = "lilac".to_string();
    }
    if !matches!(s.replaygain.as_str(), "no" | "track" | "album") {
        s.replaygain = "track".to_string();
    }
    if !matches!(
        s.vibe_mode.as_str(),
        "normal" | "slowed-reverb" | "nightcore" | "concert-hall" | "studio-wide"
    ) {
        s.vibe_mode = "normal".to_string();
    }
    if !matches!(s.repeat.as_str(), "off" | "all" | "one") {
        s.repeat = "off".to_string();
    }
    if s.eq_gains.len() != 10 {
        s.eq_gains = vec![0.0; 10];
    } else {
        s.eq_gains = s
            .eq_gains
            .into_iter()
            .map(|v| v.clamp(-12.0, 12.0))
            .collect();
    }
    s.volume = s.volume.min(100);
    let mut seen = HashSet::new();
    s.folders = s
        .folders
        .into_iter()
        .map(|f| f.trim().to_string())
        .filter(|f| !f.is_empty() && seen.insert(f.clone()))
        .collect();
    if s.folders.is_empty() {
        s.folders = default_music_folders();
    }
    s
}

static SETTINGS_CACHE: Lazy<Mutex<Option<Settings>>> = Lazy::new(|| Mutex::new(None));

pub fn get_settings() -> Settings {
    let mut guard = SETTINGS_CACHE.lock().unwrap();
    if let Some(ref s) = *guard {
        return s.clone();
    }
    let loaded = fs::read_to_string(settings_file())
        .ok()
        .and_then(|txt| serde_json::from_str::<Settings>(&txt).ok())
        .map(sanitize)
        .unwrap_or_default();
    *guard = Some(loaded.clone());
    loaded
}

pub fn update_settings(patch: SettingsPatch) -> Settings {
    let mut cur = get_settings();
    if let Some(v) = patch.theme {
        cur.theme = v;
    }
    if let Some(v) = patch.accent {
        cur.accent = v;
    }
    if let Some(v) = patch.wasapi_exclusive {
        cur.wasapi_exclusive = v;
    }
    if let Some(v) = patch.gapless {
        cur.gapless = v;
    }
    if let Some(v) = patch.replaygain {
        cur.replaygain = v;
    }
    if let Some(v) = patch.eq_enabled {
        cur.eq_enabled = v;
    }
    if let Some(v) = patch.eq_preset {
        cur.eq_preset = v;
    }
    if let Some(v) = patch.eq_gains {
        cur.eq_gains = v;
    }
    if let Some(v) = patch.vibe_mode {
        cur.vibe_mode = v;
    }
    if let Some(v) = patch.volume {
        cur.volume = v.round().clamp(0.0, 100.0) as u8;
    }
    if let Some(v) = patch.shuffle {
        cur.shuffle = v;
    }
    if let Some(v) = patch.repeat {
        cur.repeat = v;
    }
    if let Some(v) = patch.folders {
        cur.folders = v;
    }
    let next = sanitize(cur);
    {
        let mut guard = SETTINGS_CACHE.lock().unwrap();
        *guard = Some(next.clone());
    }
    let _ = fs::create_dir_all(data_dir());
    if let Ok(json) = serde_json::to_string_pretty(&next) {
        let _ = fs::write(settings_file(), json);
    }
    next
}
