// Ownership and transport only. Each adapter still owns its own engine protocol.
use std::{
    collections::HashMap,
    ffi::OsStr,
    future::Future,
    hash::Hash,
    path::Path,
    process::Stdio,
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStderr, ChildStdin, ChildStdout, Command},
    sync::watch,
    time::{timeout_at, Instant},
};

pub(crate) struct NativeChild {
    child: Child,
    #[cfg(windows)]
    _job: job::EngineJob,
}

pub(crate) struct NativeProcess {
    pub child: NativeChild,
    pub input: ChildStdin,
    pub output: NativeOutput,
    pub stderr: Option<ChildStderr>,
}

impl NativeProcess {
    pub fn spawn<I, S>(
        engine: &'static str,
        path: &Path,
        args: I,
        line_limit: usize,
        diagnostics: bool,
    ) -> Result<Self, String>
    where
        I: IntoIterator<Item = S>,
        S: AsRef<OsStr>,
    {
        let workdir = path
            .parent()
            .ok_or_else(|| format!("{engine} 路径无效。"))?;
        let mut command = Command::new(path);
        command
            .args(args)
            .current_dir(workdir)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(if diagnostics {
                Stdio::piped()
            } else {
                Stdio::null()
            })
            .kill_on_drop(true);
        #[cfg(windows)]
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        let mut child = command
            .spawn()
            .map_err(|e| format!("无法启动 {engine}：{e}"))?;
        #[cfg(windows)]
        let job = job::EngineJob::for_child(&child)
            .map_err(|e| format!("无法保护 {engine} 子进程：{e}"))?;
        let input = child
            .stdin
            .take()
            .ok_or_else(|| format!("无法打开 {engine} 输入。"))?;
        let reader = child
            .stdout
            .take()
            .ok_or_else(|| format!("无法打开 {engine} 输出。"))?;
        let stderr = child.stderr.take();
        Ok(Self {
            child: NativeChild {
                child,
                #[cfg(windows)]
                _job: job,
            },
            input,
            output: NativeOutput {
                reader: BufReader::new(reader),
                partial: Vec::new(),
                limit: line_limit,
            },
            stderr,
        })
    }
}

impl NativeChild {
    #[cfg(test)]
    pub fn id(&self) -> Option<u32> {
        self.child.id()
    }

    pub fn is_alive(&mut self) -> bool {
        self.child.try_wait().ok() == Some(None)
    }

    pub async fn reap(mut self) {
        // Tokio kill also waits for the child's exit. Drop remains the fail-safe:
        // a cancelled Rust future cannot leave a globally shared child behind.
        let _ = tokio::time::timeout(Duration::from_secs(3), self.child.kill()).await;
    }
}

#[cfg(windows)]
mod job {
    use super::Child;
    use std::io::{Error, Result};
    use windows_sys::Win32::{
        Foundation::{CloseHandle, HANDLE},
        System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        },
    };

    // Sole handle to a private job. It never enumerates or opens an unrelated process.
    pub(super) struct EngineJob(HANDLE);
    // The job object handle is kernel-managed and can be closed from another thread.
    unsafe impl Send for EngineJob {}
    impl EngineJob {
        pub fn for_child(child: &Child) -> Result<Self> {
            let process = child
                .raw_handle()
                .ok_or_else(|| Error::other("engine process has no live handle"))?;
            // SAFETY: null means unnamed job/default attributes, all structs remain live throughout the calls.
            unsafe {
                let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if handle.is_null() {
                    return Err(Error::last_os_error());
                }
                let job = Self(handle);
                let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                if SetInformationJobObject(
                    handle,
                    JobObjectExtendedLimitInformation,
                    (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                    std::mem::size_of_val(&limits) as u32,
                ) == 0
                    || AssignProcessToJobObject(handle, process as HANDLE) == 0
                {
                    return Err(Error::last_os_error());
                }
                Ok(job)
            }
        }
    }
    impl Drop for EngineJob {
        fn drop(&mut self) {
            // SAFETY: owns the sole valid job handle.
            unsafe {
                CloseHandle(self.0);
            }
        }
    }
}

