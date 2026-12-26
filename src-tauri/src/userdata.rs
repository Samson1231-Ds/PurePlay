use crate::paths::{data_dir, userdata_file};
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::collections::HashSet;
use std::fs;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub track_ids: Vec<String>,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UserData {
    pub liked_ids: Vec<String>,
    pub playlists: Vec<Playlist>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn load_userdata() -> UserData {
    fs::read_to_string(userdata_file())
        .ok()
        .and_then(|s| serde_json::from_str::<UserData>(&s).ok())
        .unwrap_or_default()
}

pub fn save_userdata(mut data: UserData) -> UserData {
    let mut seen = HashSet::new();
    data.liked_ids.retain(|id| seen.insert(id.clone()));
    let _ = fs::create_dir_all(data_dir());
    if let Ok(json) = serde_json::to_string_pretty(&data) {
        let _ = fs::write(userdata_file(), json);
    }
    data
}

pub fn toggle_like(track_id: &str, liked: Option<bool>) -> UserData {
    let mut data = load_userdata();
    let exists = data.liked_ids.iter().any(|id| id == track_id);
    let should_like = liked.unwrap_or(!exists);
    if should_like && !exists {
        data.liked_ids.push(track_id.to_string());
    } else if !should_like && exists {
        data.liked_ids.retain(|id| id != track_id);
    }
    save_userdata(data)
}

pub fn create_playlist(name: &str, track_ids: Vec<String>) -> UserData {
    let mut data = load_userdata();
    let mut hasher = Sha1::new();
    hasher.update(format!("{}-{}", name, now_ms()).as_bytes());
    let id = hex::encode(&hasher.finalize()[..6]);
    let clean_name = name.trim();
    let mut seen = HashSet::new();
    let unique_ids: Vec<String> = track_ids
        .into_iter()
        .filter(|t| seen.insert(t.clone()))
        .collect();
    data.playlists.insert(
        0,
        Playlist {
            id,
            name: if clean_name.is_empty() {
                "Untitled Playlist".to_string()
            } else {
                clean_name.to_string()
            },
            track_ids: unique_ids,
            created_at: now_ms(),
        },
    );
    save_userdata(data)
}

pub fn update_playlist(
    id: &str,
    name: Option<String>,
    add_track_id: Option<String>,
    remove_track_id: Option<String>,
) -> UserData {
    let mut data = load_userdata();
    if let Some(pl) = data.playlists.iter_mut().find(|p| p.id == id) {
        if let Some(n) = name {
            let trimmed = n.trim();
            if !trimmed.is_empty() {
                pl.name = trimmed.to_string();
            }
        }
        if let Some(add_id) = add_track_id {
            if !pl.track_ids.contains(&add_id) {
                pl.track_ids.push(add_id);
            }
        }
        if let Some(rem_id) = remove_track_id {
            pl.track_ids.retain(|t| t != &rem_id);
        }
    }
    save_userdata(data)
}

pub fn delete_playlist(id: &str) -> UserData {
    let mut data = load_userdata();
    data.playlists.retain(|p| p.id != id);
    save_userdata(data)
}
