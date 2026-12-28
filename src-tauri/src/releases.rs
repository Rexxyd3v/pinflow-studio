use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::sync::Mutex;
use std::time::Duration;

const LATEST: &str = "https://api.github.com/repos/Rexxyd3v/pinflow-studio/releases/latest";
const DOWNLOAD: &str = "https://github.com/Rexxyd3v/pinflow-studio/releases/latest";

fn version(tag: &str) -> Option<[u32; 3]> {
    let mut fields = tag.strip_prefix('v').unwrap_or(tag).split('.');
    let mut result = [0; 3];
    for value in &mut result {
        let part = fields.next()?;
        if !part.bytes().all(|c| c.is_ascii_digit()) {
            return None;
        }
        *value = part.parse().ok()?;
    }
    fields.next().is_none().then_some(result)
}

fn newer(body: &[u8], installed: &str) -> Option<Option<String>> {
    let release: serde_json::Value = serde_json::from_slice(body).ok()?;
    if release["draft"].as_bool()? || release["prerelease"].as_bool()? {
        return Some(None);
    }
    let tag = release["tag_name"].as_str()?;
    Some((version(tag)? > version(installed)?).then(|| tag.to_owned()))
}

fn metadata() -> Result<Vec<u8>, String> {
    let unavailable = "Could not check GitHub releases. Try again later.";
    let client = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("PinFlow-Studio")
        .build()
        .map_err(|_| unavailable)?;
    let response = client
        .get(LATEST)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(|_| unavailable)?;
    let mut body = Vec::new();
    response
        .take(512 * 1024)
        .read_to_end(&mut body)
        .map_err(|_| unavailable)?;
    Ok(body)
}

#[tauri::command]
pub async fn check_release() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        newer(&metadata()?, env!("CARGO_PKG_VERSION"))
            .ok_or_else(|| "Invalid release information.".to_owned())
    })
    .await
    .map_err(|_| "Release check stopped.".to_owned())?
}

const SETUP: &str = "PinFlow-Studio-Setup.exe";
const MAX_BYTES: u64 = 512 * 1024 * 1024;
static INSTALL: Mutex<()> = Mutex::new(());

fn installer(body: &[u8], tag: &str, installed: &str) -> Option<(u64, String)> {
    if newer(body, installed)?? != tag {
        return None;
    }
    let release: serde_json::Value = serde_json::from_slice(body).ok()?;
    let asset = release["assets"]
        .as_array()?
        .iter()
        .find(|a| a["name"] == SETUP)?;
    let size = asset["size"].as_u64()?;
    let digest = asset["digest"].as_str()?.strip_prefix("sha256:")?;
    if !(1..=MAX_BYTES).contains(&size)
        || digest.len() != 64
        || !digest.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return None;
    }
    Some((size, digest.to_ascii_lowercase()))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn verified_copy(
    mut input: impl Read,
    mut file: impl Write,
    size: u64,
    digest: &str,
) -> Result<(), String> {
    let mut hash = Sha256::new();
    let mut buf = [0u8; 65536];
    let mut count = 0;
    loop {
        let n = input.read(&mut buf).map_err(|_| "Download interrupted.")?;
        if n == 0 {
            break;
        }
        count += n as u64;
        if count > size {
            return Err("Unexpected installer length.".into());
        }
        hash.update(&buf[..n]);
        file.write_all(&buf[..n])
            .map_err(|_| "Could not save the installer.")?;
    }
    if count != size || hex(&hash.finalize()) != digest {
        return Err("Installer verification failed.".into());
    }
    Ok(())
}

