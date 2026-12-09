// One-shot native Piskvork adapter. No shell/command-string interpretation.
use serde::{Deserialize, Serialize};
use std::{
    path::PathBuf,
    process::Stdio,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::oneshot,
    time::timeout,
};
type Active = Option<(u64, Option<oneshot::Sender<()>>)>;
#[derive(Clone, Default)]
pub struct RapfiService {
    active: Arc<Mutex<Active>>,
}
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RapfiPoint {
    pub x: usize,
    pub y: usize,
}
/// Structured engine-native candidate from Rapfi's Yixin/Piskvork extension.
#[derive(Debug, Serialize)]
pub struct RapfiCandidate {
    pub x: usize,
    pub y: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub depth: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub winrate: Option<f64>,
    pub line: Vec<RapfiPoint>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RapfiAnalysis {
    pub best_move: RapfiPoint,
    pub candidates: Vec<RapfiCandidate>,
    pub perspective: &'static str,
}

const DEFAULT_MOVE_TIME_MS: u32 = 5_000;

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RapfiLimits {
    pub move_time_ms: Option<u32>,
    pub threads: Option<u16>,
    pub hash_mib: Option<u32>,
}

impl RapfiLimits {
    fn prepare(&self) -> Result<(String, Duration), String> {
        let time = self.move_time_ms.unwrap_or(DEFAULT_MOVE_TIME_MS);
        if !(100..=180_000).contains(&time) {
            return Err("Rapfi 每步用时须为 100–180000 毫秒。".into());
        }
        let mut commands = format!(
            "INFO rule 0\nINFO strength 100\nINFO pondering 0\nINFO timeout_match 0\nINFO time_left 2147483647\nINFO timeout_turn {time}\n"
        );
        if let Some(threads) = self.threads {
            if !(1..=256).contains(&threads) {
                return Err("Rapfi 搜索线程须为 1–256。".into());
            }
            commands.push_str(&format!("INFO thread_num {threads}\n"));
        }
        if let Some(hash) = self.hash_mib {
            if !(1..=4096).contains(&hash) {
                return Err("Rapfi 哈希表须为 1–4096 MiB。".into());
            }
            // Rapfi's verified Yixin extension is KiB and applies to the hash
            // table only. It does not reserve or limit memory for NNUE weights.
            commands.push_str(&format!("INFO hash_size {}\n", hash * 1024));
        }
        // Allow model/engine startup and process termination on top of search.
        Ok((commands, Duration::from_millis(u64::from(time) + 20_000)))
    }
}

// This lock is held for a tiny bookkeeping operation only, never over await.
// Clear it on cancellation, timeout, and dropped callers alike.
struct ActiveRequest<'a>(&'a Mutex<Active>);

impl Drop for ActiveRequest<'_> {
    fn drop(&mut self) {
        if let Ok(mut active) = self.0.lock() {
            *active = None;
        }
    }
}

impl RapfiService {
    pub async fn cancel(&self, id: Option<u64>) {
        let Ok(mut active) = self.active.lock() else {
            return;
        };
        if let Some((actual, sender)) = active.as_mut() {
            if id.is_none() || id == Some(*actual) {
                if let Some(tx) = sender.take() {
                    let _ = tx.send(());
                }
            }
        }
    }

    pub async fn best_move(
        &self,
        executable: String,
        moves: Vec<RapfiPoint>,
        request_id: u64,
        limits: RapfiLimits,
    ) -> Result<RapfiPoint, String> {
        Ok(self
            .search(executable, moves, request_id, limits, None)
            .await?
            .best_move)
    }

    pub async fn analyze(
        &self,
        executable: String,
        moves: Vec<RapfiPoint>,
        request_id: u64,
        limits: RapfiLimits,
        multi_pv: u8,
    ) -> Result<RapfiAnalysis, String> {
        if !(1..=8).contains(&multi_pv) {
            return Err("Rapfi 分析须请求 1–8 条候选变化。".into());
        }
        self.search(executable, moves, request_id, limits, Some(multi_pv))
            .await
    }

