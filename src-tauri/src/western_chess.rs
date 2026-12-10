// Full native Stockfish. This transport never routes moves into Pikafish.
use serde::Deserialize;
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::{
    io::{AsyncBufRead, AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{ChildStdin, Command},
    sync::{watch, Mutex},
    time::{sleep_until, timeout, Instant},
};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Control { Continue, Finish, Cancel }
type ActiveSearch = Option<(u64, watch::Sender<Control>)>;

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StockfishOptions {
    /// None starts with up to eight logical processors while leaving up to two free.
    pub threads: Option<u16>,
    /// None uses 256 MiB; users may configure a larger transposition table.
    pub hash_mb: Option<u32>,
    /// A missing time limit uses UCI "go infinite"; Finish requests UCI "stop".
    pub move_time_ms: Option<u32>,
    pub multi_pv: Option<u16>,
    pub start_fen: Option<String>,
}

#[derive(Clone, Default)]
pub struct StockfishService {
    active: Arc<Mutex<ActiveSearch>>,
}

impl StockfishService {
    async fn control(&self, request_id: Option<u64>, next: Control) {
        let active = self.active.lock().await;
        if let Some((id, control)) = active.as_ref() {
            if request_id.is_none() || request_id == Some(*id) {
                control.send_if_modified(|old| {
                    if *old == Control::Cancel || *old == next { false }
                    else { *old = next; true }
                });
            }
        }
    }

    pub async fn cancel(&self, request_id: Option<u64>) {
        self.control(request_id, Control::Cancel).await;
    }

    pub async fn finish(&self, request_id: u64) {
        self.control(Some(request_id), Control::Finish).await;
    }

    // Compatibility for old desktop UI. New UI uses search() and never weakens the engine.
    pub async fn best_move(
        &self, executable: String, moves: Vec<String>, _skill: u8, request_id: u64,
    ) -> Result<String, String> {
        self.search(executable, moves, StockfishOptions {
            move_time_ms: Some(5000), ..StockfishOptions::default()
        }, request_id, |_| {}).await
    }

    pub async fn search(
        &self, executable: String, moves: Vec<String>, options: StockfishOptions,
        request_id: u64, on_info: impl Fn(String) + Send + Sync,
    ) -> Result<String, String> {
        if moves.len() > 4096 || moves.iter().any(|m| !is_uci_move(m)) {
            return Err("棋谱包含无效的 UCI 走法，或超过 4096 个半回合。".into());
        }
        let position = position_command(options.start_fen.as_deref(), &moves)?;
        let path = PathBuf::from(executable);
        if !path.is_absolute() || !path.is_file() {
            return Err("未找到桌面 Stockfish。请选择已解压的官方可执行文件（绝对路径）。".into());
        }
        #[cfg(windows)]
        if !path.extension().and_then(|ext| ext.to_str()).is_some_and(|ext| ext.eq_ignore_ascii_case("exe")) {
            return Err("Windows 需要 Stockfish .exe，而不是 ZIP 或文件夹。".into());
        }
        let (sender, receiver) = watch::channel(Control::Continue);
        {
            let mut active = self.active.lock().await;
            if active.is_some() {
                return Err("上一条 Stockfish 搜索还在结束，请稍后重试。".into());
            }
            *active = Some((request_id, sender));
        }
        let result = run_stockfish(path, &position, options, receiver, on_info).await;
        *self.active.lock().await = None;
        result
    }
}

fn position_command(fen: Option<&str>, moves: &[String]) -> Result<String, String> {
    let start = if let Some(fen) = fen {
        let malformed = || "导入棋盘的 FEN 无效。".to_string();
        // Only accept the canonical snapshot with no unknown rights or clocks,
        // and never pass unvalidated text to the engine's command stream.
        let fields: Vec<&str> = fen.split(' ').collect();
        let [board, "w" | "b", "-", "-", "0", "1"] = fields.as_slice() else { return Err(malformed()); };
        let rows: Vec<&str> = board.split('/').collect();
        if rows.len() != 8 || board.bytes().filter(|&p| p == b'K').count() != 1 ||
            board.bytes().filter(|&p| p == b'k').count() != 1 {
            return Err(malformed());
        }
        for (rank, row) in rows.iter().enumerate() {
            let mut width = 0;
            for piece in row.bytes() {
                width += match piece {
                    b'1'..=b'8' => (piece-b'0') as usize,
                    b'p' | b'P' if rank == 0 || rank == 7 => return Err(malformed()),
                    b'p' | b'P' | b'n' | b'N' | b'b' | b'B' | b'r' | b'R' | b'q' | b'Q' | b'k' | b'K' => 1,
                    _ => return Err(malformed()),
                };
            }
            if width != 8 { return Err(malformed()); }
        }
        format!("fen {fen}")
    } else { "startpos".to_owned() };
    let suffix = if moves.is_empty() { String::new() } else { format!(" moves {}", moves.join(" ")) };
    Ok(format!("position {start}{suffix}\n"))
}

#[cfg(test)]
#[test]
fn stockfish_position_command_preserves_snapshot_and_blocks_malformed_input() {
    let fen = "4k3/8/8/8/8/8/4P3/4K2R w - - 0 1";
    assert_eq!(position_command(None, &["e2e4".into()]).unwrap(), "position startpos moves e2e4\n");
    assert_eq!(position_command(Some(fen), &["e2e4".into()]).unwrap(), format!("position fen {fen} moves e2e4\n"));
    assert!(position_command(Some("4k3/8/8/8/8/8/4P3/4K2R w K - 0 1"), &[]).is_err());
    assert!(position_command(Some("4k3/8/8/8/8/8/4P3/4K2R w - - 0 1\nquit"), &[]).is_err());
}

fn is_uci_move(m: &str) -> bool {
    match m.as_bytes() {
        [f, r, g, s] | [f, r, g, s, b'q' | b'r' | b'b' | b'n'] => {
            (b'a'..=b'h').contains(f) && (b'1'..=b'8').contains(r)
                && (b'a'..=b'h').contains(g) && (b'1'..=b'8').contains(s) && (f != g || r != s)
        }
        _ => false,
    }
}

async fn send(input: &mut ChildStdin, text: &str) -> Result<(), String> {
    input.write_all(text.as_bytes()).await.map_err(|e| format!("写入 Stockfish 失败：{e}"))
}
async fn line<R: AsyncBufRead + Unpin>(lines: &mut Lines<R>) -> Result<String, String> {
    lines.next_line().await.map_err(|e| format!("读取 Stockfish 失败：{e}"))?
        .ok_or_else(|| "Stockfish 进程提前退出。请核对系统、CPU 架构；可尝试官方 universal 构建。".into())
}

#[derive(Clone, Copy)]
struct SpinLimits { min: u32, max: u32 }
fn spin_limits(raw: &str, name: &str) -> Option<SpinLimits> {
    let text = raw.strip_prefix("option name ")?.strip_prefix(name)?.strip_prefix(" type spin ")?;
    let mut words = text.split_ascii_whitespace();
    let mut min = None;
    let mut max = None;
    while let Some(word) = words.next() {
        match word {
            "min" => min = words.next()?.parse().ok(),
            "max" => max = words.next()?.parse().ok(),
            _ => {}
        }
    }
    let (min, max) = (min?, max?);
    (min <= max).then_some(SpinLimits { min, max })
}
fn set_value(name: &str, limits: Option<SpinLimits>, requested: Option<u32>, recommended: u32) -> Result<u32, String> {
    let SpinLimits { min, max } = limits.ok_or_else(|| format!("这个 Stockfish 没有报告 {name}。请选官方完整版本。"))?;
    match requested {
        Some(value) if !(min..=max).contains(&value) => Err(format!("{name} 超出引擎范围（{min}–{max}）。")),
        Some(value) => Ok(value),
        None => Ok(recommended.clamp(min,max)),
    }
}
fn engine_error(text: &str) -> Option<String> {
    let text = text.strip_prefix("info string ").unwrap_or(text);
    if text.starts_with("ERROR:") || text.starts_with("CRITICAL ERROR:") || text.starts_with("Error:") {
        Some(format!("Stockfish：{text}"))
    } else { None }
}
async fn prepare<R: AsyncBufRead + Unpin>(
    input: &mut ChildStdin, lines: &mut Lines<R>, options: &StockfishOptions,
    on_info: impl Fn(String),
) -> Result<(), String> {
    send(input, "uci\n").await?;
    let mut engine_id = None;
    let (mut threads, mut hash, mut multi_pv) = (None, None, None);
    let (mut skill, mut elo_limit, mut full_net) = (false, false, false);
    loop {
        let text = line(lines).await?;
        let text = text.trim();
        if let Some(err) = engine_error(text) { return Err(err); }
        if let Some(id) = text.strip_prefix("id name ") { engine_id = Some(id.to_owned()); }
        if let Some(option) = spin_limits(text, "Threads") { threads = Some(option); }
        if let Some(option) = spin_limits(text, "Hash") { hash = Some(option); }
        if let Some(option) = spin_limits(text, "MultiPV") { multi_pv = Some(option); }
        if text.starts_with("option name Skill Level ") { skill = true; }
        if text.starts_with("option name UCI_LimitStrength ") { elo_limit = true; }
        if text.starts_with("option name EvalFile type string default nn-1a298aa575a0.nnue") { full_net = true; }
        if text == "uciok" { break; }
    }
    let name = engine_id.filter(|name| {
        name.split_ascii_whitespace().next().is_some_and(|prefix| prefix.eq_ignore_ascii_case("Stockfish"))
    }).ok_or("这个 UCI 程序没有识别为官方 Stockfish，请勿选择皮卡鱼。")?;
    // Official native Stockfish 19 advertises this pinned full evaluation network. Older or Lite variants must not silently be presented as full 19.
    let version = name.split_ascii_whitespace().nth(1).unwrap_or_default();
    if version != "19" || !(full_net && skill && elo_limit) {
        return Err(format!("检测到 {name}，不是本版支持的官方 Stockfish 19 完整版。请下载 sf_19 的原生构建。"));
    }
    on_info(format!("id name {name}"));
    let cores = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(1);
    let threads = set_value("Threads", threads, options.threads.map(u32::from), cores.saturating_sub(2).clamp(1, 8) as u32)?;
    let hash = set_value("Hash", hash, options.hash_mb, 256)?;
    let multi_pv = set_value("MultiPV", multi_pv, options.multi_pv.map(u32::from), 1)?;
    send(input, &format!(
        "setoption name Threads value {threads}\nsetoption name Hash value {hash}\nsetoption name MultiPV value {multi_pv}\nsetoption name UCI_LimitStrength value false\nsetoption name Skill Level value 20\nsetoption name UCI_ShowWDL value true\nisready\n"
    )).await?;
    loop {
        let text = line(lines).await?;
        if let Some(err) = engine_error(text.trim()) { return Err(err); }
        if text.trim() == "readyok" { return Ok(()); }
    }
}
async fn deadline(at: Option<Instant>) {
    if let Some(at) = at { sleep_until(at).await; }
    else { std::future::pending::<()>().await; }
}
async fn run_stockfish(
    path: PathBuf, position: &str, options: StockfishOptions,
    mut control: watch::Receiver<Control>, on_info: impl Fn(String) + Send + Sync,
) -> Result<String, String> {
    if options.move_time_ms == Some(0) {
        return Err("请填写大于零的限时，或选择手动停止。".into());
    }
    let mut command = Command::new(&path);
    command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    if let Some(dir) = path.parent() { command.current_dir(dir); }
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let mut child = command.spawn().map_err(|e| format!("无法运行 Stockfish 可执行文件：{e}"))?;
    let mut input = child.stdin.take().ok_or("无法打开 Stockfish 输入。")?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("无法打开 Stockfish 输出。")?).lines();

    let result = async {
        {
            let prepare = timeout(Duration::from_secs(30), prepare(&mut input, &mut lines, &options, &on_info));
            tokio::pin!(prepare);
            loop {
                tokio::select! {
                    biased;
                    changed = control.changed() => {
                        if changed.is_err() || *control.borrow_and_update() == Control::Cancel {
                            return Err("Stockfish 搜索已取消。".into());
                        }
                    },
                    result = &mut prepare => {
                        result.map_err(|_| "Stockfish 启动超时：请检查 CPU 架构、网络权重与配置。")??;
                        break;
                    },
                }
            }
        }
        send(&mut input, position).await?;
        let search = options.move_time_ms.map(|ms| format!("go movetime {ms}\n")).unwrap_or_else(|| "go infinite\n".to_owned());
        send(&mut input, &search).await?;

        let mut timeout_at = options.move_time_ms.map(|ms| Instant::now() + Duration::from_millis(ms as u64 + 20000));
        let mut stopping = false;
        loop {
            let request = *control.borrow_and_update();
            match request {
                Control::Cancel => return Err("Stockfish 搜索已取消。".into()),
                Control::Finish if !stopping => {
                    send(&mut input, "stop\n").await?;
                    timeout_at = Some(Instant::now() + Duration::from_secs(10));
                    stopping = true;
                }
                _ => {}
            }
            tokio::select! {
                biased;
                updated = control.changed() => {
                    if updated.is_err() { return Err("Stockfish 搜索已取消。".into()); }
                },
                _ = deadline(timeout_at) => return Err("Stockfish 未在预期时间内结束搜索。".into()),
                text = line(&mut lines) => {
                    let line = text?;
                    let line = line.trim();
                    if let Some(err) = engine_error(line) { return Err(err); }
                    if let Some(rest) = line.strip_prefix("bestmove ") {
                        let best = rest.split_ascii_whitespace().next().unwrap_or_default();
                        return if is_uci_move(best) { Ok(best.to_owned()) }
                            else { Err("Stockfish 没有返回有效走法（如局面已终局）。".into()) };
                    }
                    if line.starts_with("info depth ") { on_info(line.to_owned()); }
                },
            }
        }
    }.await;
    let _ = child.kill().await; // Reap on error, cancellation, or completion.
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_only_orthodox_uci_moves() {
        for valid in ["e2e4", "e1g1", "e7e8q", "h2h1n"] { assert!(is_uci_move(valid)); }
        for invalid in ["i2i4", "a0a1", "a1a1", "e7e8k", "e2e4\nisready", "e2e4 ", "💣"] { assert!(!is_uci_move(invalid)); }
    }
    #[test]
    fn validates_hardware_tuning_against_engine_limits_instead_of_silently_clamping_user_values() {
        let bounds = spin_limits("option name Threads type spin default 1 min 1 max 1024", "Threads");
        assert_eq!(set_value("Threads", bounds, None, 2048).unwrap(),1024);
        assert_eq!(set_value("Threads", bounds, Some(16), 1).unwrap(),16);
        assert!(set_value("Threads", bounds, Some(0), 1).is_err());
        assert!(spin_limits("option name ThreadsOther type spin default 1 min 1 max 8", "Threads").is_none());
    }
    #[tokio::test]
    #[ignore = "requires the official native Stockfish 19 executable"]
    async fn gets_full_strength_timed_move_and_gracefully_finishes_infinite_multipv() {
        let file = std::env::var("STOCKFISH_TEST_EXE").expect("set STOCKFISH_TEST_EXE");
        let service = StockfishService::default();
        let options = StockfishOptions { threads:Some(2), hash_mb:Some(64), move_time_ms:Some(200), multi_pv:None, start_fen:None };
        let mv = service.search(file.clone(), vec!["e2e4".into()], options, 1, |_|{}).await.unwrap();
        assert!(is_uci_move(&mv));
        assert_ne!(mv, "e2e4");

        let log = Arc::new(std::sync::Mutex::new(Vec::new()));
        let task_log = log.clone();
        let engine = service.clone();
        let task = tokio::spawn(async move {
            engine.search(file, vec!["d2d4".into()], StockfishOptions {
                threads:Some(2), hash_mb:Some(64), move_time_ms:None, multi_pv:Some(3), start_fen:None
            }, 2, move |line| {task_log.lock().unwrap().push(line);}).await
        });
        timeout(Duration::from_secs(20), async {
            loop {
                if log.lock().unwrap().iter().any(|line| line.contains(" multipv 3 score ")) { break; }
                tokio::time::sleep(Duration::from_millis(15)).await;
            }
        }).await.unwrap();
        assert!(!task.is_finished(), "go infinite must wait for an explicit stop");
        service.finish(2).await;
        let mv = timeout(Duration::from_secs(5), task).await.unwrap().unwrap().unwrap();
        assert!(is_uci_move(&mv));
        assert!(log.lock().unwrap().iter().any(|line| line == "id name Stockfish 19"));
        assert!(service.active.lock().await.is_none());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn hard_cancellation_at_startup_respects_request_id_and_clears_active() {
        use std::os::unix::fs::PermissionsExt;
        let path = std::env::temp_dir().join(format!("cel-stockfish-wait-{}", std::process::id()));
        std::fs::write(&path, "#!/bin/sh\nwhile read -r cmd; do :; done\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        let service = StockfishService::default();
        let other = service.clone();
        let executable = path.to_string_lossy().into_owned();
        let task = tokio::spawn(async move { other.search(executable, vec![], StockfishOptions::default(), 4, |_| {}).await });
        timeout(Duration::from_secs(2), async {
            while service.active.lock().await.is_none() { tokio::task::yield_now().await; }
        }).await.unwrap();
        service.cancel(Some(3)).await;
        assert!(!task.is_finished());
        service.cancel(Some(4)).await;
        let result = timeout(Duration::from_secs(2), task).await.unwrap().unwrap();
        assert!(result.unwrap_err().contains("取消"));
        assert!(service.active.lock().await.is_none());
        std::fs::remove_file(path).unwrap();
    }
}
