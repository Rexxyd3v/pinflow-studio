//! Relocatable Arduino objects for CLI builds and the fixed QEMU recipe.
use serde::{Deserialize,Serialize};
use std::{collections::BTreeMap,fs,io,path::{Path,PathBuf}};
use crate::esp_sdk::Workspace;

#[derive(Serialize,Deserialize)]
struct Manifest {
    format:u32, version:String, target:String, headers:Vec<String>,
    data:String, workspace:String,
    #[serde(default)] sketch:Option<String>,
    #[serde(default)] adapter:Option<u64>,
    dependencies:BTreeMap<String,u64>, files:BTreeMap<String,u64>,
}
fn hash(path:&Path)->io::Result<u64>{
    use std::{io::Read,sync::{Mutex,OnceLock},time::SystemTime};
    type Entry=(u64,SystemTime,u64);
    static VERIFIED:OnceLock<Mutex<BTreeMap<PathBuf,Entry>>>=OnceLock::new();
    let cache=VERIFIED.get_or_init(Default::default);
    let metadata=fs::metadata(path)?;
    let modified=metadata.modified()?;
    if let Some((length,time,value))=cache.lock().unwrap().get(path).copied(){
        if length==metadata.len()&&time==modified{return Ok(value)}
    }
    let mut file=fs::File::open(path).map_err(|e|io::Error::new(e.kind(),format!("{}: {e}",path.display())))?;
    let mut hash=0xcbf29ce484222325u64;
    let mut buf=[0u8;65536];
    loop{let n=file.read(&mut buf)?;if n==0{break}for b in &buf[..n]{hash=(hash^(*b as u64)).wrapping_mul(0x100000001b3);}}
    // Never cache a file replaced or modified while it was being read.
    let after=fs::metadata(path)?;
    if after.len()!=metadata.len()||after.modified()?!=modified {
        return Err(io::Error::other("SDK input changed during verification"))
    }
    let mut entries=cache.lock().unwrap();
    if entries.len()>16384{entries.clear();}
    entries.insert(path.into(),(metadata.len(),modified,hash));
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
        serde_json::Value::String(s)=>*s=s.replace(&old.replace('\\',"/"),&new.replace('\\',"/")).replace(old,new),
        serde_json::Value::Array(a)=>for v in a{json_remap(v,old,new)},
        serde_json::Value::Object(o)=>for v in o.values_mut(){json_remap(v,old,new)},
        _=>{}
    }
}
pub fn export(source:&Path,destination:&Path,version:&str)->io::Result<()>{
    export_for(source,destination,version,false)
}
pub fn export_for(source:&Path,destination:&Path,version:&str,simulation:bool)->io::Result<()>{
    if source.join("preparing").exists(){return Err(io::Error::other("SDK build is incomplete"))}
    let lock=fs::OpenOptions::new().read(true).write(true).open(source.join("compile.lock"))?;
    lock.try_lock().map_err(io::Error::from)?;
    let build=source.join("build");
    let index:serde_json::Value=if simulation { serde_json::json!({"headers":[]}) }
        else { serde_json::from_slice(&fs::read(build.join("index.json"))?)? };
    let options:serde_json::Value=serde_json::from_slice(&fs::read(build.join("build.options.json"))?)?;
    let platform=PathBuf::from(options["hardwareFolders"].as_str().ok_or(io::Error::other("Missing platform"))?.split(',').next().unwrap());
    let data=platform.ancestors().nth(5).ok_or(io::Error::other("Unknown Arduino data layout"))?.to_path_buf();
    let data_text=data.to_string_lossy().into_owned();
    let target=if simulation { crate::esp_cache::FQBN } else { "esp32:esp32:esp32" };
    if options["fqbn"]!=target || (simulation && (options["customBuildProperties"]!=crate::esp_cache::flags()
        || platform.file_name()!=Some(version.as_ref()))){return Err(io::Error::other("SDK platform or build flags mismatch"))}
    let mut m=Manifest{format:1,version:version.into(),target:target.into(),
        headers:serde_json::from_value(index["headers"].clone())?,data:data_text,
        workspace:source.to_string_lossy().into_owned(),
        sketch:if simulation{options["sketchLocation"].as_str().map(String::from)}else{None},
        adapter:simulation.then(crate::esp_cache::adapter_revision),dependencies:BTreeMap::new(),files:BTreeMap::new()};
    let mut candidates=vec![];walk(&build.join("core"),&mut candidates)?;
    if simulation && build.join("libraries/Network").exists() {
        walk(&build.join("libraries/Network"),&mut candidates)?;
    } else if !simulation && build.join("libraries").exists(){walk(&build.join("libraries"),&mut candidates)?;}
    for name in ["build.options.json","includes.cache","libraries.cache","build_opt.h","file_opts","sdkconfig","partitions.csv","PinFlowSketch.ino.bootloader.bin"]{
        if build.join(name).is_file(){candidates.push(build.join(name));}
    }
    if simulation {
        let sketch=PathBuf::from(m.sketch.as_ref().ok_or(io::Error::other("Missing sketch"))?);
        if fs::read(sketch.join("PinFlowPeripherals.c"))?!=include_bytes!("../../scripts/esp32-peripherals.c"){
            return Err(io::Error::other("QEMU adapter is outdated"));
        }
        for file in ["sketch/PinFlowPeripherals.c.o","sketch/PinFlowPeripherals.c.d"] {
            if build.join(file).is_file(){candidates.push(build.join(file));}
        }
    }
    let mut deps=vec![platform.join("platform.txt"),platform.join("boards.txt")];
    if simulation {
        let sketch=PathBuf::from(options["sketchLocation"].as_str().ok_or(io::Error::other("No factory sketch"))?);
        let loader=build.join(format!("{}.ino.bootloader.bin",sketch.file_name().unwrap_or_default().to_string_lossy()));
        candidates.push(loader);
        deps.push(platform.join("tools/partitions/default.csv"));
    }
    let sdk=data.join("packages/esp32/tools/esp32-libs").join(version);
    if sdk.join("bin").is_dir(){
        for entry in fs::read_dir(sdk.join("bin"))?.flatten(){
            let name=entry.file_name().to_string_lossy().into_owned();
            if name.starts_with("bootloader_")&&name.ends_with(".elf"){deps.push(entry.path());}
        }
        deps.push(sdk.join("sdkconfig"));
    }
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
    deps.sort();deps.dedup();
    for path in deps{
        let relative=path.strip_prefix(&data).map_err(|_|io::Error::other("SDK has dependencies outside Arduino data"))?;
        m.dependencies.insert(relative.to_string_lossy().replace('\\',"/"),hash(&path)?);
    }
    fs::create_dir_all(destination.join("build"))?;
    for path in candidates{
        let name=path.strip_prefix(&build).unwrap().to_string_lossy().replace('\\',"/");
        if !relative(&name){return Err(io::Error::other("Invalid bundle filename"))}
        let name=if simulation && name.ends_with(".ino.bootloader.bin") {"Simulation.ino.bootloader.bin".to_string()} else {name};
        let target=destination.join("build").join(&name);
        fs::create_dir_all(target.parent().unwrap())?;
        fs::copy(&path,&target)?;
        m.files.insert(name,hash(&target)?);
    }
    fs::write(destination.join("manifest.json"),serde_json::to_vec_pretty(&m)?)
}

