// Official Egaroucid for Console protocol, separate process with its original resources.
// Version 7.8.2: mode 3, setboard <64 cells> <side>, level N, quiet go and ranked hint N table.
use serde::Serialize;
use std::{
    collections::{HashMap, VecDeque},
    path::{Path, PathBuf},
    process::Stdio,
    sync::{Arc, Mutex as StdMutex},
    time::{Duration, Instant},
};
use tokio::{
    io::{AsyncBufReadExt, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, ChildStdout, Command},
    sync::{oneshot, Mutex},
    time::timeout,
};

const CANCELLED: &str = "黑白棋分析已取消。";
const IDLE_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_LINE: u64 = 1_024;

#[derive(Clone, Default)]
pub struct EgaroucidService {
    requests: Arc<StdMutex<Requests>>,
    session: Arc<Mutex<Option<Session>>>,
}

#[derive(Default)]
struct Requests {
    running: HashMap<String, oneshot::Sender<()>>,
    // IPC may deliver cancellation before the request is registered. Bound abandoned IDs.
    early_cancel: VecDeque<String>,
}

struct Registration<'a> {
    requests: &'a StdMutex<Requests>,
    id: &'a str,
}

impl Drop for Registration<'_> {
    fn drop(&mut self) {
        if let Ok(mut requests) = self.requests.lock() {
            requests.running.remove(self.id);
        }
    }
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct EgaroucidAnalysis {
    #[serde(rename = "move")]
    pub best_move: Option<usize>,
    pub score: Option<i16>,
    pub candidates: Vec<EgaroucidCandidate>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct EgaroucidCandidate {
    #[serde(rename = "move")]
    pub index: usize,
    pub score: i16,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Side {
    Black,
    White,
}

impl Side {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "black" => Ok(Self::Black),
            "white" => Ok(Self::White),
            _ => Err("无效的黑白棋行棋方。".into()),
        }
    }

    fn letter(self) -> u8 {
        match self {
            Self::Black => b'B',
            Self::White => b'W',
        }
    }

    fn opponent(self) -> u8 {
        match self {
            Self::Black => b'W',
            Self::White => b'B',
        }
    }
}

impl EgaroucidService {
    pub async fn analyze(
        &self,
        executable: String,
        board: String,
        side: String,
        level: u8,
        timeout_ms: Option<u64>,
        request_id: String,
        candidate_count: u8,
    ) -> Result<EgaroucidAnalysis, String> {
        if request_id.is_empty() || request_id.len() > 100 {
            return Err("无效的黑白棋请求编号。".into());
        }
        if !(1..=60).contains(&level) {
            return Err("Egaroucid 等级须为 1–60。".into());
        }
        if !(1..=3).contains(&candidate_count) {
            return Err("Egaroucid 建议数量须为 1–3。".into());
        }
        let timeout_ms = timeout_ms.unwrap_or(30_000);
        if !(250..=180_000).contains(&timeout_ms) {
            return Err("Egaroucid 分析时限须为 250–180000 毫秒。".into());
        }
        let side = Side::parse(&side)?;
        let board = parse_board(&board)?;
        let legal_count = (0..64).filter(|index| legal_move(board, *index, side)).count();
        if legal_count == 0 {
            return Ok(EgaroucidAnalysis {
                best_move: None,
                score: None,
                candidates: Vec::new(),
            });
        }
        let (tx, mut cancel) = oneshot::channel();
        {
            let mut requests = self.requests.lock().map_err(|_| "黑白棋请求状态不可用。")?;
            if let Some(index) = requests
                .early_cancel
                .iter()
                .position(|id| id == &request_id)
            {
                requests.early_cancel.remove(index);
                return Err(CANCELLED.into());
            }
            if requests.running.contains_key(&request_id) {
                return Err("黑白棋请求编号重复。".into());
            }
            requests.running.insert(request_id.clone(), tx);
        }
        let _registration = Registration {
            requests: &self.requests,
            id: &request_id,
        };
        let started = tokio::time::Instant::now();
        let budget = Duration::from_millis(timeout_ms);
        let mut slot = tokio::select! {
            biased;
            _ = &mut cancel => return Err(CANCELLED.into()),
            value = timeout(budget, self.session.lock()) =>
                value.map_err(|_| "等待 Egaroucid 超时。")?,
        };
        let remaining = budget.saturating_sub(started.elapsed());
        let mut process = slot.take();
        let result = tokio::select! {
            biased;
            _ = &mut cancel => Err(CANCELLED.into()),
            result = timeout(remaining, async {
                let path = check_path(&executable)?;
                let reusable = match process.as_mut() {
                    Some(session) if session.path == path => session.child.try_wait().ok() == Some(None),
                    _ => false,
                };
                if !reusable {
                    // Drop the old child before allocating the next engine's full weights.
                    drop(process.take());
                    process = Some(Session::open(path).await?);
                }
                let session = process.as_mut().ok_or("Egaroucid 未启动。")?;
                if candidate_count == 1 {
                    session.analyze(board, side, level).await
                } else {
                    session.hints(board, side, level, legal_count.min(usize::from(candidate_count))).await
                }
            }) => result.unwrap_or_else(|_| Err("Egaroucid 分析超时。请降低等级或延长时限。".into())),
        };
        if result.is_ok() {
            if let Some(session) = process.as_mut() {
                session.last_used = Instant::now();
            }
            *slot = process;
            let session = self.session.clone();
            tokio::spawn(async move {
                tokio::time::sleep(IDLE_TIMEOUT + Duration::from_secs(1)).await;
                if let Ok(mut slot) = session.try_lock() {
                    if slot
                        .as_ref()
                        .is_some_and(|engine| engine.last_used.elapsed() >= IDLE_TIMEOUT)
                    {
                        drop(slot.take());
                    }
                }
            });
        }
        // On any error, timeout or cancellation, the process is discarded: no next call can
        // consume a stale line. kill_on_drop also covers a dropped invoke during search.
        result
    }