// An explicit installation click rechecks the exact stable release. The
// renderer supplies neither a path nor a download URL nor a checksum.
#[tauri::command]
pub async fn install_release(tag: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let guard = INSTALL
            .try_lock()
            .map_err(|_| "An update is already in progress.")?;
        let (size, digest) = installer(&metadata()?, &tag, env!("CARGO_PKG_VERSION"))
            .ok_or("The release changed or lacks a verified installer. Check again.")?;
        let client = reqwest::blocking::Client::builder()
            .https_only(true)
            .redirect(reqwest::redirect::Policy::custom(|attempt| {
                let url = attempt.url();
                if attempt.previous().len() < 4
                    && url.scheme() == "https"
                    && url.port().is_none()
                    && matches!(
                        url.host_str(),
                        Some(
                            "release-assets.githubusercontent.com"
                                | "objects.githubusercontent.com"
                        )
                    )
                {
                    attempt.follow()
                } else {
                    attempt.stop()
                }
            }))
            .timeout(Duration::from_secs(300))
            .user_agent("PinFlow-Studio")
            .build()
            .map_err(|_| "Could not start the download.")?;
        let url =
            format!("https://github.com/Rexxyd3v/pinflow-studio/releases/download/{tag}/{SETUP}");
        let response = client
            .get(url)
            .send()
            .map_err(|_| "Could not download the installer.")?;
        if response.status() != reqwest::StatusCode::OK {
            return Err("Installer unavailable.".to_string());
        }
        let temp = tempfile::tempdir().map_err(|_| "Could not create update folder.")?;
        let path = temp.path().join(SETUP);
        let mut file =
            std::fs::File::create_new(&path).map_err(|_| "Could not create installer file.")?;
        verified_copy(response, &mut file, size, &digest)?;
        file.sync_all().map_err(|_| "Could not finish download.")?;
        drop(file);
        let mut setup = std::process::Command::new(&path)
            .current_dir(temp.path())
            .spawn()
            .map_err(|_| "Windows could not launch the installer.")?;
        drop(guard);
        std::thread::spawn(move || {
            let _ = setup.wait();
            drop(temp);
        });
        Ok(())
    })
    .await
    .map_err(|_| "Update interrupted.".to_string())?
}

#[test]
fn install_checks_release_and_file_before_launch() {
    let hash = hex(&Sha256::digest(b"mock"));
    let data = serde_json::json!({"draft":false,"prerelease":false,"tag_name":"v1.0.0",
        "assets":[{"name":SETUP,"size":4,"digest":format!("sha256:{hash}")}]})
    .to_string();
    assert_eq!(
        installer(data.as_bytes(), "v1.0.0", "0.1.0"),
        Some((4, hash.clone()))
    );
    assert!(installer(data.as_bytes(), "v1.0.0", "1.0.0").is_none());
    assert!(installer(data.as_bytes(), "v1.0.1", "0.1.0").is_none());
    assert!(installer(data.replace("sha256:", "").as_bytes(), "v1.0.0", "0.1.0").is_none());
    for input in ["moc", "nope", "mock2", "mock"] {
        assert_eq!(
            verified_copy(input.as_bytes(), Vec::new(), 4, &hash).is_ok(),
            input == "mock"
        );
    }
}

// The release page remains available as a manual alternative.
#[tauri::command]
pub fn view_release() -> Result<(), String> {
    #[cfg(windows)]
    {
        let dir = std::env::var_os("WINDIR").ok_or("Windows folder unavailable")?;
        std::process::Command::new(std::path::PathBuf::from(dir).join("explorer.exe"))
            .arg(DOWNLOAD)
            .spawn()
            .map_err(|e| e.to_string())?;
        Ok(())
    }
    #[cfg(not(windows))]
    Err(DOWNLOAD.to_owned())
}

#[test]
fn stable_releases_only_and_numeric_order() {
    let stable = br#"{"draft":false,"prerelease":false,"tag_name":"v0.10.0"}"#;
    assert_eq!(newer(stable, "0.9.9"), Some(Some("v0.10.0".into())));
    assert_eq!(newer(stable, "0.10.0"), Some(None));
    assert_eq!(newer(stable, "1.0.0"), Some(None));
    assert_eq!(
        newer(br#"{"draft":false,"prerelease":true}"#, "0.1.0"),
        Some(None)
    );
    assert_eq!(newer(br#"{"draft":true}"#, "0.1.0"), Some(None));
    assert_eq!(newer(br#"{"message":"limit reached"}"#, "0.1.0"), None);
    for tag in ["0.2", "v0.2.1-rc1", "v1.0.0.0", "https://example.org/"] {
        assert_eq!(version(tag), None);
    }
}
