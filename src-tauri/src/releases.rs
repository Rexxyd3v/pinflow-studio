mod manifest;
mod transfer;
use manifest::*;
use reqwest::blocking::Client;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};
use tauri::{AppHandle, Manager};
const REPO: &str = "https://github.com/Rexxyd3v/pinflow-studio/releases";
const API: &str = "https://api.github.com/repos/Rexxyd3v/pinflow-studio/releases";
const APP: &str = "pinflow-studio-3d.exe";
const SETUP: &str = "PinFlow-Studio-Setup.exe";
const PACK: &str = "PinFlow.files.gz";
const LIMIT: u64 = 512 * 1024 * 1024;
const VERSION: &str = env!("CARGO_PKG_VERSION");
static LOCK: Mutex<()> = Mutex::new(());
static READY: Mutex<Option<Prepared>> = Mutex::new(None);
fn disk(_: std::io::Error) -> String {
    "Could not write update files. Check permissions and free disk space.".into()
}
fn cache(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "No update directory.")?
        .join("updates");
    fs::create_dir_all(&dir).map_err(disk)?;
    Ok(dir)
}
fn version(s: &str) -> Option<[u32; 4]> {
    let (base, beta) = match s.split_once("-beta.") {
        Some((v, b)) => (v, number(b).filter(|n| *n > 0 && *n < u32::MAX)?),
        None => (s, u32::MAX),
    };
    fn number(s: &str) -> Option<u32> {
        if !s.bytes().all(|c| c.is_ascii_digit()) || s.len() > 1 && s.starts_with('0') {
            return None;
        }
        s.parse().ok()
    }
    let mut it = base.split('.');
    let result = [
        number(it.next()?)?,
        number(it.next()?)?,
        number(it.next()?)?,
        beta,
    ];
    it.next().is_none().then_some(result)
}
fn target(tag: &str) -> Option<[u32; 4]> {
    let current = version(VERSION)?;
    version(tag.strip_prefix('v')?).filter(|v| *v > current)
}

#[derive(serde::Serialize, PartialEq, Debug)]
pub struct Release {
    tag: String,
    notes: String,
    size: u64,
}
fn candidate(r: &serde_json::Value, beta: bool, current: [u32; 4]) -> Option<Release> {
    let tag = r["tag_name"].as_str()?;
    let ver = version(tag.strip_prefix('v')?)?;
    if ver <= current
        || r["draft"].as_bool()?
        || (!beta && (r["prerelease"].as_bool()? || ver[3] != u32::MAX))
    {
        return None;
    }
    let assets = r["assets"].as_array()?;
    let size = assets.iter().find(|a| a["name"] == SETUP)?["size"].as_u64()?;
    Some(Release {
        tag: tag.into(),
        notes: r["body"]
            .as_str()
            .unwrap_or("")
            .chars()
            .take(5000)
            .collect(),
        size,
    })
}
#[tauri::command]
pub async fn check_release(beta: bool) -> Result<Option<Release>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = if beta { "?per_page=50" } else { "/latest" };
        let data = transfer::get(
            &transfer::client()?,
            &format!("{API}{path}"),
            2 * 1024 * 1024,
        )?;
        let r: serde_json::Value =
            serde_json::from_slice(&data).map_err(|_| "Invalid release information.")?;
        let current = version(VERSION).ok_or("Invalid app version.")?;
        let list = if beta {
            r.as_array().ok_or("Invalid release list.")?.as_slice()
        } else {
            std::slice::from_ref(&r)
        };
        Ok(list
            .iter()
            .filter_map(|r| candidate(r, beta, current))
            .max_by_key(|r| target(&r.tag)))
    })
    .await
    .map_err(|_| "Update check stopped.")?
}

struct Prepared {
    plan: Manifest,
    dir: PathBuf,
    exe: PathBuf,
    full: bool,
    changed: Vec<usize>,
}
#[derive(serde::Serialize, Clone)]
pub struct Progress {
    done: u64,
    total: u64,
    speed: u64,
    phase: String,
}
fn clean(dir: &Path, keep: &str) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let name = entry.file_name();
            let name = name.to_string_lossy();
            if name != keep
                && name.strip_prefix('v').and_then(version).is_some()
                && entry.file_type().is_ok_and(|t| t.is_dir())
                && !entry.path().join("pending").exists()
            {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
    }
}
#[tauri::command]
pub async fn download_release(
    app: AppHandle,
    tag: String,
    progress: tauri::ipc::Channel<Progress>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = LOCK.try_lock().map_err(|_| "An update is in progress.")?;
        if target(&tag).is_none() {
            return Err("Invalid version.".into());
        }
        let base = cache(&app)?;
        let dir = base.join(&tag);
        if dir.join("pending").exists() {
            return Err("An update is already being applied. Check the recovery folder.".into());
        }
        let client = transfer::client()?;
        let url = format!("{REPO}/download/{tag}");
        let data = transfer::get(&client, &format!("{url}/PinFlow.update.json"), 1024 * 1024)?;
        let sig = transfer::get(&client, &format!("{url}/PinFlow.update.sig"), 384)?;
        let plan = Manifest::read(&tag, &data, &sig)?;
        *READY.lock().unwrap() = None;
        clean(&base, &tag);
        fs::create_dir_all(&dir).map_err(disk)?;
        let exe = std::env::current_exe().map_err(disk)?;
        let stage = transfer::prepare(&client, plan, dir, exe, |p| {
            let _ = progress.send(p);
        })?;
        *READY.lock().unwrap() = Some(stage);
        Ok(())
    })
    .await
    .map_err(|_| "Download stopped.")?
}