    pub fn cancel(&self, id: &str) {
        if id.is_empty() || id.len() > 100 {
            return;
        }
        if let Ok(mut requests) = self.requests.lock() {
            if let Some(tx) = requests.running.remove(id) {
                let _ = tx.send(());
            }
            if !requests.early_cancel.iter().any(|seen| seen == id) {
                if requests.early_cancel.len() == 128 {
                    requests.early_cancel.pop_front();
                }
                requests.early_cancel.push_back(id.into());
            }
        }
    }

    pub async fn close(&self) {
        if let Ok(mut requests) = self.requests.lock() {
            for (_, tx) in requests.running.drain() {
                let _ = tx.send(());
            }
        }
        drop(self.session.lock().await.take());
    }
}

fn check_path(value: &str) -> Result<PathBuf, String> {
    let path = Path::new(value.trim());
    if !path.is_absolute() || !path.is_file() {
        return Err("请选择有效的 Egaroucid 控制台程序完整路径。".into());
    }
    #[cfg(windows)]
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("exe"))
    {
        return Err("请选择官方 Egaroucid 控制台的 .exe 文件。".into());
    }
    let parent = path.parent().ok_or("Egaroucid 路径无效。")?;
    for resource in ["eval.egev2", "eval_move_ordering_end.egev", "book.egbk3"] {
        if !parent.join("resources").join(resource).is_file() {
            return Err(format!(
                "找不到 Egaroucid 资源 {resource}。请完整解压官方控制台压缩包。"
            ));
        }
    }
    Ok(path.to_path_buf())
}

struct Session {
    path: PathBuf,
    child: Child,
    input: ChildStdin,
    output: BufReader<ChildStdout>,
    last_used: Instant,
}

impl Session {
    async fn open(path: PathBuf) -> Result<Self, String> {
        let mut command = Command::new(&path);
        command
            .args(["-mode", "3", "-quiet", "-showvalue"])
            .current_dir(path.parent().ok_or("Egaroucid 路径无效。")?)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let mut child = command
            .spawn()
            .map_err(|e| format!("无法启动 Egaroucid：{e}"))?;
        let input = child.stdin.take().ok_or("无法打开 Egaroucid 输入。")?;
        let output = BufReader::new(child.stdout.take().ok_or("无法打开 Egaroucid 输出。")?);
        let mut session = Self {
            path,
            child,
            input,
            output,
            last_used: Instant::now(),
        };
        session.write("version\n").await?;
        if !session.line().await?.starts_with("Egaroucid for Console ") {
            return Err("选择的程序不是兼容的 Egaroucid 控制台。".into());
        }
        // The version command terminates with an empty line after metadata.
        for _ in 0..12 {
            if session.line().await?.is_empty() {
                return Ok(session);
            }
        }
        Err("Egaroucid 版本响应格式不受支持。".into())
    }

