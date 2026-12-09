// Separate Stockfish transport. Never routes requests into the Pikafish session.
use std::path::PathBuf;
use std::process::Stdio;
use std::sync::Arc;
use std::time::Duration;
use tokio::{
    io::{AsyncBufRead, AsyncBufReadExt, AsyncWriteExt, BufReader, Lines},
    process::{ChildStdin, Command},
    sync::{oneshot, Mutex},
    time::timeout,
};

type ActiveSearch = Option<(u64, Option<oneshot::Sender<()>>)>;

#[derive(Clone, Default)]
pub struct StockfishService {
    active: Arc<Mutex<ActiveSearch>>,
}

impl StockfishService {
    pub async fn cancel(&self, request_id: Option<u64>) {
        let mut active = self.active.lock().await;
        if let Some((id, cancel)) = active.as_mut() {
            if request_id.is_none() || request_id == Some(*id) {
                if let Some(cancel) = cancel.take() {
                    let _ = cancel.send(());
                }
            }
        }
    }

    pub async fn best_move(
        &self,
        executable: String,
        moves: Vec<String>,
        skill: u8,
        request_id: u64,
    ) -> Result<String, String> {
        if moves.len() > 1024 || moves.iter().any(|m| !is_uci_move(m)) {
            return Err("棋谱包含无效的 UCI 走法，或超过 1024 个半回合。".into());
        }
        let path = PathBuf::from(executable);
        if !path.is_absolute() || !path.is_file() {
            return Err("请选择已解压的 Stockfish 可执行文件（绝对路径）。".into());
        }
        #[cfg(windows)]
        if !path
            .extension()
            .and_then(|ext| ext.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
        {
            return Err("Windows 请选择 Stockfish .exe，而不是 ZIP 或文件夹。".into());
        }

        let (sender, mut receiver) = oneshot::channel();
        {
            let mut active = self.active.lock().await;
            if active.is_some() {
                return Err("上一条 Stockfish 搜索还在结束，请稍后重试。".into());
            }
            *active = Some((request_id, Some(sender)));
        }
        let result = tokio::select! {
            _ = &mut receiver => Err("Stockfish 搜索已取消。".into()),
            result = timeout(Duration::from_secs(12), run_stockfish(path, &moves, skill.min(20))) => {
                result.unwrap_or_else(|_| Err("Stockfish 启动或计算超时，请检查可执行文件。".into()))
            }
        };
        *self.active.lock().await = None;
        result
    }
}

fn is_uci_move(m: &str) -> bool {
    let b = m.as_bytes();
    match b {
        [f, r, g, s] | [f, r, g, s, b'q' | b'r' | b'b' | b'n'] => {
            (b'a'..=b'h').contains(f)
                && (b'1'..=b'8').contains(r)
                && (b'a'..=b'h').contains(g)
                && (b'1'..=b'8').contains(s)
                && (f != g || r != s)
        }
        _ => false,
    }
}

async fn send(input: &mut ChildStdin, line: &str) -> Result<(), String> {
    input
        .write_all(line.as_bytes())
        .await
        .map_err(|e| format!("写入 Stockfish 失败：{e}"))
}

async fn line<R: AsyncBufRead + Unpin>(lines: &mut Lines<R>) -> Result<String, String> {
    lines
        .next_line()
        .await
        .map_err(|e| format!("读取 Stockfish 失败：{e}"))?
        .ok_or_else(|| "Stockfish 提前退出。请检查 CPU 版本或尝试 universal 版。".into())
}

async fn run_stockfish(path: PathBuf, moves: &[String], skill: u8) -> Result<String, String> {
    let mut command = Command::new(&path);
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    if let Some(dir) = path.parent() {
        command.current_dir(dir);
    }
    #[cfg(windows)]
    command.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let mut child = command.spawn().map_err(|e| format!("无法启动 Stockfish：{e}"))?;
    let mut input = child.stdin.take().ok_or("无法打开 Stockfish 输入")?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("无法打开 Stockfish 输出")?).lines();

    let best = async {
        send(&mut input, "uci\n").await?;
        let mut stockfish = false;
        loop {
            let text = line(&mut lines).await?;
            if let Some(name) = text.trim().strip_prefix("id name ") {
                stockfish = name
                    .split_ascii_whitespace()
                    .next()
                    .is_some_and(|word| word.eq_ignore_ascii_case("Stockfish"));
            }
            if text.trim() == "uciok" {
                break;
            }
        }
        if !stockfish {
            return Err("这个 UCI 程序没有识别为 Stockfish，请勿选择皮卡鱼。".into());
        }
        send(
            &mut input,
            &format!("setoption name Threads value 1\nsetoption name Hash value 16\nsetoption name Skill Level value {skill}\nisready\n"),
        ).await?;
        while line(&mut lines).await?.trim() != "readyok" {}
        let position = if moves.is_empty() {
            String::from("position startpos\n")
        } else {
            format!("position startpos moves {}\n", moves.join(" "))
        };
        send(&mut input, &position).await?;
        send(&mut input, "go movetime 450\n").await?;
        loop {
            let text = line(&mut lines).await?;
            if let Some(rest) = text.trim().strip_prefix("bestmove ") {
                let best = rest.split_ascii_whitespace().next().unwrap_or_default();
                return if is_uci_move(best) {
                    Ok(best.to_owned())
                } else {
                    Err("Stockfish 没有返回合法格式的走法。".into())
                };
            }
        }
    }.await;
    // The MVP starts a process only for each requested move. Exit it even on
    // malformed output. On timeout/cancellation, kill_on_drop also applies.
    let _ = child.kill().await;
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_only_orthodox_uci_moves() {
        for valid in ["e2e4", "e1g1", "e7e8q", "h2h1n"] {
            assert!(is_uci_move(valid));
        }
        for invalid in ["i2i4", "a0a1", "a1a1", "e7e8k", "e2e4\nisready", "e2e4 ", "💣"] {
            assert!(!is_uci_move(invalid));
        }
    }

    #[tokio::test]
    #[ignore = "requires a separately installed Stockfish binary"]
    async fn gets_a_move_from_real_stockfish() {
        let file = std::env::var("STOCKFISH_TEST_EXE").expect("set STOCKFISH_TEST_EXE");
        let service = StockfishService::default();
        let mv = service.best_move(file.clone(), vec!["e2e4".into()], 8, 1).await.unwrap();
        assert!(is_uci_move(&mv));
        assert_ne!(mv, "e2e4");
        let second = service.best_move(file, vec!["d2d4".into()], 8, 2).await.unwrap();
        assert!(is_uci_move(&second));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn cancellation_clears_the_active_search() {
        use std::os::unix::fs::PermissionsExt;
        let path = std::env::temp_dir().join(format!("xiangqi-uci-wait-{}", std::process::id()));
        std::fs::write(&path, "#!/bin/sh\nwhile read cmd; do :; done\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        let service = StockfishService::default();
        let other = service.clone();
        let executable = path.to_string_lossy().into_owned();
        let task = tokio::spawn(async move { other.best_move(executable, vec![], 8, 4).await });
        timeout(Duration::from_secs(2), async {
            while service.active.lock().await.is_none() {
                tokio::task::yield_now().await;
            }
        }).await.unwrap();
        service.cancel(Some(3)).await;
        assert!(service.active.lock().await.as_ref().unwrap().1.is_some());
        service.cancel(Some(4)).await;
        let result = timeout(Duration::from_secs(2), task).await.unwrap().unwrap();
        assert!(result.unwrap_err().contains("取消"));
        assert!(service.active.lock().await.is_none());
        std::fs::remove_file(path).unwrap();
    }
}
