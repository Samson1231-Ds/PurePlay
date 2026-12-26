use crate::paths::libmpv_binary;
use crate::settings::{get_settings, Settings};
use libloading::{Library, Symbol};
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use std::ffi::{CStr, CString};
use std::os::raw::{c_char, c_double, c_int, c_void};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter};

const EQ_FREQS: [u32; 10] = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

const MPV_EVENT_NONE: c_int = 0;
const MPV_EVENT_SHUTDOWN: c_int = 1;
const MPV_EVENT_END_FILE: c_int = 7;
const MPV_EVENT_PROPERTY_CHANGE: c_int = 22;

const MPV_FORMAT_STRING: c_int = 1;
const MPV_FORMAT_FLAG: c_int = 3;
const MPV_FORMAT_DOUBLE: c_int = 5;

const MPV_END_FILE_REASON_EOF: c_int = 0;

#[repr(C)]
struct MpvEvent {
    event_id: c_int,
    error: c_int,
    reply_userdata: u64,
    data: *mut c_void,
}

#[repr(C)]
struct MpvEventProperty {
    name: *const c_char,
    format: c_int,
    data: *mut c_void,
}

#[repr(C)]
struct MpvEventEndFile {
    reason: c_int,
    error: c_int,
}

type FnMpvCreate = unsafe extern "C" fn() -> *mut c_void;
type FnMpvInitialize = unsafe extern "C" fn(*mut c_void) -> c_int;
type FnMpvSetOptionString = unsafe extern "C" fn(*mut c_void, *const c_char, *const c_char) -> c_int;
type FnMpvCommand = unsafe extern "C" fn(*mut c_void, *const *const c_char) -> c_int;
type FnMpvSetPropertyString = unsafe extern "C" fn(*mut c_void, *const c_char, *const c_char) -> c_int;
type FnMpvSetProperty = unsafe extern "C" fn(*mut c_void, *const c_char, c_int, *mut c_void) -> c_int;
type FnMpvObserveProperty = unsafe extern "C" fn(*mut c_void, u64, *const c_char, c_int) -> c_int;
type FnMpvWaitEvent = unsafe extern "C" fn(*mut c_void, c_double) -> *mut MpvEvent;
type FnMpvTerminateDestroy = unsafe extern "C" fn(*mut c_void);

struct LibMpvCtx {
    _lib: Library,
    ctx: *mut c_void,
    fn_command: FnMpvCommand,
    fn_set_prop_str: FnMpvSetPropertyString,
    fn_set_prop: FnMpvSetProperty,
    fn_observe: FnMpvObserveProperty,
    fn_wait_event: FnMpvWaitEvent,
    fn_terminate: FnMpvTerminateDestroy,
}

