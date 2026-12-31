use crate::hardware::{verify_port, Hardware};
use crate::{compiler, esp_sdk};
use serde::{Deserialize, Serialize};
use std::{
    env,
    ffi::OsStr,
    fs,
    io::{BufRead, BufReader, Read},
    path::{Path, PathBuf},
    process::{Command, ExitStatus, Stdio},
    sync::atomic::{AtomicU32, Ordering},
    thread,
};
use tauri::{ipc::Channel, AppHandle, Manager};
use tempfile::TempDir;

const ESP32_INDEX: &str = "https://espressif.github.io/arduino-esp32/package_esp32_index.json";
const INSTALL_CLI: &str =
    "Arduino CLI was not found. Install Arduino CLI or set PINFLOW_ARDUINO_CLI to its full executable path and restart PinFlow.";
static BUILD_ID: AtomicU32 = AtomicU32::new(1);
fn cache_directory(app:&AppHandle)->Result<PathBuf,String>{
    if let Some(path)=env::var_os("PINFLOW_CACHE_DIR"){
        let path=PathBuf::from(path);
        if !path.is_absolute(){return Err("PINFLOW_CACHE_DIR must be an absolute directory.".into())}
        return Ok(path);
    }
    app.path().app_cache_dir().map_err(|e|e.to_string())
}

#[derive(Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Board {
    Uno,
    #[serde(rename = "unoWifi")]
    UnoWifi,
    Mega,
    Nano,
    Esp32,
    Nodemcu,
    Wroom32u,
    Esp32cam,
}

impl Board {
    fn fqbn(self) -> &'static str {
        match self {
            Self::UnoWifi => "arduino:renesas_uno:unor4wifi",
            Self::Uno => "arduino:avr:uno",
            Self::Mega => "arduino:avr:mega:cpu=atmega2560",
            Self::Nano => "arduino:avr:nano:cpu=atmega328",
            Self::Esp32 | Self::Wroom32u | Self::Nodemcu => "esp32:esp32:esp32",
            Self::Esp32cam => "esp32:esp32:esp32cam",
        }
    }

    fn core(self) -> &'static str {
        match self {
            Self::UnoWifi => "arduino:renesas_uno",
            Self::Uno | Self::Mega | Self::Nano => "arduino:avr",
            Self::Esp32 | Self::Wroom32u | Self::Nodemcu | Self::Esp32cam => "esp32:esp32",
        }
    }

    fn artifact(self) -> &'static str {
        match self {
            Self::UnoWifi => "PinFlowSketch.ino.bin",
            Self::Uno | Self::Mega | Self::Nano => "PinFlowSketch.ino.hex",
            Self::Esp32 | Self::Wroom32u | Self::Nodemcu | Self::Esp32cam => "PinFlowSketch.ino.bin",
        }
    }

    fn install(self) -> String {
        match self {
            Self::UnoWifi => "arduino-cli core update-index\narduino-cli core install arduino:renesas_uno".into(),
            Self::Uno | Self::Mega | Self::Nano => "arduino-cli core update-index\narduino-cli core install arduino:avr".into(),
            Self::Esp32 | Self::Wroom32u | Self::Nodemcu | Self::Esp32cam => format!(
                "arduino-cli core update-index --additional-urls {ESP32_INDEX}\narduino-cli core install esp32:esp32 --additional-urls {ESP32_INDEX}"
            ),
        }
    }
}

