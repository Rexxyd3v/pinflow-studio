use std::{collections::BTreeMap, ffi::OsString, fs, io::Write, path::Path};

pub type Files = BTreeMap<String, String>;

fn valid_part(part: &str) -> bool {
    let stem = part.split('.').next().unwrap_or_default().to_ascii_lowercase();
    !stem.is_empty()
        && !part.ends_with(['.', ' '])
        && !part.chars().any(|c| c.is_control() || r#"<>:"\|?*"#.contains(c))
        && !matches!(stem.as_str(), "con" | "prn" | "aux" | "nul")
        && !((stem.starts_with("com") || stem.starts_with("lpt"))
            && stem.len() == 4 && stem.ends_with(|c: char| c.is_ascii_digit()))
}

// Only called in newly allocated, private build directories. The payload
// can come from an imported project, so validate it again at the IPC boundary.
pub fn stage(sketch: &Path, files: &Files, main_bytes: usize) -> Result<Vec<OsString>, String> {
    if files.len() > 256 || main_bytes + files.values().map(String::len).sum::<usize>() > 2*1024*1024 {
        return Err("The sketch folder exceeds 256 files or 2 MB.".into());
    }
    for (path, text) in files {
        let ext = path.rsplit('.').next().unwrap_or_default().to_ascii_lowercase();
        if path.len() > 600 || !path.split('/').all(valid_part)
            || !matches!(ext.as_str(), "h"|"hpp"|"hh"|"hxx"|"inc"|"tpp"|"inl"|"ino"|"cpp"|"cc"|"cxx"|"c"|"s")
            || path.eq_ignore_ascii_case("build_opt.h")
        {
            return Err(format!("Unsupported sketch path: {path}"));
        }
        let dest = sketch.join(path);
        fs::create_dir_all(dest.parent().unwrap()).map_err(|e| e.to_string())?;
        fs::File::create_new(&dest).and_then(|mut f| f.write_all(text.as_bytes()))
            .map_err(|e| format!("Cannot stage {path}: {e}"))?;
    }
    // Also allow quoted includes from nested sources and an include/ folder.
    let mut args=Vec::new();
    // Arduino CLI tokenizes recipe flags. Quote the whole argument and use
    // forward slashes so Windows separators survive its command parser.
    let root=sketch.to_string_lossy().replace('\\',"/");
    let mut flags=format!("\"-I{root}\"");
    if sketch.join("include").is_dir() {
        flags.push_str(&format!(" \"-I{root}/include\""));
    }
    for lang in ["cpp","c"] {
        args.push("--build-property".into());
        args.push(format!("compiler.{lang}.extra_flags={flags}").into());
    }
    Ok(args)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nested_sources_are_exact_and_cannot_escape_or_overwrite() {
        let dir=tempfile::tempdir().unwrap();
        let path=dir.path();
        let files=Files::from([("src/lcd/pins.h".into(),"#pragma once\n".into()),
            ("src/lcd/draw.cpp".into(),"#include \"pins.h\"".into())]);
        let args=stage(path,&files,42).unwrap();
        assert!(args[1].to_string_lossy().starts_with("compiler.cpp.extra_flags=\"-I"));
        assert!(!args[1].to_string_lossy().contains('\\'));
        for (p,text) in &files {assert_eq!(fs::read_to_string(path.join(p)).unwrap(),*text);}
        assert!(stage(path,&files,42).is_err());
        for bad in ["../evil.h","/evil.h","src/../evil.cpp","D:/evil.c","a\\evil.h","x:stream.h","COM1.h","build_opt.h","bad.exe"] {
            assert!(stage(path,&Files::from([(bad.into(),String::new())]),0).is_err(),"{bad}");
        }
    }
}
