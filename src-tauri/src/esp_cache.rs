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
const ADAPTER: &str = include_str!("../../scripts/esp32-peripherals.c");
pub const FLASH: &str = "Simulation.ino.merged.bin";
pub const MAP: &str = "Simulation.ino.map";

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
    for dir in libs {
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
            for dir in paths.split(',').filter(|s| !s.is_empty()) {
                let root = Path::new(dir);
                if root.is_dir() {
                    stamp(root, &mut h)?;
                }
                if key == "hardwareFolders" {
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

fn fingerprint(build: &Path, cli: &Path, board: &str, source: &str) -> io::Result<String> {
    let mut h = DefaultHasher::new();
    ("v2", FQBN, ADAPTER, RADIO, board, source, dependencies(build, cli)?).hash(&mut h);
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
    let build = root.join("build");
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
    // A failed or interrupted compile must never make a partial image bootable.
    fs::write(&marker, b"").map_err(io_err)?;
    replace_if_changed(&sketch.join("Simulation.ino"), source.as_bytes()).map_err(io_err)?;
    replace_if_changed(&sketch.join("PinFlowRadio.h"), RADIO.as_bytes()).map_err(io_err)?;
    replace_if_changed(&sketch.join("PinFlowPeripherals.c"), ADAPTER.as_bytes()).map_err(io_err)?;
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
        fs::remove_file(root.join("build").join(MAP)).unwrap();
        run("nodemcu", "b", true, false);
        run("nodemcu", "bad", true, true);
        run("nodemcu", "b", true, false);
        run("nodemcu", "b", false, false);
    }
}
