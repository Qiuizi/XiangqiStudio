use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tokio::process::ChildStdin;
use crate::native_session::{self, NativeChild, NativeProcess};
use crate::native_analysis::{uci_score, Metric};
use tokio::sync::{watch, Mutex};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UciOptionMeta {
    pub name: String,
    pub option_type: String, // "spin", "check", "combo", "string", "button"
    pub default: Option<String>,
    pub min: Option<i64>,
    pub max: Option<i64>,
    pub vars: Vec<String>,
    pub current_value: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineInfoPayload {
    pub search_id: u64,
    pub depth: u32,
    pub seldepth: Option<u32>,
    pub score_cp: Option<i32>,
    pub score_mate: Option<i32>,
    pub wdl: Option<[u16; 3]>,
    pub nodes: Option<u64>,
    pub nps: Option<u64>,
    pub time_ms: Option<u64>,
    pub hashfull: Option<u32>,
    pub multipv: Option<u32>,
    pub pv: Vec<String>,
    pub cur_move: Option<String>,
    pub cur_move_num: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineBestMovePayload {
    pub search_id: u64,
    pub is_ai_move: bool,
    pub bestmove: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineStatusPayload {
    pub ready: bool,
    pub running: bool,
    pub searching: bool,
    pub engine_name: String,
    pub engine_author: String,
    pub engine_path: String,
    pub nnue_path: String,
    pub options_count: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SearchPhase {
    Idle,
    Searching,
    Stopping,
}

#[derive(Debug, Clone)]
pub struct ActiveSearch {
    pub search_id: u64,
    ticket: u64,
    pub is_ai_move: bool,
    pub aborted: bool,
    pub ranked_guide: bool,
}

pub struct EngineState {
    child: Option<NativeChild>,
    operations: Arc<Mutex<()>>,
    pub stdin: Option<ChildStdin>,
    pub engine_path: Option<PathBuf>,
    pub nnue_path: Option<PathBuf>,
    pub is_searching: bool,
    pub ready: bool,
    generation: u64,
    pub search_phase: SearchPhase,
    pub phase_tx: watch::Sender<SearchPhase>,
    pub phase_rx: watch::Receiver<SearchPhase>,
    pub engine_name: String,
    pub engine_author: String,
    pub current_search_id: u64,
    pub active_search: Option<ActiveSearch>,
    search_expiry: Option<tokio::task::JoinHandle<()>>,
    pub options: Vec<UciOptionMeta>,
    pub current_options_map: HashMap<String, String>,
}

pub type SharedEngine = Arc<Mutex<EngineState>>;

static SEARCH_COUNTER: AtomicU64 = AtomicU64::new(1);

impl EngineState {
    pub fn new() -> Self {
        let (phase_tx, phase_rx) = watch::channel(SearchPhase::Idle);
        Self {
            child: None,
            operations: Arc::new(Mutex::new(())),
            stdin: None,
            engine_path: None,
            nnue_path: None,
            is_searching: false,
            ready: false,
            generation: 0,
            search_phase: SearchPhase::Idle,
            phase_tx,
            phase_rx,
            engine_name: "Pikafish".to_string(),
            engine_author: "the Pikafish developers".to_string(),
            current_search_id: 0,
            active_search: None,
            search_expiry: None,
            options: Vec::new(),
            current_options_map: HashMap::new(),
        }
    }

    pub fn get_status(&self, app: Option<&AppHandle>) -> EngineStatusPayload {
        let path_str = self
            .engine_path
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .or_else(|| find_pikafish_executable(app).map(|p| p.to_string_lossy().to_string()))
            .unwrap_or_default();

        let nnue_str = self
            .nnue_path
            .as_ref()
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default();

        EngineStatusPayload {
            ready: self.ready && self.stdin.is_some(),
            running: self.child.is_some(),
            searching: self.is_searching,
            engine_name: self.engine_name.clone(),
            engine_author: self.engine_author.clone(),
            engine_path: path_str,
            nnue_path: nnue_str,
            options_count: self.options.len(),
        }
    }
}

pub fn clean_path(p: PathBuf) -> PathBuf {
    let s = p.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\\") {
        PathBuf::from(stripped)
    } else {
        p
    }
}

pub fn find_pikafish_executable(app: Option<&AppHandle>) -> Option<PathBuf> {
    let engine_names = [
        "pikafish-bmi2.exe",
        "pikafish-avx2.exe",
        "pikafish-avx512.exe",
        "pikafish-sse41-popcnt.exe",
        "pikafish.exe",
    ];

    // 1. Check Tauri resource directory if packaged
    if let Some(handle) = app {
        if let Ok(res_dir) = handle.path().resource_dir() {
            for name in &engine_names {
                let candidates = [
                    res_dir.join(name),
                    res_dir.join("resources").join(name),
                    res_dir.join("resources").join("pikafish").join(name),
                    res_dir.join("bin").join(name),
                ];
                for cand in &candidates {
                    if cand.exists() {
                        return Some(clean_path(cand.clone()));
                    }
                }
            }
        }
    }

    // 2. Check current executable directory and walk up 5 parent levels
    if let Ok(exe_path) = std::env::current_exe() {
        let mut cur = exe_path.parent();
        for _ in 0..5 {
            if let Some(p) = cur {
                for name in &engine_names {
                    let candidates = [
                        p.join("resources").join(name),
                        p.join("resources").join("pikafish").join(name),
                        p.join("src-tauri").join("resources").join(name),
                        p.join(name),
                        p.join("bin").join(name),
                    ];
                    for cand in &candidates {
                        if cand.exists() {
                            if let Ok(abs) = std::fs::canonicalize(cand) {
                                return Some(clean_path(abs));
                            }
                            return Some(clean_path(cand.clone()));
                        }
                    }
                }
                cur = p.parent();
            } else {
                break;
            }
        }
    }

    // 3. Check current working directory and walk up 5 parent levels
    if let Ok(cwd) = std::env::current_dir() {
        let mut cur = Some(cwd.as_path());
        for _ in 0..5 {
            if let Some(p) = cur {
                for name in &engine_names {
                    let candidates = [
                        p.join("resources").join(name),
                        p.join("resources").join("pikafish").join(name),
                        p.join("src-tauri").join("resources").join(name),
                        p.join(name),
                    ];
                    for cand in &candidates {
                        if cand.exists() {
                            if let Ok(abs) = std::fs::canonicalize(cand) {
                                return Some(clean_path(abs));
                            }
                            return Some(clean_path(cand.clone()));
                        }
                    }
                }
                cur = p.parent();
            } else {
                break;
            }
        }
    }

    None
}

pub fn parse_uci_option(line: &str) -> Option<UciOptionMeta> {
    let trimmed = line.trim();
    if !trimmed.starts_with("option name ") {
        return None;
    }
    let rest = &trimmed["option name ".len()..];
    let type_idx = rest.find(" type ")?;
    let name = rest[..type_idx].trim().to_string();
    let after_type = &rest[type_idx + " type ".len()..];
    let tokens: Vec<&str> = after_type.split_whitespace().collect();
    if tokens.is_empty() {
        return None;
    }
    let option_type = tokens[0].to_string();
    let mut default = None;
    let mut min = None;
    let mut max = None;
    let mut vars = Vec::new();

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i] {
            "default" => {
                if i + 1 < tokens.len() {
                    let mut def_parts = Vec::new();
                    let mut j = i + 1;
                    while j < tokens.len()
                        && tokens[j] != "min"
                        && tokens[j] != "max"
                        && tokens[j] != "var"
                    {
                        def_parts.push(tokens[j]);
                        j += 1;
                    }
                    default = Some(def_parts.join(" "));
                    i = j;
                    continue;
                }
            }
            "min" => {
                if i + 1 < tokens.len() {
                    min = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "max" => {
                if i + 1 < tokens.len() {
                    max = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "var" => {
                if i + 1 < tokens.len() {
                    vars.push(tokens[i + 1].to_string());
                    i += 1;
                }
            }
            _ => {}
        }
        i += 1;
    }

    Some(UciOptionMeta {
        name,
        option_type,
        default,
        min,
        max,
        vars,
        current_value: None,
    })
}

fn is_opening_probe_move(bestmove: &str) -> bool {
    let bytes = bestmove.as_bytes();
    bytes.len() == 4 && matches!(bytes[0], b'a'..=b'i') && bytes[1].is_ascii_digit()
        && matches!(bytes[2], b'a'..=b'i') && bytes[3].is_ascii_digit()
        && bytes[..2] != bytes[2..]
}

fn resolve_engine_paths(app: Option<&AppHandle>, custom_path: Option<&str>) -> Result<(PathBuf, Option<PathBuf>), String> {
    let supplied = custom_path.is_some();
    let target = if let Some(raw) = custom_path {
        let raw = raw.trim();
        let input = raw.strip_prefix('"').and_then(|s| s.strip_suffix('"')).map(str::trim).unwrap_or(raw);
        // A path goes directly to Command::new, never to a system shell.
        if input.is_empty() || input.contains(['\r', '\n', '\0']) {
            return Err("请输入完整的皮卡鱼可执行文件路径".into());
        }
        let path = PathBuf::from(input);
        if !path.is_absolute() {
            return Err("外部皮卡鱼需要绝对路径".into());
        }
        #[cfg(windows)]
        if !path.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("exe")) {
            return Err("请选择官方 Windows 版 .exe，而不是压缩包或目录".into());
        }
        path
    } else {
        find_pikafish_executable(app)
            .ok_or_else(|| "未找到内置皮卡鱼 (Pikafish) 可执行文件，请检查 resources/ 目录".to_string())?
    };
    let target_path = clean_path(target.canonicalize().map_err(|e| format!("无法读取皮卡鱼可执行文件：{e}"))?);
    if !target_path.is_file() {
        return Err("选择的皮卡鱼路径不是文件".into());
    }
    let work_dir = target_path.parent().ok_or("无法定位皮卡鱼目录")?;
    let nnue_path = work_dir.join("pikafish.nnue");
    let valid_nnue = nnue_path.metadata().map(|m| m.is_file() && m.len() > 0).unwrap_or(false);
    if supplied && !valid_nnue {
        return Err("外部皮卡鱼需要同目录的 pikafish.nnue。请使用同一官方发行包的权重。".into());
    }
    Ok((target_path, valid_nnue.then(|| clean_path(nnue_path))))
}

async fn operation(state: &SharedEngine) -> tokio::sync::OwnedMutexGuard<()> {
    let gate = state.lock().await.operations.clone();
    gate.lock_owned().await
}

impl EngineState {
    fn disconnect(&mut self) -> Option<NativeChild> {
        self.generation = self.generation.wrapping_add(1);
        self.ready = false;
        self.is_searching = false;
        self.active_search = None;
        self.stdin = None;
        self.search_phase = SearchPhase::Idle;
        let _ = self.phase_tx.send(SearchPhase::Idle);
        if let Some(timer) = self.search_expiry.take() { timer.abort(); }
        self.child.take()
    }
}

async fn retire(app: &AppHandle, mut state: tokio::sync::MutexGuard<'_, EngineState>) {
    let child = state.disconnect();
    let _ = app.emit("engine-status", "stopped");
    drop(state);
    if let Some(child) = child { child.reap().await; }
}

// Enforce the previous search's terminal message before reusing the pipe.
async fn drain_search(app: &AppHandle, shared: &SharedEngine) -> Result<(), String> {
    let (generation, rx) = {
        let mut state = shared.lock().await;
        if state.search_phase == SearchPhase::Idle { return Ok(()); }
        if state.search_phase == SearchPhase::Searching {
            if let Some(active) = state.active_search.as_mut() { active.aborted = true; }
            state.search_phase = SearchPhase::Stopping;
            let _ = state.phase_tx.send(SearchPhase::Stopping);
            if let Some(stdin) = state.stdin.as_mut() {
                if let Err(e) = native_session::write_command("Pikafish", stdin, b"stop\n").await {
                    retire(app, state).await;
                    return Err(e);
                }
            }
        }
        (state.generation, state.phase_rx.clone())
    };
    if wait_for_idle(rx, Duration::from_millis(1500)).await.is_ok() { return Ok(()); }
    let state = shared.lock().await;
    if state.generation == generation && state.search_phase != SearchPhase::Idle {
        retire(app, state).await;
        return Err("Pikafish 未确认停止，已关闭该引擎实例。请重新连接后重试。".into());
    }
    Ok(())
}

pub async fn start_engine_internal(
    app: AppHandle,
    shared: SharedEngine,
    custom_path: Option<String>,
) -> Result<String, String> {
    // Invalid external paths must not interrupt an already-running engine.
    let (target_path, nnue_path) = resolve_engine_paths(Some(&app), custom_path.as_deref())?;
    let external = custom_path.is_some();
    let _operation = operation(&shared).await;
    let mut state = shared.lock().await;
    let prior = state.disconnect();
    let generation = state.generation;
    state.options.clear();
    state.engine_name.clear();
    state.engine_author.clear();
    state.engine_path = Some(target_path.clone());
    state.nnue_path = nnue_path;
    let _ = app.emit("engine-status", "starting");
    if let Some(prior) = prior { prior.reap().await; }

    let NativeProcess { child, mut input, output:mut lines, .. } =
        NativeProcess::spawn("Pikafish", &target_path, [] as [&str;0], 128*1024, false)?;
    native_session::write_command("Pikafish", &mut input, b"uci\n").await?;
    state.child = Some(child);
    state.stdin = Some(input);
    drop(state);

    let health = shared.clone();
    let emitter = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(30)).await;
        let mut state = health.lock().await;
        if state.generation == generation && !state.ready && state.child.is_some() {
            let child = state.disconnect();
            let _ = emitter.emit("engine-status", "stopped");
            drop(state);
            if let Some(child) = child { child.reap().await; }
        }
    });

    // Spawn background reader loop for stdout
    let shared_clone = shared.clone();
    let app_clone = app.clone();

    tokio::spawn(async move {
        let mut last_info_emit_by_pv: std::collections::HashMap<u32, Instant> = std::collections::HashMap::new();
        let mut latest_info_by_pv: std::collections::HashMap<u32, EngineInfoPayload> = std::collections::HashMap::new();
        let mut tracked_ticket: u64 = 0;
        let mut initial_ready_emitted = false;
        let mut external_probe_sent = false;

        while let Ok(Some(line)) = lines.next_line().await {
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }

            if trimmed.starts_with("id name ") {
                let name = trimmed.trim_start_matches("id name ").to_string();
                let mut st = shared_clone.lock().await;
                if st.generation != generation { return; }
                st.engine_name = name.clone();
                let _ = app_clone.emit("engine-name", name);
            } else if trimmed.starts_with("id author ") {
                let author = trimmed.trim_start_matches("id author ").to_string();
                let mut st = shared_clone.lock().await;
                if st.generation != generation { return; }
                st.engine_author = author.clone();
            } else if trimmed.starts_with("option name ") {
                if let Some(meta) = parse_uci_option(trimmed) {
                    let mut st = shared_clone.lock().await;
                    if st.generation != generation { return; }
                    st.options.push(meta);
                }
            } else if trimmed == "uciok" {
                let mut st = shared_clone.lock().await;
                if st.generation != generation { return; }
                let options_clone = st.options.clone();
                // Wrong UCI product, or unknown engine without EvalFile, is not a usable external Pikafish.
                let has_eval_file = options_clone.iter().any(|option| option.name == "EvalFile");
                if external && (!st.engine_name.to_ascii_lowercase().contains("pikafish") || !has_eval_file) {
                    break;
                }
                let has_nnue = st.nnue_path.is_some() && has_eval_file;
                let saved_options: Vec<_> = st.current_options_map.iter()
                    .filter(|(name, value)| !name.eq_ignore_ascii_case("EvalFile") &&
                        options_clone.iter().any(|opt| opt.name == **name && option_value_supported(opt, value)))
                    .map(|(name, value)| (name.clone(), value.clone()))
                    .collect();

                let _ = app_clone.emit("engine-options", options_clone);

                if let Some(ref mut sin) = st.stdin {
                    let mut commands = String::new();
                    if has_nnue { commands.push_str("setoption name EvalFile value pikafish.nnue\n"); }
                    for (key, value) in saved_options {
                        commands.push_str(&option_command(&key, &value));
                    }
                    commands.push_str("isready\n");
                    if native_session::write_command("Pikafish", sin, commands.as_bytes()).await.is_err() { break; }
                }
            } else if trimmed == "readyok" {
                if !initial_ready_emitted {
                    let mut st = shared_clone.lock().await;
                    if st.generation != generation { return; }
                    if external {
                        // Loading an incompatible NNUE can first fail on 'go', even after readyok.
                        // Run a real one-ply opening probe before exposing this process as ready.
                        if !external_probe_sent {
                            let Some(sin) = st.stdin.as_mut() else { break; };
                            if native_session::write_command("Pikafish", sin, b"position startpos\ngo depth 1\n").await.is_err() {
                                break;
                            }
                            external_probe_sent = true;
                        }
                    } else {
                        initial_ready_emitted = true;
                        st.ready = true;
                        let _ = app_clone.emit("engine-ready", true);
                    }
                }
            } else if trimmed.starts_with("info ") {
                if let Some(mut payload) = parse_info_line(trimmed) {
                    let st = shared_clone.lock().await;
                    if st.generation != generation { return; }
                    let active_opt = st.active_search.clone();
                    drop(st);

                    if let Some(active) = active_opt {
                        if !active.aborted {
                            // If a new search ID has started, reset per-search MultiPV tracking
                            if active.ticket != tracked_ticket {
                                tracked_ticket = active.ticket;
                                last_info_emit_by_pv.clear();
                                latest_info_by_pv.clear();
                            }

                            payload.search_id = active.search_id;
                            if active.ranked_guide {
                                // A candidate set must not lose a line to the live panel throttle.
                                if !payload.pv.is_empty() { let _ = app_clone.emit("engine-info", payload); }
                                continue;
                            }
                            let line_num = payload.multipv.unwrap_or(1);
                            latest_info_by_pv.insert(line_num, payload.clone());

                            let now = Instant::now();
                            let last_emit = last_info_emit_by_pv.get(&line_num).copied();

                            // Per-MultiPV independent throttling (80ms minimum interval per line)
                            // Guarantees all MultiPV lines (1, 2, ...) have equal emit opportunities
                            // and completely eliminates starvation of MultiPV 2+.
                            let should_emit = match last_emit {
                                None => true,
                                Some(prev_time) => now.duration_since(prev_time) >= Duration::from_millis(80),
                            };

                            if should_emit {
                                last_info_emit_by_pv.insert(line_num, now);
                                let _ = app_clone.emit("engine-info", payload);
                            }
                        }
                    }
                }
            } else if trimmed.starts_with("bestmove ") {
                let parts: Vec<&str> = trimmed.split_whitespace().collect();
                if parts.len() >= 2 {
                    let bestmove = parts[1].to_string();
                    let mut st = shared_clone.lock().await;
                    if st.generation != generation { return; }
                    if external_probe_sent && !initial_ready_emitted {
                        if !is_opening_probe_move(&bestmove) {
                            break;
                        }
                        initial_ready_emitted = true;
                        st.ready = true;
                        let _ = app_clone.emit("engine-ready", true);
                        continue;
                    }
                    let Some(active) = st.active_search.take() else {
                        latest_info_by_pv.clear();
                        continue;
                    };

                    // Keep the generation lock through event enqueue, so a replacement search
                    // cannot publish/receive stale frames before the old boundary is committed.
                    if !active.aborted {
                        for (line_num, cached_payload) in latest_info_by_pv.drain() {
                            if last_info_emit_by_pv.get(&line_num).is_none_or(|t| t.elapsed() >= Duration::from_millis(30)) {
                                let _ = app_clone.emit("engine-info", cached_payload);
                            }
                        }
                        let payload = EngineBestMovePayload { search_id: active.search_id, is_ai_move: active.is_ai_move, bestmove };
                        let _ = app_clone.emit("engine-bestmove", payload);
                    }
                    latest_info_by_pv.clear();
                    st.is_searching = false;
                    st.search_phase = SearchPhase::Idle;
                    let _ = st.phase_tx.send(SearchPhase::Idle);
                    if let Some(timer) = st.search_expiry.take() { timer.abort(); }
                }
            }
        }

        let mut st = shared_clone.lock().await;
        if st.generation != generation { return; }
        let child = st.disconnect();
        let _ = app_clone.emit("engine-status", "stopped");
        drop(st);
        if let Some(child) = child { child.reap().await; }
    });

    Ok(target_path.to_string_lossy().to_string())
}

