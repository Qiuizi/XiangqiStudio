// The invoke call accepts legal history, never untrusted board/ownership masks.
// Registration is synchronous: a later request atomically supersedes the
// previous one and a late cancel only affects its own request.
use super::ultimate;
use serde_json::{json, Value};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use tauri::{ipc::Channel, State};
#[derive(Default)]
pub struct Service(Mutex<Option<(String, Arc<AtomicBool>)>>);
impl Service {
    fn begin(&self, id: String) -> Arc<AtomicBool> {
        let mut lock = self.0.lock().unwrap_or_else(|e| e.into_inner());
        let flag = Arc::new(AtomicBool::new(false));
        if let Some((_, old)) = lock.replace((id, flag.clone())) {
            old.store(true, Ordering::Relaxed)
        }
        flag
    }
    fn cancel(&self, id: &str) {
        let mut lock = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if lock.as_ref().is_some_and(|v| v.0 == id) {
            if let Some((_, flag)) = lock.take() {
                flag.store(true, Ordering::Relaxed)
            }
        }
    }
}
#[tauri::command]
pub fn ultimate_search(
    state: State<'_, Service>,
    request_id: String,
    moves: Vec<u8>,
    budget_ms: u64,
    count: usize,
    on_result: Channel<Value>,
) -> Result<(), String> {
    if moves.len() > 81 || request_id.len() > 80 || request_id.is_empty() {
        return Err("无效的搜索请求".into());
    }
    let flag = state.begin(request_id);
    tauri::async_runtime::spawn_blocking(move || {
        let report = match ultimate::analyze(&moves, budget_ms, count, 81, &flag) {
            Ok(a) => json!({"nodes":a.nodes,"depth":a.depth,"elapsedMs":a.elapsed_ms,
                "candidates":a.candidates.iter().map(|v|json!({"square":v.square,"score":v.score})).collect::<Vec<_>>()}),
            Err(problem) => json!({"error":problem}),
        };
        let _ = on_result.send(report);
    });
    Ok(())
}
#[tauri::command]
pub fn ultimate_cancel(state: State<'_, Service>, request_id: String) {
    state.cancel(&request_id)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn late_cancel_cannot_stop_replacement() {
        let svc = Service::default();
        let old = svc.begin("a".into());
        let next = svc.begin("b".into());
        svc.cancel("a");
        assert!(old.load(Ordering::Relaxed));
        assert!(!next.load(Ordering::Relaxed));
        svc.cancel("b");
        assert!(next.load(Ordering::Relaxed));
    }
}
