//! Hardware/package changes are exclusive. Independent simulation workspaces
//! share a bounded CPU and RAM budget. Cache hits need no compiler slot.
use std::process::{Command, ExitStatus};
use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Condvar, Mutex, RwLock, RwLockReadGuard, RwLockWriteGuard,
};
use std::{io, thread, time::Duration};

static SLOT: RwLock<()> = RwLock::new(());
static WAITING: AtomicUsize = AtomicUsize::new(0);
static REQUEST: Mutex<Option<Vec<String>>> = Mutex::new(None);

pub fn waiting() -> bool {
    WAITING.load(Ordering::SeqCst) > 0
}

pub fn foreground(wait: impl FnOnce()) -> RwLockWriteGuard<'static, ()> {
    requested(None, wait)
}
pub fn requested(
    profile: Option<Vec<String>>,
    wait: impl FnOnce(),
) -> RwLockWriteGuard<'static, ()> {
    *REQUEST.lock().unwrap_or_else(|e| e.into_inner()) = profile;
    WAITING.fetch_add(1, Ordering::SeqCst);
    let slot = SLOT.try_write().unwrap_or_else(|_| {
        wait();
        SLOT.write().unwrap_or_else(|e| e.into_inner())
    });
    WAITING.fetch_sub(1, Ordering::SeqCst);
    slot
}

pub fn background() -> Option<RwLockWriteGuard<'static, ()>> {
    if WAITING.load(Ordering::SeqCst) != 0 {
        return None;
    }
    SLOT.try_write().ok()
}

fn workers(cores: usize, available_mib: usize, background: bool) -> usize {
    // Leave memory for the editor, linker and system. A compiler can grow well
    // beyond its usual working set when processing large C++ headers.
    let cpu = cores.saturating_sub(if background { 2 } else { 1 }).max(1);
    let ram = available_mib.saturating_sub(1024) / 480;
    cpu.min(ram.max(1)).min(if background { 4 } else { 8 })
}
pub fn jobs(background: bool) -> String {
    budget(background).to_string()
}
// Only reserve extra CPU for live emulators. Standby machines are paused.
// Keep the compiler permit unchanged so all reservations are returned on drop.
pub fn live_jobs(jobs:usize, running:usize)->usize {
    let reserve=running.min(jobs/2);
    jobs.saturating_sub(reserve).max(1)
}

#[test]
fn live_budget_keeps_boards_responsive(){
    assert_eq!(live_jobs(7,0),7);
    assert_eq!(live_jobs(7,2),5);
    assert_eq!(live_jobs(4,6),2);
    assert_eq!(live_jobs(1,3),1);
}

fn budget(background: bool) -> usize {
    let cores = thread::available_parallelism().map_or(2, usize::from);
    let mut mib = 3072;
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        let mut state = MEMORYSTATUSEX::default();
        state.dwLength = std::mem::size_of::<MEMORYSTATUSEX>() as u32;
        if GlobalMemoryStatusEx(&mut state) != 0 {
            mib = (state.ullAvailPhys / (1024 * 1024)) as usize;
        }
    }
    workers(cores, mib, background)
}

static IN_USE: Mutex<(usize, usize)> = Mutex::new((0, 0));
static FREE: Condvar = Condvar::new();
pub struct Simulation {
    _slot: RwLockReadGuard<'static, ()>,
    pub jobs: usize,
}
impl Drop for Simulation {
    fn drop(&mut self) {
        let mut used = IN_USE.lock().unwrap_or_else(|e| e.into_inner());
        used.0 -= 1;
        used.1 -= self.jobs;
        FREE.notify_all();
    }
}
fn allocate(total: usize, used: (usize, usize), batch: bool) -> Option<usize> {
    // Two concurrent toolchains also run their own linkers and flash packers.
    // Reserve four workers per build on machines that can sustain a pair.
    let parallel = batch && total >= 8;
    if used.0 == 0 {
        return Some(if parallel {
            total.div_ceil(2)
        } else {
            total
        });
    }
    (parallel && used.0 < 2 && total >= used.1 + 4).then(|| total - used.1)
}
pub fn simulation(idle: bool, batch: bool, wait: impl FnOnce()) -> Result<Simulation, String> {
    let ticket = epoch();
    let mut report = Some(wait);
    let slot = if idle {
        if waiting() {
            return Err("Compiler busy".into());
        }
        SLOT.try_read().map_err(|_| "Compiler busy")?
    } else {
        WAITING.fetch_add(1, Ordering::SeqCst);
        let lock = SLOT.try_read().unwrap_or_else(|_| {
            report.take().unwrap()();
            SLOT.read().unwrap_or_else(|e| e.into_inner())
        });
        WAITING.fetch_sub(1, Ordering::SeqCst);
        lock
    };
    let mut used = IN_USE.lock().unwrap_or_else(|e| e.into_inner());
    loop {
        if ticket != epoch() {
            return Err("Compilation cancelled.".into());
        }
        if let Some(jobs) = allocate(budget(idle), *used, batch) {
            used.0 += 1;
            used.1 += jobs;
            return Ok(Simulation { _slot: slot, jobs });
        }
        if idle {
            return Err("Compiler busy".into());
        }
        if let Some(log) = report.take() {
            log();
        }
        used = FREE.wait_timeout(used,Duration::from_millis(100)).unwrap_or_else(|e| e.into_inner()).0;
    }
}

