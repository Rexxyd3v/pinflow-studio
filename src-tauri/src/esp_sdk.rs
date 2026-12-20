//! Persistent, hardware-only Arduino CLI workspace. CLI owns includes.cache,
//! libraries.cache, the .d files and object reuse. Never upload from this folder.
use crate::{compiler, esp_cache};
use serde::{Deserialize, Serialize};
use std::{
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

const DEFAULTS: &[&[&str]] = &[
    &["WiFi.h", "WebServer.h"],
    &["BluetoothSerial.h"],
    &["Wire.h"],
    &["SPI.h"],
];
const PROFILE_FILES: &[&str] = &[
    "libraries",
    "includes.cache",
    "libraries.cache",
    "index.json",
];

fn profile_key(headers: &[String]) -> String {
    let mut h = DefaultHasher::new();
    headers.hash(&mut h);
    format!("{:016x}", h.finish())
}

#[derive(Serialize, Deserialize)]
struct Index {
    deps: u64,
    headers: Vec<String>,
}

pub struct Workspace {
    _lock: fs::File,
    pub root: PathBuf,
    pub sketch: PathBuf,
    pub build: PathBuf,
}

impl Workspace {
    // The simulation owner lock keeps this directory private to this app.
    pub fn simulation(root: &Path) -> io::Result<Self> {
        fs::create_dir_all(root)?;
        let lock = fs::OpenOptions::new().create(true).truncate(false).read(true)
            .write(true).open(root.join("compile.lock"))?;
        lock.try_lock().map_err(io::Error::from)?;
        Ok(Self { _lock: lock, root: root.into(), sketch: root.join("Simulation"), build: esp_cache::build_dir(root) })
    }

    pub fn open(base: &Path, fqbn: &str, version: &str, cli: &Path) -> io::Result<Self> {
        let mut key = DefaultHasher::new();
        (fqbn, version, cli, fs::metadata(cli)?.modified()?).hash(&mut key);
        let root = base
            .join("esp-hardware-v1")
            .join(format!("{:016x}", key.finish()));
        cleanup(base, &root);
        let sketch = root.join("PinFlowSketch");
        fs::create_dir_all(&sketch)?;
        let lock = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(root.join("compile.lock"))?;
        lock.try_lock().map_err(io::Error::from)?;
        fs::write(root.join("last-used"), b"")?;
        let build=crate::native_cache::locate(cli,&root,&sketch,fqbn).unwrap_or_else(|_|root.join("build"));
        let workspace=Self {
            _lock: lock,
            sketch,
            build,
            root,
        };
        let _=crate::sdk_bundle::import(&workspace,cli,version);
        Ok(workspace)
    }

    fn profile(&self, headers: &[String]) -> PathBuf {
        self.root.join("profiles").join(profile_key(headers))
    }

    fn read_index(path: &Path) -> Option<Index> {
        serde_json::from_slice(&fs::read(path.join("index.json")).ok()?).ok()
    }

    pub fn store(&self, cli: &Path, headers: Vec<String>) -> io::Result<()> {
        let deps = esp_cache::dependencies(&self.build, cli)?;
        let index = Index { deps, headers };
        fs::write(self.build.join("index.json"), serde_json::to_vec(&index)?)
    }

    pub fn mark_build(&self) -> io::Result<()> {
        if !self.root.join("preparing").exists() {
            let stamp=if Self::read_index(&self.build).is_some() {self.core_stamp().unwrap_or_default()}else{Vec::new()};
            fs::write(self.root.join("preparing"), stamp)?;
        }
        Ok(())
    }

    // Only carry forward a complete core from a previously successful build.
    // Interrupted first builds still go through the CLI's clean recovery path.
    fn core_stamp(&self) -> io::Result<Vec<u8>> {
        let meta = fs::metadata(self.build.join("core/core.a"))?;
        Ok(format!("{}:{:?}", meta.len(), meta.modified()?).into_bytes())
    }

    fn recover(&self) -> io::Result<()> {
        let marker = self.root.join("preparing");
        if !marker.exists() {
            return Ok(());
        }
        let saved = fs::read(&marker)?;
        if saved.is_empty() || self.core_stamp().ok().as_ref() != Some(&saved) {
            return Ok(());
        }
        let stale = tempfile::tempdir_in(&self.root)?;
        for name in PROFILE_FILES.iter().copied().chain(["sketch"]) {
            let path = self.build.join(name);
            if path.exists() {
                fs::rename(path, stale.path().join(name))?;
            }
        }
        fs::remove_file(marker)
    }

    // The CLI drops unused libraries on a change of include graph. Park the
    // library objects and its own discovery index together. They must return
    // to the same absolute build path (embedded in the compiler's depfiles).
    // Never park project source, linked firmware, or the shared core here.
    pub fn select(&self, headers: &[String]) -> io::Result<()> {
        self.recover()?;
        if self.root.join("preparing").exists() {
            return Ok(());
        }
        fs::create_dir_all(&self.build)?;
        let next = self.profile(headers);
        if let Some(old) = Self::read_index(&self.build) {
            if old.headers == headers {
                return Ok(());
            }
            let saved = self.profile(&old.headers);
            let parent = self.root.join("profiles");
            fs::create_dir_all(&parent)?;
            if !saved.exists() && fs::read_dir(&parent)?.count() < 8 {
                let stage = tempfile::tempdir_in(&parent)?;
                fs::copy(
                    self.build.join("build.options.json"),
                    stage.path().join("build.options.json"),
                )?;
                for name in PROFILE_FILES {
                    let src = self.build.join(name);
                    if src.exists() {
                        fs::rename(src, stage.path().join(name))?;
                    }
                }
                fs::rename(stage.path(), saved)?;
            }
        }
        // An interrupted or failed build is never cached as a successful profile.
        if next.exists() {
            let stale = tempfile::tempdir_in(&self.root)?;
            for name in PROFILE_FILES {
                let dest = self.build.join(name);
                if dest.exists() {
                    fs::rename(&dest, stale.path().join(name))?;
                }
                let src = next.join(name);
                if src.exists() {
                    fs::rename(src, dest)?;
                }
            }
            fs::remove_file(next.join("build.options.json"))?;
            fs::remove_dir(next)?;
        }
        Ok(())
    }

    pub fn stage(&self, bytes: &[u8]) -> io::Result<()> {
        esp_cache::replace_if_changed(&self.sketch.join("PinFlowSketch.ino"), bytes)
    }

    pub fn native_cache(&self)->bool{self.build.starts_with(self.root.join("cli-cache"))}
    pub fn seed_core(&self,cli:&Path,headers:&[String],fqbn:&str){
        let current=Self::read_index(&self.build).map(|i|i.headers).unwrap_or_else(||headers.to_vec());
        if self.native_cache()&&self.indexed(cli,&current){let _=crate::native_cache::seed(&self.root,&self.build,fqbn);}
    }

    pub fn indexed(&self, cli: &Path, headers: &[String]) -> bool {
        if self.root.join("preparing").exists() || !self.build.join("core/core.a").is_file() {
            return false;
        }
        [&self.build, &self.profile(headers)].iter().any(|dir| {
            dir.join("includes.cache").is_file()
                && Self::read_index(dir).is_some_and(|index| {
                    index.headers == headers
                        && esp_cache::dependencies(dir, cli).ok() == Some(index.deps)
                })
        })
    }

    pub fn prepare(
        &self,
        cli: &Path,
        fqbn: &str,
        requested: Option<Vec<String>>,
    ) -> Result<String, String> {
        if compiler::waiting() {
            return Ok("interrupted".into());
        }
        let Some(headers) = requested else {
            for libs in DEFAULTS {
                let result = self.prepare(
                    cli,
                    fqbn,
                    Some(libs.iter().map(|h| h.to_string()).collect()),
                )?;
                if result != "ready" {
                    return Ok(result);
                }
            }
            return Ok("ready".into());
        };
        self.recover().map_err(|e| e.to_string())?;
        if self.indexed(cli, &headers) {
            return Ok("ready".into());
        }
        let sketch = seed(&headers).ok_or("Unsupported include list")?;
        let core =
            if Self::read_index(&self.build).is_some() && !self.root.join("preparing").exists() {
                self.core_stamp().unwrap_or_default()
            } else {
                Vec::new()
            };
        self.select(&headers).map_err(|e| e.to_string())?;
        self.stage(sketch.as_bytes()).map_err(|e| e.to_string())?;
        self.seed_core(cli,&headers,fqbn);
        let mut cmd = if self.native_cache(){crate::native_cache::command(cli,&self.root)}else{Command::new(cli)};
        cmd.args([
            "compile",
            "--jobs",
            &compiler::jobs(true),
            "--fqbn",
            fqbn,
        ])
        .arg(&self.sketch)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
        if !self.native_cache(){cmd.arg("--build-path").arg(&self.build);}
        let marker = self.root.join("preparing");
        if marker.exists() {
            cmd.arg("--clean");
        }
        let _ = fs::remove_file(self.build.join("index.json"));
        fs::write(&marker, core).map_err(|e| e.to_string())?;
        let Some(status) = compiler::run_idle(&mut cmd, &headers).map_err(|e| e.to_string())?
        else {
            return Ok("interrupted".into());
        };
        fs::remove_file(marker).map_err(|e| e.to_string())?;
        if !status.success() {
            return Ok("unavailable".into());
        }
        self.store(cli, headers).map_err(|e| e.to_string())?;
        Ok("ready".into())
    }
}

// Only obsolete PinFlow workspaces are eligible. Active workspaces and
// filesystem links are left alone. Each deletion is confined to this cache.
fn cleanup(base: &Path, current: &Path) {
    static LAST: std::sync::Mutex<Option<std::time::Instant>> = std::sync::Mutex::new(None);
    let Ok(mut last) = LAST.try_lock() else { return };
    if last.is_some_and(|t| t.elapsed().as_secs() < 3600) { return; }
    *last = Some(std::time::Instant::now());
    cleanup_entries(base,current);
}

fn cleanup_entries(base: &Path, current: &Path) {
    let Ok(entries) = fs::read_dir(base.join("esp-hardware-v1")) else {return};
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().into_owned();
        if path == current || name.len()!=16 || !name.bytes().all(|b| b.is_ascii_hexdigit())
            || !entry.file_type().is_ok_and(|ty| ty.is_dir()) {continue;}
        let old = fs::metadata(path.join("last-used")).and_then(|m|m.modified())
            .ok().and_then(|t| t.elapsed().ok()).is_some_and(|t| t.as_secs()>30*86400);
        if !old {continue;}
        let Ok(lock) = fs::OpenOptions::new().read(true).write(true).open(path.join("compile.lock")) else {continue};
        if lock.try_lock().is_err() {continue;}
        // Keep the lock file and directory for Windows open-handle semantics.
        if let Ok(items)=fs::read_dir(&path) {
            for item in items.flatten() {
                if item.file_name()=="compile.lock" {continue;}
                if let Ok(ty)=item.file_type() {
                    if ty.is_dir() {let _=fs::remove_dir_all(item.path());}
                    else if ty.is_file() {let _=fs::remove_file(item.path());}
                }
            }
        }
    }
}

