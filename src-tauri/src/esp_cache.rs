//! Dedicated workspace for the simulation build. Never used for hardware uploads.
use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io,
    path::{Path, PathBuf},
    time::Instant,
};

pub const FQBN: &str = "esp32:esp32:esp32:FlashMode=dio";
const RADIO: &str = include_str!("../../scripts/PinFlowRadio.h");
const ESP_NOW: &str = include_str!("../../scripts/PinFlowESPNow.h");
const BLE_CLIENT: &str = include_str!("../../scripts/PinFlowBLEClient.h");
const SHIMS:&[&str]=&["WiFi","WiFiUdp","WiFiClient","WiFiClientSecure","WiFiServer","WiFiMulti","WebServer","HTTPClient","BluetoothSerial",
    "BLEDevice","BLEServer","BLECharacteristic","BLEUtils","BLE2902","BLEClient","BLEScan","BLEAdvertisedDevice","BLERemoteService","BLERemoteCharacteristic","BLEUUID","BLEAddress"];
const ADAPTER: &str = include_str!("../../scripts/esp32-peripherals.c");
const UART: &str = include_str!("../../scripts/esp32-uart.c");
// Use the platform event declarations without pulling in its unused native
// TCP stack. Other layouts fall back to Arduino library discovery.
const EVENT_HEADER: &str = "#if __has_include(<../../libraries/Network/src/NetworkEvents.h>)\n#include <../../libraries/Network/src/NetworkEvents.h>\n#else\n#include <NetworkEvents.h>\n#endif";
pub const FLASH: &str = "Simulation.ino.merged.bin";
pub const MAP: &str = "Simulation.ino.map";

pub fn adapter_revision()->u64 {
    [ADAPTER,RADIO,ESP_NOW,BLE_CLIENT].into_iter().flat_map(str::bytes)
        .fold(0xcbf29ce484222325u64,|h,b|(h^b as u64).wrapping_mul(0x100000001b3))
}
pub fn flags() -> String {
    let names = ADAPTER
        .lines()
        .filter_map(|line| line.strip_prefix("// wraps: "))
        .flat_map(str::split_whitespace)
        .collect::<Vec<_>>();
    format!(
        "compiler.c.elf.extra_flags=-Wl,--wrap={}",
        names.join(",--wrap=")
    )
}
// Link-only hooks. The packaged core and peripheral object remain unchanged.
pub fn runtime_flags() -> String {
    flags()+",--wrap=uartBegin,--wrap=uartEnd"
}

pub(crate) fn replace_if_changed(path: &Path, bytes: &[u8]) -> io::Result<()> {
    if fs::read(path).ok().as_deref() != Some(bytes) {
        fs::write(path, bytes)?;
    }
    Ok(())
}

fn stamp(path: &Path, h: &mut DefaultHasher) -> io::Result<()> {
    let meta = fs::metadata(path)?;
    path.hash(h);
    meta.len().hash(h);
    meta.modified()?.hash(h);
    Ok(())
}

// Include new, removed and modified sources under selected libraries. Do not
// walk the user's entire sketchbook or follow symlinks into unrelated trees.
fn sources(dir: &Path, h: &mut DefaultHasher, depth: u8) -> io::Result<()> {
    if depth > 32 {
        return Err(io::Error::other("Library nesting too deep"));
    }
    let mut entries = fs::read_dir(dir)?.collect::<io::Result<Vec<_>>>()?;
    entries.sort_by_key(|e| e.file_name());
    for e in entries {
        let path = e.path();
        let ty = e.file_type()?;
        if ty.is_dir() && !e.file_name().to_string_lossy().starts_with('.') {
            sources(&path, h, depth + 1)?;
        } else if ty.is_file() {
            let meta = e.metadata()?;
            path.hash(h);
            meta.len().hash(h);
            meta.modified()?.hash(h);
        } else if ty.is_symlink() {
            return Err(io::Error::other("Linked dependency"));
        }
    }
    Ok(())
}