// Old simulator releases recorded only boot files, not the core archive.
// A core left by Arduino CLI is not proof that the pinned SDK was installed.
fn has_seed(ws:&Workspace,version:&str)->bool {
    if !ws.build.join("core/core.a").is_file(){return false;}
    if !ws.sketch.ends_with("Simulation") || !ws.native_cache(){return true;}
    let proof=fs::read(ws.root.join("native-prebuild.json")).ok()
        .and_then(|p|serde_json::from_slice::<serde_json::Value>(&p).ok());
    proof.is_some_and(|p|p["version"]==version && p["assets"]["core/core.a"].is_u64())
}

#[test]
fn upgrade_old_simulator_seed_without_changing_hardware_cache(){
    let tmp=tempfile::tempdir().unwrap();
    let ws=Workspace::simulation(tmp.path()).unwrap();
    if !ws.native_cache(){return;}
    fs::create_dir_all(ws.build.join("core")).unwrap();
    fs::write(ws.build.join("core/core.a"),b"old archive").unwrap();
    let proof=ws.root.join("native-prebuild.json");
    assert!(!has_seed(&ws,"3.3.12"));
    fs::write(&proof,r#"{"version":"3.3.12","assets":{"build_opt.h":1}}"#).unwrap();
    assert!(!has_seed(&ws,"3.3.12"));
    fs::write(&proof,r#"{"version":"3.3.12","assets":{"core/core.a":1}}"#).unwrap();
    assert!(has_seed(&ws,"3.3.12"));
    assert!(!has_seed(&ws,"3.4.0"));
}

pub fn import(ws:&Workspace,cli:&Path,version:&str)->io::Result<bool>{
    if has_seed(ws,version){return Ok(false)}
    let bundle=std::env::var_os("PINFLOW_ESP_SDK").map(PathBuf::from).unwrap_or_else(||
        std::env::current_exe().unwrap_or_default().parent().unwrap_or(Path::new(".")).join("esp-sdk"));
    let bundle=if ws.sketch.ends_with("Simulation") {bundle.join("qemu")}else{bundle};
    let manifest=bundle.join("manifest.json");
    let data=PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap_or_default()).join("Arduino15");
    if manifest.exists() && import_from(ws,cli,version,&bundle,&data)? {return Ok(true)}
    if !ws.native_cache() || !ws.sketch.ends_with("Simulation") || std::env::var_os("PINFLOW_ESP_SDK").is_some(){
        return Ok(false)
    }
    // Always run the normal target, dependency and object checks. Never
    // substitute a simulation archive for a hardware compile or upload.
    const PORTABLE:&[(&str,&[u8])]=include!(concat!(env!("OUT_DIR"),"/portable_sdk.rs"));
    if PORTABLE.is_empty(){return Ok(false)}
    let staging=tempfile::tempdir_in(&ws.root)?;
    fs::create_dir_all(staging.path().join("build/core"))?;
    for (name,bytes) in PORTABLE{fs::write(staging.path().join(name),bytes)?;}
    import_from(ws,cli,version,staging.path(),&data)
}

// The QEMU adapter is compiled from the current sketch directory. An update
// to its headers must invalidate discovery data, not the independent core.
fn simulation_asset(name:&str,native:bool,matching_adapter:bool)->bool{
    match name {
        "core/core.a"|"build.options.json"|"build_opt.h"|"file_opts"|"sdkconfig"|
        "partitions.csv"|"Simulation.ino.bootloader.bin"=>true,
        "libraries.cache"|"includes.cache"=>matching_adapter,
        _=>!native&&name.starts_with("core/"),
    }
}

fn import_from(ws:&Workspace,cli:&Path,version:&str,bundle:&Path,data:&Path)->io::Result<bool>{
    let manifest=bundle.join("manifest.json");
    let m:Manifest=serde_json::from_slice(&fs::read(manifest)?)?;
    let simulation=ws.sketch.ends_with("Simulation");
    let target=if simulation {crate::esp_cache::FQBN}else{"esp32:esp32:esp32"};
    if m.format!=1||m.target!=target||m.version!=version{return Ok(false)}
    let matching_adapter=m.adapter==Some(crate::esp_cache::adapter_revision());
    if simulation&&!matching_adapter&&!ws.native_cache(){return Ok(false)}
    if simulation && (!crate::native_cache::default_layout(cli) || !simulation_platform(data,version)) {return Ok(false)}
    for (name,expected) in &m.dependencies{
        if !relative(name)||hash(&data.join(name)).ok()!=Some(*expected){return Ok(false)}
    }
    if !m.files.contains_key("core/core.a"){return Ok(false)}
    // The per-board CLI cache consumes the archive, not its individual
    // compiler objects. Only unpack artifacts that will actually be used.
    let needed=|name:&str| !simulation || simulation_asset(name,ws.native_cache(),matching_adapter);
    let stage=tempfile::tempdir_in(&ws.root)?;
    for (name,expected) in &m.files{
        if !relative(name){return Ok(false)}
        if !needed(name){continue}
        let path=bundle.join("build").join(name);
        if hash(&path)?!=*expected{return Ok(false)}
        let target=stage.path().join(name);
        fs::create_dir_all(target.parent().unwrap())?;
        if name.ends_with(".d"){
            let source_text=fs::read_to_string(path)?;
            let source_text=if simulation {
                if let Some(sketch)=&m.sketch{remap(&source_text,sketch,&ws.sketch.to_string_lossy())}else{source_text}
            }else{source_text};
            let text=remap(&remap(&remap(&source_text,&format!("{}\\build",m.workspace),&ws.build.to_string_lossy()),&m.workspace,&ws.root.to_string_lossy()),&m.data,&data.to_string_lossy());
            let text=if simulation {
                if let Some(sketch)=&m.sketch {remap(&text,sketch,&ws.sketch.to_string_lossy())}else{text}
            }else{text};
            fs::write(&target,text)?;
        }else if name.ends_with(".json")||name.ends_with(".cache"){
            let mut value:serde_json::Value=serde_json::from_slice(&fs::read(path)?)?;
            if simulation {
                if let Some(sketch)=&m.sketch{json_remap(&mut value,sketch,&ws.sketch.to_string_lossy());}
            }
            json_remap(&mut value,&format!("{}\\build",m.workspace),&ws.build.to_string_lossy());
            json_remap(&mut value,&m.workspace,&ws.root.to_string_lossy());
            json_remap(&mut value,&m.data,&data.to_string_lossy());
            if name=="build.options.json"&&crate::native_cache::default_layout(cli){
                if simulation {
                    if value["customBuildProperties"]!=crate::esp_cache::flags() || value["fqbn"]!=crate::esp_cache::FQBN {return Ok(false)}
                    value["sketchLocation"]=serde_json::json!(ws.sketch);
                }
                if let Some(libraries)=crate::native_cache::user_libraries(){
                    value["otherLibrariesFolders"]=serde_json::json!(libraries.to_string_lossy());
                }
            }
            fs::write(&target,serde_json::to_vec(&value)?)?;
        }else{fs::copy(path,&target)?;}
    }
    // Libraries are checked above. Refresh objects after all dependency copies.
    for name in m.files.keys().filter(|n|needed(n)&&(n.ends_with(".o")||n.ends_with(".a"))){
        fs::OpenOptions::new().write(true).open(stage.path().join(name))?
            .set_modified(std::time::SystemTime::now())?;
    }
    fs::create_dir_all(ws.build.parent().unwrap())?;
    let stale=tempfile::tempdir_in(&ws.root)?;
    let previous=stale.path().join("previous");
    if ws.build.exists(){fs::rename(&ws.build,&previous)?;}
    if let Err(error)=fs::rename(stage.path(),&ws.build){
        if previous.exists() && fs::rename(&previous,&ws.build).is_err(){
            let _=stale.keep();
        }
        return Err(error);
    }
    // A core-only seed has no library index. CLI discovers the dependencies
    // of the current sketch on its first compile.
    if !simulation || matching_adapter {ws.store(cli,m.headers)?;}
    let loader=if simulation {"Simulation.ino.bootloader.bin"}else{"PinFlowSketch.ino.bootloader.bin"};
    if ["partitions.csv",loader,"sdkconfig","build_opt.h"].iter().all(|k|m.files.contains_key(*k)){
        let proof=serde_json::json!({"version":m.version,"data":data,"dependencies":m.dependencies,
            "assets":m.files.into_iter().filter(|(k,_)|["partitions.csv",loader,"sdkconfig","build_opt.h"].contains(&k.as_str())||
                simulation && k=="core/core.a").collect::<BTreeMap<_,_>>()});
        fs::write(ws.root.join("native-prebuild.json"),serde_json::to_vec(&proof)?)?;
    }
    Ok(true)
}

fn verified_inputs(root:&Path,data:&Path,build:&Path,deps:&BTreeMap<String,u64>,assets:&BTreeMap<String,u64>)->io::Result<bool>{
    use std::{sync::{Mutex,OnceLock}, hash::{Hash,Hasher,DefaultHasher}};
    static VALID:OnceLock<Mutex<BTreeMap<PathBuf,u64>>>=OnceLock::new();
    let cache=VALID.get_or_init(Default::default);
    let mut signature=DefaultHasher::new();
    let mut files=Vec::new();
    for (base,list) in [(data,deps),(build,assets)]{
        for (name,expected) in list {
            if !relative(name){return Ok(false)}
            let file=base.join(name);
            let meta=fs::metadata(&file)?;
            (&file,expected,meta.len(),meta.modified()?).hash(&mut signature);
            files.push((file,expected));
        }
    }
    let stamp=signature.finish();
    if cache.lock().unwrap().get(root)==Some(&stamp){return Ok(true)}
    for (file,expected) in files {
        if hash(&file)?!=*expected{return Ok(false)}
    }
    cache.lock().unwrap().insert(root.into(),stamp);
    Ok(true)
}

fn simulation_platform(data:&Path, version:&str)->bool {
    let root=data.join("packages/esp32/hardware/esp32");
    let platform=root.join(version);
    platform.is_dir() && fs::read_dir(&root).is_ok_and(|dirs|dirs.flatten().filter(|e|e.path().is_dir()).count()==1)
        && !["platform.local.txt","boards.local.txt","variants/esp32/partitions.csv","variants/esp32/bootloader.bin"]
            .iter().any(|f|platform.join(f).exists())
}

// Replace only the fixed ESP32 3.3.12 file-copy hooks. These properties affect
// file preparation, with the same generated inputs to GCC and esptool.
pub fn prepare_files(ws:&Workspace,version:&str)->io::Result<Option<Vec<String>>>{
    if version!="3.3.12"||(!ws.native_cache()&&!ws.sketch.ends_with("Simulation")){return Ok(None)}
    prepare_verified_files(ws,version)
}
fn prepare_verified_files(ws:&Workspace,version:&str)->io::Result<Option<Vec<String>>>{
    if ws.root.join("preparing").exists(){return Ok(None)}
    let Ok(bytes)=fs::read(ws.root.join("native-prebuild.json")) else{return Ok(None)};
    let proof:serde_json::Value=serde_json::from_slice(&bytes)?;
    if proof["version"]!=version{return Ok(None)}
    let data=PathBuf::from(proof["data"].as_str().ok_or(io::Error::other("SDK data directory missing"))?);
    let dependencies:BTreeMap<String,u64>=serde_json::from_value(proof["dependencies"].clone())?;
    let assets:BTreeMap<String,u64>=serde_json::from_value(proof["assets"].clone())?;
    let simulation=ws.sketch.ends_with("Simulation");
    if simulation && !simulation_platform(&data,version){return Ok(None)}
    let loader=if simulation {"Simulation.ino.bootloader.bin"}else{"PinFlowSketch.ino.bootloader.bin"};
    if !dependencies.keys().any(|k|k.ends_with("/platform.txt"))
        || !dependencies.keys().any(|k|k.ends_with("/boards.txt"))
        || !dependencies.keys().any(|k|k.contains("/bootloader_")&&k.ends_with(".elf"))
        || !["partitions.csv",loader,"sdkconfig","build_opt.h"].iter().all(|k|assets.contains_key(*k)){return Ok(None)}
    // Verify the bytes on the first use in each process. On later edits,
    // reuse that verification only while every dependency and asset retains
    // its path, size, modification time and expected hash.
    if simulation {
        if !verified_inputs(&ws.root,&data,&ws.build,&dependencies,&assets)?{return Ok(None)}
    } else {
        for (name,expected) in dependencies{
            if !relative(&name)||hash(&data.join(name)).ok()!=Some(expected){return Ok(None)}
        }
        for (name,expected) in assets{
            if !relative(&name)||hash(&ws.build.join(name)).ok()!=Some(expected){return Ok(None)}
        }
    }
    if fs::read_dir(&ws.sketch)?.any(|e|!e.is_ok_and(|e|
        (simulation && crate::esp_cache::adapter_file(&e.path()))||e.file_name()=="PinFlowSketch.ino"||(e.file_name()=="build"&&e.file_type().is_ok_and(|t|t.is_dir())))){return Ok(None)}
    let path=ws.build.join("build.options.json");
    let mut options:serde_json::Value=serde_json::from_slice(&fs::read(&path)?)?;
    let target=if simulation {crate::esp_cache::FQBN}else{"esp32:esp32:esp32"};
    if options["fqbn"]!=target{return Ok(None)}
    let mut properties=(1..=8).map(|n|format!("recipe.hooks.prebuild.{n}.pattern=")).collect::<Vec<_>>();
    // Only the verified, fixed-layout DIO simulator can use a local merge.
    // Keep the platform's flash_args and boot_app0 hooks for validation.
    if simulation {properties.push(crate::esp_cache::LOCAL_MERGE.into());}
    let original=if simulation {crate::esp_cache::flags()}else{String::new()};
    let prior=if simulation {format!("{},{}",crate::esp_cache::runtime_flags(),properties.join(","))}else{properties.join(",")};
    let key=if simulation && crate::esp_cache::default_partitions(&ws.build){
        properties.push(crate::esp_cache::FIXED_PARTITIONS.into());
        format!("{prior},{}",crate::esp_cache::FIXED_PARTITIONS)
    }else{prior.clone()};
    if options["customBuildProperties"].as_str().is_some_and(|s|s!=original&&s!=prior&&s!=key){return Ok(None)}
    // The simulator consumes flash and a linker map. Omit debug sections
    // discarded by the linker. Core hooks manage their own response file.
    fs::write(ws.build.join("file_opts"),if simulation {"-g0\n"}else{""})?;
    options["customBuildProperties"]=serde_json::json!(key);
    fs::write(path,serde_json::to_vec(&options)?)?;
    Ok(Some(properties))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn adapter_changes_keep_only_independent_simulation_assets(){
        assert!(simulation_asset("core/core.a",true,false));
        for name in ["sketch/PinFlowPeripherals.c.o","core/old.o","libraries/Network/Network.o","includes.cache","libraries.cache"]{
            assert!(!simulation_asset(name,true,false));
        }
        assert!(simulation_asset("includes.cache",true,true));
    }
    #[test]
    fn native_preparation_checks_assets_and_preserves_custom_project_inputs(){
        let tmp=tempfile::tempdir().unwrap();
        let cli=tmp.path().join("cli");fs::write(&cli,"cli").unwrap();
        let ws=Workspace::open(tmp.path(),"test","3",&cli).unwrap();
        fs::create_dir_all(&ws.build).unwrap();ws.stage(b"void setup(){} void loop(){}").unwrap();
        let data=tmp.path().join("data");fs::create_dir(&data).unwrap();fs::create_dir(data.join("platform")).unwrap();
        let mut deps=BTreeMap::new();
        for name in ["platform/platform.txt","platform/boards.txt","platform/bootloader_dio.elf"]{
            let p=data.join(name);fs::write(&p,"input").unwrap();deps.insert(name,hash(&p).unwrap());
        }
        let mut assets=BTreeMap::new();
        for name in ["partitions.csv","PinFlowSketch.ino.bootloader.bin","sdkconfig","build_opt.h"]{
            let p=ws.build.join(name);fs::write(&p,"asset").unwrap();assets.insert(name,hash(&p).unwrap());
        }
        fs::write(ws.build.join("build.options.json"),br#"{"fqbn":"esp32:esp32:esp32","customBuildProperties":""}"#).unwrap();
        fs::write(ws.root.join("native-prebuild.json"),serde_json::to_vec(&serde_json::json!({
            "version":"3.3.12","data":data,"dependencies":deps,"assets":assets
        })).unwrap()).unwrap();
        assert!(prepare_verified_files(&ws,"3.3.13").unwrap().is_none());
        let properties=prepare_verified_files(&ws,"3.3.12").unwrap().unwrap();
        assert_eq!(properties.len(),8);
        assert!(properties.iter().all(|p|p.ends_with(".pattern=")));
        fs::write(ws.root.join("preparing"),"interrupted").unwrap();
        assert!(prepare_verified_files(&ws,"3.3.12").unwrap().is_none());
        fs::remove_file(ws.root.join("preparing")).unwrap();
        fs::create_dir(ws.sketch.join("build")).unwrap();
        assert!(prepare_verified_files(&ws,"3.3.12").unwrap().is_some());
        fs::write(ws.sketch.join("partitions.csv"),"custom").unwrap();
        assert!(prepare_verified_files(&ws,"3.3.12").unwrap().is_none());
        fs::remove_file(ws.sketch.join("partitions.csv")).unwrap();
        fs::write(ws.build.join("sdkconfig"),"changed").unwrap();
        assert!(prepare_verified_files(&ws,"3.3.12").unwrap().is_none());
    }
    #[test]
    fn relocates_objects_and_rejects_versions_dependencies_and_corrupt_objects(){
        let temp=tempfile::tempdir().unwrap();
        let cli=temp.path().join("cli");fs::write(&cli,b"compiler").unwrap();
        let data=temp.path().join("Arduino15");
        fs::create_dir_all(data.join("lib")).unwrap();
        fs::write(data.join("lib/Header.h"),"original").unwrap();
        let bundle=temp.path().join("bundle");
        fs::create_dir_all(bundle.join("build/core")).unwrap();
        let mut m=Manifest{sketch:None,adapter:None,format:1,version:"3".into(),target:"esp32:esp32:esp32".into(),headers:vec!["Header.h".into()],
            data:"C:/old-data".into(),workspace:"C:/old-workspace".into(),dependencies:BTreeMap::new(),files:BTreeMap::new()};
        m.dependencies.insert("lib/Header.h".into(),hash(&data.join("lib/Header.h")).unwrap());
        for (name,bytes) in [
            ("core/core.a",b"objects".as_slice()),
            ("core/main.d",b"C:/old-workspace/build/core/main.o: C:/old-data/lib/Header.h"),
            ("libraries.cache",b"[\"C:/old-data/lib\"]"),
            ("includes.cache",b"[]"),
            ("build.options.json",b"{}"),
        ]{
            let path=bundle.join("build").join(name);fs::write(&path,bytes).unwrap();m.files.insert(name.into(),hash(&path).unwrap());
        }
        fs::write(bundle.join("manifest.json"),serde_json::to_vec(&m).unwrap()).unwrap();
        let ws=Workspace::open(temp.path(),"test","3",&cli).unwrap();
        assert!(!import_from(&ws,&cli,"4",&bundle,&data).unwrap());
        fs::write(data.join("lib/Header.h"),"changed").unwrap();
        assert!(!import_from(&ws,&cli,"3",&bundle,&data).unwrap());
        fs::write(data.join("lib/Header.h"),"original").unwrap();
        fs::write(bundle.join("build/core/core.a"),"corrupt").unwrap();
        assert!(!import_from(&ws,&cli,"3",&bundle,&data).unwrap());
        assert!(!ws.build.exists());
        fs::write(bundle.join("build/core/core.a"),"objects").unwrap();
        assert!(import_from(&ws,&cli,"3",&bundle,&data).unwrap());
        assert!(ws.indexed(&cli,&m.headers));
        let dep=fs::read_to_string(ws.build.join("core/main.d")).unwrap();
        assert!(!dep.contains("old-workspace")&&!dep.contains("old-data"));
        assert_eq!(fs::read(ws.build.join("core/core.a")).unwrap(),b"objects");
    }
}