#[cfg(test)]
mod maintenance_tests {
    use super::*;
    #[test]
    fn cleanup_preserves_current_locked_recent_and_unrelated_directories() {
        let tmp=tempfile::tempdir().unwrap();
        let root=tmp.path().join("esp-hardware-v1");
        let names=["1111111111111111","2222222222222222","3333333333333333","4444444444444444","user-files"];
        for name in names {
            let dir=root.join(name);
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join("data"),"cached").unwrap();
            fs::write(dir.join("compile.lock"),"").unwrap();
            let used=fs::File::create(dir.join("last-used")).unwrap();
            if name!="4444444444444444"{
                used.set_modified(std::time::SystemTime::now()-std::time::Duration::from_secs(31*86400)).unwrap();
            }
        }
        let locked=fs::OpenOptions::new().read(true).write(true).open(root.join(names[2]).join("compile.lock")).unwrap();
        locked.try_lock().unwrap();
        cleanup_entries(tmp.path(),&root.join(names[0]));
        assert!(!root.join(names[1]).join("data").exists());
        for name in [names[0],names[2],names[3],names[4]]{
            assert!(root.join(name).join("data").exists());
        }
    }
}

// Speculation is confined to simple Arduino includes. Arbitrary C++, macros,
// local paths and conditional includes still use the real foreground build.
fn seed(headers: &[String]) -> Option<String> {
    if headers.len() > 64 {
        return None;
    }
    let mut source = String::new();
    for h in headers {
        if h.len() > 150
            || !(h.ends_with(".h") || h.ends_with(".hpp"))
            || h.split('/').any(|p| p.is_empty() || p.starts_with('.'))
            || !h
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"_./-+".contains(&b))
        {
            return None;
        }
        source.push_str(&format!("#include <{h}>\n"));
    }
    source.push_str("void setup() {}\nvoid loop() {}\n");
    Some(source)
}

