mod ultimate;
mod ultimate_service;
mod egaroucid;
mod engine;
mod engine_setup;
mod katago;
mod native_session;
mod native_analysis;
mod rapfi;
mod western_chess;
#[cfg(target_os = "windows")]
mod windows_icon;

use engine::{
    get_engine_options_internal, restart_engine_internal, search_position_internal,
    set_engine_options_internal, start_engine_internal, stop_engine_internal, stop_search_internal,
    EngineState, EngineStatusPayload, SharedEngine, UciOptionMeta,
};
use std::sync::Arc;
use tauri::{AppHandle, State};
use tokio::sync::Mutex;

#[tauri::command]
async fn start_engine(
    app: AppHandle,
    state: State<'_, SharedEngine>,
    custom_path: Option<String>,
) -> Result<String, String> {
    start_engine_internal(app, state.inner().clone(), custom_path).await
}

#[tauri::command]
async fn search_position(
    app: AppHandle,
    state: State<'_, SharedEngine>,
    fen: String,
    moves: Vec<String>,
    search_type: Option<String>,
    limit_value: Option<u64>,
    movetime_ms: Option<u64>,
    depth: Option<u32>,
    is_ai_move: Option<bool>,
    search_id: Option<u64>,
    multi_pv_override: Option<u8>,
) -> Result<u64, String> {
    search_position_internal(
        app,
        state.inner().clone(),
        fen,
        moves,
        search_type,
        limit_value,
        movetime_ms,
        depth,
        is_ai_move.unwrap_or(false),
        search_id,
        multi_pv_override,
    )
    .await
}

#[tauri::command]
async fn stop_search(app: AppHandle, state: State<'_, SharedEngine>) -> Result<(), String> {
    stop_search_internal(app, state.inner().clone()).await
}

#[tauri::command]
async fn stop_engine(state: State<'_, SharedEngine>) -> Result<(), String> {
    stop_engine_internal(state.inner().clone()).await
}

#[tauri::command]
async fn get_engine_status(
    app: AppHandle,
    state: State<'_, SharedEngine>,
) -> Result<EngineStatusPayload, String> {
    let st = state.inner().lock().await;
    Ok(st.get_status(Some(&app)))
}

#[tauri::command]
async fn get_engine_options(state: State<'_, SharedEngine>) -> Result<Vec<UciOptionMeta>, String> {
    get_engine_options_internal(state.inner().clone()).await
}

#[tauri::command]
async fn set_engine_options(
    app: AppHandle,
    state: State<'_, SharedEngine>,
    options: Vec<(String, String)>,
) -> Result<(), String> {
    set_engine_options_internal(app, state.inner().clone(), options).await
}

#[tauri::command]
async fn restart_engine(
    app: AppHandle,
    state: State<'_, SharedEngine>,
    custom_path: Option<String>,
) -> Result<String, String> {
    restart_engine_internal(app, state.inner().clone(), custom_path).await
}

#[tauri::command]
async fn chess_stockfish_move(
    state: State<'_, western_chess::StockfishService>,
    executable: String,
    moves: Vec<String>,
    skill: u8,
    request_id: u64,
) -> Result<String, String> {
    state.best_move(executable, moves, skill, request_id).await
}

#[tauri::command]
async fn chess_stockfish_search(
    state: State<'_, western_chess::StockfishService>,
    executable: String,
    moves: Vec<String>,
    request_id: u64,
    options: western_chess::StockfishOptions,
    on_info: tauri::ipc::Channel<String>,
) -> Result<String, String> {
    state
        .search(executable, moves, options, request_id, move |line| {
            let _ = on_info.send(line);
        })
        .await
}

#[tauri::command]
async fn chess_finish_stockfish_search(
    state: State<'_, western_chess::StockfishService>,
    request_id: u64,
) -> Result<(), String> {
    state.finish(request_id).await;
    Ok(())
}

#[tauri::command]
async fn chess_stop_stockfish(
    state: State<'_, western_chess::StockfishService>,
    request_id: Option<u64>,
) -> Result<(), String> {
    state.cancel(request_id).await;
    Ok(())
}

#[tauri::command]
async fn rapfi_move(
    state: State<'_, rapfi::RapfiService>,
    executable: String,
    moves: Vec<rapfi::RapfiPoint>,
    request_id: u64,
    limits: Option<rapfi::RapfiLimits>,
) -> Result<rapfi::RapfiPoint, String> {
    state.best_move(executable, moves, request_id, limits.unwrap_or_default()).await
}