    async fn search(
        &self,
        executable: String,
        moves: Vec<RapfiPoint>,
        request_id: u64,
        limits: RapfiLimits,
        multi_pv: Option<u8>,
    ) -> Result<RapfiAnalysis, String> {
        let (options, deadline) = limits.prepare()?;
        let grid = position(&moves)?;
        let path = PathBuf::from(executable);
        if !path.is_absolute() || !path.is_file() {
            return Err("请填写已解压的 Rapfi 可执行文件绝对路径。".into());
        }
        #[cfg(windows)]
        if !path
            .extension()
            .and_then(|s| s.to_str())
            .is_some_and(|s| s.eq_ignore_ascii_case("exe"))
        {
            return Err("Windows 请选择官方 Rapfi .exe，不是压缩包。".into());
        }
        let (tx, mut rx) = oneshot::channel();
        {
            let mut active = self.active.lock().map_err(|_| "Rapfi 请求状态不可用。")?;
            if active.is_some() {
                return Err("上一条 Rapfi 计算仍在结束，请重试。".into());
            }
            *active = Some((request_id, Some(tx)));
        }
        let _active = ActiveRequest(&self.active);
        tokio::select! {
            biased;
            _ = &mut rx => Err("Rapfi 请求已取消。".into()),
            result = timeout(deadline, run(path, &grid, &moves, &options, multi_pv)) =>
                result.unwrap_or_else(|_| Err("Rapfi 未在设定用时和启动宽限内返回；请检查引擎版本和配套文件。".into()))
        }
    }
}
fn position(moves: &[RapfiPoint]) -> Result<Vec<Vec<u8>>, String> {
    if moves.len() >= 225 {
        return Err("当前棋盘已满，无法搜索。".into());
    }
    let mut grid = vec![vec![0; 15]; 15];
    for (i, p) in moves.iter().enumerate() {
        if p.x >= 15 || p.y >= 15 || grid[p.y][p.x] != 0 {
            return Err("棋谱存在重复落子或越界坐标。".into());
        }
        grid[p.y][p.x] = 1 + (i % 2) as u8;
    }
    Ok(grid)
}
fn board_message(moves: &[RapfiPoint]) -> String {
    let mut msg = String::from("BOARD\n");
    for (i, p) in moves.iter().enumerate() {
        let field = if i % 2 == moves.len() % 2 { 1 } else { 2 };
        msg.push_str(&format!("{},{},{field}\n", p.x, p.y));
    }
    msg.push_str("DONE\n");
    msg
}
fn parse_move(text: &str, grid: &[Vec<u8>]) -> Option<RapfiPoint> {
    let (x, y) = text.trim().split_once(',')?;
    let x = x.trim().parse::<usize>().ok()?;
    let y = y.trim().parse::<usize>().ok()?;
    if grid.get(y)?.get(x) == Some(&0) {
        Some(RapfiPoint { x, y })
    } else {
        None
    }
}
#[derive(Default)]
struct PartialCandidate {
    rank: u8,
    depth: Option<u32>,
    score: Option<i32>,
    winrate: Option<f64>,
    line: Option<Vec<RapfiPoint>>,
}

#[derive(Default)]
struct Candidates {
    latest_complete: Vec<RapfiCandidate>,
    round: Vec<RapfiCandidate>,
    expected: Option<u8>,
    pending: Option<PartialCandidate>,
}