pub fn headers(source: &str) -> Vec<String> {
    let mut headers = vec![];
    for line in source.lines() {
        if let Some(include) = line
            .trim_start()
            .strip_prefix('#')
            .and_then(|v| v.trim_start().strip_prefix("include"))
        {
            let text = include.trim_start();
            if let Some((_, tail)) = text.split_once(['<', '"']) {
                if let Some((name, _)) = tail.split_once(['>', '"']) {
                    let name = name.to_string();
                    if !headers.contains(&name) {
                        headers.push(name);
                    }
                }
            }
        }
    }
    headers
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn sdk_seed_never_includes_user_code() {
        let source="#include <WiFi.h>\n# include \"Custom/Display.hpp\"\n#include <WiFi.h>\nvoid loop(){ blink(); }";
        let hs = headers(source);
        assert_eq!(hs, ["WiFi.h", "Custom/Display.hpp"]);
        assert!(!seed(&hs).unwrap().contains("blink"));
        for bad in [
            "../file.h",
            "C:/test.h",
            "Test.h>\n#error bad\n//.h",
            "/test.h",
        ] {
            assert!(seed(&[bad.into()]).is_none());
        }
    }
    #[test]
    fn switching_projects_preserves_separate_dependency_indexes_and_shared_core() {
        let dir = tempfile::tempdir().unwrap();
        let cli = dir.path().join("cli");
        fs::write(&cli, "tool").unwrap();
        let ws = Workspace::open(dir.path(), "esp32:esp32:esp32", "3", &cli).unwrap();
        let dep = dir.path().join("lib");
        fs::create_dir(&dep).unwrap();
        let header = dep.join("Sensor.h");
        fs::write(&header, "initial").unwrap();
        fs::create_dir_all(ws.build.join("core")).unwrap();
        fs::write(ws.build.join("core/core.a"), "core").unwrap();
        let wifi = vec!["WiFi.h".to_string(), "WebServer.h".to_string()];
        let other = vec!["BluetoothSerial.h".to_string()];
        for headers in [&wifi, &other] {
            ws.select(headers).unwrap();
            fs::write(ws.build.join("build.options.json"), "{}").unwrap();
            fs::write(ws.build.join("includes.cache"), &headers[0]).unwrap();
            fs::write(
                ws.build.join("libraries.cache"),
                serde_json::to_vec(&[&dep]).unwrap(),
            )
            .unwrap();
            fs::create_dir_all(ws.build.join("libraries")).unwrap();
            fs::write(ws.build.join("libraries/lib.o"), &headers[0]).unwrap();
            ws.store(&cli, headers.clone()).unwrap();
        }
        assert!(ws.indexed(&cli, &wifi));
        assert!(!ws.indexed(&cli, &["WiFi.h".to_string()]));
        for profile in [&wifi, &other, &wifi] {
            ws.select(profile).unwrap();
            assert!(ws.indexed(&cli, profile));
            assert_eq!(
                fs::read_to_string(ws.build.join("libraries/lib.o")).unwrap(),
                profile[0]
            );
        }
        fs::write(&header, "new version").unwrap();
        assert!(!ws.indexed(&cli, &wifi));
        assert!(!ws.indexed(&cli, &other));
    }
    #[test]
    fn interrupted_build_keeps_only_a_known_complete_unchanged_core() {
        let dir = tempfile::tempdir().unwrap();
        let cli = dir.path().join("cli");
        fs::write(&cli, "tool").unwrap();
        let ws = Workspace::open(dir.path(), "esp32:esp32:esp32", "3", &cli).unwrap();
        let marker = ws.root.join("preparing");
        let core = ws.build.join("core/core.a");
        fs::create_dir_all(core.parent().unwrap()).unwrap();
        fs::write(&core, "good").unwrap();
        fs::write(&marker, ws.core_stamp().unwrap()).unwrap();
        fs::write(ws.build.join("includes.cache"), "partial").unwrap();
        ws.select(&[]).unwrap();
        assert!(!marker.exists());
        assert!(!ws.build.join("includes.cache").exists());
        assert_eq!(fs::read_to_string(&core).unwrap(), "good");
        fs::write(&marker, ws.core_stamp().unwrap()).unwrap();
        fs::write(&core, "partial").unwrap();
        ws.select(&[]).unwrap();
        assert!(marker.exists());
    }

    #[test]
    fn lock_and_toolchain_isolation() {
        let dir = tempfile::tempdir().unwrap();
        let cli = dir.path().join("cli");
        fs::write(&cli, "test").unwrap();
        let open = |version| Workspace::open(dir.path(), "esp32:esp32:esp32", version, &cli);
        let current = open("3.3.12").unwrap();
        assert!(open("3.3.12").is_err());
        assert_ne!(current.root, open("3.3.13").unwrap().root);
        drop(current);
        assert!(open("3.3.12").is_ok());
    }
}