// Only a speculative SDK build can be interrupted. Scope cancellation to the
// CLI instance we launched and its own descendants, never another IDE's tools.
pub fn run_idle(cmd: &mut Command, headers: &[String]) -> io::Result<Option<ExitStatus>> {
    let ticket = epoch();
    #[cfg(windows)]
    use std::os::windows::{io::AsRawHandle, process::CommandExt};
    #[cfg(windows)]
    cmd.creation_flags(0x08000000 | 0x00004000); // hidden, below normal priority
    let mut child = cmd.spawn()?;
    #[cfg(windows)]
    let group = idle_group::own(child.as_raw_handle());
    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(Some(status));
        }
        #[cfg(windows)]
        if (ticket != epoch()
            || (waiting()
                && group.is_some()
                && REQUEST.lock().unwrap_or_else(|e| e.into_inner()).as_deref() != Some(headers)))
            && group.is_some()
        {
            drop(group);
            child.wait()?;
            return Ok(None);
        }
        thread::sleep(Duration::from_millis(150));
    }
}

#[cfg(windows)]
pub(crate) mod idle_group {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use windows_sys::Win32::{Foundation::HANDLE, System::JobObjects::*};
    // Closing the last job handle terminates only our background compiler tree.
    // If Windows restricts nested jobs, just let this CLI finish normally.
    pub fn own(process: HANDLE) -> Option<OwnedHandle> {
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return None;
            }
            let job = OwnedHandle::from_raw_handle(handle);
            let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                job.as_raw_handle(),
                JobObjectExtendedLimitInformation,
                (&info as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                std::mem::size_of_val(&info) as u32,
            ) == 0
                || AssignProcessToJobObject(job.as_raw_handle(), process) == 0
            {
                return None;
            }
            Some(job)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn simulation_shares_budget_only_for_parallel_batches() {
        assert_eq!(allocate(7, (0, 0), false), Some(7));
        assert_eq!(allocate(7, (0, 0), true), Some(7));
        assert_eq!(allocate(7, (1, 4), true), None);
        assert_eq!(allocate(8, (0, 0), true), Some(4));
        assert_eq!(allocate(8, (1, 4), true), Some(4));
        assert_eq!(allocate(8, (1, 4), false), None);
        assert_eq!(allocate(7, (2, 7), true), None);
        assert_eq!(allocate(3, (1, 2), true), None);
    }
    #[test]
    fn adapts_to_memory_and_processor_budget() {
        assert_eq!(workers(1, 128, true), 1);
        assert_eq!(workers(16, 2100, false), 2);
        assert_eq!(workers(8, 8192, true), 4);
        assert_eq!(workers(8, 8192, false), 7);
    }
    #[test]
    fn background_yields_to_real_builds() {
        let slot = foreground(|| {});
        assert!(background().is_none());
        let next = std::thread::spawn(|| {
            let _guard = foreground(|| {});
            assert!(background().is_none());
        });
        drop(slot);
        next.join().unwrap();
        assert!(background().is_some());
    }
}

static CANCEL: AtomicUsize = AtomicUsize::new(0);
pub fn epoch() -> usize {
    CANCEL.load(Ordering::SeqCst)
}
pub fn cancel_compile() {
    CANCEL.fetch_add(1, Ordering::SeqCst);
}