#[derive(serde::Serialize)]
struct Item {
    name: String,
    source: String,
    hash: String,
}
fn apply(p: &Prepared) -> Result<(), String> {
    use std::process::Command;
    if p.dir.join("pending").exists() {
        return Err("Another update is pending.".into());
    }
    let root = p.exe.parent().ok_or("Missing install directory.")?;
    let mut files = Vec::new();
    if p.full {
        if !matches_file(&p.dir.join(SETUP), p.plan.setup.size, &p.plan.setup.hash) {
            return Err("Invalid installer.".into());
        }
    } else {
        for &i in &p.changed {
            let entry = &p.plan.files[i];
            let source = format!("{i}.ready");
            if !matches_file(&p.dir.join(&source), entry.size, &entry.hash) {
                return Err("Download changed. Retry the update.".into());
            }
            files.push(Item {
                name: if i == 0 {
                    p.exe.file_name().unwrap().to_string_lossy().into()
                } else {
                    entry.name.clone()
                },
                source,
                hash: entry.hash.clone(),
            })
        }
    }
    let info = serde_json::json!({"files":files,"target":p.exe,"pid":std::process::id(),
        "version":&p.plan.tag[1..],"previous":VERSION,
        "setup":if p.full{&p.plan.setup.hash}else{""},"binary":p.plan.files[0].hash});
    fs::write(p.dir.join("plan.json"), info.to_string()).map_err(disk)?;
    // Use the system host, with a fixed embedded program. Paths and names are data.
    let shell = PathBuf::from(std::env::var_os("SystemRoot").ok_or("Missing Windows directory.")?)
        .join("System32/WindowsPowerShell/v1.0/powershell.exe");
    let mut cmd = Command::new(shell);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .current_dir(root)
        .env("PINFLOW_STAGE", &p.dir)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            include_str!("releases/apply.ps1"),
        ])
        .spawn()
        .map_err(|_| "Could not start the update helper.")?;
    for _ in 0..100 {
        if child.try_wait().map_err(disk)?.is_some() {
            return Err("Windows could not start the update helper.".into());
        }
        if p.dir.join("pending").is_file() {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(100));
    }
    let _ = child.kill();
    Err("Update helper did not start. Please try again.".into())
}
#[tauri::command]
pub async fn install_release(app: AppHandle, tag: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = LOCK.try_lock().map_err(|_| "An update is in progress.")?;
        let hardware = app.state::<crate::Hardware>();
        let _guard = hardware.start()?;
        let mut ready = READY.lock().unwrap();
        let p = ready
            .as_ref()
            .filter(|p| p.plan.tag == tag)
            .ok_or("Download the update again.")?;
        apply(p)?;
        *ready = None;
        app.exit(0);
        Ok(())
    })
    .await
    .map_err(|_| "Update stopped.")?
}

// The renderer confirms a successful startup before the helper discards its backup.
#[tauri::command]
pub fn release_started(app: AppHandle) -> Result<Option<String>, String> {
    let dir = cache(&app)?;
    let stage = dir.join(format!("v{VERSION}"));
    if stage.join("pending").exists() {
        fs::write(stage.join("healthy"), std::process::id().to_string()).map_err(disk)?;
    }
    let report = dir.join("failure.txt");
    if let Ok(error) = fs::read_to_string(&report) {
        let _ = fs::remove_file(report);
        return Ok(Some(error));
    }
    Ok(None)
}

#[tauri::command]
pub fn view_release(tag: String) -> Result<(), String> {
    target(&tag).ok_or("Invalid version.")?;
    let link = format!("{REPO}/tag/{tag}");
    std::process::Command::new(
        PathBuf::from(std::env::var_os("WINDIR").ok_or("Missing Windows directory.")?)
            .join("explorer.exe"),
    )
    .arg(link)
    .spawn()
    .map_err(|_| "Could not open the release page.")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn channels() {
        let old = version("0.2.1").unwrap();
        let mut r = serde_json::json!({"draft":false,"tag_name":"v0.10.0-beta.2","prerelease":true,"assets":[{"name":SETUP,"size":200}]});
        assert!(candidate(&r, false, old).is_none());
        assert!(candidate(&r, true, old).is_some());
        assert!(version("0.10.0-beta.2") < version("0.10.0-beta.12"));
        assert!(version("0.10.0-beta.12") < version("0.10.0"));
        r["draft"] = true.into();
        assert!(candidate(&r, true, old).is_none());
        for bad in [
            "../1",
            "0.02.0",
            "2.0",
            "0.2.1-rc.1",
            "0.2.1-beta.0",
            "1.2.3.4",
        ] {
            assert!(version(bad).is_none())
        }
    }
    #[test]
    fn cleanup_keeps_pending_and_other_files() {
        let dir = tempfile::tempdir().unwrap();
        for n in ["v0.2.0", "v0.3.0", "v0.2.1", "other"] {
            fs::create_dir(dir.path().join(n)).unwrap()
        }
        fs::write(dir.path().join("v0.3.0/pending"), "").unwrap();
        clean(dir.path(), "v0.2.1");
        assert!(!dir.path().join("v0.2.0").exists());
        for n in ["v0.3.0", "v0.2.1", "other"] {
            assert!(dir.path().join(n).exists())
        }
    }
}
