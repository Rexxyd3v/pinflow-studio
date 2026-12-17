//! Relocatable, installer-owned Arduino objects. Arduino CLI still builds the sketch.
use serde::{Deserialize,Serialize};
use std::{collections::BTreeMap,fs,io,path::{Path,PathBuf}};
use crate::esp_sdk::Workspace;

#[derive(Serialize,Deserialize)]
struct Manifest {
    format:u32, version:String, target:String, headers:Vec<String>,
    data:String, workspace:String,
    dependencies:BTreeMap<String,u64>, files:BTreeMap<String,u64>,
}
fn hash(path:&Path)->io::Result<u64>{
    use std::io::Read;
    let mut file=fs::File::open(path).map_err(|e|io::Error::new(e.kind(),format!("{}: {e}",path.display())))?;
    let mut hash=0xcbf29ce484222325u64;
    let mut buf=[0u8;65536];
    loop{let n=file.read(&mut buf)?;if n==0{break}for b in &buf[..n]{hash=(hash^(*b as u64)).wrapping_mul(0x100000001b3);}}
    Ok(hash)
}
fn walk(dir:&Path,files:&mut Vec<PathBuf>)->io::Result<()>{
    for e in fs::read_dir(dir)?{
        let e=e?;let ty=e.file_type()?;
        if ty.is_symlink(){return Err(io::Error::other("SDK links are unsupported"))}
        if ty.is_dir(){walk(&e.path(),files)?}else if ty.is_file(){files.push(e.path())}
    }Ok(())
}
fn relative(name:&str)->bool{
    !name.is_empty() && !name.contains(':') && !name.contains('\\')
        && name.split('/').all(|p|!p.is_empty()&&p!="."&&p!="..")
}
fn remap(text:&str,from:&str,to:&str)->String{
    text.replace(&from.replace('\\',"/"),&to.replace('\\',"/"))
        .replace(&from.replace(' ',"\\ "),&to.replace(' ',"\\ "))
        .replace(from,to)
}
fn json_remap(value:&mut serde_json::Value,old:&str,new:&str){
    match value{
        serde_json::Value::String(s)=>*s=remap(s,old,new),
        serde_json::Value::Array(a)=>for v in a{json_remap(v,old,new)},
        serde_json::Value::Object(o)=>for v in o.values_mut(){json_remap(v,old,new)},
        _=>{}
    }
}
pub fn export(source:&Path,destination:&Path,version:&str)->io::Result<()>{
    if source.join("preparing").exists(){return Err(io::Error::other("SDK build is incomplete"))}
    let lock=fs::OpenOptions::new().read(true).write(true).open(source.join("compile.lock"))?;
    lock.try_lock().map_err(io::Error::from)?;
    let build=source.join("build");
    let index:serde_json::Value=serde_json::from_slice(&fs::read(build.join("index.json"))?)?;
    let options:serde_json::Value=serde_json::from_slice(&fs::read(build.join("build.options.json"))?)?;
    let platform=PathBuf::from(options["hardwareFolders"].as_str().ok_or(io::Error::other("Missing platform"))?.split(',').next().unwrap());
    let data=platform.ancestors().nth(5).ok_or(io::Error::other("Unknown Arduino data layout"))?.to_path_buf();
    let data_text=data.to_string_lossy().into_owned();
    let mut m=Manifest{format:1,version:version.into(),target:"esp32:esp32:esp32".into(),
        headers:serde_json::from_value(index["headers"].clone())?,data:data_text,
        workspace:source.to_string_lossy().into_owned(),dependencies:BTreeMap::new(),files:BTreeMap::new()};
    let mut candidates=vec![];walk(&build.join("core"),&mut candidates)?;
    if build.join("libraries").exists(){walk(&build.join("libraries"),&mut candidates)?;}
    for name in ["build.options.json","includes.cache","libraries.cache","build_opt.h","file_opts","sdkconfig"]{
        if build.join(name).is_file(){candidates.push(build.join(name));}
    }
    let mut deps=vec![platform.join("platform.txt"),platform.join("boards.txt")];
    for file in &candidates{
        if file.extension().is_some_and(|e|e=="d"){
            for line in fs::read_to_string(file)?.lines().skip(1){
                let text=line.trim().trim_end_matches(" \\").replace("\\ "," ").replace("\\#","#");
                if !text.is_empty(){
                    let path=PathBuf::from(text);
                    if !path.starts_with(source){deps.push(path);}
                }
            }
        }
    }
    let commands:serde_json::Value=serde_json::from_slice(&fs::read(build.join("compile_commands.json"))?)?;
    if let Some(compiler)=commands[0]["arguments"][0].as_str(){
        let path=PathBuf::from(compiler);
        deps.push(if path.exists(){path}else{path.with_extension("exe")});
    }
    for path in deps{
        let relative=path.strip_prefix(&data).map_err(|_|io::Error::other("SDK has dependencies outside Arduino data"))?;
        m.dependencies.insert(relative.to_string_lossy().replace('\\',"/"),hash(&path)?);
    }
    fs::create_dir_all(destination.join("build"))?;
    for path in candidates{
        let name=path.strip_prefix(&build).unwrap().to_string_lossy().replace('\\',"/");
        if !relative(&name){return Err(io::Error::other("Invalid bundle filename"))}
        let target=destination.join("build").join(&name);
        fs::create_dir_all(target.parent().unwrap())?;
        fs::copy(&path,&target)?;
        m.files.insert(name,hash(&target)?);
    }
    fs::write(destination.join("manifest.json"),serde_json::to_vec_pretty(&m)?)
}

