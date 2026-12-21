fn main() {
    tauri_build::build();
    // A portable EXE may be copied without the optional esp-sdk directory.
    // Embed only the fixed simulation files needed by the native CLI cache.
    let root = std::path::Path::new("../releases/esp-sdk/qemu");
    let files = [
        "manifest.json", "build/core/core.a", "build/build_opt.h",
        "build/build.options.json", "build/file_opts", "build/includes.cache",
        "build/libraries.cache", "build/partitions.csv", "build/sdkconfig",
        "build/Simulation.ino.bootloader.bin",
    ];
    let mut source = String::from("&[\n");
    if root.is_dir() {
        println!("cargo:rerun-if-changed={}",root.display());
        if files.iter().all(|name|root.join(name).is_file()) {
            for name in files {
                source.push_str(&format!(
                    "({name:?}, include_bytes!(concat!(env!(\"CARGO_MANIFEST_DIR\"), \"/../releases/esp-sdk/qemu/{name}\")) as &[u8]),\n"
                ));
            }
        }
    }
    source.push(']');
    let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    std::fs::write(out.join("portable_sdk.rs"),source).unwrap();
}
