//! Windows setup for pinned, official engine packages. No shell interpolation.
use serde::Serialize;
use std::{
    fs,
    path::{Path, PathBuf},
};
use tauri::{AppHandle, Manager};

#[derive(Clone, Copy)]
struct Asset {
    url: &'static str,
    size: u64,
    digest: &'static str,
}
const MODEL: Asset = Asset {
    url: "https://media.katagotraining.org/uploaded/networks/models/kata1/kata1-tf3-b11c768-s12382M-d6533M.bin.gz",
    size: 262041254, digest: "956c98c653825131233ca63ffe39f2a2270db957faf8650cddc8a60165b438a1",
};
const MODEL_NAME: &str = "kata1-tf3-b11c768-s12382M-d6533M.bin.gz";
const PIKA: Asset = Asset {url:"https://github.com/official-pikafish/Pikafish/releases/download/Pikafish-2026-09-06/Pikafish.2026-09-06.7z",size:53603424,digest:"41952bbfe2520faceb5902c69e6ab4845cc999841d2b49a95cc1be7867a25e5b"};
const STOCK: Asset = Asset {url:"https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip",size:81431614,digest:"3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7"};
const RAPFI: Asset = Asset {
    url: "https://github.com/dotb1ue/rapfi/releases/download/250615/Rapfi-engine.7z",
    size: 36786619,
    digest: "1a3e24024062a153ac079060ee9589a37c6bdd1ecc54fed3908793c519594e05",
};
const KATA_FAST: Asset = Asset {url:"https://github.com/lightvector/KataGo/releases/download/v1.18.1/katago-v1.18.1-eigenavx2-windows-x64.zip",size:5899607,digest:"0d62ffa41ee04dd89dd1b80fe45e306c837231cb1e2dccb4f5780d0ca7c313db"};
const KATA_STD: Asset = Asset {url:"https://github.com/lightvector/KataGo/releases/download/v1.18.1/katago-v1.18.1-eigen-windows-x64.zip",size:5903072,digest:"074485cf150c38aa3bb14ac9f54f2952ffefbceb44673709bbb8a83650bf95d6"};
const EGA: Asset = Asset {url:"https://github.com/Nyanyan/Egaroucid/releases/download/console_v7.8.2/Egaroucid_for_Console_7_8_2_Windows_Generic.zip",size:52232954,digest:"e6501a7e76f566db884fb17e0fcd68df63ab7b386d7bbe9b439d2a2c5d23930f"};

struct Spec {
    id: &'static str,
    name: &'static str,
    version: &'static str,
    legacy: &'static str,
    asset: Asset,
}
fn avx2() -> bool {
    #[cfg(target_arch = "x86_64")]
    {
        std::is_x86_feature_detected!("avx2")
    }
    #[cfg(not(target_arch = "x86_64"))]
    {
        false
    }
}
fn spec(game: &str) -> Result<Spec, String> {
    let (id, name, version, legacy, asset) = match game {
        "game" => (
            "pikafish",
            "Pikafish",
            "2026-09-06",
            "pikafish-2026-09-06",
            PIKA,
        ),
        "westernChess" => ("stockfish", "Stockfish", "19", "stockfish-19", STOCK),
        "gomoku" => ("rapfi", "Rapfi", "250615", "rapfi-250615", RAPFI),
        "go" => (
            "katago",
            "KataGo",
            "1.18.1",
            if avx2() {
                "katago-1.18.1-eigenavx2"
            } else {
                "katago-1.18.1-eigen"
            },
            if avx2() { KATA_FAST } else { KATA_STD },
        ),
        "reversi" => (
            "egaroucid",
            "Egaroucid Console",
            "7.8.2",
            "egaroucid-console-7.8.2",
            EGA,
        ),
        _ => return Err("不支持这个棋种。".into()),
    };
    Ok(Spec {
        id,
        name,
        version,
        legacy,
        asset,
    })
}
fn setup_supported() -> bool {
    cfg!(all(windows, target_arch = "x86_64"))
}

#[derive(Clone, Serialize)]
pub(crate) struct EngineFiles {
    executable: String,
    model: String,
    config: String,
}
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Plan {
    name: &'static str,
    version: &'static str,
    download_bytes: u64,
    compatible: bool,
    existing: Option<EngineFiles>,
}

