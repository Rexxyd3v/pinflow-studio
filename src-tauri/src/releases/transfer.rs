use super::*;
use reqwest::{
    header::{CONTENT_RANGE, RANGE},
    StatusCode,
};
use std::{
    io::{Read, Seek, SeekFrom, Write},
    time::Instant,
};

const NETWORK: &str = "GitHub download interrupted. Retry to resume.";
const NO_RANGE: &str = "This network does not support partial downloads.";
pub fn client() -> Result<Client, String> {
    Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(300))
        .user_agent("PinFlow-Studio")
        .redirect(reqwest::redirect::Policy::custom(|a| {
            if a.previous().len() < 4
                && a.url().scheme() == "https"
                && a.url().port().is_none()
                && matches!(
                    a.url().host_str(),
                    Some("release-assets.githubusercontent.com" | "objects.githubusercontent.com")
                )
            {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()
        .map_err(|_| NETWORK.into())
}
pub fn get(client: &Client, url: &str, limit: u64) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    let r = client
        .get(url)
        .timeout(Duration::from_secs(20))
        .send()
        .map_err(|_| NETWORK)?;
    if !r.status().is_success() {
        return Err(format!(
            "Release unavailable (HTTP {}). Try again later.",
            r.status().as_u16()
        ));
    }
    r.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| NETWORK)?;
    if bytes.len() as u64 > limit {
        return Err("Invalid release metadata size.".into());
    }
    Ok(bytes)
}

struct Meter<F> {
    notify: F,
    total: u64,
    done: u64,
    last: Instant,
    bytes: u64,
}
impl<F: Fn(Progress)> Meter<F> {
    fn report(&mut self, phase: &str) {
        let elapsed = self.last.elapsed().as_secs_f64();
        let speed = (self.bytes as f64 / elapsed.max(0.1)) as u64;
        (self.notify)(Progress {
            phase: phase.into(),
            total: self.total,
            done: self.done,
            speed,
        });
        self.last = Instant::now();
        self.bytes = 0;
    }
    fn fetch(
        &mut self,
        client: &Client,
        url: &str,
        path: &Path,
        offset: u64,
        len: u64,
        total: u64,
    ) -> Result<(), String> {
        let mut file = fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(path)
            .map_err(disk)?;
        let mut saved = file.metadata().map_err(disk)?.len();
        if saved > len {
            file.set_len(0).map_err(disk)?;
            saved = 0
        }
        self.done += saved;
        self.report("Downloading");
        if saved == len {
            return Ok(());
        }
        let start = offset + saved;
        let end = offset + len - 1;
        let mut req = client.get(url);
        if start != 0 || end + 1 != total {
            req = req.header(RANGE, format!("bytes={start}-{end}"))
        }
        let mut r = req.send().map_err(|_| NETWORK)?;
        match r.status() {
            StatusCode::PARTIAL_CONTENT => {
                if r.headers().get(CONTENT_RANGE).and_then(|h| h.to_str().ok())
                    != Some(format!("bytes {start}-{end}/{total}").as_str())
                {
                    return Err("Invalid download range.".into());
                }
            }
            StatusCode::OK if len == total => {
                file.set_len(0).map_err(disk)?;
                self.done -= saved;
                saved = 0;
            }
            StatusCode::OK => return Err(NO_RANGE.into()),
            _ => return Err(NETWORK.into()),
        }
        file.seek(SeekFrom::Start(saved)).map_err(disk)?;
        let mut buf = [0; 65536];
        while saved < len {
            let count = buf.len().min((len - saved) as usize);
            let n = r.read(&mut buf[..count]).map_err(|_| NETWORK)?;
            if n == 0 {
                return Err(NETWORK.into());
            }
            file.write_all(&buf[..n]).map_err(disk)?;
            saved += n as u64;
            self.done += n as u64;
            self.bytes += n as u64;
            if self.last.elapsed() >= Duration::from_millis(250) {
                self.report("Downloading")
            }
        }
        file.sync_all().map_err(disk)?;
        self.report("Verifying");
        Ok(())
    }
}
fn groups(changes: &[usize]) -> Vec<Vec<usize>> {
    let mut batches: Vec<Vec<usize>> = Vec::new();
    for &i in changes {
        if batches
            .last()
            .and_then(|b| b.last())
            .is_some_and(|prev| *prev + 1 == i)
        {
            batches.last_mut().unwrap().push(i)
        } else {
            batches.push(vec![i])
        }
    }
    batches
}
pub fn prepare(
    client: &Client,
    plan: Manifest,
    dir: PathBuf,
    exe: PathBuf,
    notify: impl Fn(Progress),
) -> Result<Prepared, String> {
    let root = exe.parent().ok_or("Unknown app location.")?;
    let installed =
        exe.file_name().is_some_and(|n| n == APP) && root.join("uninstall.exe").is_file();
    let mut changed = vec![0];
    if installed {
        for (i, f) in plan.files.iter().enumerate().skip(1) {
            if !matches_file(&root.join(&f.name), f.size, &f.hash) {
                changed.push(i)
            }
        }
    }
    let url = format!("{REPO}/download/{}", plan.tag);
    let missing = changed
        .iter()
        .copied()
        .filter(|&i| {
            let f = &plan.files[i];
            !matches_file(&dir.join(format!("{i}.ready")), f.size, &f.hash)
        })
        .collect::<Vec<_>>();
    let total = missing.iter().map(|&i| plan.files[i].length).sum();
    let mut meter = Meter {
        notify,
        total,
        done: 0,
        last: Instant::now(),
        bytes: 0,
    };
    let last = plan.files.last().unwrap();
    let size = last.offset + last.length;
    let mut full = installed && total >= plan.setup.size;
    if !full {
        for batch in groups(&missing) {
            let first = &plan.files[batch[0]];
            let length = batch.iter().map(|&i| plan.files[i].length).sum();
            let path = dir.join(format!("{}-{length}-{}.partial", first.offset, first.hash));
            if let Err(error) = meter.fetch(
                client,
                &format!("{url}/{PACK}"),
                &path,
                first.offset,
                length,
                size,
            ) {
                if installed && error == NO_RANGE {
                    full = true;
                    break;
                }
                return Err(error);
            }
            let mut file = fs::File::open(&path).map_err(disk)?;
            for i in batch {
                let entry = &plan.files[i];
                file.seek(SeekFrom::Start(entry.offset - first.offset))
                    .map_err(disk)?;
                let part = dir.join(format!("{i}.ready"));
                if let Err(e) = unpack((&mut file).take(entry.length), &part, entry) {
                    drop(file);
                    let _ = fs::remove_file(path);
                    return Err(e);
                }
            }
            drop(file);
            let _ = fs::remove_file(path);
        }
    }
    if full {
        meter.done = 0;
        meter.total = plan.setup.size;
        let path = dir.join(SETUP);
        meter.fetch(
            client,
            &format!("{url}/{SETUP}"),
            &path,
            0,
            plan.setup.size,
            plan.setup.size,
        )?;
        if !matches_file(&path, plan.setup.size, &plan.setup.hash) {
            let _ = fs::remove_file(path);
            return Err("Installer signature or hash mismatch.".into());
        }
    }
    meter.report("Verified");
    Ok(Prepared {
        plan,
        dir,
        exe,
        full,
        changed,
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ranges_exclude_unchanged_files() {
        assert_eq!(groups(&[0, 3, 4, 7]), vec![vec![0], vec![3, 4], vec![7]]);
        assert!(groups(&[]).is_empty());
    }
    #[test]
    fn resumes_verified_byte_range() {
        use std::net::TcpListener;
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", server.local_addr().unwrap());
        let join = std::thread::spawn(move || {
            let (mut s, _) = server.accept().unwrap();
            let mut buf = [0; 1024];
            let n = s.read(&mut buf).unwrap();
            assert!(String::from_utf8_lossy(&buf[..n])
                .to_lowercase()
                .contains("range: bytes=12-15"));
            write!(s,"HTTP/1.1 206 Partial Content\r\nContent-Range: bytes 12-15/30\r\nContent-Length: 4\r\n\r\ncdef").unwrap();
        });
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("part");
        fs::write(&path, b"ab").unwrap();
        let mut m = Meter {
            notify: |_| {},
            total: 6,
            done: 0,
            last: Instant::now(),
            bytes: 0,
        };
        m.fetch(
            &Client::builder().no_proxy().build().unwrap(),
            &url,
            &path,
            10,
            6,
            30,
        )
        .unwrap();
        join.join().unwrap();
        assert_eq!(fs::read(path).unwrap(), b"abcdef");
        assert_eq!(m.done, 6);
    }
}