pub(crate) struct NativeOutput {
    reader: BufReader<ChildStdout>,
    // Owned across await: racing a stop signal does not lose a partial stdout line.
    partial: Vec<u8>,
    limit: usize,
}
impl NativeOutput {
    pub async fn next_bytes(&mut self) -> std::io::Result<Option<Vec<u8>>> {
        read_record(&mut self.reader, &mut self.partial, self.limit).await
    }
    pub async fn next_line(&mut self) -> std::io::Result<Option<String>> {
        self.next_bytes()
            .await?
            .map(|mut bytes| {
                // Match Tokio Lines and UCI/Piskvork: protocol words never include CR/LF.
                if bytes.last() == Some(&b'\n') {
                    bytes.pop();
                }
                if bytes.last() == Some(&b'\r') {
                    bytes.pop();
                }
                String::from_utf8(bytes)
                    .map_err(|e| std::io::Error::new(std::io::ErrorKind::InvalidData, e))
            })
            .transpose()
    }
}

async fn read_record(
    reader: &mut (impl tokio::io::AsyncBufRead + Unpin),
    partial: &mut Vec<u8>,
    limit: usize,
) -> std::io::Result<Option<Vec<u8>>> {
    loop {
        let ready = reader.fill_buf().await?;
        if ready.is_empty() {
            if partial.is_empty() {
                return Ok(None);
            }
            return Err(std::io::Error::new(
                std::io::ErrorKind::UnexpectedEof,
                "截断的引擎输出",
            ));
        }
        let newline = ready.iter().position(|&b| b == b'\n');
        let n = newline.map_or(ready.len(), |i| i + 1);
        if partial.len().saturating_add(n) > limit {
            return Err(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                "引擎输出行超出大小上限",
            ));
        }
        partial.extend_from_slice(&ready[..n]);
        reader.consume(n);
        if newline.is_some() {
            return Ok(Some(std::mem::take(partial)));
        }
    }
}

