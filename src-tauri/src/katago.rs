// The optional KataGo engine runs locally via its documented JSON Analysis API.
// Separate service: never sends commands into a Pikafish or Stockfish process.
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{path::PathBuf, time::Duration};
use tokio::io::AsyncReadExt;
use crate::native_session::{self, Budget, Control, NativeProcess, Requests};
use crate::native_analysis::{Candidate, Evaluation, Metric, Probability, Side};

const QUERY_ID: &str = "xiangqistudio";
const FILE_LIMIT: u64 = 2 * 1024 * 1024;
const MAX_STDERR: usize = 2 * 1024;
const COLS: &[u8] = b"ABCDEFGHJKLMNOPQRST";
const LEGACY_VISIT_LIMIT: u32 = 512;
const NATIVE_VISIT_LIMIT: u32 = 1_000_000;
const NATIVE_TIME_LIMIT_SECONDS: u32 = 300;
const NATIVE_DEFAULT_SECONDS: u32 = 30;
const NATIVE_STARTUP_GRACE_SECONDS: u64 = 90;

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum KataGoSearchMode {
    #[default]
    Balanced,
    EngineConfig,
}

#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct KataGoSearchOptions {
    pub mode: KataGoSearchMode,
    pub max_time_seconds: Option<u32>,
}

#[derive(Debug)]
struct SearchBudget {
    visits: u32,
    search_seconds: Option<u32>,
    process_seconds: u64,
}