pub(crate) fn dependencies(build: &Path, cli: &Path) -> io::Result<u64> {
    let mut h = DefaultHasher::new();
    stamp(cli, &mut h)?;
    let options: serde_json::Value =
        serde_json::from_slice(&fs::read(build.join("build.options.json"))?)?;
    let libs: Vec<PathBuf> = serde_json::from_slice(&fs::read(build.join("libraries.cache"))?)?;
    if libs.is_empty() {
        return Err(io::Error::other("No dependency record"));
    }
    let mut seen = std::collections::HashSet::new();
    for dir in libs {
        if !seen.insert(dir.clone()) {continue;}
        sources(&dir, &mut h, 0)?;
        if let Some(parent) = dir.parent() {
            let props = parent.join("library.properties");
            if props.exists() {
                stamp(&props, &mut h)?;
            }
        }
    }
    for key in ["hardwareFolders", "otherLibrariesFolders"] {
        if let Some(paths) = options[key].as_str() {
            for dir in paths.split(',').filter(|s| !s.is_empty()).collect::<std::collections::BTreeSet<_>>() {
                let root = Path::new(dir);
                if root.is_dir() {
                    stamp(root, &mut h)?;
                }
                if key == "hardwareFolders" {
                    // The package's own libraries directory is a separate search root.
                    let libraries=root.join("libraries");
                    if libraries.is_dir(){stamp(&libraries,&mut h)?;}
                    for file in [
                        "platform.txt",
                        "boards.txt",
                        "platform.local.txt",
                        "boards.local.txt",
                    ] {
                        let path = root.join(file);
                        if path.exists() {
                            stamp(&path, &mut h)?;
                        }
                    }
                    if let Some(parent) = root.parent() {
                        stamp(parent, &mut h)?;
                    }
                }
            }
        }
    }
    Ok(h.finish())
}

pub fn mailbox(map:&Path)->Result<u64,String>{
    let bytes=fs::read(map).map_err(|e|e.to_string())?;
    for line in String::from_utf8_lossy(&bytes).lines().filter(|line|line.ends_with("pf_mailbox")) {
        let mut words=line.split_whitespace();
        let Some(value)=words.next().and_then(|n|n.strip_prefix("0x")) else{continue};
        if words.next()==Some("pf_mailbox") && words.next().is_none(){
            if let Ok(address)=u64::from_str_radix(value,16){
                if address%4==0 && (0x3ffae000..=0x40000000-3520*4).contains(&address){return Ok(address)}
            }
        }
    }
    Err("Missing ESP32 simulation mailbox".into())
}

pub fn cached_mailbox(root:&Path,token:&str)->Result<u64,String>{
    let file=root.join("mailbox");
    if !token.is_empty(){
        if let Ok(text)=fs::read_to_string(&file){
            if let Some(value)=text.strip_prefix(&format!("{token} ")).and_then(|s|s.parse::<u64>().ok()){
                return Ok(value)
            }
        }
    }
    let address=mailbox(&build_dir(root).join(MAP))?;
    if !token.is_empty(){let _=fs::write(file,format!("{token} {address}"));}
    Ok(address)
}

pub fn adapter_file(file:&Path)->bool{
    let Some(name)=file.file_name().and_then(|n|n.to_str()) else{return false};
    matches!(name,"Simulation.ino"|"PinFlowPeripherals.c"|"PinFlowRadio.h"|"PinFlowESPNow.h"|"PinFlowBLEClient.h")
        || name.strip_suffix(".h").is_some_and(|stem|SHIMS.contains(&stem))
}

// All externally supplied keys become a single bounded path component.
pub fn board_path(base:&Path,board:&str,key:&str)->Result<PathBuf,String>{
    let prefix=match board {"esp32"=>"espDev","nodemcu"=>"nodeMcu",_=>return Err("Unknown ESP board".into())};
    let Some(suffix)=key.strip_prefix(prefix) else{return Err("Board key mismatch".into())};
    if suffix.len()>8||(!suffix.is_empty() && (!suffix.bytes().all(|c|c.is_ascii_digit()) || suffix.starts_with('0') || suffix=="1")){
        return Err("Invalid board index".into());
    }
    Ok(base.join("boards").join(key))
}