pub(crate) async fn write_command(
    engine: &str,
    stdin: &mut ChildStdin,
    bytes: &[u8],
) -> Result<(), String> {
    tokio::time::timeout(Duration::from_secs(3), async {
        stdin.write_all(bytes).await?;
        stdin.flush().await
    })
    .await
    .map_err(|_| format!("{engine} 输入超时。"))?
    .map_err(|e| format!("无法向 {engine} 发送命令：{e}"))
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Control {
    Continue,
    Finish,
    Cancel,
}

#[derive(Clone, Copy)]
pub(crate) struct Budget(Instant);
impl Budget {
    pub fn new(limit: Duration) -> Self {
        Self(Instant::now() + limit)
    }
    pub async fn run<T>(
        self,
        work: impl Future<Output = Result<T, String>>,
        expired: &'static str,
    ) -> Result<T, String> {
        timeout_at(self.0, work)
            .await
            .map_err(|_| expired.to_owned())?
    }
}

#[derive(Clone)]
pub(crate) struct Requests<I>(Arc<Mutex<Book<I>>>);

struct Book<I> {
    active: HashMap<I, watch::Sender<Control>>,
    early: std::collections::VecDeque<I>,
    closed: bool,
}
impl<I> Default for Requests<I> {
    fn default() -> Self {
        Self(Arc::new(Mutex::new(Book {
            active: HashMap::new(),
            early: std::collections::VecDeque::new(),
            closed: false,
        })))
    }
}

pub(crate) struct Lease<I: Eq + Hash> {
    book: Arc<Mutex<Book<I>>>,
    id: I,
    pub control: watch::Receiver<Control>,
}

impl<I: Eq + Hash + Clone> Requests<I> {
    #[cfg(test)]
    pub fn is_idle(&self) -> bool {
        self.0.lock().unwrap().active.is_empty()
    }

    pub fn begin(
        &self,
        id: I,
        limit: usize,
        busy: &'static str,
        cancelled: &'static str,
    ) -> Result<Lease<I>, String> {
        let mut book = self.0.lock().map_err(|_| "引擎请求状态不可用。")?;
        if book.closed {
            return Err(cancelled.into());
        }
        if let Some(index) = book.early.iter().position(|queued| queued == &id) {
            book.early.remove(index);
            return Err(cancelled.into());
        }
        if book.active.len() >= limit || book.active.contains_key(&id) {
            return Err(busy.into());
        }
        let (send, control) = watch::channel(Control::Continue);
        book.active.insert(id.clone(), send);
        Ok(Lease {
            book: self.0.clone(),
            id,
            control,
        })
    }

    pub fn signal(&self, id: Option<&I>, signal: Control) {
        let Ok(mut book) = self.0.lock() else {
            return;
        };
        if let Some(id) = id {
            if let Some(channel) = book.active.get(id) {
                Self::send(channel, signal);
            } else if signal == Control::Cancel && !book.early.contains(id) {
                if book.early.len() == 128 {
                    book.early.pop_front();
                }
                book.early.push_back(id.clone());
            }
        } else {
            for channel in book.active.values() {
                Self::send(channel, signal);
            }
        }
    }
    pub fn close(&self) {
        if let Ok(mut book) = self.0.lock() {
            book.closed = true;
            for channel in book.active.values() {
                Self::send(channel, Control::Cancel);
            }
        }
    }
    fn send(channel: &watch::Sender<Control>, signal: Control) {
        channel.send_if_modified(|old| {
            if *old == Control::Cancel || *old == signal {
                return false;
            }
            *old = signal;
            true
        });
    }
}

impl<I: Eq + Hash> Drop for Lease<I> {
    fn drop(&mut self) {
        if let Ok(mut book) = self.book.lock() {
            book.active.remove(&self.id);
        }
    }
}
pub(crate) async fn cancelled(control: &mut watch::Receiver<Control>) {
    loop {
        if *control.borrow_and_update() == Control::Cancel || control.changed().await.is_err() {
            return;
        }
    }
}
pub(crate) async fn guarded<T>(
    control: &mut watch::Receiver<Control>,
    budget: Budget,
    work: impl Future<Output = Result<T, String>>,
    aborted: &'static str,
    expired: &'static str,
) -> Result<T, String> {
    tokio::select! { biased; _ = cancelled(control) => Err(aborted.into()), result = budget.run(work, expired) => result }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{duplex, AsyncWriteExt};

    #[tokio::test]
    async fn cancels_only_matching_requests_and_drops_exactly_one_lease() {
        let req = Requests::default();
        let mut first = req.begin(1, 2, "busy", "cancelled").unwrap();
        let second = req.begin(2, 2, "busy", "cancelled").unwrap();
        req.signal(Some(&1), Control::Cancel);
        assert_eq!(*second.control.borrow(), Control::Continue);
        req.signal(Some(&1), Control::Finish);
        assert_eq!(*first.control.borrow(), Control::Cancel);
        let result = guarded(
            &mut first.control,
            Budget::new(Duration::from_secs(5)),
            async { Ok(17) },
            "cancelled",
            "timeout",
        )
        .await;
        assert_eq!(result, Err("cancelled".into()));
        assert!(req.begin(3, 2, "busy", "cancelled").is_err());
        drop(first);
        assert!(req.begin(3, 2, "busy", "cancelled").is_ok());
        drop(second);
        assert!(req.begin(2, 2, "busy", "cancelled").is_ok());
    }

    #[tokio::test]
    async fn cancellation_before_launch_and_timeout_boundaries() {
        let req = Requests::default();
        req.signal(Some(&42), Control::Cancel);
        assert_eq!(
            req.begin(42, 1, "busy", "cancelled").err().as_deref(),
            Some("cancelled")
        );
        let mut lease = req.begin(42, 1, "busy", "cancelled").unwrap();
        let result: Result<(), String> = guarded(
            &mut lease.control,
            Budget::new(Duration::from_millis(1)),
            std::future::pending(),
            "cancelled",
            "timeout",
        )
        .await;
        assert_eq!(result, Err("timeout".into()));
        req.close();
        assert_eq!(*lease.control.borrow(), Control::Cancel);
        assert_eq!(
            req.begin(43, 1, "busy", "cancelled").err().as_deref(),
            Some("cancelled")
        );
    }

    #[tokio::test]
    async fn limits_flooding_and_keeps_partial_record_when_reader_is_cancelled() {
        let (mut writer, reader) = duplex(32);
        let mut reader = BufReader::new(reader);
        let mut partial = Vec::new();
        writer.write_all(b"uci").await.unwrap();
        assert!(tokio::time::timeout(
            Duration::from_millis(1),
            read_record(&mut reader, &mut partial, 8)
        )
        .await
        .is_err());
        writer.write_all(b"ok\n").await.unwrap();
        assert_eq!(
            read_record(&mut reader, &mut partial, 8)
                .await
                .unwrap()
                .unwrap(),
            b"uciok\n"
        );
        writer.write_all(b"0123456789").await.unwrap();
        assert_eq!(
            read_record(&mut reader, &mut partial, 8)
                .await
                .unwrap_err()
                .kind(),
            std::io::ErrorKind::InvalidData
        );
    }
}