impl Candidates {
    fn read(&mut self, text: &str, grid: &[Vec<u8>], limit: u8) {
        if let Some(value) = text.strip_prefix("INFO PV ") {
            if value == "DONE" {
                if let Some(partial) = self.pending.take() {
                    if let Some(line) = partial.line.filter(|line| !line.is_empty()) {
                        let first = line[0];
                        if self.round.len() == usize::from(partial.rank)
                            && !self
                                .round
                                .iter()
                                .any(|entry| entry.x == first.x && entry.y == first.y)
                        {
                            self.round.push(RapfiCandidate {
                                x: first.x,
                                y: first.y,
                                depth: partial.depth,
                                score: partial.score,
                                winrate: partial.winrate,
                                line,
                            });
                        }
                    }
                }
                return;
            }
            self.pending = value
                .parse::<u8>()
                .ok()
                .filter(|&rank| rank < limit)
                .map(|rank| PartialCandidate {
                    rank,
                    ..Default::default()
                });
            if self.pending.as_ref().is_some_and(|p| p.rank == 0) {
                if self.round_is_complete() {
                    self.latest_complete = std::mem::take(&mut self.round);
                } else {
                    self.round.clear();
                }
                self.expected = None;
            }
            return;
        }
        let Some((field, value)) = text.strip_prefix("INFO ").and_then(|s| s.split_once(' '))
        else {
            return;
        };
        let Some(pending) = &mut self.pending else {
            return;
        };
        match field {
            "NUMPV" => self.expected = value.parse::<u8>().ok().filter(|&n| n > 0 && n <= limit),
            "DEPTH" => pending.depth = value.trim().parse().ok(),
            "EVAL" => pending.score = value.trim().parse().ok(),
            "WINRATE" => {
                pending.winrate = value
                    .trim()
                    .parse::<f64>()
                    .ok()
                    .filter(|v| (0.0..=1.0).contains(v))
            }
            "BESTLINE" => {
                let variation = value
                    .split_whitespace()
                    .take(64)
                    .map(|token| parse_move(token, grid))
                    .collect::<Option<Vec<_>>>();
                pending.line = variation.filter(|line| {
                    let mut unique = [[false; 15]; 15];
                    line.iter()
                        .all(|point| !std::mem::replace(&mut unique[point.y][point.x], true))
                });
            }
            _ => {}
        }
    }

    fn round_is_complete(&self) -> bool {
        self.expected
            .is_some_and(|n| self.round.len() == usize::from(n))
    }

    fn finish(self) -> Vec<RapfiCandidate> {
        if self.round_is_complete() || self.latest_complete.is_empty() {
            self.round
        } else {
            self.latest_complete
        }
    }
}

