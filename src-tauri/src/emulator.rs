use crate::{
    compiler, esp_cache,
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
    key: String,
    token: String,
    child: Child,
    input: SyncSender<Vec<u8>>,
    events: std::sync::Arc<Mutex<Receiver<String>>>,
    _dir: tempfile::TempDir,
}
impl Drop for Machine {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
#[derive(Default)]
pub struct Emulator(
    std::sync::Arc<Mutex<HashMap<u32, Machine>>>,
    Mutex<BuildState>,
);

#[derive(Default)]
struct BuildState {
    slots: HashMap<String, std::sync::Arc<Mutex<String>>>,
    workspace: Option<Workspace>,
}

// Own the board workspaces for the lifetime of this app instance. Other processes must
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
    files: Option<crate::sketch_files::Files>,
    board: String,
    key: String,
    batch: bool,
    action: Action,
    output: Channel<String>,
) -> Result<(), String> {
    if source.is_empty() || source.len() > 2 * 1024 * 1024 {
        return Err("Invalid sketch size".into());
    }
    if !matches!(board.as_str(), "unoWifi" | "esp32" | "nodemcu" | "wroom32u" | "esp32cam") {
        return Err("Expected ESP32 board".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        boot(app, id, source, files, board, key, batch, action, output)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn boot(
    app: AppHandle,
    id: u32,
    source: String,
    files: Option<crate::sketch_files::Files>,
    board: String,
    key: String,
    batch: bool,
    action: Action,
    output: Channel<String>,
) -> Result<(), String> {
    let state = app.state::<Emulator>();
    // Hold the global state only while looking up the stable tab workspace.
    // A duplicate Run waits for the active compile of its own tab.
    let (root, slot) = {
        let mut build = state.1.lock().map_err(|_| "ESP build worker unavailable")?;
        if build.workspace.is_none() {
            build.workspace = Some(Workspace::open(&app)?);
        }
        let root = esp_cache::board_path(&build.workspace.as_ref().unwrap().path, &board, &key)?;
        (root, build.slots.entry(key.clone()).or_default().clone())
    };
    let mut last_run = if action == Action::Run {
        slot.lock().map_err(|_| "Board build worker unavailable")?
    } else {
        slot.try_lock().map_err(|_| "Compiler busy")?
    };
    if action != Action::Run
        && state
            .0
            .lock()
            .map_err(|_| "Emulator unavailable")?
            .values()
            .any(|m| m.key == key && !m.standby)
    {
        return Err("Board running".into());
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
    let native = cfg!(windows) && env::var_os("PINFLOW_PYTHON_BRIDGE").is_none();
    if !native && (!python.is_absolute() || !python.is_file()) {
        return Err("Set PINFLOW_PYTHON to the full path of 64-bit Python 3.11.".into());
    }
    let cli = arduino_cli()?;
    // Isolate every imported folder, even when it can share a verified SDK.
    let temp = files.as_ref().map(|_| tempfile::tempdir()).transpose().map_err(|e|e.to_string())?;
    let root = temp.as_ref().map_or(root, |dir|dir.path().to_owned());
    let token = esp_cache::prepare(
        &root,
        &cli,
        &board,
        &source,
        |sketch, _build| {
            if action == Action::Standby {
                return Err("No matching firmware".into());
            }
            let permit = compiler::simulation(action != Action::Run, batch, || {
                let _ = output.send("Waiting for the compiler…\n".into());
            })?;
            let running=state.0.lock().map_err(|_| "Emulator unavailable")?
                .values().filter(|m| !m.standby).count();
            let jobs = compiler::live_jobs(permit.jobs,running);
            let name = if board=="unoWifi" {"UNO R4 WiFi"} else {"ESP32"};
            let _ = output.send(format!("{name} simulation · {jobs} compiler jobs\n"));
            let extra = files.as_ref()
                .map(|files|crate::sketch_files::stage(sketch,files,source.len()))
                .transpose()?.unwrap_or_default();
            let log = |line:&str| { let _ = output.send(line.into()); };
            let plan = match files.as_ref() {
                Some(files)=>esp_cache::project_args(&root,&cli,jobs,files,log),
                None=>esp_cache::build_args(&root,&cli,jobs,log),
            }?;
            let Some(mut args)=plan else {return Ok(())};
            let end=args.len()-1;
            args.splice(end..end,extra);
            args.splice(1..1, ["--build-cache-path".into(),root.join("cli-cache").into_os_string()]);
            let status = run(
                &cli,
                &args.iter().map(|s| s.as_os_str()).collect::<Vec<_>>(),
                &output,
            )?;
            if !status.success() {
                return Err(format!("{name} simulation build failed. Check Build output."));
            }
            Ok(())
        },
        |line| {
            let _ = output.send(line.to_string());
        },
    )?;
    if action == Action::Prepare {
        // Only a validated, successfully compiled image may be pre-booted.
        *last_run = token;
        return Ok(());
    }
    let standby = action == Action::Standby;
    if standby && (token.is_empty() || *last_run != token) {
        return Ok(());
    }
    {
        let mut machines = state.0.lock().map_err(|_| "Emulator unavailable")?;
        // A warm process can be claimed once. Never evict a running sibling.
        if let Some(warm) = machines
            .values()
            .find(|m| m.standby && m.key == key)
            .map(|m| m.id)
        {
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
        if native && file == esp_cache::MAP {
            continue;
        }
        fs::copy(esp_cache::build_dir(&root).join(file), dir.path().join(file))
            .map_err(|e| e.to_string())?;
    }
    let _ = output.send(if board=="unoWifi" {"Starting UNO R4 WiFi compatibility simulation…\n"} else {"Booting ESP32 firmware…\n"}.into());
    let mut launch = if native {
        let mut cmd = command(&env::current_exe().map_err(|e| e.to_string())?);
        cmd.arg("--pinflow-qemu");
        cmd
    } else {
        let runner = dir.path().join("runner.py");
        fs::write(&runner, include_bytes!("../../scripts/picsimlab-esp32.py"))
            .map_err(|e| e.to_string())?;
        let mut cmd = command(&python);
        cmd.args(["-I", "-u"]).arg(runner);
        cmd
    };
    let mut child = launch
        .arg(runtime)
        .arg(flash)
        .arg("--private-flash")
        .args(if native {
            Some(format!(
                "--mailbox={}",
                esp_cache::cached_mailbox(&root, &token)?
            ))
        } else {
            None
        })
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
        *last_run = token.clone();
    }
    let machine = Machine {
        key,
        id,
        standby,
        token,
        child,
        input,
        events: std::sync::Arc::new(Mutex::new(events)),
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
pub async fn esp_exchange(
    state: tauri::State<'_, Emulator>,
    id: u32,
    input: String,
    post_only: Option<bool>,
) -> Result<Vec<String>, String> {
    let http=input.lines().any(|line|line.starts_with("radio 687474707c"));
    let events = {
        let mut lock = state.0.lock().map_err(|_| "Emulator unavailable")?;
        let machine = lock.get_mut(&id).ok_or("Simulation stopped")?;
        if machine.child.try_wait().map_err(|e|e.to_string())?.is_some() {
            return Err("QEMU exited. Check Build output.".into());
        }
        if input.len() > 16384 {
            return Err("Too much emulator input".into());
        }
        if !input.is_empty() {
            let clock = matches!(input.as_str(), "pause\n" | "resume\n");
            machine.input.try_send(input.into_bytes()).map_err(|_| "QEMU input stalled")?;
            // A live control can arrive during an outstanding exchange. Its
            // reply must stay in the same ordered event stream as GPIO.
            if clock || (http && post_only==Some(true)) { return Ok(Vec::new()); }
        }
        machine.events.clone()
    };
    if !http {
        return Ok(events.lock().map_err(|_|"Event queue unavailable")?.try_iter().take(4096).collect());
    }
    // Catch a prompt HTTP response and its associated GPIO transitions in
    // this exchange. Never hold the global board lock during the short wait.
    tauri::async_runtime::spawn_blocking(move||{
        let rx=events.lock().map_err(|_|"Event queue unavailable".to_string())?;
        Ok(collect_control_events(&rx))
    }).await.map_err(|err|err.to_string())?
}

fn collect_control_events(rx:&Receiver<String>)->Vec<String>{
    let until=std::time::Instant::now()+std::time::Duration::from_millis(21);
    let mut events=Vec::new();
    while events.len()<4096 {
        let Some(left)=until.checked_duration_since(std::time::Instant::now()) else{break};
        let Ok(line)=rx.recv_timeout(left) else{break};
        let stop=line.starts_with("radio ");
        events.push(line);
        if stop {break}
    }
    events.extend(rx.try_iter().take(4096-events.len()));
    events
}

#[test]
fn control_events_keep_motor_and_serial_order(){
    let (tx,rx)=sync_channel(10);
    for line in ["gpio 12 1","gpio 13 0","serial 31","radio 7265706c797c"]{
        tx.send(line.to_string()).unwrap();
    }
    assert_eq!(collect_control_events(&rx),["gpio 12 1","gpio 13 0","serial 31","radio 7265706c797c"]);
    drop(tx);
    assert!(collect_control_events(&rx).is_empty());
}

#[tauri::command]
pub fn esp_stop(state: tauri::State<Emulator>, id: u32) {
    if let Ok(mut lock) = state.0.lock() {
        lock.remove(&id);
    }
}