unsafe impl Send for LibMpvCtx {}
unsafe impl Sync for LibMpvCtx {}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct QueueItem {
    pub file_path: String,
    pub title: String,
    pub artist: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct QueueSnapshot {
    pub items: Vec<QueueItem>,
    pub index: usize,
    pub repeat: String,
    pub shuffle: bool,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PlayerStatus {
    pub mpv_ready: bool,
    pub playing: bool,
    pub paused: bool,
    pub file_path: String,
    pub time_pos: f64,
    pub duration: f64,
    pub volume: u8,
    pub wasapi_exclusive: bool,
    pub queue_index: usize,
    pub queue_len: usize,
}

static MPV_CTX: Lazy<Mutex<Option<LibMpvCtx>>> = Lazy::new(|| Mutex::new(None));
static STARTED: AtomicBool = AtomicBool::new(false);
static SHUTDOWN_FLAG: AtomicBool = AtomicBool::new(false);
static QUEUE: Lazy<Mutex<QueueSnapshot>> = Lazy::new(|| {
    Mutex::new(QueueSnapshot {
        items: Vec::new(),
        index: 0,
        repeat: "off".to_string(),
        shuffle: false,
    })
});
static STATUS: Lazy<Mutex<PlayerStatus>> = Lazy::new(|| {
    let mut s = PlayerStatus::default();
    s.paused = true;
    s.volume = get_settings().volume;
    Mutex::new(s)
});
static REQ_ID: AtomicU64 = AtomicU64::new(1);

pub fn get_status() -> PlayerStatus {
    let q = QUEUE.lock().unwrap();
    let mut st = STATUS.lock().unwrap().clone();
    st.queue_index = q.index;
    st.queue_len = q.items.len();
    st
}

pub fn set_queue(items: Vec<QueueItem>, index: usize, repeat: String, shuffle: bool) {
    let mut q = QUEUE.lock().unwrap();
    let len = items.len();
    q.items = items;
    q.index = if len == 0 { 0 } else { index.min(len - 1) };
    q.repeat = repeat;
    q.shuffle = shuffle;
}

pub fn get_queue() -> QueueSnapshot {
    QUEUE.lock().unwrap().clone()
}

fn set_prop_str(name: &str, val: &str) {
    let guard = MPV_CTX.lock().unwrap();
    if let Some(ref m) = *guard {
        if let (Ok(cn), Ok(cv)) = (CString::new(name), CString::new(val)) {
            unsafe {
                (m.fn_set_prop_str)(m.ctx, cn.as_ptr(), cv.as_ptr());
            }
        }
    }
}

fn set_prop_flag(name: &str, flag: bool) {
    let guard = MPV_CTX.lock().unwrap();
    if let Some(ref m) = *guard {
        if let Ok(cn) = CString::new(name) {
            let mut v: c_int = if flag { 1 } else { 0 };
            unsafe {
                (m.fn_set_prop)(m.ctx, cn.as_ptr(), MPV_FORMAT_FLAG, (&mut v as *mut c_int).cast());
            }
        }
    }
}

fn set_prop_double(name: &str, val: f64) {
    let guard = MPV_CTX.lock().unwrap();
    if let Some(ref m) = *guard {
        if let Ok(cn) = CString::new(name) {
            let mut v: c_double = val;
            unsafe {
                (m.fn_set_prop)(m.ctx, cn.as_ptr(), MPV_FORMAT_DOUBLE, (&mut v as *mut c_double).cast());
            }
        }
    }
}

fn run_command(args: &[&str]) {
    let guard = MPV_CTX.lock().unwrap();
    if let Some(ref m) = *guard {
        let cstrings: Vec<CString> = args.iter().filter_map(|s| CString::new(*s).ok()).collect();
        let mut ptrs: Vec<*const c_char> = cstrings.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(std::ptr::null());
        unsafe {
            (m.fn_command)(m.ctx, ptrs.as_ptr());
        }
    }
}

fn build_lavfi(s: &Settings) -> String {
    let mut filters = Vec::new();
    match s.vibe_mode.as_str() {
        "slowed-reverb" => {
            filters.push("asetrate=44100*0.86,aresample=44100,aecho=0.8:0.88:60:0.4".to_string());
        }
        "nightcore" => {
            filters.push("asetrate=44100*1.16,aresample=44100".to_string());
        }
        "concert-hall" => {
            filters.push("aecho=0.8:0.9:55|85:0.35|0.25".to_string());
        }
        "studio-wide" => {
            filters.push("extrastereo=m=1.45".to_string());
        }
        _ => {}
    }
    if s.eq_enabled {
        for (i, freq) in EQ_FREQS.iter().enumerate() {
            let g = s.eq_gains.get(i).copied().unwrap_or(0.0);
            if g.abs() > 0.05 {
                filters.push(format!("equalizer=f={}:width_type=o:w=1.0:g={}", freq, g));
            }
        }
    }
    if filters.is_empty() {
        String::new()
    } else {
        format!("lavfi=[{}]", filters.join(","))
    }
}

pub fn apply_audio_settings(s: &Settings) {
    {
        let mut st = STATUS.lock().unwrap();
        st.volume = s.volume;
        st.wasapi_exclusive = s.wasapi_exclusive;
    }
    set_prop_double("volume", f64::from(s.volume));
    set_prop_str("audio-exclusive", if s.wasapi_exclusive { "yes" } else { "no" });
    set_prop_str("gapless-audio", if s.gapless { "yes" } else { "no" });
    set_prop_str("replaygain", &s.replaygain);
    set_prop_str("af", &build_lavfi(s));
}

pub fn start_mpv(app: AppHandle) {
    if STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    let dll_path = libmpv_binary();
    unsafe {
        let Ok(lib) = Library::new(&dll_path) else {
            STARTED.store(false, Ordering::SeqCst);
            return;
        };

        let fn_create: Symbol<FnMpvCreate> = lib.get(b"mpv_create\0").unwrap();
        let fn_init: Symbol<FnMpvInitialize> = lib.get(b"mpv_initialize\0").unwrap();
        let fn_opt_str: Symbol<FnMpvSetOptionString> = lib.get(b"mpv_set_option_string\0").unwrap();
        let fn_command: FnMpvCommand = *lib.get(b"mpv_command\0").unwrap();
        let fn_set_prop_str: FnMpvSetPropertyString = *lib.get(b"mpv_set_property_string\0").unwrap();
        let fn_set_prop: FnMpvSetProperty = *lib.get(b"mpv_set_property\0").unwrap();
        let fn_observe: FnMpvObserveProperty = *lib.get(b"mpv_observe_property\0").unwrap();
        let fn_wait_event: FnMpvWaitEvent = *lib.get(b"mpv_wait_event\0").unwrap();
        let fn_terminate: FnMpvTerminateDestroy = *lib.get(b"mpv_terminate_destroy\0").unwrap();

        let ctx = fn_create();
        if ctx.is_null() {
            STARTED.store(false, Ordering::SeqCst);
            return;
        }

        // Audio-only Demux + Decode + High-Fidelity Processing (no video/GPU/windowing subsystems)
        let s = get_settings();
        let opts = [
            ("config", "no"),
            ("idle", "yes"),
            ("vid", "no"),
            ("video", "no"),
            ("vo", "null"),
            ("audio-display", "no"),
            ("ao", "wasapi"),
            ("terminal", "no"),
            // Highest-fidelity audio pipeline: native rate/channels, 32-bit float internal, SoXR 28-bit resampler
            ("audio-samplerate", "0"),
            ("audio-channels", "auto-safe"),
            ("audio-normalize-downmix", "no"),
            ("audio-resample-filter-size", "32"),
            ("audio-resample-cutoff", "0.95"),
            ("audio-resample-linear", "no"),
            ("audio-swresample-o", "resampler=soxr,precision=28"),
            ("volume-max", "100"),
            ("audio-pitch-correction", "yes"),
            // Lean streaming buffer (~20MB total) for low RAM + smooth playback
            ("cache", "yes"),
            ("demuxer-max-bytes", "16MiB"),
            ("demuxer-max-back-bytes", "4MiB"),
            ("gapless-audio", if s.gapless { "yes" } else { "no" }),
        ];
        for (k, v) in opts {
            if let (Ok(ck), Ok(cv)) = (CString::new(k), CString::new(v)) {
                fn_opt_str(ctx, ck.as_ptr(), cv.as_ptr());
            }
        }

        if fn_init(ctx) < 0 {
            fn_terminate(ctx);
            STARTED.store(false, Ordering::SeqCst);
            return;
        }

        for (id, prop, fmt) in [
            (1u64, "time-pos", MPV_FORMAT_DOUBLE),
            (2u64, "duration", MPV_FORMAT_DOUBLE),
            (3u64, "pause", MPV_FORMAT_FLAG),
            (4u64, "path", MPV_FORMAT_STRING),
        ] {
            if let Ok(cp) = CString::new(prop) {
                fn_observe(ctx, id, cp.as_ptr(), fmt);
            }
        }

        *MPV_CTX.lock().unwrap() = Some(LibMpvCtx {
            _lib: lib,
            ctx,
            fn_command,
            fn_set_prop_str,
            fn_set_prop,
            fn_observe,
            fn_wait_event,
            fn_terminate,
        });
    }

    {
        let mut st = STATUS.lock().unwrap();
        st.mpv_ready = true;
    }
    apply_audio_settings(&get_settings());
    let _ = app.emit("mpv:status", get_status());

    std::thread::spawn(move || {
        while !SHUTDOWN_FLAG.load(Ordering::Relaxed) {
            let ev_ptr = {
                let guard = MPV_CTX.lock().unwrap();
                match *guard {
                    Some(ref m) => unsafe { (m.fn_wait_event)(m.ctx, 0.05) },
                    None => break,
                }
            };
            if ev_ptr.is_null() {
                continue;
            }
            let ev = unsafe { &*ev_ptr };
            match ev.event_id {
                MPV_EVENT_NONE => {
                    std::thread::sleep(std::time::Duration::from_millis(16));
                }
                MPV_EVENT_SHUTDOWN => break,
                MPV_EVENT_PROPERTY_CHANGE => {
                    if !ev.data.is_null() {
                        let prop = unsafe { &*(ev.data as *const MpvEventProperty) };
                        let name = if prop.name.is_null() {
                            ""
                        } else {
                            unsafe { CStr::from_ptr(prop.name) }.to_str().unwrap_or("")
                        };
                        let mut changed = false;
                        {
                            let mut st = STATUS.lock().unwrap();
                            match name {
                                "time-pos" if prop.format == MPV_FORMAT_DOUBLE && !prop.data.is_null() => {
                                    st.time_pos = unsafe { *(prop.data as *const c_double) };
                                    changed = true;
                                }
                                "duration" if prop.format == MPV_FORMAT_DOUBLE && !prop.data.is_null() => {
                                    st.duration = unsafe { *(prop.data as *const c_double) };
                                    changed = true;
                                }
                                "pause" if prop.format == MPV_FORMAT_FLAG && !prop.data.is_null() => {
                                    st.paused = unsafe { *(prop.data as *const c_int) } != 0;
                                    st.playing = !st.file_path.is_empty() && !st.paused;
                                    changed = true;
                                }
                                "path" => {
                                    if prop.format == MPV_FORMAT_STRING && !prop.data.is_null() {
                                        let ptr = unsafe { *(prop.data as *const *const c_char) };
                                        st.file_path = if ptr.is_null() {
                                            String::new()
                                        } else {
                                            unsafe { CStr::from_ptr(ptr) }.to_str().unwrap_or("").to_string()
                                        };
                                    } else {
                                        st.file_path.clear();
                                    }
                                    st.playing = !st.file_path.is_empty() && !st.paused;
                                    changed = true;
                                }
                                _ => {}
                            }
                        }
                        if changed {
                            let _ = app.emit("mpv:status", get_status());
                        }
                    }
                }
                MPV_EVENT_END_FILE => {
                    if !ev.data.is_null() {
                        let ef = unsafe { &*(ev.data as *const MpvEventEndFile) };
                        if ef.reason == MPV_END_FILE_REASON_EOF {
                            {
                                let mut st = STATUS.lock().unwrap();
                                st.playing = false;
                                st.paused = true;
                            }
                            if !play_next(Some(&app)) {
                                let _ = app.emit("mpv:track-ended", ());
                                let _ = app.emit("mpv:status", get_status());
                            }
                        }
                    }
                }
                _ => {}
            }
        }
    });
}

pub fn play_file(file_path: &str) {
    {
        let mut st = STATUS.lock().unwrap();
        st.file_path = file_path.to_string();
        st.paused = false;
        st.playing = true;
        st.time_pos = 0.0;
    }
    run_command(&["loadfile", file_path, "replace"]);
    set_prop_flag("pause", false);
}

pub fn play_next(app: Option<&AppHandle>) -> bool {
    let target = {
        let mut q = QUEUE.lock().unwrap();
        if q.items.is_empty() {
            None
        } else if q.repeat == "one" {
            Some((q.index, q.items[q.index].file_path.clone()))
        } else if q.shuffle && q.items.len() > 1 {
            let mut next = (q.index + 1 + (REQ_ID.fetch_add(1, Ordering::Relaxed) as usize % (q.items.len() - 1))) % q.items.len();
            if next == q.index {
                next = (q.index + 1) % q.items.len();
            }
            q.index = next;
            Some((next, q.items[next].file_path.clone()))
        } else if q.index + 1 < q.items.len() {
            q.index += 1;
            Some((q.index, q.items[q.index].file_path.clone()))
        } else if q.repeat == "all" {
            q.index = 0;
            Some((0, q.items[0].file_path.clone()))
        } else {
            None
        }
    };
    if let Some((idx, path)) = target {
        play_file(&path);
        if let Some(handle) = app {
            let _ = handle.emit("mpv:queue-index", idx);
            let _ = handle.emit("mpv:status", get_status());
        }
        true
    } else {
        false
    }
}

pub fn play_prev(app: Option<&AppHandle>) -> bool {
    let time_pos = STATUS.lock().unwrap().time_pos;
    if time_pos > 3.0 {
        seek_to(0.0);
        return true;
    }
    let target = {
        let mut q = QUEUE.lock().unwrap();
        if q.items.is_empty() {
            None
        } else {
            let prev = (q.index + q.items.len() - 1) % q.items.len();
            q.index = prev;
            Some((prev, q.items[prev].file_path.clone()))
        }
    };
    if let Some((idx, path)) = target {
        play_file(&path);
        if let Some(handle) = app {
            let _ = handle.emit("mpv:queue-index", idx);
            let _ = handle.emit("mpv:status", get_status());
        }
        true
    } else {
        false
    }
}

pub fn toggle_pause() {
    let paused = STATUS.lock().unwrap().paused;
    set_paused(!paused);
}

pub fn set_paused(paused: bool) {
    set_prop_flag("pause", paused);
}

pub fn seek_to(seconds: f64) {
    let target = format!("{}", seconds.max(0.0));
    run_command(&["seek", &target, "absolute"]);
}

pub fn set_volume(volume: u8) {
    let v = volume.min(100);
    STATUS.lock().unwrap().volume = v;
    set_prop_double("volume", f64::from(v));
}

pub fn shutdown() {
    SHUTDOWN_FLAG.store(true, Ordering::SeqCst);
    if let Some(m) = MPV_CTX.lock().unwrap().take() {
        unsafe {
            (m.fn_terminate)(m.ctx);
        }
    }
}