pub struct Build {
    id: u32,
    folder: TempDir,
    board: Board,
    cli: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildResult {
    id: u32,
    firmware: String,
    artifacts: Vec<String>,
    uno_hex: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolchainStatus {
    executable: String,
    version: String,
    uno: Option<String>,
    #[serde(rename = "unoWifi")]
    uno_wifi: Option<String>,
    esp32: Option<String>,
}

#[derive(Deserialize)]
struct CoreList {
    platforms: Option<Vec<Core>>,
}

#[derive(Clone,Deserialize)]
struct Core {
    id: String,
    installed_version: Option<String>,
}

pub(crate) fn arduino_cli() -> Result<PathBuf, String> {
    if let Some(configured) = env::var_os("PINFLOW_ARDUINO_CLI") {
        let path = PathBuf::from(configured);
        if path.is_absolute() && path.is_file()
            && (!cfg!(windows) || path.extension().is_some_and(|ext| ext.eq_ignore_ascii_case("exe")))
        {
            return Ok(path);
        }
        return Err("PINFLOW_ARDUINO_CLI must point to an existing, absolute Arduino CLI executable.".into());
    }
    let binary = if cfg!(windows) { "arduino-cli.exe" } else { "arduino-cli" };
    if cfg!(windows) {
        if let Some(cli) = env::current_exe().ok()
            .and_then(|exe| exe.parent().map(|dir| dir.join("tools").join(binary)))
            .filter(|file| file.is_file())
        {
            return Ok(cli);
        }
    }
    if let Some(path) = env::var_os("PATH")
        .into_iter()
        .flat_map(|path| env::split_paths(&path).collect::<Vec<_>>())
        .filter(|directory| directory.is_absolute())
        .map(|directory| directory.join(binary))
        .find(|file| file.is_file())
    {
        return Ok(path);
    }
    if cfg!(windows) {
        let program_files = [env::var_os("ProgramFiles"), env::var_os("ProgramFiles(x86)")]
            .into_iter().flatten().map(PathBuf::from);
        let user_programs = env::var_os("LOCALAPPDATA")
            .map(|path| PathBuf::from(path).join("Programs"));
        if let Some(path) = program_files.chain(user_programs)
            .map(|folder| folder.join("Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe"))
            .find(|file| file.is_file())
        {
            return Ok(path);
        }
    }
    Err(INSTALL_CLI.into())
}

pub(crate) fn command(cli: &Path) -> Command {
    let mut command = Command::new(cli);
    command.stdin(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }
    command
}

fn checked_output(cli: &Path, args: &[&str]) -> Result<Vec<u8>, String> {
    let output = command(cli).args(args).output()
        .map_err(|error| format!("Could not start Arduino CLI. {error}"))?;
    if !output.status.success() {
        return Err(format!("Arduino CLI {} failed ({}). {}{}",
            args.join(" "), output.status,
            String::from_utf8_lossy(&output.stderr), String::from_utf8_lossy(&output.stdout)));
    }
    Ok(output.stdout)
}

fn cores(cli: &Path) -> Result<Vec<Core>, String> {
    // Installed versions only. Watch configuration and installed package trees
    // so opening the editor and then compiling don't launch duplicate scanners.
    use std::{hash::{Hash,Hasher},sync::Mutex};
    static CACHE:Mutex<Option<(u64,Vec<Core>)>>=Mutex::new(None);
    fn stamp(path:&Path,depth:u8,h:&mut impl Hasher){
        path.hash(h);
        if let Ok(meta)=fs::metadata(path){
            meta.len().hash(h);meta.modified().ok().hash(h);
            if depth>0&&meta.is_dir(){
                if let Ok(entries)=fs::read_dir(path){
                    let mut entries=entries.flatten().map(|e|e.path()).collect::<Vec<_>>();
                    entries.sort();
                    for path in entries{if path.is_dir(){stamp(&path,depth-1,h);}}
                }
            }
        }
    }
    let mut hash=std::collections::hash_map::DefaultHasher::new();
    stamp(cli,0,&mut hash);
    let data=env::var_os("ARDUINO_DIRECTORIES_DATA").map(PathBuf::from).unwrap_or_else(||
        PathBuf::from(env::var_os("LOCALAPPDATA").unwrap_or_default()).join("Arduino15"));
    let packages=data.join("packages");
    stamp(&packages,0,&mut hash);
    if let Ok(vendors)=fs::read_dir(&packages){
        let mut paths=vendors.flatten().map(|v|v.path().join("hardware")).collect::<Vec<_>>();
        paths.sort();
        for path in paths{stamp(&path,3,&mut hash);}
    }
    for config in [data.join("arduino-cli.yaml"),PathBuf::from(env::var_os("USERPROFILE").unwrap_or_default()).join(".arduinoIDE/arduino-cli.yaml"),
        env::current_dir().unwrap_or_default().join("arduino-cli.yaml")] {stamp(&config,0,&mut hash);}
    let key=hash.finish();
    let mut cache=CACHE.lock().map_err(|_|"Core discovery unavailable")?;
    if crate::native_cache::default_layout(cli){
        if let Some((old,value))=&*cache{if *old==key{return Ok(value.clone())}}
    }
    let data = checked_output(cli, &["core", "list", "--json"])?;
    let value: CoreList = serde_json::from_slice(&data)
        .map_err(|error| format!("Could not read the Arduino CLI core list. {error}"))?;
    let value=value.platforms.unwrap_or_default();
    *cache=Some((key,value.clone()));
    Ok(value)
}

fn installed(cores: &[Core], board: Board) -> Option<String> {
    cores.iter().find(|core| core.id == board.core())
        .and_then(|core| core.installed_version.as_ref())
        .filter(|version| !version.is_empty())
        .cloned()
}

#[tauri::command]
pub async fn toolchain_status() -> Result<ToolchainStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let cli = arduino_cli()?;
        let version = checked_output(&cli, &["version"])?;
        let cores = cores(&cli)?;
        Ok(ToolchainStatus {
            executable: cli.to_string_lossy().into_owned(),
            version: String::from_utf8_lossy(&version).trim().into(),
            uno_wifi: installed(&cores, Board::UnoWifi),
            uno: installed(&cores, Board::Uno),
            esp32: installed(&cores, Board::Esp32),
        })
    }).await.map_err(|error| error.to_string())?
}