impl KataGoSearchOptions {
    fn budget(self, visits: u32) -> Result<SearchBudget, String> {
        let visit_limit = match self.mode {
            KataGoSearchMode::Balanced => LEGACY_VISIT_LIMIT,
            KataGoSearchMode::EngineConfig => NATIVE_VISIT_LIMIT,
        };
        if !(2..=visit_limit).contains(&visits) {
            return Err(format!("KataGo 的访问上限须为 2–{visit_limit}。"));
        }
        let search_seconds = self.max_time_seconds.or(match self.mode {
            KataGoSearchMode::Balanced => None,
            KataGoSearchMode::EngineConfig => Some(NATIVE_DEFAULT_SECONDS),
        });
        if search_seconds.is_some_and(|sec| !(1..=NATIVE_TIME_LIMIT_SECONDS).contains(&sec)) {
            return Err(format!("KataGo 的搜索时间须为 1–{NATIVE_TIME_LIMIT_SECONDS} 秒。"));
        }
        let process_seconds = search_seconds.map_or(45, |s| u64::from(s) + NATIVE_STARTUP_GRACE_SECONDS);
        Ok(SearchBudget { visits, search_seconds, process_seconds })
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
pub struct GoPoint {
    pub x: u8,
    pub y: u8,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KataGoCandidate {
    pub x: Option<u8>,
    pub y: Option<u8>,
    pub visits: u32,
    pub winrate: f64,
    pub score_lead: f64,
    pub variation: Vec<Option<GoPoint>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KataGoAnalysis {
    pub candidates: Vec<KataGoCandidate>,
    pub root_winrate: f64,
    pub root_score_lead: f64,
    pub root_visits: Option<u64>,
}

#[derive(Clone, Default)]
pub struct KataGoService { requests: Requests<u64> }

impl KataGoService {
    pub async fn cancel(&self, request_id: Option<u64>) {
        self.requests.signal(request_id.as_ref(), Control::Cancel);
    }
    pub fn close(&self) { self.requests.close(); }

    #[allow(clippy::too_many_arguments)]
    pub async fn analyze_with_options(
        &self,
        engine_path: String,
        model_path: String,
        config_path: String,
        board_size: u8,
        moves: Vec<Option<GoPoint>>,
        max_visits: u32,
        request_id: u64,
        options: KataGoSearchOptions,
    ) -> Result<KataGoAnalysis, String> {
        let budget = options.budget(max_visits)?;
        let query = make_query(board_size, &moves, &budget)?;
        let engine = file_path(engine_path, "KataGo 可执行文件")?;
        #[cfg(windows)]
        if !engine.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("exe")) {
            return Err("Windows 请选择解压后的 KataGo .exe 文件。".into());
        }
        let model = file_path(model_path, "KataGo 模型权重")?;
        let model_name = model.file_name().and_then(|n| n.to_str()).unwrap_or("").to_ascii_lowercase();
        if !model_name.ends_with(".bin.gz") && !model_name.ends_with(".txt.gz") {
            return Err("请选择 KataGo 模型权重（.bin.gz 或 .txt.gz）。".into());
        }
        let config = file_path(config_path, "KataGo 分析配置")?;
        if !config.extension().and_then(|e| e.to_str()).is_some_and(|e| e.eq_ignore_ascii_case("cfg")) {
            return Err("请选择 KataGo 的 analysis_example.cfg 或其他分析模式 .cfg。".into());
        }

        let mut lease = self.requests.begin(request_id, 1, "上一次 KataGo 分析还未结束。", "KataGo 分析已取消。")?;
        native_session::guarded(&mut lease.control, Budget::new(Duration::from_secs(budget.process_seconds)),
            run(engine, model, config, query, board_size, moves.len(), options.mode),
            "KataGo 分析已取消。",
            "KataGo 启动或分析超时。请检查所选后端和驱动，或降低本次访问数；首次 GPU 调优较慢。").await
    }
}

fn file_path(value: String, label: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(value.trim());
    if !path.is_absolute() || !path.is_file() {
        return Err(format!("请选择已解压的{label}（现有文件的绝对路径）。"));
    }
    Ok(path)
}

fn to_vertex(point: Option<GoPoint>, size: u8) -> Result<String, String> {
    match point {
        None => Ok("pass".into()),
        Some(p) if p.x < size && p.y < size => Ok(format!("{}{}", COLS[p.x as usize] as char, size - p.y)),
        _ => Err("围棋棋谱包含越界坐标。".into()),
    }
}

fn from_vertex(vertex: &str, size: u8) -> Result<Option<GoPoint>, String> {
    if vertex.eq_ignore_ascii_case("pass") {
        return Ok(None);
    }
    let invalid = || format!("KataGo 返回无效坐标：{}", vertex.chars().take(24).collect::<String>());
    let (col, row) = vertex.as_bytes().split_first().ok_or_else(invalid)?;
    let x = COLS.iter().position(|&l| l == col.to_ascii_uppercase()).ok_or_else(invalid)? as u8;
    let row: u8 = std::str::from_utf8(row).ok().and_then(|r| r.parse().ok()).ok_or_else(invalid)?;
    if x >= size || row == 0 || row > size {
        return Err(invalid());
    }
    Ok(Some(GoPoint { x, y: size - row }))
}

fn make_query(size: u8, moves: &[Option<GoPoint>], budget: &SearchBudget) -> Result<String, String> {
    if !matches!(size, 9 | 13 | 19) || moves.len() > 2048 {
        return Err("KataGo 仅支持当前应用的 9/13/19 路、至多 2048 手。".into());
    }
    if moves.windows(2).any(|w| w[0].is_none() && w[1].is_none()) {
        return Err("连续两次停着后已终局，无需分析行棋。".into());
    }
    let turns = moves.iter().enumerate().map(|(i, &p)| {
        Ok((if i % 2 == 0 { "B" } else { "W" }, to_vertex(p, size)?))
    }).collect::<Result<Vec<_>, String>>()?;
    // This explicit rule object matches the app: positional superko, area, no suicide, unchanged komi.
    let mut query = json!({
        "id": QUERY_ID,
        "initialPlayer": "B",
        "moves": turns,
        "rules": {"ko": "POSITIONAL", "scoring": "AREA", "tax": "NONE", "suicide": false,
                  "hasButton": false, "whiteHandicapBonus": "0", "friendlyPassOk": false},
        "komi": 7.5, "boardXSize": size, "boardYSize": size, "maxVisits": budget.visits,
        "analysisPVLen": 8, "overrideSettings": { "ignorePreRootHistory": false },
    });
    if let Some(seconds) = budget.search_seconds {
        // KataGo's analysis query supports SearchParams via overrideSettings.
        // This budget does not include model initialization or GPU tuning.
        query["overrideSettings"]["maxTime"] = json!(seconds);
    }
    Ok(format!("{query}\n"))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawAnalysis {
    root_info: RawRoot,
    move_infos: Vec<RawCandidate>,
    turn_number: usize,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawRoot {
    current_player: String,
    winrate: f64,
    score_lead: f64,
    visits: Option<u64>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawCandidate {
    r#move: String,
    order: u32,
    visits: u32,
    winrate: f64,
    score_lead: f64,
    #[serde(default)]
    pv: Vec<String>,
}

fn parse_message(line: &[u8], size: u8, ply: usize) -> Result<Option<KataGoAnalysis>, String> {
    let message: Value = match serde_json::from_slice(line) {
        Ok(message) => message,
        Err(_) => return Ok(None), // Builds can print non-protocol startup text.
    };
    if message["id"].as_str() != Some(QUERY_ID) {
        return Ok(None);
    }
    if let Some(err) = message["error"].as_str() {
        return Err(format!("KataGo 拒绝局面：{}", err.chars().take(320).collect::<String>()));
    }
    if message.get("warning").is_some() && message.get("moveInfos").is_none() {
        return Ok(None);
    }
    if message["isDuringSearch"].as_bool() == Some(true) {
        return Ok(None);
    }
    let mut raw: RawAnalysis = serde_json::from_value(message).map_err(|e| format!("KataGo 分析应答无法读取：{e}"))?;
    let black = ply % 2 == 0;
    if raw.turn_number != ply || raw.root_info.current_player != if black { "B" } else { "W" } {
        return Err("KataGo 返回了不同的分析回合。".into());
    }
    // The protocol reports from Black. Existing IPC uses the actual side to play.
    let perspective = |p: f64, lead: f64| -> Result<Evaluation, String> {
        let win = Probability::new(p).ok_or("KataGo 返回了无效胜率。")?;
        if !lead.is_finite() { return Err("KataGo 返回了无效估值。".into()); }
        Ok(Evaluation::new(if black { Side::Black } else { Side::White },
            Some(Metric::Points(if black { lead } else { -lead })),
            if black { Some(win) } else { Probability::new(1.0 - win.get()) }))
    };
    let as_numbers = |eval: &Evaluation| -> Result<(f64, f64), String> {
        match (eval.metric, eval.win) {
            (Some(Metric::Points(lead)), Some(probability)) => Ok((probability.get(), lead)),
            _ => Err("KataGo 缺少局势数据。".into()),
        }
    };
    let (root_winrate, root_score_lead) = as_numbers(&perspective(raw.root_info.winrate, raw.root_info.score_lead)?)?;
    raw.move_infos.sort_by_key(|m| m.order);
    let candidates = raw.move_infos.into_iter().take(5).map(|m| {
        let report = Candidate {
            action: from_vertex(&m.r#move, size)?,
            evaluation: perspective(m.winrate, m.score_lead)?,
            depth_or_visits: Some(m.visits),
            line: m.pv.iter().take(10).map(|s| from_vertex(s, size)).collect::<Result<Vec<_>, _>>()?,
        };
        let (winrate, score_lead) = as_numbers(&report.evaluation)?;
        Ok(KataGoCandidate {
            x: report.action.map(|p| p.x), y: report.action.map(|p| p.y),
            visits: report.depth_or_visits.unwrap_or_default(), winrate, score_lead, variation: report.line,
        })
    }).collect::<Result<Vec<_>, String>>()?;
    if candidates.is_empty() {
        return Err("KataGo 没有返回候选点。".into());
    }
    Ok(Some(KataGoAnalysis { candidates, root_winrate, root_score_lead, root_visits: raw.root_info.visits }))
}

fn native_overrides(mode: KataGoSearchMode) -> &'static str {
    match mode {
        KataGoSearchMode::EngineConfig => "reportAnalysisWinratesAs=BLACK,logDir=,logDirDated=,logFile=",
        KataGoSearchMode::Balanced => "reportAnalysisWinratesAs=BLACK,numAnalysisThreads=1,numSearchThreadsPerAnalysisThread=2,nnCacheSizePowerOfTwo=16,nnMutexPoolSizePowerOfTwo=12,nnMaxBatchSize=2,logDir=,logDirDated=,logFile=",
    }
}

struct Diagnostics(tokio::task::JoinHandle<Vec<u8>>);
impl Drop for Diagnostics { fn drop(&mut self) { self.0.abort(); } }

async fn run(engine: PathBuf, model: PathBuf, config: PathBuf, query: String, size: u8, ply: usize, mode: KataGoSearchMode)
    -> Result<KataGoAnalysis, String>
{
    let args = vec!["analysis".into(), "-model".into(), model.into_os_string(), "-config".into(),
        config.into_os_string(), "-override-config".into(), native_overrides(mode).into()];
    let NativeProcess { child, mut input, mut output, stderr } =
        NativeProcess::spawn("KataGo", &engine, args, FILE_LIMIT as usize, true)?;
    let mut stderr = stderr.ok_or("无法打开 KataGo 日志。")?;
    let mut diagnostics = Diagnostics(tokio::spawn(async move {
        let mut tail = Vec::<u8>::new();
        let mut buf = [0u8; MAX_STDERR];
        while let Ok(n) = stderr.read(&mut buf).await {
            if n == 0 { break; }
            tail.extend_from_slice(&buf[..n]);
            if tail.len() > MAX_STDERR { tail.drain(..tail.len() - MAX_STDERR); }
        }
        tail
    }));
    let result = async {
        native_session::write_command("KataGo", &mut input, query.as_bytes()).await?;
        drop(input); // This one-query Analysis instance can shut down cleanly.
        let mut total = 0;
        while let Some(line) = output.next_bytes().await.map_err(|e| format!("读取 KataGo 失败：{e}"))? {
            total += line.len();
            if total > FILE_LIMIT as usize { return Err("KataGo 的应答超出大小上限。".into()); }
            if let Some(result) = parse_message(&line, size, ply)? { return Ok(result); }
        }
        let tail = tokio::time::timeout(Duration::from_millis(300), &mut diagnostics.0)
            .await.ok().and_then(Result::ok).unwrap_or_default();
        let tail = String::from_utf8_lossy(&tail);
        let reason = tail.lines().rev().find(|line| !line.trim().is_empty())
            .unwrap_or("无错误详情").chars().take(260).collect::<String>();
        Err(format!("KataGo 未返回分析。请检查引擎、模型和分析配置是否匹配。{reason}"))
    }.await;
    child.reap().await;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coordinates_omit_i_and_flip_row_origin() {
        for size in [9, 13, 19] {
            for y in 0..size {
                for x in 0..size {
                    let p = Some(GoPoint { x, y });
                    let vertex = to_vertex(p, size).unwrap();
                    assert!(!vertex.contains('I'));
                    assert_eq!(from_vertex(&vertex, size).unwrap(), p);
                }
            }
        }
        assert_eq!(from_vertex("pass", 9).unwrap(), None);
        assert!(from_vertex("I5", 9).is_err());
        assert!(from_vertex("J10", 9).is_err());
    }

    #[test]
    fn query_carries_actual_history_rules_and_bounds() {
        let budget = KataGoSearchOptions::default().budget(32).unwrap();
        let q: Value = serde_json::from_str(&make_query(
            9, &[Some(GoPoint { x: 3, y: 5 }), None], &budget,
        ).unwrap()).unwrap();
        assert_eq!(q["moves"], json!([["B", "D4"], ["W", "pass"]]));
        assert_eq!(q["rules"]["ko"], "POSITIONAL");
        assert_eq!(q["komi"], 7.5);
        assert!(make_query(17, &[], &budget).is_err());
        assert!(KataGoSearchOptions::default().budget(1024).is_err());
        assert!(make_query(19, &[None, None], &budget).is_err());
        assert!(q["overrideSettings"].get("maxTime").is_none());
    }

    #[test]
    fn engine_config_preserves_strength_settings_and_accepts_bounded_native_budget() {
        let options: KataGoSearchOptions = serde_json::from_value(json!({
            "mode": "engineConfig", "maxTimeSeconds": 60,
        })).unwrap();
        let budget = options.budget(1600).unwrap();
        assert_eq!(budget.process_seconds, 150);
        let q: Value = serde_json::from_str(&make_query(19, &[], &budget).unwrap()).unwrap();
        assert_eq!(q["maxVisits"], 1600);
        assert_eq!(q["overrideSettings"]["maxTime"], 60);
        let cli = native_overrides(options.mode);
        for preserved in ["numSearchThreads", "numAnalysisThreads", "nnMaxBatchSize", "nnCacheSize", "gpu", "onnxProvider"] {
            assert!(!cli.contains(preserved), "{cli} must preserve {preserved}");
        }
        assert!(options.budget(NATIVE_VISIT_LIMIT + 1).is_err());
        for max_time_seconds in [0, NATIVE_TIME_LIMIT_SECONDS + 1] {
            assert!(KataGoSearchOptions { max_time_seconds: Some(max_time_seconds), ..options }.budget(1600).is_err());
        }
        assert_eq!(KataGoSearchOptions { max_time_seconds: None, ..options }.budget(1600).unwrap().search_seconds,
            Some(NATIVE_DEFAULT_SECONDS));
    }

    #[test]
    fn final_report_translates_passes_orders_and_white_perspective() {
        let raw = json!({
            "id": QUERY_ID, "turnNumber": 1, "isDuringSearch": false,
            "rootInfo": {"currentPlayer": "W", "winrate": 0.25, "scoreLead": -4.0, "visits": 28},
            "moveInfos": [
                {"move": "pass", "order": 1, "visits": 2, "winrate": 0.5, "scoreLead": 0.5},
                {"move": "J9", "order": 0, "visits": 25, "winrate": 0.2, "scoreLead": -5.0, "pv": ["J9", "pass"]},
            ],
        });
        let r = parse_message(&serde_json::to_vec(&raw).unwrap(), 9, 1).unwrap().unwrap();
        assert_eq!(r.root_winrate, 0.75);
        assert_eq!(r.root_score_lead, 4.0);
        assert_eq!(r.root_visits, Some(28));
        assert_eq!(r.candidates[0].winrate, 0.8);
        assert_eq!(r.candidates[0].x, Some(8));
        assert_eq!(r.candidates[0].variation, vec![Some(GoPoint { x: 8, y: 0 }), None]);
        assert_eq!(r.candidates[1].x, None);
        assert_eq!(r.candidates[1].score_lead, -0.5);
        assert!(parse_message(&serde_json::to_vec(&raw).unwrap(), 9, 2).is_err());
    }

    #[tokio::test]
    #[ignore = "requires the full official KataGo executable, analysis cfg and NN model"]
    async fn official_network_returns_finite_ranked_candidates_and_releases_cancelled_requests() {
        let exe = std::env::var("CEL_TEST_KATAGO").unwrap();
        let model = std::env::var("CEL_TEST_KATAGO_MODEL").unwrap();
        let cfg = std::env::var("CEL_TEST_KATAGO_CONFIG").unwrap();
        let service = KataGoService::default();
        let opts = KataGoSearchOptions { mode: KataGoSearchMode::EngineConfig, max_time_seconds: Some(20) };
        let first = service.analyze_with_options(exe.clone(), model.clone(), cfg.clone(), 9,
            vec![Some(GoPoint { x: 4, y: 4 })], 64, 1, opts).await.unwrap();
        assert!(first.candidates.iter().all(|candidate| {
            (0.0..=1.0).contains(&candidate.winrate) && candidate.score_lead.is_finite()
                && !matches!((candidate.x, candidate.y), (Some(4), Some(4)))
        }));
        assert!(!first.candidates.is_empty());
        service.cancel(Some(2)).await;
        assert!(service.analyze_with_options(exe.clone(), model.clone(), cfg.clone(), 9,
            vec![], 64, 2, opts).await.unwrap_err().contains("取消"));
        assert!(service.analyze_with_options(exe, model, cfg, 9, vec![], 32, 3, opts).await.is_ok());
    }

}