    async fn write(&mut self, commands: &str) -> Result<(), String> {
        self.input
            .write_all(commands.as_bytes())
            .await
            .map_err(|_| "无法向 Egaroucid 发送分析请求。")?;
        self.input
            .flush()
            .await
            .map_err(|_| "无法向 Egaroucid 发送分析请求。".into())
    }

    async fn line(&mut self) -> Result<String, String> {
        let mut line = String::new();
        let count = (&mut self.output)
            .take(MAX_LINE)
            .read_line(&mut line)
            .await
            .map_err(|_| "无法读取 Egaroucid 输出。")?;
        if count == 0 {
            return Err("Egaroucid 已退出，请检查控制台版本和资源。".into());
        }
        if !line.ends_with('\n') {
            return Err("Egaroucid 输出行无效。".into());
        }
        Ok(line.trim().into())
    }

    async fn analyze(
        &mut self,
        board: &str,
        side: Side,
        level: u8,
    ) -> Result<EgaroucidAnalysis, String> {
        self.write(&format!(
            "level {level}\nsetboard {board} {}\ngo\n",
            side.letter() as char
        ))
        .await?;
        let line = self.line().await?;
        let (best_move, score) = parse_result(&line, side)?;
        if !legal_move(board, best_move, side) {
            return Err("Egaroucid 返回了与当前局面不符的落点。".into());
        }
        Ok(EgaroucidAnalysis {
            best_move: Some(best_move),
            score: Some(score),
            candidates: vec![EgaroucidCandidate { index: best_move, score }],
        })
    }

    async fn hints(
        &mut self,
        board: &str,
        side: Side,
        level: u8,
        count: usize,
    ) -> Result<EgaroucidAnalysis, String> {
        // hint does not change the position and prints a header even in quiet mode.
        self.write(&format!(
            "level {level}\nsetboard {board} {}\nhint {count}\n",
            side.letter() as char
        ))
        .await?;
        let header = self.line().await?;
        if !hint_table_fields(&header).is_some_and(|fields| fields[2] == "Move" && fields[3] == "Score") {
            return Err("Egaroucid 建议表格式不受支持。".into());
        }
        let mut candidates: Vec<EgaroucidCandidate> = Vec::with_capacity(count);
        for _ in 0..count {
            let row = self.line().await?;
            let (index, score) = parse_hint_row(&row, side)?;
            if !legal_move(board, index, side) || candidates.iter().any(|candidate| candidate.index == index) {
                return Err("Egaroucid 返回了非法或重复的建议。".into());
            }
            candidates.push(EgaroucidCandidate { index, score });
        }
        Ok(EgaroucidAnalysis {
            best_move: candidates.first().map(|candidate| candidate.index),
            score: candidates.first().map(|candidate| candidate.score),
            candidates,
        })
    }
}

fn parse_board(value: &str) -> Result<&str, String> {
    if value.len() == 64 && value.bytes().all(|b| matches!(b, b'B' | b'W' | b'-')) {
        Ok(value)
    } else {
        Err("黑白棋盘必须有 64 格，只含 B、W 和 -。".into())
    }
}

fn parse_result(output: &str, side: Side) -> Result<(usize, i16), String> {
    let mut fields = output.split_ascii_whitespace();
    let coordinate = fields.next().unwrap_or("").as_bytes();
    let score = fields.next().and_then(|text| text.parse::<i16>().ok());
    if coordinate.len() == 2
        && (b'a'..=b'h').contains(&coordinate[0].to_ascii_lowercase())
        && (b'1'..=b'8').contains(&coordinate[1])
        && fields.next().is_none()
    {
        if let Some(score) = score.filter(|value| (-64..=64).contains(value)) {
            let row = usize::from(coordinate[1] - b'1');
            let col = usize::from(coordinate[0].to_ascii_lowercase() - b'a');
            return Ok((
                row * 8 + col,
                if side == Side::Black { score } else { -score },
            ));
        }
    }
    Err("Egaroucid 未返回可用的落点和数字评估。".into())
}

fn hint_table_fields(line: &str) -> Option<Vec<&str>> {
    let fields: Vec<_> = line.strip_prefix('|')?.strip_suffix('|')?.split('|').map(str::trim).collect();
    (fields.len() == 7).then_some(fields)
}

fn parse_hint_row(output: &str, side: Side) -> Result<(usize, i16), String> {
    let fields = hint_table_fields(output).ok_or("Egaroucid 建议表行无效。")?;
    parse_result(&format!("{} {}", fields[2], fields[3]), side)
}