pub fn parse_info_line(line: &str) -> Option<EngineInfoPayload> {
    let tokens: Vec<&str> = line.split_whitespace().collect();
    if tokens.is_empty() || tokens[0] != "info" {
        return None;
    }

    let mut depth = 0;
    let mut seldepth = None;
    let mut multipv = None;
    let mut score_cp = None;
    let mut score_mate = None;
    let mut wdl = None;
    let mut nodes: Option<u64> = None;
    let mut nps: Option<u64> = None;
    let mut time_ms = None;
    let mut hashfull = None;
    let mut pv = Vec::new();
    let mut cur_move = None;
    let mut cur_move_num = None;

    let mut i = 1;
    while i < tokens.len() {
        match tokens[i] {
            "depth" => {
                if i + 1 < tokens.len() {
                    depth = tokens[i + 1].parse().unwrap_or(0);
                    i += 1;
                }
            }
            "seldepth" => {
                if i + 1 < tokens.len() {
                    seldepth = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "multipv" => {
                if i + 1 < tokens.len() {
                    multipv = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "score" => {
                if i + 2 < tokens.len() {
                    let kind = tokens[i + 1];
                    match tokens[i + 2].parse().ok().and_then(|val| uci_score(kind, val)) {
                        Some(Metric::Centipawns(val)) => score_cp = Some(val),
                        Some(Metric::Mate(val)) => score_mate = Some(val),
                        _ => {}
                    }
                    i += 2;
                }
            }
            "wdl" if i + 3 < tokens.len() => {
                if let (Ok(w), Ok(d), Ok(l)) = (tokens[i + 1].parse::<u16>(), tokens[i + 2].parse::<u16>(), tokens[i + 3].parse::<u16>()) {
                    if u32::from(w) + u32::from(d) + u32::from(l) == 1000 {
                        wdl = Some([w, d, l]);
                    }
                    i += 3;
                }
            }
            "nodes" => {
                if i + 1 < tokens.len() {
                    nodes = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "nps" => {
                if i + 1 < tokens.len() {
                    nps = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "time" => {
                if i + 1 < tokens.len() {
                    time_ms = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "hashfull" => {
                if i + 1 < tokens.len() {
                    hashfull = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "currmove" => {
                if i + 1 < tokens.len() {
                    cur_move = Some(tokens[i + 1].to_string());
                    i += 1;
                }
            }
            "currmovenumber" => {
                if i + 1 < tokens.len() {
                    cur_move_num = tokens[i + 1].parse().ok();
                    i += 1;
                }
            }
            "pv" => {
                for &m in &tokens[i + 1..] {
                    pv.push(m.to_string());
                }
                break;
            }
            _ => {}
        }
        i += 1;
    }

    Some(EngineInfoPayload {
        search_id: 0,
        depth,
        seldepth,
        score_cp,
        score_mate,
        wdl: if tokens.iter().any(|t| matches!(*t, "lowerbound" | "upperbound")) { None } else { wdl },
        nodes,
        nps,
        time_ms,
        hashfull,
        multipv,
        pv,
        cur_move,
        cur_move_num,
    })
}

pub async fn wait_for_idle(mut rx: watch::Receiver<SearchPhase>, timeout_dur: Duration) -> Result<(), &'static str> {
    if *rx.borrow() == SearchPhase::Idle {
        return Ok(());
    }
    let res = tokio::time::timeout(timeout_dur, async {
        while *rx.borrow_and_update() != SearchPhase::Idle {
            if rx.changed().await.is_err() {
                return;
            }
        }
    }).await;
    match res {
        Ok(_) => Ok(()),
        Err(_) => Err("Timeout waiting for engine to become idle"),
    }
}

pub fn validate_fen_for_engine(fen: &str) -> Result<(), String> {
    let clean = fen.trim();
    if clean.is_empty() {
        return Err("FEN 字符串不能为空".to_string());
    }
    let parts: Vec<&str> = clean.split_whitespace().collect();
    if parts.is_empty() {
        return Err("FEN 格式错误".to_string());
    }
    let rows: Vec<&str> = parts[0].split('/').collect();
    if rows.len() != 10 {
        return Err(format!("FEN 行数错误: 期望 10 行，实际 {} 行", rows.len()));
    }
    let mut red_k = 0;
    let mut black_k = 0;
    let mut counts: HashMap<char, usize> = HashMap::new();
    let mut total_pieces = 0;

    for (r_idx, row) in rows.iter().enumerate() {
        let mut col_count = 0;
        for ch in row.chars() {
            if ch.is_ascii_digit() {
                let d = ch.to_digit(10).unwrap() as usize;
                if d < 1 || d > 9 {
                    return Err(format!("第 {} 行数字非法: {}", r_idx + 1, d));
                }
                col_count += d;
            } else if "kabnrcpKABNRCP".contains(ch) {
                col_count += 1;
                total_pieces += 1;
                *counts.entry(ch).or_insert(0) += 1;
                if ch == 'K' { red_k += 1; }
                if ch == 'k' { black_k += 1; }
            } else {
                return Err(format!("第 {} 行含有非法字符: {}", r_idx + 1, ch));
            }
        }
        if col_count != 9 {
            return Err(format!("第 {} 行总列数错误: 期望 9 列，实际 {} 列", r_idx + 1, col_count));
        }
    }

    if red_k != 1 {
        return Err(format!("红帅数量非法: 必须恰有 1 个，实际 {} 个", red_k));
    }
    if black_k != 1 {
        return Err(format!("黑将数量非法: 必须恰有 1 个，实际 {} 个", black_k));
    }

    if *counts.get(&'R').unwrap_or(&0) > 2 { return Err("红车数量超限 (最多 2 个)".into()); }
    if *counts.get(&'r').unwrap_or(&0) > 2 { return Err("黑车数量超限 (最多 2 个)".into()); }
    if *counts.get(&'N').unwrap_or(&0) > 2 { return Err("红马数量超限 (最多 2 个)".into()); }
    if *counts.get(&'n').unwrap_or(&0) > 2 { return Err("黑马数量超限 (最多 2 个)".into()); }
    if *counts.get(&'C').unwrap_or(&0) > 2 { return Err("红炮数量超限 (最多 2 个)".into()); }
    if *counts.get(&'c').unwrap_or(&0) > 2 { return Err("黑炮数量超限 (最多 2 个)".into()); }
    if *counts.get(&'B').unwrap_or(&0) > 2 { return Err("红相数量超限 (最多 2 个)".into()); }
    if *counts.get(&'b').unwrap_or(&0) > 2 { return Err("黑象数量超限 (最多 2 个)".into()); }
    if *counts.get(&'A').unwrap_or(&0) > 2 { return Err("红仕数量超限 (最多 2 个)".into()); }
    if *counts.get(&'a').unwrap_or(&0) > 2 { return Err("黑士数量超限 (最多 2 个)".into()); }
    if *counts.get(&'P').unwrap_or(&0) > 5 { return Err("红兵数量超限 (最多 5 个)".into()); }
    if *counts.get(&'p').unwrap_or(&0) > 5 { return Err("黑卒数量超限 (最多 5 个)".into()); }

    if total_pieces > 32 {
        return Err(format!("棋子总数超限: 最多 32 个，实际 {} 个", total_pieces));
    }

    Ok(())
}

pub async fn search_position_internal(
    app: AppHandle,
    shared: SharedEngine,
    fen: String,
    moves: Vec<String>,
    search_type: Option<String>,
    limit_value: Option<u64>,
    movetime_ms: Option<u64>,
    depth: Option<u32>,
    is_ai_move: bool,
    search_id_opt: Option<u64>,
    multi_pv_override: Option<u8>,
) -> Result<u64, String> {
    // 0. Safety Boundary: Validate FEN before touching engine
    if let Err(err_msg) = validate_fen_for_engine(&fen) {
        eprintln!("[UCI Safety Boundary] Refusing search on invalid FEN: {}", err_msg);
        return Err(format!("引擎安全边界拦截: {}", err_msg));
    }

    if moves.len() > 4096 || moves.iter().any(|m| !is_xiangqi_move(m)) {
        return Err("棋谱含无效的中国象棋坐标，或超过 4096 步。".into());
    }
    let _operation = operation(&shared).await;
    drain_search(&app, &shared).await?;
    let mut state = shared.lock().await;
    if !state.ready { return Err("Pikafish 未就绪。".into()); }
    let generation = state.generation;
    let ticket = SEARCH_COUNTER.fetch_add(1, Ordering::SeqCst);
    let search_id = search_id_opt.unwrap_or(ticket);
    state.current_search_id = search_id;
    eprintln!("[UCI Search] Starting search: ID={}, is_ai_move={}, type={:?}, limit={:?}, fen='{}'", search_id, is_ai_move, search_type, limit_value, fen);

    // MultiPV for an on-board hint is scoped to this search and never
    // persisted. Subsequent match or analysis searches restore the setting.
    let multipv = state.options.iter().find(|option| option.name == "MultiPV").map(|option| {
        let requested = if is_ai_move { None } else { multi_pv_override.map(|n| i64::from(n.clamp(1, 4))) }
            .or_else(|| state.current_options_map.get("MultiPV").and_then(|v| v.parse::<i64>().ok()))
            .unwrap_or(1);
        let lo = option.min.unwrap_or(1);
        let hi = option.max.unwrap_or(5).max(lo);
        requested.clamp(lo, hi)
    });
    let wdl = state.options.iter().any(|opt| opt.name == "UCI_ShowWDL").then(|| {
        let configured = state.current_options_map.get("UCI_ShowWDL").is_some_and(|value| value.eq_ignore_ascii_case("true"));
        (!is_ai_move && multi_pv_override.is_some()) || configured
    });
    let mut commands = String::new();
    if let Some(show) = wdl { commands.push_str(&format!("setoption name UCI_ShowWDL value {show}\n")); }
    if let Some(count) = multipv { commands.push_str(&format!("setoption name MultiPV value {count}\n")); }

    let pos_cmd = if moves.is_empty() {
        format!("position fen {}\n", fen)
    } else {
        format!("position fen {} moves {}\n", fen, moves.join(" "))
    };

    let go_cmd = match search_type.as_deref() {
        Some("movetime") => {
            let ms = limit_value.or(movetime_ms).unwrap_or(1000);
            format!("go movetime {}\n", ms)
        }
        Some("depth") => {
            let d = limit_value.map(|v| v as u32).or(depth).unwrap_or(15);
            format!("go depth {}\n", d)
        }
        Some("nodes") => {
            let n = limit_value.unwrap_or(100000);
            format!("go nodes {}\n", n)
        }
        Some("infinite") => {
            if is_ai_move {
                // Safety: AI match moves must NEVER be infinite!
                "go movetime 1500\n".to_string()
            } else {
                "go infinite\n".to_string()
            }
        }
        _ => {
            if let Some(ms) = movetime_ms {
                format!("go movetime {}\n", ms)
            } else if let Some(d) = depth {
                format!("go depth {}\n", d)
            } else {
                "go movetime 1000\n".to_string()
            }
        }
    };

    commands.push_str(&pos_cmd);
    commands.push_str(&go_cmd);
    let stdin = state.stdin.as_mut().ok_or("引擎未就绪")?;
    if let Err(e) = native_session::write_command("Pikafish", stdin, commands.as_bytes()).await {
        let child = state.disconnect();
        let _ = app.emit("engine-status", "stopped");
        drop(state);
        if let Some(child) = child { child.reap().await; }
        return Err(e);
    }

    state.is_searching = true;
    state.search_phase = SearchPhase::Searching;
    state.active_search = Some(ActiveSearch {
        search_id,
        ticket,
        is_ai_move,
        aborted: false,
        ranked_guide: !is_ai_move && multi_pv_override.is_some(),
    });
    let _ = state.phase_tx.send(SearchPhase::Searching);

    if let Some(budget) = pikafish_budget(&go_cmd) {
        let owner = shared.clone();
        state.search_expiry = Some(tokio::spawn(async move {
            tokio::time::sleep(budget).await;
            let mut state = owner.lock().await;
            if state.generation == generation && state.active_search.as_ref().is_some_and(|search| search.ticket == ticket) {
                state.search_expiry.take(); // This timer retires the process; do not abort itself.
                retire(&app, state).await;
            }
        }));
    }
    Ok(search_id)
}

fn is_xiangqi_move(m: &str) -> bool {
    let b = m.as_bytes();
    b.len() == 4 && (b'a'..=b'i').contains(&b[0]) && b[1].is_ascii_digit()
        && (b'a'..=b'i').contains(&b[2]) && b[3].is_ascii_digit() && b[..2] != b[2..]
}

fn pikafish_budget(go: &str) -> Option<Duration> {
    if go.trim() == "go infinite" { return None; }
    let ms = go.strip_prefix("go movetime ").and_then(|v| v.trim().parse::<u64>().ok())
        .map_or(360_000, |ms| ms.min(86_400_000) + 20_000);
    Some(Duration::from_millis(ms))
}

pub async fn stop_search_internal(app: AppHandle, shared: SharedEngine) -> Result<(), String> {
    let _operation = operation(&shared).await;
    drain_search(&app, &shared).await
}

fn option_command(name: &str, value: &str) -> String {
    if value.is_empty() { format!("setoption name {name}\n") }
    else { format!("setoption name {name} value {value}\n") }
}

fn option_value_supported(option: &UciOptionMeta, value: &str) -> bool {
    if value.contains(['\r', '\n', '\0']) {
        return false;
    }
    match option.option_type.as_str() {
        "button" => value.is_empty(),
        "check" => matches!(value, "true" | "false"),
        "combo" => option.vars.iter().any(|candidate| candidate == value),
        "spin" => value.parse::<i64>().map(|n| {
            option.min.map_or(true, |min| n >= min) && option.max.map_or(true, |max| n <= max)
        }).unwrap_or(false),
        _ => true,
    }
}

pub async fn set_engine_options_internal(
    app: AppHandle,
    shared: SharedEngine,
    options: Vec<(String, String)>,
) -> Result<(), String> {
    if options.iter().any(|(name, value)| name.is_empty() || name.contains(['\r', '\n', '\0']) || value.contains(['\r', '\n', '\0'])) {
        return Err("UCI 参数不能含换行或 NUL".into());
    }
    let _operation = operation(&shared).await;
    drain_search(&app, &shared).await?;

    let mut state = shared.lock().await;
    let mut commands: String = options.iter().map(|(name, val)| option_command(name, val)).collect();
    commands.push_str("isready\n");
    let stdin = state.stdin.as_mut().ok_or("引擎未就绪")?;
    if let Err(e) = native_session::write_command("Pikafish", stdin, commands.as_bytes()).await {
        retire(&app, state).await;
        return Err(e);
    }
    for (name, val) in options {
        state.current_options_map.insert(name.clone(), val.clone());
        if let Some(opt) = state.options.iter_mut().find(|o| o.name == name) {
            opt.current_value = Some(val);
        }
    }
    Ok(())
}

pub async fn get_engine_options_internal(shared: SharedEngine) -> Result<Vec<UciOptionMeta>, String> {
    let state = shared.lock().await;
    Ok(state.options.clone())
}

pub async fn restart_engine_internal(
    app: AppHandle,
    shared: SharedEngine,
    custom_path: Option<String>,
) -> Result<String, String> {
    start_engine_internal(app, shared, custom_path).await
}

pub async fn stop_engine_internal(shared: SharedEngine) -> Result<(), String> {
    let _operation = operation(&shared).await;
    let mut state = shared.lock().await;
    let child = state.disconnect();
    state.current_search_id = SEARCH_COUNTER.fetch_add(1, Ordering::SeqCst);
    drop(state);
    if let Some(child) = child { child.reap().await; }
    Ok(())
}

#[cfg(test)]
mod guide_wdl_tests {
    use super::{is_xiangqi_move, pikafish_budget};
    use std::time::Duration;
    use super::parse_info_line;

    #[test]
    fn reads_wdl_only_from_an_exact_valid_line() {
        let exact = "info depth 19 multipv 4 score cp 42 wdl 13 951 36 pv a0a1";
        let info = parse_info_line(exact).unwrap();
        assert_eq!(info.wdl, Some([13, 951, 36]));
        assert_eq!(info.multipv, Some(4));
        assert_eq!(info.pv, vec!["a0a1"]);
        for line in [
            exact.replace("cp 42", "cp 42 lowerbound"),
            exact.replace("13 951 36", "13 951 0"),
            exact.replace("13 951 36", "bad 951 36"),
        ] {
            assert_eq!(parse_info_line(&line).unwrap().wdl, None);
        }
    }

    #[test]
    fn restricts_move_records_and_distinguishes_finite_native_budgets() {
        assert!(is_xiangqi_move("h2e2"));
        for value in ["a0a0", "j2e2", "a3a4\nstop", "a3a4 "] {
            assert!(!is_xiangqi_move(value));
        }
        assert_eq!(pikafish_budget("go infinite\n"), None);
        assert_eq!(pikafish_budget("go movetime 500\n"), Some(Duration::from_millis(20500)));
        assert!(pikafish_budget("go depth 512\n").is_some());
    }

}
