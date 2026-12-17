use crate::{
    compiler,
    esp_cache,
    toolchain::{arduino_cli, command, run},
};
use std::{
    collections::HashMap,
    env, fs,
    io::{BufRead, BufReader, Write},
    path::PathBuf,
    process::{Child, Stdio},
    sync::{
        mpsc::{sync_channel, Receiver, SyncSender},
        Mutex,
    },
    thread,
};
use tauri::{ipc::Channel, AppHandle, Manager};

struct Machine {
    id: u32,
    standby: bool,
    token: String,
    child: Child,
    input: SyncSender<Vec<u8>>,
    events: Receiver<String>,
    _dir: tempfile::TempDir,
}
impl Drop for Machine {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
#[derive(Default)]
pub struct Emulator(std::sync::Arc<Mutex<HashMap<u32, Machine>>>, Mutex<BuildState>);

#[derive(Default)]
struct BuildState {
    last_run: String,
    workspace: Option<Workspace>,
}

// Keep one bounded build directory per app instance. Other processes must
// never change an image between validation and handoff to QEMU.
struct Workspace {
    path: PathBuf,
    _lock: Option<fs::File>,
    _scratch: Option<tempfile::TempDir>,
}
impl Workspace {
    fn open(app: &AppHandle) -> Result<Self, String> {
        if let Ok(base) = app.path().app_cache_dir() {
            let path = base.join("esp32-simulation-v1");
            if fs::create_dir_all(&path).is_ok() {
                if let Ok(file) = fs::OpenOptions::new()
                    .create(true)
                    .truncate(false)
                    .read(true)
                    .write(true)
                    .open(path.join("owner.lock"))
                {
                    if file.try_lock().is_ok() {
                        return Ok(Self {
                            path,
                            _lock: Some(file),
                            _scratch: None,
                        });
                    }
                }
            }
        }
        let tmp = tempfile::tempdir().map_err(|e| e.to_string())?;
        Ok(Self {
            path: tmp.path().to_owned(),
            _lock: None,
            _scratch: Some(tmp),
        })
    }
}
#[derive(serde::Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Action {
    Run,
    Prepare,
    Standby,
}

#[tauri::command]
pub async fn esp_boot(
    app: AppHandle,
    id: u32,
    source: String,
    board: String,
    action: Action,
    output: Channel<String>,
) -> Result<(), String> {
    if source.is_empty() || source.len() > 2 * 1024 * 1024 {
        return Err("Invalid sketch size".into());
    }
    if !matches!(board.as_str(), "esp32" | "nodemcu") {
        return Err("Expected ESP32 board".into());
    }
    tauri::async_runtime::spawn_blocking(move || boot(app, id, source, board, action, output))
        .await
        .map_err(|e| e.to_string())?
}