fn upload_failure(line:&str)->bool {
    let text=line.to_ascii_lowercase();
    ["a fatal error occurred", "a fatal esptool.py error occurred", "wrong boot mode detected",
     "timed out waiting for packet header", "failed to connect to esp", "could not open port",
     "serialexception:", "write timeout", "failed uploading:", "error during upload:",
     "avrdude: verification error", "avrdude: initialization failed"].iter().any(|s|text.contains(s))
}

fn stream(reader: impl Read + Send + 'static, output: Channel<String>, upload:bool) -> thread::JoinHandle<Option<String>> {
    thread::spawn(move || {
        let mut buffered = BufReader::new(reader);
        let mut failure=None;
        let mut line = Vec::new();
        while let Ok(amount) = buffered.read_until(b'\n', &mut line) {
            if amount == 0 {
                break;
            }
            let text=String::from_utf8_lossy(&line).into_owned();
            if upload && failure.is_none() && upload_failure(&text) {
                failure=Some(text.trim().chars().take(500).collect());
            }
            let _ = output.send(text);
            line.clear();
        }
        failure
    })
}

pub(crate) fn run(cli: &Path, args: &[&OsStr], output: &Channel<String>) -> Result<ExitStatus, String> {
    let cancellable = args.first().is_some_and(|a| *a == OsStr::new("compile"));
    let epoch = compiler::epoch();
    let mut launch=command(cli);
    let mut arguments=Vec::new();
    let mut i=0;
    while i<args.len(){
        if args[i]==OsStr::new("--build-cache-path")&&i+1<args.len(){
            launch.env("ARDUINO_BUILD_CACHE_PATH",args[i+1]);i+=2;
        }else{arguments.push(args[i]);i+=1;}
    }
    let mut child = launch
        .args(arguments)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not start Arduino CLI. {error}"))?;
    let upload=args.first().is_some_and(|a| *a==OsStr::new("upload"));
    let stdout = stream(child.stdout.take().expect("piped stdout"), output.clone(),upload);
    let stderr = stream(child.stderr.take().expect("piped stderr"), output.clone(),upload);
    #[cfg(windows)]
    let mut group = {
        use std::os::windows::io::AsRawHandle;
        if cancellable { compiler::idle_group::own(child.as_raw_handle()) } else { None }
    };
    let result = loop {
        match child.try_wait() {
            Ok(Some(status)) => break Ok(status),
            Err(e) => break Err(e),
            Ok(None) => {}
        }
        if cancellable && epoch != compiler::epoch() {
            #[cfg(windows)] { drop(group.take()); }
            let _ = child.kill();
            let _ = child.wait();
            let _ = stdout.join();
            let _ = stderr.join();
            return Err("Compilation cancelled.".into());
        }
        thread::sleep(std::time::Duration::from_millis(80));
    };
    let out=stdout.join().map_err(|_|"CLI output reader failed")?;
    let err=stderr.join().map_err(|_|"CLI error reader failed")?;
    if result.as_ref().is_ok_and(|status|status.success()) {
        if let Some(reason)=err.or(out){return Err(format!("Upload failed. {reason}"))}
    }
    result.map_err(|error| format!("Could not wait for Arduino CLI. {error}"))
}

