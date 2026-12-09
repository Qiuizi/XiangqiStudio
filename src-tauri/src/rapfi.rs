// One-shot native Piskvork adapter. No shell/command-string interpretation.
use serde::{Deserialize, Serialize};
use std::{path::PathBuf, process::Stdio, sync::Arc, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    sync::{oneshot, Mutex},
    time::timeout,
};
type Active = Option<(u64, Option<oneshot::Sender<()>>)>;
#[derive(Clone, Default)]
pub struct RapfiService {
    active: Arc<Mutex<Active>>,
}
#[derive(Debug, Eq, PartialEq, Serialize, Deserialize)]
pub struct RapfiPoint {
    pub x: usize,
    pub y: usize,
}
impl RapfiService {
    pub async fn cancel(&self, id: Option<u64>) {
        if let Some((actual, sender)) = self.active.lock().await.as_mut() {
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
    ) -> Result<RapfiPoint, String> {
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
            let mut active = self.active.lock().await;
            if active.is_some() {
                return Err("上一条 Rapfi 计算仍在结束，请重试。".into());
            }
            *active = Some((request_id, Some(tx)));
        }
        let result = tokio::select! {
            _ = &mut rx => Err("Rapfi 请求已取消。".into()),
            result = timeout(Duration::from_secs(12), run(path, &grid, &moves)) =>
                result.unwrap_or_else(|_| Err("Rapfi 超时；请检查引擎版本和配套文件。".into()))
        };
        *self.active.lock().await = None;
        result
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
async fn run(path: PathBuf, grid: &[Vec<u8>], moves: &[RapfiPoint]) -> Result<RapfiPoint, String> {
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
        input.write_all(b"ABOUT\n").await.map_err(|e|e.to_string())?;
        loop {
            let s=lines.next_line().await.map_err(|e|e.to_string())?.ok_or("Rapfi 没有回应 ABOUT。")?;
            if s.to_ascii_lowercase().contains("name=") {
                if !s.to_ascii_lowercase().contains("rapfi") {return Err("此程序未识别为 Rapfi。".into());}
                break;
            }
            if s.starts_with("ERROR") || s.starts_with("UNKNOWN"){return Err("Rapfi 不支持或未响应 Piskvork 协议。".into());}
        }
        input.write_all(b"START 15\n").await.map_err(|e|e.to_string())?;
        loop{
            let s=lines.next_line().await.map_err(|e|e.to_string())?.ok_or("Rapfi 初始化时提前结束。")?;
            if s.trim()=="OK"{break;}
            if s.starts_with("ERROR"){return Err(format!("Rapfi 不支持 15 路：{s}"));}
        }
        input.write_all(b"INFO rule 0\nINFO timeout_turn 800\nINFO timeout_match 5000\nINFO time_left 5000\n").await.map_err(|e|e.to_string())?;
        let position = if moves.is_empty(){"BEGIN\n".to_owned()}else{board_message(moves)};
        input.write_all(position.as_bytes()).await.map_err(|e|e.to_string())?;
        loop{
            let s=lines.next_line().await.map_err(|e|e.to_string())?.ok_or("Rapfi 提前结束，没有返回走法。")?;
            if s.starts_with("ERROR"){return Err(format!("Rapfi 计算失败：{s}"));}
            if let Some(p)=parse_move(&s,grid){return Ok(p);}
            if s.trim().chars().all(|c|c.is_ascii_digit()||c==','||c==' ') && s.contains(','){
                return Err("Rapfi 返回了越界或已被占据的坐标。".into());
            }
        }
    }.await;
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
    #[cfg(unix)]
    #[tokio::test]
    async fn talks_to_piskvork_process() {
        use std::os::unix::fs::PermissionsExt;
        let path = std::env::temp_dir().join(format!("xq-rapfi-protocol-{}", std::process::id()));
        std::fs::write(&path,"#!/bin/sh\nwhile IFS= read -r x; do\ncase \"$x\" in ABOUT) echo 'name=\"Rapfi mock\"';; 'START 15') echo OK;; DONE|BEGIN) echo '7,7';; esac\ndone\n").unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o700)).unwrap();
        let eng = RapfiService::default();
        assert_eq!(
            eng.best_move(path.to_string_lossy().into_owned(), vec![], 1)
                .await
                .unwrap(),
            RapfiPoint { x: 7, y: 7 }
        );
        std::fs::remove_file(path).unwrap();
    }
}