async fn run(
    path: PathBuf,
    grid: &[Vec<u8>],
    moves: &[RapfiPoint],
    options: &str,
    multi_pv: Option<u8>,
) -> Result<RapfiAnalysis, String> {
    let mut cmd = Command::new(&path);
    cmd.stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    if let Some(dir) = path.parent() {
        cmd.current_dir(dir);
    }
    #[cfg(windows)]
    cmd.creation_flags(0x08000000);
    let mut child = cmd.spawn().map_err(|e| format!("无法启动 Rapfi：{e}"))?;
    let mut input = child.stdin.take().ok_or("无法打开 Rapfi 输入。")?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("无法打开 Rapfi 输出。")?).lines();
    let result = async {
        input
            .write_all(b"ABOUT\n")
            .await
            .map_err(|e| e.to_string())?;
        loop {
            let s = lines
                .next_line()
                .await
                .map_err(|e| e.to_string())?
                .ok_or("Rapfi 没有回应 ABOUT。")?;
            if s.to_ascii_lowercase().contains("name=") {
                if !s.to_ascii_lowercase().contains("rapfi") {
                    return Err("此程序未识别为 Rapfi。".into());
                }
                break;
            }
            if s.starts_with("ERROR") || s.starts_with("UNKNOWN") {
                return Err("Rapfi 不支持或未响应 Piskvork 协议。".into());
            }
        }
        input
            .write_all(b"START 15\n")
            .await
            .map_err(|e| e.to_string())?;
        loop {
            let s = lines
                .next_line()
                .await
                .map_err(|e| e.to_string())?
                .ok_or("Rapfi 初始化时提前结束。")?;
            if s.trim() == "OK" {
                break;
            }
            if s.starts_with("ERROR") {
                return Err(format!("Rapfi 不支持 15 路：{s}"));
            }
        }
        input
            .write_all(options.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        let position = if let Some(count) = multi_pv {
            let board = board_message(moves);
            format!("YXSHOWINFO\nINFO show_detail 2\nYX{board}YXNBEST {count}\n")
        } else if moves.is_empty() {
            "BEGIN\n".to_owned()
        } else {
            board_message(moves)
        };
        let mut pv = Candidates::default();
        input
            .write_all(position.as_bytes())
            .await
            .map_err(|e| e.to_string())?;
        loop {
            let s = lines
                .next_line()
                .await
                .map_err(|e| e.to_string())?
                .ok_or("Rapfi 提前结束，没有返回走法。")?;
            if s.starts_with("ERROR") || s.starts_with("UNKNOWN") {
                return Err(format!("Rapfi 计算失败：{s}"));
            }
            if let Some(best_move) = parse_move(&s, grid) {
                let mut candidates = pv.finish();
                if let Some(index) = candidates
                    .iter()
                    .position(|p| p.x == best_move.x && p.y == best_move.y)
                {
                    candidates[..=index].rotate_right(1);
                }
                return Ok(RapfiAnalysis {
                    best_move,
                    candidates,
                    perspective: if moves.len() % 2 == 0 {
                        "black"
                    } else {
                        "white"
                    },
                });
            }
            if let Some(limit) = multi_pv {
                pv.read(&s, grid, limit);
            }
            if s.trim()
                .chars()
                .all(|c| c.is_ascii_digit() || c == ',' || c == ' ')
                && s.contains(',')
            {
                return Err("Rapfi 返回了越界或已被占据的坐标。".into());
            }
        }
    }
    .await;
    let _ = child.kill().await;
    result
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn board_relative_to_side_and_strict_coordinate_parse() {
        let moves = vec![RapfiPoint { x: 2, y: 5 }];
        let grid = position(&moves).unwrap();
        assert!(position(&[RapfiPoint { x: 2, y: 5 }, RapfiPoint { x: 2, y: 5 }]).is_err());
        assert_eq!(board_message(&moves), "BOARD\n2,5,2\nDONE\n");
        assert_eq!(parse_move("6,7", &grid), Some(RapfiPoint { x: 6, y: 7 }));
        for s in ["2,5", "15,1", "-1,0", "COMMENT 6,7", "1,2,3"] {
            assert!(parse_move(s, &grid).is_none());
        }
    }
    #[test]
    fn forwards_user_budget_without_overriding_unset_resources() {
        let (defaults, timeout) = RapfiLimits::default().prepare().unwrap();
        assert!(defaults.contains("INFO strength 100\n"));
        assert!(defaults.contains("INFO timeout_match 0\n"));
        assert!(defaults.contains("INFO timeout_turn 5000\n"));
        assert!(!defaults.contains("thread_num") && !defaults.contains("hash_size"));
        assert_eq!(timeout, Duration::from_secs(25));

        let (explicit, timeout) = RapfiLimits {
            move_time_ms: Some(120_000),
            threads: Some(8),
            hash_mib: Some(256),
        }
        .prepare()
        .unwrap();
        assert!(explicit.contains("INFO timeout_turn 120000\n"));
        assert!(explicit.contains("INFO thread_num 8\n"));
        assert!(explicit.contains("INFO hash_size 262144\n"));
        assert_eq!(timeout, Duration::from_secs(140));
        for t in [0, 99, 180_001, u32::MAX] {
            assert!(RapfiLimits {
                move_time_ms: Some(t),
                ..RapfiLimits::default()
            }
            .prepare()
            .is_err());
        }
        assert!(RapfiLimits {
            threads: Some(0),
            ..RapfiLimits::default()
        }
        .prepare()
        .is_err());
        assert!(RapfiLimits {
            hash_mib: Some(4097),
            ..RapfiLimits::default()
        }
        .prepare()
        .is_err());
    }

    #[test]
    fn reads_only_valid_native_variations_and_keeps_latest_complete_round() {
        let grid = position(&[RapfiPoint { x: 7, y: 7 }]).unwrap();
        let mut pv = Candidates::default();
        for line in [
            "INFO PV 0",
            "INFO NUMPV 2",
            "INFO DEPTH 4",
            "INFO EVAL 573",
            "INFO WINRATE 0.946089",
            "INFO BESTLINE 5,6 6,8 9,8",
            "INFO PV DONE",
            "INFO PV 1",
            "INFO NUMPV 2",
            "INFO DEPTH 4",
            "INFO EVAL 301",
            "INFO WINRATE NaN",
            "INFO BESTLINE 9,8 9,5",
            "INFO PV DONE",
            "INFO PV 0",
            "INFO NUMPV 2",
            "INFO DEPTH 5",
            "INFO EVAL 995",
            "INFO BESTLINE 7,7 9,8",
            "INFO PV DONE",
        ] {
            pv.read(line, &grid, 2);
        }
        let candidates = pv.finish();
        assert_eq!(candidates.len(), 2);
        assert_eq!(candidates[0].score, Some(573));
        assert_eq!(candidates[0].depth, Some(4));
        assert_eq!(candidates[0].winrate, Some(0.946089));
        assert_eq!(candidates[0].line[0], RapfiPoint { x: 5, y: 6 });
        assert_eq!(candidates[1].winrate, None);
    }

    // Reproducible with an unmodified official engine executable and its data.
    #[tokio::test]
    #[ignore = "set CEL_TEST_RAPFI to the absolute path of official Rapfi"]
    async fn official_release_tactics_and_cancel() {
        let path = std::env::var("CEL_TEST_RAPFI").expect("CEL_TEST_RAPFI");
        let eng = RapfiService::default();
        let tactical = || {
            [(0, 0), (7, 10), (1, 0), (10, 7), (2, 0), (8, 8), (3, 0)]
                .into_iter()
                .map(|(x, y)| RapfiPoint { x, y })
                .collect()
        };
        let budget = || RapfiLimits {
            move_time_ms: Some(1_500),
            threads: Some(2),
            hash_mib: Some(128),
        };
        let best = eng
            .best_move(path.clone(), tactical(), 50, budget())
            .await
            .unwrap();
        assert_eq!(best, RapfiPoint { x: 4, y: 0 });

        let complex = || {
            [
                (7, 7),
                (8, 8),
                (8, 6),
                (6, 7),
                (8, 7),
                (8, 5),
                (5, 8),
                (7, 8),
            ]
            .into_iter()
            .map(|(x, y)| RapfiPoint { x, y })
            .collect()
        };
        let report = eng
            .analyze(path.clone(), complex(), 49, budget(), 3)
            .await
            .unwrap();
        assert_eq!(report.perspective, "black");
        assert_eq!(report.candidates.len(), 3);
        let mut seen = std::collections::HashSet::new();
        assert!(report.candidates.iter().all(|pv| {
            pv.x < 15
                && pv.y < 15
                && pv.depth.is_some()
                && pv.score.is_some()
                && pv.winrate.is_some()
                && seen.insert((pv.x, pv.y))
                && !pv.line.is_empty()
        }));
        println!(
            "official best {:?}; candidates {:?}",
            report.best_move,
            report
                .candidates
                .iter()
                .map(|pv| ((pv.x, pv.y), pv.depth, pv.score))
                .collect::<Vec<_>>()
        );
        let async_eng = eng.clone();
        let async_path = path.clone();
        let job = tokio::spawn(async move {
            async_eng
                .best_move(
                    async_path,
                    complex(),
                    51,
                    RapfiLimits {
                        move_time_ms: Some(60_000),
                        threads: Some(2),
                        hash_mib: Some(128),
                    },
                )
                .await
        });
        tokio::time::sleep(Duration::from_millis(250)).await;
        assert!(!job.is_finished(), "Rapfi finished before cancellation");
        eng.cancel(Some(999)).await;
        assert!(!job.is_finished(), "unrelated request id must not cancel");
        eng.cancel(Some(51)).await;
        assert!(timeout(Duration::from_secs(2), job)
            .await
            .unwrap()
            .unwrap()
            .unwrap_err()
            .contains("取消"));
        assert_eq!(
            eng.best_move(path, tactical(), 52, budget()).await.unwrap(),
            best
        );
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn talks_to_piskvork_process() {
        use std::os::unix::fs::PermissionsExt;
        let path = std::env::temp_dir().join(format!("xq-rapfi-protocol-{}", std::process::id()));
        std::fs::write(&path,"#!/bin/sh\nwhile IFS= read -r x; do\ncase \"$x\" in ABOUT) echo 'name=\"Rapfi mock\"';; 'START 15') echo OK;; DONE|BEGIN) echo '7,7';; esac\ndone\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        let eng = RapfiService::default();
        assert_eq!(
            eng.best_move(
                path.to_string_lossy().into_owned(),
                vec![],
                1,
                RapfiLimits::default()
            )
            .await
            .unwrap(),
            RapfiPoint { x: 7, y: 7 }
        );
        std::fs::remove_file(path).unwrap();
    }
}