#[test]
fn rejects_terminal_upload_errors_without_rejecting_retries(){
    assert!(upload_failure("A fatal esptool.py error occurred: Timed out waiting for packet header"));
    assert!(upload_failure("Wrong boot mode detected (0x13)!"));
    assert!(upload_failure("SerialException: Write timeout"));
    assert!(!upload_failure("Connecting........_____....."));
    assert!(!upload_failure("Hash of data verified. Hard resetting via RTS pin..."));
}

#[tauri::command]
pub async fn prepare_esp_sdk(app: AppHandle, board: Board, headers: Option<Vec<String>>) -> Result<String, String> {
    if !matches!(board,Board::Esp32|Board::Wroom32u|Board::Nodemcu|Board::Esp32cam) {return Err("Expected ESP32".into());}
    tauri::async_runtime::spawn_blocking(move || {
        let cli=arduino_cli()?;
        let version=installed(&cores(&cli)?,board).ok_or("ESP32 core not installed")?;
        let Some(_slot)=compiler::background() else {return Ok("busy".to_string())};
        let base=cache_directory(&app)?;
        let workspace=esp_sdk::Workspace::open(&base, board.fqbn(), &version, &cli)
            .map_err(|e|e.to_string())?;
        workspace.prepare(&cli,board.fqbn(),headers)
    }).await.map_err(|e|e.to_string())?
}