fn root_for(app: &AppHandle) -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    if let Some(dir) = exe.parent() {
        if dir
            .file_name()
            .is_some_and(|s| s.to_string_lossy().eq_ignore_ascii_case("engines"))
        {
            return Ok(dir.to_path_buf());
        }
    }
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("engines"))
}
fn plain(path: &Path, dir: bool) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| {
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes() & 0x400 != 0 {
                return false;
            }
        }
        !m.file_type().is_symlink()
            && if dir {
                m.is_dir()
            } else {
                m.is_file() && m.len() > 0
            }
    })
}
fn managed(root: &Path, s: &Spec) -> PathBuf {
    root.join(format!("cel-managed-{}-{}", s.id, s.version))
}
fn missing_model(root: &Path) -> bool {
    !plain(&root.join("models").join(MODEL_NAME), false)
}
fn files_in(dir: &Path, root: &Path, s: &Spec) -> Option<EngineFiles> {
    if !plain(dir, true) {
        return None;
    }
    let names: &[&str] = match s.id {
        "pikafish" => &["Pikafish-Windows-x86-64-universal.exe"],
        "stockfish" => &["stockfish-windows-x86-64-universal.exe"],
        "rapfi" if avx2() => &[
            "pbrain-rapfi-windows-avx2.exe",
            "pbrain-rapfi-windows-sse.exe",
        ],
        "rapfi" => &["pbrain-rapfi-windows-sse.exe"],
        "katago" => &["katago.exe"],
        "egaroucid" if avx2() => &[
            "Egaroucid_for_Console_7_8_2_Generic.exe",
            "Egaroucid_for_Console_7_8_2_SIMD.exe",
        ],
        "egaroucid" => &["Egaroucid_for_Console_7_8_2_Generic.exe"],
        _ => return None,
    };
    let mut pending = vec![(dir.to_path_buf(), 0u8)];
    while let Some((at, depth)) = pending.pop() {
        for n in names {
            let exe = at.join(n);
            if !plain(&exe, false) {
                continue;
            }
            let (mut model, mut config) = (String::new(), String::new());
            match s.id {
                "pikafish" if !plain(&at.join("pikafish.nnue"), false) => continue,
                "rapfi"
                    if !plain(&at.join("config.toml"), false)
                        || !plain(&at.join("mix9svqfreestyle_bsmix.bin.lz4"), false) =>
                {
                    continue
                }
                "egaroucid" if !plain(&at.join("resources").join("eval.egev2"), false) => continue,
                "katago" => {
                    let cfg = at.join("analysis_example.cfg");
                    let own = dir.join(MODEL_NAME);
                    let network = if plain(&own, false) {
                        own
                    } else {
                        root.join("models").join(MODEL_NAME)
                    };
                    if !plain(&cfg, false) || !plain(&network, false) {
                        continue;
                    }
                    model = network.to_string_lossy().into_owned();
                    config = cfg.to_string_lossy().into_owned();
                }
                _ => {}
            }
            return Some(EngineFiles {
                executable: exe.to_string_lossy().into_owned(),
                model,
                config,
            });
        }
        if depth < 3 {
            if let Ok(entries) = fs::read_dir(&at) {
                let mut children = entries
                    .flatten()
                    .take(96)
                    .map(|e| e.path())
                    .filter(|p| plain(p, true))
                    .collect::<Vec<_>>();
                children.sort();
                pending.extend(children.into_iter().rev().map(|p| (p, depth + 1)));
            }
        }
    }
    None
}
fn existing(root: &Path, s: &Spec) -> Option<EngineFiles> {
    if !plain(root, true) {
        return None;
    }
    files_in(&managed(root, s), root, s).or_else(|| files_in(&root.join(s.legacy), root, s))
}
#[tauri::command]
pub(crate) async fn engine_setup_plan(app: AppHandle, game: String) -> Result<Plan, String> {
    let s = spec(&game)?;
    let root = root_for(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        Ok(Plan {
            name: s.name,
            version: s.version,
            compatible: setup_supported(),
            download_bytes: s.asset.size
                + if s.id == "katago" && missing_model(&root) {
                    MODEL.size
                } else {
                    0
                },
            existing: if setup_supported() {
                existing(&root, &s)
            } else {
                None
            },
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg(windows)]
mod windows {
    use super::*;
    use sha2::{Digest, Sha256};
    use std::{
        io::{BufReader, Read},
        os::windows::process::CommandExt,
        process::{Command, Stdio},
        sync::Mutex,
        time::{SystemTime, UNIX_EPOCH},
    };
    static INSTALL: Mutex<()> = Mutex::new(());
    pub fn sys(name: &str) -> Result<Command, String> {
        let path =
            PathBuf::from(std::env::var_os("SystemRoot").ok_or("无法定位 Windows 系统目录。")?)
                .join("System32")
                .join(name);
        if !path.is_file() {
            return Err(format!("找不到 Windows 的 {name}。请使用手动引擎设置。"));
        }
        let mut cmd = Command::new(path);
        cmd.creation_flags(0x08000000);
        Ok(cmd)
    }
    fn digest(path: &Path) -> Result<String, String> {
        let mut file = BufReader::new(fs::File::open(path).map_err(|e| e.to_string())?);
        let mut hasher = Sha256::new();
        let mut bytes = [0u8; 128 * 1024];
        loop {
            let n = file.read(&mut bytes).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            hasher.update(&bytes[..n]);
        }
        Ok(format!("{:x}", hasher.finalize()))
    }
    fn download(s: Asset, dest: &Path) -> Result<(), String> {
        let ok = sys("curl.exe")?
            .args([
                "--disable",
                "--fail",
                "--silent",
                "--show-error",
                "--location",
                "--proto",
                "=https",
                "--proto-redir",
                "=https",
                "--max-redirs",
                "5",
                "--connect-timeout",
                "20",
                "--max-time",
                "600",
                "--max-filesize",
            ])
            .arg(s.size.to_string())
            .arg("--output")
            .arg(dest)
            .arg("--url")
            .arg(s.url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .map_err(|e| e.to_string())?;
        if !ok.success() {
            return Err(format!(
                "下载官方文件失败（{}）。请检查网络后重试。",
                ok.code().unwrap_or(-1)
            ));
        }
        if fs::metadata(dest).map_err(|e| e.to_string())?.len() != s.size
            || digest(dest)? != s.digest
        {
            return Err("官方文件校验不通过，未安装。".into());
        }
        Ok(())
    }
    fn list(archive: &Path, flag: &str) -> Result<String, String> {
        let output = sys("tar.exe")?
            .arg(flag)
            .arg(archive)
            .output()
            .map_err(|e| e.to_string())?;
        if !output.status.success() {
            return Err("Windows 无法读取官方引擎压缩包，可先手动解压。".into());
        }
        String::from_utf8(output.stdout).map_err(|_| "压缩包文件名不是有效 UTF-8。".into())
    }
    pub fn safe_entry(name: &str) -> bool {
        let name = name
            .trim_end_matches('/')
            .strip_prefix("./")
            .unwrap_or(name.trim_end_matches('/'));
        !name.is_empty()
            && !name.contains(['\\', ':', '\r', '\0'])
            && name.split('/').all(|p| p != ".." && !p.is_empty())
    }
    struct TempDir(PathBuf);
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    pub fn install(root: &Path, s: &Spec) -> Result<EngineFiles, String> {
        if !setup_supported() {
            return Err("自动安装仅支持 x64 Windows。其他平台可手动配置。".into());
        }
        let _guard = INSTALL
            .try_lock()
            .map_err(|_| "另一个引擎安装正在进行。".to_string())?;
        if let Some(ready) = existing(root, s) {
            return Ok(ready);
        }
        fs::create_dir_all(root).map_err(|e| e.to_string())?;
        if !plain(root, true) {
            return Err("引擎安装目录不能是链接。".into());
        }
        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_nanos();
        let stage = TempDir(root.join(format!(".cel-stage-{}-{unique}", s.id)));
        fs::create_dir(&stage.0).map_err(|e| e.to_string())?;
        let archive = stage.0.join("official.archive");
        download(s.asset, &archive)?;
        // The digest already ties this to the exact reviewed upstream file. Also
        // refuse traversal and non-file entries before invoking the system extractor.
        let names = list(&archive, "-tf")?;
        if names.lines().count() > 12000
            || !names.lines().all(safe_entry)
            || !list(&archive, "-tvf")?
                .lines()
                .all(|l| l.starts_with('-') || l.starts_with('d'))
        {
            return Err("引擎压缩包含有不支持的路径或链接。".into());
        }
        let files = stage.0.join("files");
        fs::create_dir(&files).map_err(|e| e.to_string())?;
        let ok = sys("tar.exe")?
            .arg("-xf")
            .arg(&archive)
            .arg("-C")
            .arg(&files)
            .stdin(Stdio::null())
            .status()
            .map_err(|e| e.to_string())?;
        if !ok.success() {
            return Err("无法解压引擎。".into());
        }
        if s.id == "katago" && missing_model(root) {
            download(MODEL, &files.join(MODEL_NAME))?;
        }
        if files_in(&files, root, s).is_none() {
            return Err("压缩包中未找到与电脑兼容的程序和配套文件。".into());
        }
        let target = managed(root, s);
        if target.exists() {
            return Err(
                "已存在同版本引擎目录，但不完整。旧文件未覆盖，请在高级设置恢复或选择其他引擎。"
                    .into(),
            );
        }
        fs::rename(&files, &target).map_err(|e| e.to_string())?;
        existing(root, s).ok_or_else(|| "无法读取安装的引擎。".into())
    }
}

#[tauri::command]
pub(crate) async fn engine_setup_install(
    app: AppHandle,
    game: String,
    accept_pikafish_terms: bool,
) -> Result<EngineFiles, String> {
    let s = spec(&game)?;
    let root = root_for(&app)?;
    if s.id == "pikafish" && !accept_pikafish_terms {
        return Err("请先确认 Pikafish 权重条款。".into());
    }
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || windows::install(&root, &s))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = (root, s);
        Err("自动安装目前仅支持 Windows。".into())
    }
}

#[tauri::command]
pub(crate) async fn engine_setup_probe_uci(
    game: String,
    executable: String,
) -> Result<String, String> {
    let spec = spec(&game)?;
    if !matches!(spec.id, "stockfish" | "pikafish") {
        return Err("不是 UCI 引擎。".into());
    }
    let path = PathBuf::from(executable);
    if !path.is_absolute() || !plain(&path, false) {
        return Err("未找到有效的引擎文件。".into());
    }
    use std::process::Stdio;
    use tokio::{
        io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
        process::Command,
        time::{timeout, Duration},
    };
    let mut cmd = Command::new(&path);
    #[cfg(windows)]
    {
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .current_dir(path.parent().ok_or("无效程序路径")?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut tx = child.stdin.take().ok_or("无法连接引擎输入")?;
    let mut lines = BufReader::new(child.stdout.take().ok_or("无法连接引擎输出")?).lines();
    let result = timeout(Duration::from_secs(22), async {
        let mut name_ok = false;
        tx.write_all(b"uci\n").await.map_err(|e| e.to_string())?;
        while let Some(line) = lines.next_line().await.map_err(|e| e.to_string())? {
            if line.starts_with("id name ") && line.to_ascii_lowercase().contains(spec.id) {
                name_ok = true;
            }
            if line.trim() == "uciok" {
                break;
            }
        }
        if !name_ok {
            return Err("该程序没有报告预期的引擎名称。".to_string());
        }
        tx.write_all(b"setoption name Threads value 1\nsetoption name Hash value 16\nisready\n")
            .await
            .map_err(|e| e.to_string())?;
        let mut ready = false;
        while let Some(line) = lines.next_line().await.map_err(|e| e.to_string())? {
            if line.trim() == "readyok" {
                ready = true;
                break;
            }
        }
        if !ready {
            return Err("引擎未就绪。".into());
        }
        tx.write_all(b"position startpos\ngo movetime 450\n")
            .await
            .map_err(|e| e.to_string())?;
        while let Some(line) = lines.next_line().await.map_err(|e| e.to_string())? {
            if let Some(m) = line
                .strip_prefix("bestmove ")
                .and_then(|v| v.split_ascii_whitespace().next())
            {
                let b = m.as_bytes();
                let (file, rank) = if spec.id == "pikafish" {
                    (b'i', b'9')
                } else {
                    (b'h', b'8')
                };
                let min_rank = if spec.id == "pikafish" { b'0' } else { b'1' };
                if (b.len() == 4
                    || (spec.id == "stockfish" && b.len() == 5 && b"qrbn".contains(&b[4])))
                    && (b'a'..=file).contains(&b[0])
                    && (min_rank..=rank).contains(&b[1])
                    && (b'a'..=file).contains(&b[2])
                    && (min_rank..=rank).contains(&b[3])
                {
                    return Ok(m.to_string());
                }
            }
        }
        Err("引擎未返回走法，可能缺少配套权重。".into())
    })
    .await;
    let _ = child.kill().await;
    result.map_err(|_| "引擎自检超时，未更改原配置。".to_string())?
}
