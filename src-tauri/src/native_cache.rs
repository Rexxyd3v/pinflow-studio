//! Keep Arduino CLI's own core cache enabled. A custom --build-path disables it.
use std::{fs,io,path::{Path,PathBuf},process::{Command,Stdio}};
pub fn default_layout(cli:&Path)->bool{
    if std::env::var_os("ARDUINO_CONFIG_FILE").is_some()||std::env::var_os("ARDUINO_CONFIG_DIR").is_some(){return false}
    if std::env::var_os("ARDUINO_DIRECTORIES_USER").is_some(){return false}
    let home=PathBuf::from(std::env::var_os("USERPROFILE").unwrap_or_default());
    let data=PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("Arduino15");
    if std::env::var_os("ARDUINO_DIRECTORIES_DATA").is_some_and(|p|PathBuf::from(p)!=data){return false}
    ![data.join("arduino-cli.yaml"),home.join(".config/arduino-cli/arduino-cli.yaml"),
        std::env::current_dir().unwrap_or_default().join("arduino-cli.yaml"),
        cli.parent().unwrap_or(Path::new(".")).join("arduino-cli.yaml")].iter().any(|p|p.exists())
}
#[cfg(windows)]
pub fn user_libraries()->Option<PathBuf>{
    use std::os::windows::ffi::OsStringExt;
    #[repr(C)]struct Guid(u32,u16,u16,[u8;8]);
    #[link(name="shell32")]
    unsafe extern "system"{fn SHGetKnownFolderPath(id:*const Guid,flags:u32,token:*mut std::ffi::c_void,out:*mut *mut u16)->i32;}
    #[link(name="ole32")]
    unsafe extern "system"{fn CoTaskMemFree(memory:*mut std::ffi::c_void);}
    let documents=Guid(0xfdd39ad0,0x238f,0x46af,[0xad,0xb4,0x6c,0x85,0x48,0x03,0x69,0xc7]);
    let mut result=std::ptr::null_mut();
    unsafe{
        if SHGetKnownFolderPath(&documents,0x4000,std::ptr::null_mut(),&mut result)<0||result.is_null(){return None}
        let mut length=0;
        while length<32768&&*result.add(length)!=0{length+=1;}
        let path=PathBuf::from(std::ffi::OsString::from_wide(std::slice::from_raw_parts(result,length)));
        CoTaskMemFree(result as *mut _);
        Some(path.join("Arduino").join("libraries"))
    }
}
#[cfg(not(windows))]
pub fn user_libraries()->Option<PathBuf>{None}
#[cfg(windows)]
fn md5(bytes:&[u8])->Option<String>{
    #[link(name="bcrypt")]
    unsafe extern "system" {
        fn BCryptHash(algorithm:*mut std::ffi::c_void,secret:*const u8,secret_len:u32,input:*const u8,input_len:u32,output:*mut u8,output_len:u32)->i32;
    }
    let mut out=[0u8;16];
    // Windows CNG's documented MD5 pseudo-handle. Used only for CLI cache naming.
    let status=unsafe{BCryptHash(0x21usize as *mut _,std::ptr::null(),0,bytes.as_ptr(),bytes.len() as u32,out.as_mut_ptr(),16)};
    (status>=0).then(||out.iter().map(|b|format!("{b:02x}")).collect())
}
pub fn command(cli:&Path,root:&Path)->Command{
    let mut cmd=Command::new(cli);
    cmd.env("ARDUINO_BUILD_CACHE_PATH",root.join("cli-cache")).stdin(Stdio::null());
    #[cfg(windows)]{use std::os::windows::process::CommandExt;cmd.creation_flags(0x08000000);}
    cmd
}
// Arduino CLI identifies each sketch directory in its private cache by path.
pub fn sketch_path(root:&Path,sketch:&Path)->Option<PathBuf>{
    #[cfg(windows)]
    if root.is_absolute(){
        let path=sketch.to_string_lossy().replace('/',"\\");
        let key=md5(path.as_bytes())?;
        return Some(root.join("cli-cache").join("sketches").join(key.to_uppercase()));
    }
    None
}
pub fn locate(cli:&Path,root:&Path,sketch:&Path,fqbn:&str)->io::Result<PathBuf>{
    if !cli.extension().is_some_and(|e|e=="exe"){return Err(io::Error::other("CLI unavailable"))}
    let record=root.join("build-location");
    if let Ok(text)=fs::read_to_string(&record){
        let path=PathBuf::from(text);
        if path.starts_with(root.join("cli-cache")){return Ok(path)}
    }
    if let Some(build)=sketch_path(root,sketch){
        fs::write(record,build.to_string_lossy().as_bytes())?;
        return Ok(build);
    }
    let ino=sketch.join("PinFlowSketch.ino");
    if !ino.exists(){fs::write(&ino,"void setup(){}\nvoid loop(){}\n")?;}
    let out=command(cli,root).args(["compile","--fqbn",fqbn,"--show-properties=expanded"]).arg(sketch).output()?;
    if !out.status.success(){return Err(io::Error::other("Cannot locate Arduino build cache"))}
    let text=String::from_utf8_lossy(&out.stdout);
    let path=PathBuf::from(text.lines().find_map(|l|l.strip_prefix("build.path=")).ok_or(io::Error::other("Missing build.path"))?);
    if !path.starts_with(root.join("cli-cache")){return Err(io::Error::other("CLI ignored isolated cache"))}
    fs::write(record,path.to_string_lossy().as_bytes())?;
    Ok(path)
}
pub fn seed(root:&Path,build:&Path,fqbn:&str)->io::Result<()>{
    #[cfg(windows)]{
        let options:serde_json::Value=serde_json::from_slice(&fs::read(build.join("build.options.json"))?)?;
        let platform=options["hardwareFolders"].as_str().and_then(|s|s.split(',').next()).ok_or(io::Error::other("Missing platform"))?;
        let flags=options["compiler.optimization_flags"].as_str().unwrap_or("-Os");
        let digest=md5(format!("{platform}{flags}").as_bytes()).ok_or(io::Error::other("MD5 cache identity unavailable"))?;
        let name=format!("{}_{}",fqbn.replace([':', '='],"_"),digest);
        let identity=if name.len()>100{md5(name.as_bytes()).ok_or(io::Error::other("MD5 cache identity unavailable"))?}else{name};
        let target=root.join("cli-cache/cores").join(identity);
        fs::create_dir_all(&target)?;
        let archive=target.join("core.a");
        if !archive.exists(){
            fs::copy(build.join("core/core.a"),&archive)?;
            fs::OpenOptions::new().write(true).open(archive)?.set_modified(std::time::SystemTime::now())?;
        }
    }
    Ok(())
}
#[cfg(all(test,windows))]
mod tests{
    use super::*;
    #[test]fn matches_arduino_md5_identity(){
        assert_eq!(md5(b"").unwrap(),"d41d8cd98f00b204e9800998ecf8427e");
        assert_eq!(md5(b"abc").unwrap(),"900150983cd24fb0d6963f7d28e17f72");
    }
}