#[tauri::command]
pub async fn compile_sketch(
    app: AppHandle,
    board: Board,
    source: String,
    files: Option<crate::sketch_files::Files>,
    output: Channel<String>,
) -> Result<BuildResult, String> {
    let ticket=compiler::epoch();
    if source.is_empty() || source.len() > 2 * 1024 * 1024 {
        return Err("Generate a valid sketch of at most 2 MB first.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let started=std::time::Instant::now();
        let esp=matches!(board,Board::Esp32|Board::Wroom32u|Board::Nodemcu|Board::Esp32cam);
        let headers=if esp {esp_sdk::headers(&source)}else{vec![]};
        let _slot=compiler::requested(esp.then(||headers.clone()),||{let _=output.send("Waiting for the compiler…\n".into());});
        if ticket!=compiler::epoch(){return Err("Compilation cancelled.".into());}
        let state = app.state::<Hardware>();
        let _operation = state.start()?;
        state.build.lock().map_err(|_| "Firmware state is unavailable.")?.take();
        let cli = arduino_cli()?;
        let _ = output.send(format!("Checking {}…\n", board.core()));
        let version = installed(&cores(&cli)?, board)
            .ok_or_else(|| format!("The {} board core is missing. Install it using:\n{}", board.core(), board.install()))?;
        if matches!(board, Board::Esp32 | Board::Wroom32u | Board::Nodemcu | Board::Esp32cam) && version.split('.').next().and_then(|major| major.parse::<u32>().ok()).unwrap_or(0) < 3 {
            return Err(format!("Update the ESP32 core to version 3 or newer for the ESP32 blocks.\n{}", board.install()));
        }
        let folder = tempfile::Builder::new().prefix("pinflow-").tempdir().map_err(|error| error.to_string())?;
        let sketch = folder.path().join("PinFlowSketch");
        let firmware = folder.path().join("firmware");
        fs::create_dir(&sketch).map_err(|error| format!("Could not create the sketch folder. {error}"))?;
        fs::write(sketch.join("PinFlowSketch.ino"), &source)
            .map_err(|error| format!("Could not write the sketch. {error}"))?;
        let folder_args=files.as_ref().map(|f|crate::sketch_files::stage(&sketch,f,source.len()))
            .transpose()?.unwrap_or_default();
        // Keep the upload snapshot private. Only the compiler workspace is shared
        // across projects, and Arduino CLI always validates the original source.
        let cache=if esp && files.is_none() {
            cache_directory(&app).ok().and_then(|base|
                esp_sdk::Workspace::open(&base,board.fqbn(),&version,&cli).ok())
                .filter(|ws|{
                    ws.seed_core(&cli,&headers,board.fqbn());
                    ws.select(&headers).and_then(|_|ws.stage(source.as_bytes())).is_ok()
                })
        } else {None};
        let build_path=cache.as_ref().map_or_else(||folder.path().join("build"),|ws|ws.build.clone());
        let input=cache.as_ref().map_or(&sketch,|ws| &ws.sketch);
        let jobs=compiler::jobs(false);
        let native_files=if crate::native_cache::default_layout(&cli){
            cache.as_ref().and_then(|ws|crate::sdk_bundle::prepare_files(ws,&version).ok().flatten()).unwrap_or_default()
        }else{vec![]};
        if !native_files.is_empty(){let _=output.send("ESP32 · native SDK preparation\n".into());}
        let cache_dir=cache.as_ref().map(|ws|ws.root.join("cli-cache"));
        let mut args:Vec<&OsStr>=vec![
            "compile".as_ref(), "--fqbn".as_ref(), board.fqbn().as_ref(),
        ];
        if esp{args.push(OsStr::new("--export-binaries=false"));}
        else{args.extend([OsStr::new("--output-dir"),firmware.as_os_str()]);}
        if cache.as_ref().is_some_and(|ws|ws.native_cache()){
            args.extend([OsStr::new("--build-cache-path"),cache_dir.as_ref().unwrap().as_os_str()]);
        }else{args.extend([OsStr::new("--build-path"),build_path.as_os_str()]);}
        if esp {
            for property in &native_files{args.extend([OsStr::new("--build-property"),OsStr::new(property)]);}
            args.extend([OsStr::new("--jobs"),OsStr::new(&jobs)]);
            let state=if let Some(ws)=&cache {
                if ws.root.join("preparing").exists() {
                    args.push(OsStr::new("--clean"));
                    "recovering interrupted build"
                } else if ws.indexed(&cli,&headers) { "dependencies prepared" }
                else { "checking dependencies" }
            } else {"temporary workspace"};
            let _=output.send(format!("ESP32 · {state} · {jobs} compiler jobs\n"));
            if let Some(ws)=&cache {
                ws.seed_core(&cli,&headers,board.fqbn());
                ws.mark_build().map_err(|e|e.to_string())?;
                let _=fs::remove_file(ws.build.join("index.json"));
            }
        }
        args.extend(folder_args.iter().map(|arg|arg.as_os_str()));
        args.push(input.as_os_str());
        let _ = output.send(format!("Compiling {} (core {version})…\n", board.fqbn()));
        let status = run(&cli, &args, &output)?;
        if !status.success() {
            return Err(format!("Arduino CLI compile failed ({status}). Check the compiler output above."));
        }
        if esp{
            fs::create_dir_all(&firmware).map_err(|e|e.to_string())?;
            for entry in fs::read_dir(&build_path).map_err(|e|e.to_string())?{
                let entry=entry.map_err(|e|e.to_string())?;
                if entry.file_type().map_err(|e|e.to_string())?.is_file(){
                    let path=entry.path();
                    let name=entry.file_name();
                    if (name.to_string_lossy().starts_with("PinFlowSketch.ino.") &&
                        path.extension().and_then(OsStr::to_str).is_some_and(|ext|matches!(ext,"bin"|"elf"|"map"|"hex")))
                        || ["flash_args","boot_app0.bin","build.options.json"].contains(&name.to_string_lossy().as_ref()) {
                        fs::copy(&path,firmware.join(name)).map_err(|e|e.to_string())?;
                    }
                }
            }
        }
        let primary = firmware.join(board.artifact());
        if !primary.is_file() {
            return Err(format!("Arduino CLI exited successfully, but {} is missing.", board.artifact()));
        }
        if let Some(ws)=&cache {
            let _=fs::remove_file(ws.root.join("preparing"));
            let _=ws.store(&cli,headers);
        }
        let _=output.send(format!("Hardware compile finished in {:.1} s\n",started.elapsed().as_secs_f64()));
        let mut artifacts: Vec<_> = fs::read_dir(&firmware).map_err(|error| error.to_string())?
            .filter_map(Result::ok).map(|item| item.path())
            .filter(|path| path.extension().and_then(OsStr::to_str).is_some_and(|ext| matches!(ext, "hex" | "bin")))
            .map(|path| path.to_string_lossy().into_owned()).collect();
        artifacts.sort();
        let uno_hex = if matches!(board, Board::Uno | Board::Mega | Board::Nano) {
            Some(fs::read_to_string(&primary)
                .map_err(|error| format!("Could not read AVR firmware: {error}"))?)
        } else {
            None
        };
        let id = BUILD_ID.fetch_add(1, Ordering::Relaxed);
        *state.build.lock().map_err(|_| "Firmware state is unavailable.")? = Some(Build { id, folder, board, cli });
        Ok(BuildResult { id, firmware: primary.to_string_lossy().into_owned(), artifacts, uno_hex })
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn upload_sketch(
    app: AppHandle,
    board: Board,
    port: String,
    old_bootloader: Option<bool>,
    build_id: u32,
    output: Channel<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Hardware>();
        let _operation = state.start()?;
        verify_port(&port)?;
        let build = state.build.lock().map_err(|_| "Firmware state is unavailable.")?;
        let build = build.as_ref().filter(|build| build.id == build_id && build.board == board)
            .ok_or("Compile the current project for the selected board before uploading.")?;
        let sketch = build.folder.path().join("PinFlowSketch");
        let firmware = build.folder.path().join("firmware");
        if !firmware.join(board.artifact()).is_file() {
            return Err("The compiled firmware is missing. Compile again before uploading.".into());
        }
        if state.close_serial()? {
            let _ = output.send("Serial Monitor disconnected for upload.\n".into());
        }
        let profile = if board == Board::Nano && old_bootloader.unwrap_or(false) {
            "arduino:avr:nano:cpu=atmega328old"
        } else { board.fqbn() };
        let _ = output.send(format!("Uploading {profile} on {port}...\n"));
        let status = run(&build.cli, &[
            "upload".as_ref(), "--fqbn".as_ref(), profile.as_ref(), "--port".as_ref(), port.as_ref(),
            "--input-dir".as_ref(), firmware.as_os_str(), sketch.as_os_str(),
        ], &output)?;
        if !status.success() {
            let hint = if board == Board::Nano {
                " Check the ATmega328P bootloader. Older Nano clones may require the old bootloader profile."
            } else if board == Board::UnoWifi {
                " Check the R4 WiFi USB port and try double-tapping RESET to enter its bootloader."
            } else if board != Board::Uno {
                " If the log says Failed to connect, hold BOOT while connecting. Release BOOT when writing starts. Check the USB data cable and the selected COM port."
            } else { "" };
            return Err(format!("Arduino CLI upload failed ({status}). Check the port, board, USB cable and upload log.{hint}"));
        }
        Ok(())
    }).await.map_err(|error| error.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct LibraryEntry {
    missing: Vec<String>,
    name: String,
    author: String,
    description: String,
    versions: Vec<String>,
    installed: Vec<String>,
    architectures: Vec<String>,
}

fn field(value: &serde_json::Value, key: &str) -> String {
    value[key].as_str().unwrap_or_default().into()
}

fn missing_headers(lib:&serde_json::Value)->Vec<String>{
    let Some(dir)=lib["source_dir"].as_str() else{return vec![]};
    let base=std::path::Path::new(dir);
    let mut missing=Vec::new();
    for header in lib["provides_includes"].as_array().into_iter().flatten().filter_map(|v|v.as_str()){
        if header.contains(['/', '\\', ':']) || !header.ends_with(".h")&&!header.ends_with(".hpp"){continue;}
        if !base.join(header).is_file(){missing.push(header.to_owned());}
    }
    if lib["name"]=="ArduinoJson" && !base.join("ArduinoJson.h").is_file() && !missing.iter().any(|n|n=="ArduinoJson.h"){
        missing.push("ArduinoJson.h".into());
    }
    missing
}

#[test]
fn detect_incomplete_installation(){
    let dir=tempfile::tempdir().unwrap();
    let item=serde_json::json!({"source_dir":dir.path(),"name":"ArduinoJson"});
    assert_eq!(missing_headers(&item),["ArduinoJson.h"]);
    fs::write(dir.path().join("ArduinoJson.h"),"").unwrap();
    assert!(missing_headers(&item).is_empty());
}

fn installed_headers(local: &serde_json::Value) -> Vec<String> {
    let mut headers = std::collections::BTreeSet::new();
    for entry in local["installed_libraries"].as_array().into_iter().flatten() {
        let lib = &entry["library"];
        let includes = lib["provides_includes"].as_array().map(Vec::as_slice).unwrap_or_default();
        if !includes.is_empty() {
            let missing=missing_headers(lib);
            headers.extend(includes.iter().filter_map(|h| h.as_str().map(str::to_owned)).filter(|h|!missing.contains(h)));
        } else if let Some(dir) = lib["source_dir"].as_str() {
            // Some libraries (e.g. ArduinoJson) omit provides_includes. Only
            // discover actual top-level headers, never guess from package names.
            if let Ok(files) = fs::read_dir(dir) {
                for file in files.flatten() {
                    if file.file_type().is_ok_and(|t| t.is_file()) {
                        headers.insert(file.file_name().to_string_lossy().into_owned());
                    }
                }
            }
        }
    }
    headers.into_iter().filter(|h| {
        matches!(Path::new(h).extension().and_then(OsStr::to_str), Some("h" | "hpp" | "hh" | "hxx"))
            && !h.contains("..") && h.chars().all(|c| c.is_alphanumeric() || "_+.-/ ".contains(c))
    }).collect()
}

// CLI --fqbn can omit a legacy library whose architecture metadata is
// incomplete even though GCC resolves it from the sketchbook.
fn include_legacy_headers(local:&mut serde_json::Value, root:&Path) {
    let Ok(dirs)=fs::read_dir(root) else{return};
    let Some(entries)=local["installed_libraries"].as_array_mut() else{return};
    for dir in dirs.flatten(){
        let path=dir.path();
        if !dir.file_type().is_ok_and(|kind|kind.is_dir()) ||
           path.join("src").is_dir() || !path.join("library.properties").is_file(){continue;}
        if entries.iter().any(|e|e["library"]["install_dir"].as_str().map(Path::new)==Some(path.as_path())){continue;}
        entries.push(serde_json::json!({"library":{"source_dir":path}}));
    }
}

#[test]
fn unlisted_legacy_headers_are_checked_on_disk(){
    let folder=tempfile::tempdir().unwrap();
    let lib=folder.path().join("LiquidCrystal_I2C");
    fs::create_dir(&lib).unwrap();
    fs::write(lib.join("library.properties"),"architectures=all").unwrap();
    fs::write(lib.join("LiquidCrystal_I2C.h"),"#pragma once").unwrap();
    let mut list=serde_json::json!({"installed_libraries":[]});
    include_legacy_headers(&mut list,folder.path());
    assert_eq!(installed_headers(&list),["LiquidCrystal_I2C.h"]);
}

#[tauri::command]
pub async fn library_headers(board: Board) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cli = arduino_cli()?;
        // Include the selected core's bundled libraries. A missing platform
        // should not prevent suggestions from the user's sketchbook.
        let bytes = checked_output(&cli, &["lib", "list", "--all", "--fqbn", board.fqbn(), "--json"])
            .or_else(|_| checked_output(&cli, &["lib", "list", "--json"]))?;
        let local = serde_json::from_slice(&bytes).map_err(|error| error.to_string())?;
        let mut local=local;
        if let Some(root)=crate::native_cache::user_libraries(){include_legacy_headers(&mut local,&root);}
        Ok::<_, String>(installed_headers(&local))
    }).await.map_err(|error| error.to_string())?
}