pub fn import(ws:&Workspace,cli:&Path,version:&str)->io::Result<bool>{
    if ws.build.join("core/core.a").exists(){return Ok(false)}
    let bundle=std::env::var_os("PINFLOW_ESP_SDK").map(PathBuf::from).unwrap_or_else(||
        std::env::current_exe().unwrap_or_default().parent().unwrap_or(Path::new(".")).join("esp-sdk"));
    let manifest=bundle.join("manifest.json");
    if !manifest.exists(){return Ok(false)}
    let m:Manifest=serde_json::from_slice(&fs::read(manifest)?)?;
    if m.format!=1||m.target!="esp32:esp32:esp32"||m.version!=version{return Ok(false)}
    let data=PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("Arduino15");
    for (name,expected) in &m.dependencies{
        if !relative(name)||hash(&data.join(name)).ok()!=Some(*expected){return Ok(false)}
    }
    if !m.files.contains_key("core/core.a"){return Ok(false)}
    let stage=tempfile::tempdir_in(&ws.root)?;
    for (name,expected) in &m.files{
        if !relative(name){return Ok(false)}
        let path=bundle.join("build").join(name);
        if hash(&path)?!=*expected{return Ok(false)}
        let target=stage.path().join(name);
        fs::create_dir_all(target.parent().unwrap())?;
        if name.ends_with(".d"){
            let text=remap(&remap(&fs::read_to_string(path)?,&m.workspace,&ws.root.to_string_lossy()),&m.data,&data.to_string_lossy());
            fs::write(&target,text)?;
        }else if name.ends_with(".json")||name.ends_with(".cache"){
            let mut value:serde_json::Value=serde_json::from_slice(&fs::read(path)?)?;
            json_remap(&mut value,&m.workspace,&ws.root.to_string_lossy());
            json_remap(&mut value,&m.data,&data.to_string_lossy());
            fs::write(&target,serde_json::to_vec(&value)?)?;
        }else{fs::copy(path,&target)?;}
    }
    // Libraries are checked above. Refresh objects after all dependency copies.
    for name in m.files.keys().filter(|n|n.ends_with(".o")||n.ends_with(".a")){
        fs::OpenOptions::new().write(true).open(stage.path().join(name))?
            .set_modified(std::time::SystemTime::now())?;
    }
    if ws.build.exists(){return Ok(false)}
    fs::rename(stage.path(),&ws.build)?;
    ws.store(cli,m.headers)?;
    Ok(true)
}
