// cargo run --example esp-performance -- <output> <cli> <adapted.ino>
// Or use --export <isolated factory root> <bundle> after a clean QEMU build.
// --export-esp-sdk <factory root> <bundle> <version> exports the hardware SDK.

#[path = "../src-tauri/src/compiler.rs"]
mod compiler;
#[path = "../src-tauri/src/esp_cache.rs"]
mod esp_cache;
#[path = "../src-tauri/src/esp_sdk.rs"]
mod esp_sdk;
#[path = "../src-tauri/src/native_cache.rs"]
mod native_cache;
#[cfg(windows)]
#[path = "../src-tauri/src/qemu_bridge.rs"]
mod qemu_bridge;
#[path = "../src-tauri/src/sdk_bundle.rs"]
mod sdk_bundle;
use std::{
    fs,
    path::{Path, PathBuf},
    time::Instant,
};

pub fn main() {
    let args = std::env::args_os()
        .skip(1)
        .map(PathBuf::from)
        .collect::<Vec<_>>();
    #[cfg(windows)]
    if args
        .first()
        .is_some_and(|arg| arg == Path::new("--pinflow-qemu"))
    {
        qemu_bridge::run().unwrap();
        return;
    }
    if args.first().is_some_and(|p|p==Path::new("--check-merge")){
        let build=&args[1];
        assert!(esp_cache::merge_image(build).unwrap()==fs::read(build.join(esp_cache::FLASH)).unwrap());
        println!("QEMU image matches esptool byte for byte");
        return;
    }
    if args.first().is_some_and(|arg| arg == Path::new("--export-esp-sdk")) {
        if args.len() != 4 {
            std::process::exit(2);
        }
        if let Err(error) = sdk_bundle::export(&args[1], &args[2], &args[3].to_string_lossy()) {
            eprintln!("{error}");
            std::process::exit(1);
        }
        return;
    }
    assert_eq!(args.len(), 3);
    if args[0] == Path::new("--export") {
        fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(args[1].join("compile.lock"))
            .unwrap();
        sdk_bundle::export_for(&args[1], &args[2], "3.3.12", true).unwrap();
        return;
    }
    let base = &args[0];
    let cli = &args[1];
    let orig = fs::read_to_string(&args[2]).unwrap();
    let single = std::env::var("PINFLOW_BENCH_BOARD").ok();
    let build = |key: &str, tag: &str, batch: bool| {
        let board = if key.starts_with("espCam") {"esp32cam"} else if key.starts_with("nodeMcu") {"nodemcu"} else {"esp32"};
        let root = esp_cache::board_path(base, board, key).unwrap();
        let source = if single.is_some() {orig.clone()} else {format!("#define ROLE_TEXT \"ROLE?{tag}\"\n{}",orig.replace("\"ROLE?\"","ROLE_TEXT"))};
        let mut built = false;
        let log = |s: &str| print!("{key} {s}");
        let now = Instant::now();
        esp_cache::prepare(
            &root,
            cli,
            board,
            &source,
            |_, _| {
                built = true;
                let slot = compiler::simulation(false, batch, || {}).unwrap();
                let running=std::env::var("PINFLOW_BENCH_RUNNING").ok().and_then(|n|n.parse().ok()).unwrap_or(0);
                let jobs=compiler::live_jobs(slot.jobs,running);
                let Some(options) = esp_cache::build_args(&root, cli, jobs, log)? else {return Ok(())};
                println!("{} jobs, setup {:.2?}",jobs,now.elapsed());
                let status = native_cache::command(cli,&root)
                    .args(options)
                    .status()
                    .unwrap();
                if !status.success() {
                    return Err("Arduino CLI failed".to_string());
                }
                Ok(())
            },
            log,
        )
        .unwrap();
        println!("{key} {tag} built={built} elapsed={:?}", now.elapsed());
        built
    };
    if let Some(key) = &single {
        build(key, "single", false);
        return;
    }
    build("espDev", "A", false);
    build("espDev2", "B", false);
    assert!(!build("espDev", "A", false));
    let pair = |a: &str, b: &str, expected: bool| {
        let now = Instant::now();
        std::thread::scope(|s| {
            let left = s.spawn(|| build("espDev", a, true));
            let right = s.spawn(|| build("espDev2", b, true));
            assert_eq!(left.join().unwrap(), expected);
            assert_eq!(right.join().unwrap(), expected);
        });
        println!("pair built={expected} elapsed={:?}", now.elapsed());
    };
    pair("A", "B", false);
    pair("C", "D", true);
    pair("C", "D", false);
}