pub fn build_dir(root:&Path)->PathBuf{
    crate::native_cache::sketch_path(root,&root.join("Simulation")).unwrap_or_else(||root.join("build"))
}

pub fn build_args(root:&Path,cli:&Path,jobs:usize,log:impl Fn(&str))->Result<Vec<std::ffi::OsString>,String>{
    let ws=crate::esp_sdk::Workspace::simulation(root).map_err(|e|e.to_string())?;
    let mut args=vec!["compile".into(),"--jobs".into(),jobs.to_string().into(),"--fqbn".into(),FQBN.into(),
        "--build-property".into(),runtime_flags().into()];
    // A custom --build-path disables Arduino CLI's reusable core archive.
    // Keep DIO artifacts private to the board and separate from real uploads.
    if !ws.native_cache(){args.extend(["--build-path".into(),ws.build.clone().into_os_string()]);}
    // Only accept the exact simulation target. A missing bundle is a normal CLI build.
    if crate::native_cache::default_layout(cli) {
        if crate::sdk_bundle::import(&ws,cli,"3.3.12").unwrap_or_else(|e|{log(&format!("SDK unavailable: {e}. Using installed core.\n"));false}) {
            if ws.native_cache(){crate::native_cache::seed(root,&ws.build,FQBN).map_err(|e|e.to_string())?;}
            log("Loaded verified ESP32 QEMU SDK\n");
        }
        if let Ok(Some(properties))=crate::sdk_bundle::prepare_files(&ws,"3.3.12"){
            for prop in properties {args.push("--build-property".into());args.push(prop.into());}
        }
    }
    args.push(ws.sketch.into_os_string());
    Ok(args)
}

fn fingerprint(build: &Path, cli: &Path, board: &str, source: &str) -> io::Result<String> {
    let mut h = DefaultHasher::new();
    ("v7", FQBN, ADAPTER, RADIO, ESP_NOW, BLE_CLIENT, SHIMS, board, source, dependencies(build, cli)?).hash(&mut h);
    (UART, EVENT_HEADER, runtime_flags()).hash(&mut h);
    for name in [FLASH, MAP] {
        let file = build.join(name);
        if fs::metadata(&file)?.len() == 0 {
            return Err(io::Error::other("Empty firmware artifact"));
        }
        stamp(&file, &mut h)?;
    }
    Ok(format!("{:016x}", h.finish()))
}