#[tauri::command]
async fn rapfi_analyze(
    state: State<'_, rapfi::RapfiService>,
    executable: String,
    moves: Vec<rapfi::RapfiPoint>,
    request_id: u64,
    limits: Option<rapfi::RapfiLimits>,
    multi_pv: u8,
) -> Result<rapfi::RapfiAnalysis, String> {
    state.analyze(executable, moves, request_id, limits.unwrap_or_default(), multi_pv).await
}

#[tauri::command]
async fn rapfi_cancel(
    state: State<'_, rapfi::RapfiService>,
    request_id: Option<u64>,
) -> Result<(), String> {
    state.cancel(request_id).await;
    Ok(())
}

#[tauri::command]
async fn katago_analyze(
    state: State<'_, katago::KataGoService>,
    engine_path: String,
    model_path: String,
    config_path: String,
    board_size: u8,
    moves: Vec<Option<katago::GoPoint>>,
    max_visits: u32,
    request_id: u64,
    options: Option<katago::KataGoSearchOptions>,
) -> Result<katago::KataGoAnalysis, String> {
    state
        .analyze_with_options(
            engine_path,
            model_path,
            config_path,
            board_size,
            moves,
            max_visits,
            request_id,
            options.unwrap_or_default(),
        )
        .await
}

#[tauri::command]
async fn katago_cancel(
    state: State<'_, katago::KataGoService>,
    request_id: Option<u64>,
) -> Result<(), String> {
    state.cancel(request_id).await;
    Ok(())
}

#[tauri::command]
async fn egaroucid_analyze(
    state: State<'_, egaroucid::EgaroucidService>,
    executable: String,
    board: String,
    side: String,
    level: u8,
    timeout_ms: Option<u64>,
    request_id: String,
    candidate_count: Option<u8>,
) -> Result<egaroucid::EgaroucidAnalysis, String> {
    state
        .analyze(executable, board, side, level, timeout_ms, request_id, candidate_count.unwrap_or(1))
        .await
}

#[tauri::command]
fn egaroucid_cancel(state: State<'_, egaroucid::EgaroucidService>, request_id: String) {
    state.cancel(&request_id);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let engine_state: SharedEngine = Arc::new(Mutex::new(EngineState::new()));
    let engine_state_exit = engine_state.clone();

    let chess_engine = western_chess::StockfishService::default();
    let chess_engine_exit = chess_engine.clone();

    let rapfi_engine = rapfi::RapfiService::default();
    let go_engine = katago::KataGoService::default();
    let rapfi_exit = rapfi_engine.clone();
    let go_exit = go_engine.clone();
    let reversi_engine = egaroucid::EgaroucidService::default();
    let reversi_exit = reversi_engine.clone();

    tauri::Builder::default()
        .setup(|_app| {
            #[cfg(target_os = "windows")]
            windows_icon::install(_app);
            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .manage(engine_state)
        .manage(chess_engine)
        .manage(rapfi_engine)
        .manage(go_engine)
        .manage(reversi_engine)
        .manage(ultimate_service::Service::default())
        .invoke_handler(tauri::generate_handler![
            engine_setup::engine_setup_plan,
            engine_setup::engine_setup_install,
            engine_setup::engine_setup_probe_uci,
            start_engine,
            search_position,
            stop_search,
            stop_engine,
            get_engine_status,
            get_engine_options,
            set_engine_options,
            restart_engine,
            chess_stockfish_move,
            chess_stockfish_search,
            chess_finish_stockfish_search,
            chess_stop_stockfish,
            rapfi_move,
            rapfi_analyze,
            rapfi_cancel,
            katago_analyze,
            katago_cancel,
            egaroucid_analyze,
            egaroucid_cancel,
            ultimate_service::ultimate_search,
            ultimate_service::ultimate_cancel
        ])
        .on_window_event(move |_window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                // Ensure Pikafish child process is terminated when window closes
                let state_clone = engine_state_exit.clone();
                let chess_engine = chess_engine_exit.clone();
                let rapfi_engine = rapfi_exit.clone();
                let go_engine = go_exit.clone();
                let reversi_engine = reversi_exit.clone();
                tauri::async_runtime::spawn(async move {
                    rapfi_engine.close();
                    go_engine.close();
                    chess_engine.close();
                    reversi_engine.close().await;
                    let _ = stop_engine_internal(state_clone).await;
                });
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