fn boot(
    app: AppHandle,
    id: u32,
    source: String,
    board: String,
    action: Action,
    output: Channel<String>,
) -> Result<(), String> {
    let state = app.state::<Emulator>();
    let _slot = if action==Action::Run {
        compiler::foreground(|| {let _=output.send("Waiting for the compiler…\n".into());})
    } else {
        let Some(slot)=compiler::background() else {return Err("Compiler busy".into())};
        slot
    };
    // A Run waits for any in-flight precompile and then validates its result.
    // Simulation does not use the serial port or the physical build directory.
    let mut build = state.1.lock().map_err(|_| "ESP build worker unavailable")?;
    if action != Action::Run
        && state
            .0
            .lock()
            .map_err(|_| "Emulator unavailable")?
            .values()
            .any(|m| !m.standby)
    {
        return Ok(());
    }
    let base = env::current_exe()
        .map_err(|e| e.to_string())?
        .parent()
        .unwrap()
        .join("picsimlab_win64");
    let runtime = env::var_os("PINFLOW_PICSIMLAB")
        .map(PathBuf::from)
        .unwrap_or(base);
    if !runtime.is_absolute() || !runtime.join("lib/qemu/libqemu-xtensa.dll").is_file() {
        return Err("ESP32 firmware mode requires PICSimLab 0.9.3. Place picsimlab_win64 beside the EXE or set PINFLOW_PICSIMLAB.".into());
    }
    let python = env::var_os("PINFLOW_PYTHON")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            PathBuf::from(env::var_os("LOCALAPPDATA").unwrap_or_default())
                .join("Programs/Python/Python311/python.exe")
        });
    if !python.is_absolute() || !python.is_file() {
        return Err("Set PINFLOW_PYTHON to the full path of 64-bit Python 3.11.".into());
    }
    if build.workspace.is_none() {
        build.workspace = Some(Workspace::open(&app)?);
    }
    let root = build.workspace.as_ref().unwrap().path.clone();
    let cli = arduino_cli()?;
    let token = esp_cache::prepare(
        &root,
        &cli,
        &board,
        &source,
        |sketch, folder| {
            let flags = esp_cache::flags();
            let jobs = compiler::jobs(action != Action::Run);
            let _ = output.send(format!("ESP32 simulation · {jobs} compiler jobs\n"));
            let status = run(
                &cli,
                &[
                    "compile".as_ref(),
                    "--jobs".as_ref(),
                    jobs.as_ref(),
                    "--fqbn".as_ref(),
                    esp_cache::FQBN.as_ref(),
                    "--build-property".as_ref(),
                    flags.as_ref(),
                    "--build-path".as_ref(),
                    folder.as_os_str(),
                    sketch.as_os_str(),
                ],
                &output,
            )?;
            if !status.success() {
                return Err("ESP32 simulation build failed. Check Build output.".into());
            }
            Ok(())
        },
        |line| {
            let _ = output.send(line.to_string());
        },
    )?;
    if action == Action::Prepare {
        return Ok(());
    }
    let standby = action == Action::Standby;
    if standby && (token.is_empty() || build.last_run != token) {
        return Ok(());
    }
    {
        let mut machines = state.0.lock().map_err(|_| "Emulator unavailable")?;
        // A warm process can be claimed once. Never evict a running sibling.
        if let Some(warm) = machines.values().find(|m| m.standby).map(|m| m.id) {
            if let Some(mut machine) = machines.remove(&warm) {
                if !standby
                    && !token.is_empty()
                    && machine.token == token
                    && matches!(machine.child.try_wait(), Ok(None))
                    && machine.input.try_send(b"start\n".to_vec()).is_ok()
                {
                    machine.id = id;
                    machine.standby = false;
                    machines.insert(id, machine);
                    let _ = output.send("Using prepared QEMU instance\n".into());
                    return Ok(());
                }
            }
        }
    }
    // Never write to the cached flash. Each new machine has its own scratch area.
    let dir = tempfile::tempdir().map_err(|e| e.to_string())?;
    let flash = dir.path().join(esp_cache::FLASH);
    for file in [esp_cache::FLASH, esp_cache::MAP] {
        fs::copy(root.join("build").join(file), dir.path().join(file))
            .map_err(|e| e.to_string())?;
    }
    let _ = output.send("Booting ESP32 firmware…\n".into());
    let runner = dir.path().join("runner.py");
    fs::write(&runner, include_bytes!("../../scripts/picsimlab-esp32.py"))
        .map_err(|e| e.to_string())?;
    let mut child = command(&python)
        .args(["-I", "-u"])
        .arg(runner)
        .arg(runtime)
        .arg(flash)
        .arg("--private-flash")
        .args(standby.then_some("--standby"))
        .current_dir(dir.path())
        .env("TEMP", dir.path())
        .env("TMP", dir.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().unwrap();
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    thread::spawn(move || {
        for line in BufReader::new(stderr).lines().map_while(Result::ok) {
            let _ = output.send(line + "\n");
        }
    });
    let (input, rx) = sync_channel::<Vec<u8>>(64);
    thread::spawn(move || {
        for data in rx {
            if stdin.write_all(&data).is_err() {
                break;
            }
        }
    });
    let (tx, events) = sync_channel(16384);
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    if !standby {
        build.last_run = token.clone();
    }
    let machine = Machine {
        id,
        standby,
        token,
        child,
        input,
        events,
        _dir: dir,
    };
    app.state::<Emulator>()
        .0
        .lock()
        .map_err(|_| "Emulator unavailable")?
        .insert(id, machine);
    if standby {
        let weak = std::sync::Arc::downgrade(&state.0);
        thread::spawn(move || {
            thread::sleep(std::time::Duration::from_secs(120));
            if let Some(state) = weak.upgrade() {
                if let Ok(mut slot) = state.lock() {
                    if slot.get(&id).is_some_and(|m| m.standby) {
                        slot.remove(&id);
                    }
                }
            }
        });
    }
    Ok(())
}

#[tauri::command]
pub fn esp_exchange(
    state: tauri::State<Emulator>,
    id: u32,
    input: String,
) -> Result<Vec<String>, String> {
    let mut lock = state.0.lock().map_err(|_| "Emulator unavailable")?;
    let machine = lock
        .get_mut(&id)
        .ok_or("Simulation stopped")?;
    if machine
        .child
        .try_wait()
        .map_err(|e| e.to_string())?
        .is_some()
    {
        return Err("QEMU exited. Check Build output.".into());
    }
    if input.len() > 16384 {
        return Err("Too much emulator input".into());
    }
    if !input.is_empty() {
        machine
            .input
            .try_send(input.into_bytes())
            .map_err(|_| "QEMU input stalled")?;
    }
    Ok(machine.events.try_iter().take(4096).collect())
}

#[tauri::command]
pub fn esp_stop(state: tauri::State<Emulator>, id: u32) {
    if let Ok(mut lock) = state.0.lock() {
        lock.remove(&id);
    }
}
