use super::*;
use sha2::{Digest, Sha256};
use std::io::{self, Read};

#[derive(serde::Deserialize, Clone)]
pub struct Manifest {
    pub tag: String,
    pub setup: Setup,
    pub files: Vec<Member>,
}
#[derive(serde::Deserialize, Clone)]
pub struct Setup {
    pub size: u64,
    pub hash: String,
}
#[derive(serde::Deserialize, Clone)]
pub struct Member {
    pub name: String,
    pub offset: u64,
    pub length: u64,
    pub size: u64,
    pub hash: String,
}
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|v| format!("{v:02x}")).collect()
}
pub fn matches_file(path: &Path, size: u64, hash: &str) -> bool {
    let Ok(mut file) = fs::File::open(path) else {
        return false;
    };
    if file.metadata().map(|m| m.len()).ok() != Some(size) {
        return false;
    }
    let mut h = Sha256::new();
    let mut buf = [0; 65536];
    loop {
        match file.read(&mut buf) {
            Ok(0) => return hex(&h.finalize()) == hash,
            Ok(n) => h.update(&buf[..n]),
            Err(_) => return false,
        }
    }
}
pub fn unpack(input: impl Read, dest: &Path, entry: &Member) -> Result<(), String> {
    let mut reader = flate2::read::GzDecoder::new(input).take(entry.size + 1);
    let mut out = fs::File::create(dest).map_err(disk)?;
    io::copy(&mut reader, &mut out).map_err(disk)?;
    out.sync_all().map_err(disk)?;
    if !matches_file(dest, entry.size, &entry.hash) {
        return Err("Update file verification failed.".into());
    }
    Ok(())
}

// RSA-3072, SHA-256. Only a modulus pinned in the application is trusted.
#[cfg(windows)]
fn verify(data: &[u8], sig: &[u8], key: &str) -> bool {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Security::Cryptography::*;
    if sig.len() != 384 || key.len() != 768 || !key.is_ascii() {
        return false;
    }
    let hash = Sha256::digest(data);
    let mut blob = Vec::from(*b"RSA1");
    for n in [3072u32, 3, 384, 0, 0] {
        blob.extend(n.to_le_bytes())
    }
    blob.extend([1, 0, 1]);
    for i in (0..768).step_by(2) {
        let Ok(b) = u8::from_str_radix(&key[i..i + 2], 16) else {
            return false;
        };
        blob.push(b);
    }
    let pad = BCRYPT_PKCS1_PADDING_INFO {
        pszAlgId: BCRYPT_SHA256_ALGORITHM,
    };
    let mut alg = null_mut();
    let mut public = null_mut();
    // Buffers live across each synchronous CNG call. Close both handles on every path.
    unsafe {
        if BCryptOpenAlgorithmProvider(&mut alg, BCRYPT_RSA_ALGORITHM, null(), 0) != 0 {
            return false;
        }
        let ok = if BCryptImportKeyPair(
            alg,
            null_mut(),
            BCRYPT_RSAPUBLIC_BLOB,
            &mut public,
            blob.as_ptr(),
            blob.len() as u32,
            0,
        ) == 0
        {
            let valid = BCryptVerifySignature(
                public,
                (&pad as *const BCRYPT_PKCS1_PADDING_INFO).cast(),
                hash.as_ptr(),
                32,
                sig.as_ptr(),
                384,
                BCRYPT_PAD_PKCS1,
            ) == 0;
            BCryptDestroyKey(public);
            valid
        } else {
            false
        };
        BCryptCloseAlgorithmProvider(alg, 0);
        ok
    }
}
#[cfg(not(windows))]
fn verify(_: &[u8], _: &[u8], _: &str) -> bool {
    false
}

fn safe(name: &str) -> bool {
    name == APP
        || (matches!(
            name.split('/').next(),
            Some("tools" | "esp-sdk" | "picsimlab_win64")
        ) && name.contains('/')
            && name.split('/').all(|p| {
                !p.is_empty()
                    && !p.ends_with(['.', ' '])
                    && p.bytes()
                        .all(|c| c.is_ascii_alphanumeric() || b"._- +()".contains(&c))
            }))
}
impl Manifest {
    pub fn read(tag: &str, data: &[u8], sig: &[u8]) -> Result<Self, String> {
        Self::check(tag, data, sig, include_str!("../../update-key.hex").trim())
    }
    fn check(tag: &str, data: &[u8], sig: &[u8], key: &str) -> Result<Self, String> {
        if !verify(data, sig, key) {
            return Err("Invalid update signature. Installation stopped.".into());
        }
        let err = "Invalid update manifest.";
        let plan: Self = serde_json::from_slice(data).map_err(|_| err)?;
        let valid_hash = |s: &str| s.len() == 64 && s.bytes().all(|b| b.is_ascii_hexdigit());
        if plan.tag != tag
            || plan.files.first().map(|f| f.name.as_str()) != Some(APP)
            || !(1..=LIMIT).contains(&plan.setup.size)
            || !valid_hash(&plan.setup.hash)
        {
            return Err(err.into());
        }
        let mut end = 0;
        let mut raw = 0;
        let mut names = std::collections::HashSet::new();
        for f in &plan.files {
            if !safe(&f.name)
                || !names.insert(f.name.to_lowercase())
                || f.offset != end
                || !(1..=LIMIT).contains(&f.length)
                || f.size > LIMIT
                || !valid_hash(&f.hash)
            {
                return Err(err.into());
            }
            end += f.length;
            raw += f.size;
            if end > LIMIT || raw > LIMIT * 2 {
                return Err(err.into());
            }
        }
        Ok(plan)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn paths() {
        for n in [
            "../app",
            "tools/../a",
            "esp-sdk/./foo",
            "tools/C:bad",
            "tools//file",
            "tools/.. /foo",
            "tools/\\bad",
        ] {
            assert!(!safe(n))
        }
        assert!(safe("esp-sdk/build/core/core.a"));
    }
    #[test]
    fn corrupt_file() {
        let dir = tempfile::tempdir().unwrap();
        let f = Member {
            name: APP.into(),
            size: 4,
            offset: 0,
            length: 1,
            hash: "0".repeat(64),
        };
        assert!(unpack(&b"bad"[..], &dir.path().join("x"), &f).is_err());
        assert!(!verify(
            b"bad",
            &[0; 384],
            include_str!("../../update-key.hex").trim()
        ));
    }
    #[test]
    #[cfg(windows)]
    fn signed_fixture() {
        let Some(dir) = std::env::var_os("PF_SIGNED_FIXTURE").map(PathBuf::from) else {
            return;
        };
        let data = fs::read(dir.join("PinFlow.update.json")).unwrap();
        let mut sig = fs::read(dir.join("PinFlow.update.sig")).unwrap();
        let key = fs::read_to_string(dir.join("key")).unwrap();
        let m = Manifest::check("v0.2.1", &data, &sig, &key).unwrap();
        assert!(matches_file(&dir.join(SETUP), m.setup.size, &m.setup.hash));
        assert!(Manifest::check("v0.2.2", &data, &sig, &key).is_err());
        sig[0] ^= 1;
        assert!(Manifest::check("v0.2.1", &data, &sig, &key).is_err());
        let pack = fs::read(dir.join(PACK)).unwrap();
        let temp = tempfile::tempdir().unwrap();
        for f in &m.files {
            unpack(
                &pack[f.offset as usize..(f.offset + f.length) as usize],
                &temp.path().join("file"),
                f,
            )
            .unwrap();
        }
    }
}