#[cfg(test)]
#[test]
fn library_headers_use_real_names_and_handle_legacy_packages() {
    let dir = tempfile::tempdir().unwrap();
    for file in ["Sensor.hpp", "README.md", "Sensor.cpp"] {
        fs::write(dir.path().join(file), "").unwrap();
    }
    let local = serde_json::json!({"installed_libraries":[
        {"library":{"name":"Different name", "provides_includes":["One.h", "Two.hpp", "../bad.h"]}},
        {"library":{"name":"Another", "provides_includes":["One.h"]}},
        {"library":{"name":"Legacy", "source_dir":dir.path()}}
    ]});
    assert_eq!(installed_headers(&local), ["One.h", "Sensor.hpp", "Two.hpp"]);
}

#[tauri::command]
pub async fn search_libraries(query: String) -> Result<impl Serialize, String> {
    if query.len() > 160 || query.chars().any(char::is_control) {
        return Err("Enter a library name or header of up to 160 bytes.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let cli = arduino_cli()?;
        let parse = |args: &[&str]| -> Result<serde_json::Value, String> {
            serde_json::from_slice(&checked_output(&cli, args)?).map_err(|error| error.to_string())
        };
        let local = parse(&["lib", "list", "--json"])?;
        let installed = local["installed_libraries"].as_array().map(Vec::as_slice).unwrap_or_default();
        let find_installed = |name: &str| -> Vec<String> {
            installed.iter().map(|item| &item["library"])
                .filter(|item| item["name"].as_str() == Some(name))
                .map(|item| field(item, "version")).collect()
        };
        let query = query.trim();
        let missing=|name:&str|installed.iter().map(|i|&i["library"])
            .filter(|lib|lib["name"].as_str()==Some(name)).flat_map(missing_headers).collect::<Vec<_>>();
        let catalog = if query.is_empty() { serde_json::Value::Null }
            else { parse(&["lib", "search", "--json", "--", query])? };
        let architectures = |value: &serde_json::Value| -> Vec<String> {
            value["architectures"].as_array().into_iter().flatten()
                .filter_map(|item| item.as_str().map(str::to_owned)).collect()
        };
        let mut results = Vec::new();
        if let Some(libraries) = catalog["libraries"].as_array() {
            let mut libraries: Vec<_> = libraries.iter().collect();
            libraries.sort_by_key(|item| {
                let name = field(item, "name").to_lowercase();
                let needle = query.to_lowercase();
                let needle = needle.strip_suffix(".h").unwrap_or(&needle);
                let rank = if name == needle { 0 } else if name.starts_with(needle) { 1 } else { 2 };
                (rank, name)
            });
            for item in libraries.into_iter().take(100) {
                let name = field(item, "name");
                let latest = &item["latest"];
                let preferred = field(latest, "version");
                let mut versions: Vec<String> = item["available_versions"].as_array().into_iter().flatten().rev()
                    .filter_map(|item| item.as_str()).filter(|version| *version != preferred)
                    .map(str::to_owned).collect();
                if !preferred.is_empty() { versions.insert(0, preferred); }
                results.push(LibraryEntry {
                    missing:missing(&name),installed: find_installed(&name), name, versions, author: field(latest, "author"),
                    description: field(latest, "sentence"), architectures: architectures(latest),
                });
            }
        }
        for item in installed.iter().map(|item| &item["library"]) {
            let name = field(item, "name");
            let matches = query.is_empty() || name.to_lowercase().contains(&query.to_lowercase()) ||
                item["provides_includes"].as_array().into_iter().flatten().filter_map(|header| header.as_str())
                    .any(|header| header.eq_ignore_ascii_case(query));
            if matches && !results.iter().any(|entry| entry.name == name) {
                results.push(LibraryEntry {
                    missing:missing_headers(item),installed: find_installed(&name), name, versions: Vec::new(),
                    author: field(item, "author"), description: field(item, "sentence"),
                    architectures: architectures(item),
                });
            }
        }
        Ok::<_, String>(results)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn update_library_index(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Hardware>();
        let _operation = state.start()?;
        checked_output(&arduino_cli()?, &["lib", "update-index"]).map(|_| ())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn install_library(app: AppHandle, name: String, version: String) -> Result<(), String> {
    if name.is_empty() || name.len() > 160 || name.starts_with('-') ||
        !name.chars().all(|c| c.is_alphanumeric() || " ._+-()".contains(c)) ||
        version.is_empty() || version.len() > 64 ||
        !version.bytes().all(|c| c.is_ascii_alphanumeric() || b".+-".contains(&c)) {
        return Err("Select an indexed library and version.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let _slot=compiler::foreground(||{});
        let state = app.state::<Hardware>();
        let _operation = state.start()?;
        let cli = arduino_cli()?;
        let package = format!("{name}@{version}");
        checked_output(&cli, &["lib", "install", "--", &package])?;
        Ok(())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn cancel_compile(){compiler::cancel_compile();}
