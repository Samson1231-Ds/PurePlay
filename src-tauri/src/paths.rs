use std::path::PathBuf;

pub fn workspace_root() -> PathBuf {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    if cwd.ends_with("src-tauri") {
        if let Some(parent) = cwd.parent() {
            return parent.to_path_buf();
        }
    }
    if cwd.join("data").exists() || cwd.join("bin").exists() {
        return cwd;
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if dir.join("bin").exists() || dir.join("data").exists() {
                return dir.to_path_buf();
            }
        }
    }
    cwd
}

pub fn data_dir() -> PathBuf {
    workspace_root().join("data")
}

pub fn covers_dir() -> PathBuf {
    data_dir().join("covers")
}

pub fn library_file() -> PathBuf {
    data_dir().join("library.json")
}

pub fn colors_file() -> PathBuf {
    data_dir().join("colors.json")
}

pub fn settings_file() -> PathBuf {
    data_dir().join("settings.json")
}

pub fn userdata_file() -> PathBuf {
    data_dir().join("userdata.json")
}

pub fn mpv_binary() -> PathBuf {
    let bundled = workspace_root().join("bin").join("mpv.exe");
    if bundled.exists() {
        return bundled;
    }
    PathBuf::from("mpv")
}

pub fn libmpv_binary() -> PathBuf {
    let ws = workspace_root().join("bin").join("libmpv-2.dll");
    if ws.exists() {
        return ws;
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let sibling = dir.join("libmpv-2.dll");
            if sibling.exists() {
                return sibling;
            }
            let sub = dir.join("bin").join("libmpv-2.dll");
            if sub.exists() {
                return sub;
            }
        }
    }
    ws
}