fn legal_move(board: &str, index: usize, side: Side) -> bool {
    let cells = board.as_bytes();
    if cells.get(index) != Some(&b'-') {
        return false;
    }
    let row = (index / 8) as i8;
    let col = (index % 8) as i8;
    for dr in -1..=1 {
        for dc in -1..=1 {
            if dr == 0 && dc == 0 {
                continue;
            }
            let mut r = row + dr;
            let mut c = col + dc;
            let mut opponent = false;
            while (0..8).contains(&r) && (0..8).contains(&c) {
                let disc = cells[(r * 8 + c) as usize];
                if disc == side.opponent() {
                    opponent = true;
                } else {
                    if disc == side.letter() && opponent {
                        return true;
                    }
                    break;
                }
                r += dr;
                c += dc;
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn opening() -> String {
        format!("{}WB------BW{}", "-".repeat(27), "-".repeat(27))
    }

    #[test]
    fn console_coordinates_and_score_perspective() {
        assert_eq!(parse_result("d3 +4", Side::Black), Ok((19, 4)));
        assert_eq!(parse_result("H8 10", Side::White), Ok((63, -10)));
        assert_eq!(parse_result("a1 -6", Side::White), Ok((0, 6)));
        for bad in ["ps", "d3", "i4 6", "f9 8", "d3 99", "d3 0 trailing"] {
            assert!(parse_result(bad, Side::Black).is_err(), "{bad}");
        }
    }

    #[test]
    fn parses_official_hint_table_disc_scores_for_both_sides() {
        let book = "|           Book|              -|             e6|             +0|  000:00:00.000|              0|              0|";
        let search = "|             12|          8@98%|             c3|             +4|  000:00:00.067|             27|            402|";
        assert_eq!(parse_hint_row(book, Side::Black), Ok((44, 0)));
        assert_eq!(parse_hint_row(search, Side::White), Ok((18, -4)));
        assert!(parse_hint_row("|12|8@98%|c3|BAD|0|27|402|", Side::Black).is_err());
        assert!(parse_hint_row("c3 +4", Side::Black).is_err());
    }

    #[test]
    fn validates_board_and_does_not_accept_stale_or_occupied_move() {
        let board = opening();
        assert!(parse_board(&board).is_ok());
        assert!(parse_board(&board.replace('W', "\n")).is_err());
        assert_eq!(
            (0..64)
                .filter(|i| legal_move(&board, *i, Side::Black))
                .collect::<Vec<_>>(),
            [19, 26, 37, 44]
        );
        assert_eq!(
            (0..64)
                .filter(|i| legal_move(&board, *i, Side::White))
                .collect::<Vec<_>>(),
            [20, 29, 34, 43]
        );
    }

    #[tokio::test]
    async fn pre_cancelled_request_cannot_launch_a_process() {
        let service = EgaroucidService::default();
        service.cancel("late-request");
        let result = service
            .analyze(
                "invalid.exe".into(),
                opening(),
                "black".into(),
                8,
                None,
                "late-request".into(),
                1,
            )
            .await;
        assert_eq!(result, Err(CANCELLED.into()));
    }

    #[tokio::test]
    async fn optional_real_console_checks_opening_and_reuses_the_process() {
        let Some(path) = std::env::var_os("EGAROUCID_TEST_EXECUTABLE") else {
            return;
        };
        let service = EgaroucidService::default();
        let board = opening();
        let path = path.to_string_lossy().to_string();
        let mut pid = None;
        for (n, name, side, count) in [(1, "black", Side::Black, 3), (2, "white", Side::White, 3), (3, "black", Side::Black, 1)] {
            let result = service
                .analyze(
                    path.clone(),
                    board.clone(),
                    name.into(),
                    8,
                    None,
                    format!("real-{n}"),
                    count,
                )
                .await
                .unwrap();
            assert!(legal_move(&board, result.best_move.unwrap(), side));
            assert!(result.score.is_some());
            assert_eq!(result.candidates.len(), usize::from(count));
            assert!(result.candidates.iter().all(|c| legal_move(&board, c.index, side)));
            assert!(result.candidates.windows(2).all(|set| if side == Side::Black {
                set[0].score >= set[1].score
            } else {
                set[0].score <= set[1].score
            }));
            let running = service.session.lock().await.as_ref().unwrap().child.id();
            assert!(running.is_some());
            assert_eq!(running, pid.or(running));
            pid = running;
        }
        service.close().await;
        assert!(service.session.lock().await.is_none());
    }
}