pub fn prepare(
    root: &Path,
    cli: &Path,
    board: &str,
    source: &str,
    compile: impl FnOnce(&Path, &Path) -> Result<(), String>,
    log: impl Fn(&str),
) -> Result<String, String> {
    let started = Instant::now();
    let build = build_dir(root);
    let sketch = root.join("Simulation");
    let marker = root.join("complete");
    let io_err = |e: io::Error| format!("ESP32 simulation cache: {e}");
    fs::create_dir_all(&sketch).map_err(io_err)?;
    if let Ok(saved) = fs::read_to_string(&marker) {
        if fingerprint(&build, cli, board, source).ok().as_ref() == Some(&saved) {
            log(&format!(
                "Firmware cache hit ({} ms)\n",
                started.elapsed().as_millis()
            ));
            return Ok(saved);
        }
    }
    // The C adapter, SDK, discovery cache and GCC .d files stay at stable paths.
    // A failed or interrupted compile must never make a partial image bootable.
    fs::write(&marker, b"").map_err(io_err)?;
    replace_if_changed(&sketch.join("Simulation.ino"), source.as_bytes()).map_err(io_err)?;
    let radio=RADIO.replace("#include <NetworkEvents.h>", EVENT_HEADER);
    replace_if_changed(&sketch.join("PinFlowRadio.h"), radio.as_bytes()).map_err(io_err)?;
    replace_if_changed(&sketch.join("PinFlowESPNow.h"), ESP_NOW.as_bytes()).map_err(io_err)?;
    replace_if_changed(&sketch.join("PinFlowBLEClient.h"), BLE_CLIENT.as_bytes()).map_err(io_err)?;
    // The sketch include directory is also passed to library compilation. These
    // adapters let libraries use Client/UDP without loading the real Wi-Fi driver.
    for name in SHIMS {replace_if_changed(&sketch.join(format!("{name}.h")),b"#pragma once\n#include \"PinFlowRadio.h\"\n").map_err(io_err)?;}
    replace_if_changed(&sketch.join("PinFlowPeripherals.c"), format!("{ADAPTER}\n{UART}").as_bytes()).map_err(io_err)?;
    log("Compiling ESP32 simulation firmware…\n");
    compile(&sketch, &build)?;
    if !build.join(FLASH).is_file() || !build.join(MAP).is_file() {
        return Err("Missing simulation image or linker map.".into());
    }
    log(&format!(
        "Firmware compiled in {} ms\n",
        started.elapsed().as_millis()
    ));
    if let Ok(token) = fingerprint(&build, cli, board, source) {
        fs::write(marker, &token).map_err(io_err)?;
        return Ok(token);
    }
    log("Dependency tracking unavailable. Next run will recheck with Arduino CLI.\n");
    Ok(String::new())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_accept_aligned_mailbox_inside_dram() {
        let tmp=tempfile::tempdir().unwrap();
        let file=tmp.path().join(MAP);
        for addr in ["0x3ffae001","0x40000000","0x00000004"]{
            fs::write(&file,format!(" {addr} pf_mailbox")).unwrap();
            assert!(mailbox(&file).is_err());
        }
        fs::write(&file," 0x000000003ffae000 pf_mailbox").unwrap();
        assert_eq!(mailbox(&file).unwrap(),0x3ffae000);
    }
    #[test]
    fn board_paths_are_isolated_and_validated(){
        let base=Path::new("cache");
        assert_ne!(board_path(base,"esp32","espDev").unwrap(),board_path(base,"esp32","espDev2").unwrap());
        for key in ["espDev/../other","nodeMcu","espDev0","espDev01","espDev1","espDev:abc"]{
            assert!(board_path(base,"esp32",key).is_err());
        }
    }
    #[test]
    fn reuse_requires_the_same_inputs_and_successful_image_pair() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path();
        let cli = root.join("cli");
        let lib = root.join("Servo");
        fs::create_dir(&lib).unwrap();
        fs::write(&cli, "test").unwrap();
        let header = lib.join("Servo.h");
        fs::write(&header, "v1").unwrap();
        let run = |board: &str, source: &str, should_build: bool, fail: bool| {
            let mut called = false;
            let result = prepare(
                root,
                &cli,
                board,
                source,
                |_, build| {
                    called = true;
                    if fail {
                        return Err("broken sketch".into());
                    }
                    fs::create_dir_all(build).unwrap();
                    fs::write(
                        build.join("libraries.cache"),
                        serde_json::to_vec(&[&lib]).unwrap(),
                    )
                    .unwrap();
                    fs::write(build.join("build.options.json"), "{}").unwrap();
                    for file in [FLASH, MAP] {
                        fs::write(build.join(file), "artifact").unwrap();
                    }
                    Ok(())
                },
                |_| {},
            );
            assert_eq!(called, should_build);
            assert_eq!(result.is_err(), fail);
        };
        run("esp32", "a", true, false);
        run("esp32", "a", false, false);
        run("nodemcu", "a", true, false);
        run("nodemcu", "b", true, false);
        fs::write(header, "changed header").unwrap();
        run("nodemcu", "b", true, false);
        fs::remove_file(build_dir(root).join(MAP)).unwrap();
        run("nodemcu", "b", true, false);
        run("nodemcu", "bad", true, true);
        run("nodemcu", "b", true, false);
        run("nodemcu", "b", false, false);
    }
}
