//! Pinned, verified QEMU-only recipe for standalone Arduino sketches.
//! Use the same GCC, linker, core and esptool as Arduino CLI. The CLI still
//! handles custom libraries, prototype generation and all physical uploads.
use super::{runtime_flags, MAP, SHIMS};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::Duration,
};

fn standalone(source: &str) -> bool {
    source.lines().all(|line| {
        let Some(rest) = line.trim_start().strip_prefix('#') else {
            return true;
        };
        let Some(rest) = rest.trim_start().strip_prefix("include") else {
            return true;
        };
        // A trailing pin assignment or wiring comment does not require
        // Arduino library discovery. Still defer macros and library paths.
        let rest = rest.trim_start();
        let close = match rest.as_bytes().first() {
            Some(b'<') => '>',
            Some(b'"') => '"',
            _ => return false,
        };
        let Some((name, tail)) = rest[1..].split_once(close) else {return false};
        let tail = tail.trim();
        if !tail.is_empty() && !tail.starts_with("//")
            && !(tail.starts_with("/*") && tail.ends_with("*/")) {
            return false;
        }
        matches!(
            name,
            "Arduino.h"
                | "PinFlowRadio.h"
                | "PinFlowR4.h"
                | "PinFlowBLEClient.h"
                | "PinFlowESPNow.h"
                | "esp_camera.h"
                | "esp_heap_caps.h"
                | "mbedtls/base64.h"
                | "stdint.h" | "stdio.h" | "stdlib.h" | "stddef.h"
                | "string.h" | "math.h" | "time.h" | "limits.h" | "ctype.h"
                | "algorithm" | "array" | "cmath" | "cstdint" | "cstring"
                | "functional" | "map" | "memory" | "string" | "utility" | "vector"
                | "deque" | "list" | "set" | "queue" | "tuple" | "bitset" | "optional"
                | "unordered_map" | "unordered_set" | "numeric" | "limits" | "type_traits"
                | "cstddef" | "cstdio" | "cstdlib" | "chrono" | "atomic" | "span"
                | "esp_attr.h" | "esp_log.h" | "esp_err.h" | "esp_chip_info.h"
                | "esp_mac.h" | "esp_idf_version.h" | "esp_random.h" | "driver/ledc.h"
                | "freertos/semphr.h" | "freertos/timers.h" | "freertos/event_groups.h"
                | "freertos/FreeRTOS.h" | "freertos/task.h" | "freertos/queue.h"
                | "esp_system.h" | "esp_timer.h" | "esp_sleep.h" | "driver/gpio.h"
        ) || name.strip_suffix(".h").is_some_and(|n| SHIMS.contains(&n))
    })
}

fn run(cmd: &mut Command, epoch: usize) -> io::Result<()> {
    let cancelled = || io::Error::new(io::ErrorKind::Interrupted, "Compilation cancelled");
    if epoch != crate::compiler::epoch() {
        return Err(cancelled());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child = cmd
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::inherit())
        .spawn()?;
    #[cfg(windows)]
    let _owner = {
        use std::os::windows::io::AsRawHandle;
        crate::compiler::idle_group::own(child.as_raw_handle())
    };
    loop {
        if let Some(status) = child.try_wait()? {
            return if status.success() {
                Ok(())
            } else {
                Err(io::Error::other("Use Arduino CLI for this sketch"))
            };
        }
        if epoch != crate::compiler::epoch() {
            let _ = child.kill();
            let _ = child.wait();
            return Err(cancelled());
        }
        thread::sleep(Duration::from_millis(25));
    }
}

pub(super) fn build(
    root: &Path,
    jobs: usize,
    properties: &[String],
    log: &impl Fn(&str),
) -> io::Result<bool> {
    if !cfg!(windows) || !properties.iter().any(|s| s == super::FIXED_PARTITIONS) {
        return Ok(false);
    }
    let epoch = crate::compiler::epoch();
    let sketch = root.join("Simulation");
    let input = sketch.join("Simulation.ino");
    let src = fs::read_to_string(&input)?;
    if !standalone(&src) {
        return Ok(false);
    }
    let build = super::build_dir(root);
    let Some(local) = std::env::var_os("LOCALAPPDATA") else {
        return Ok(false);
    };
    let installed = PathBuf::from(local).join("Arduino15");
    let data = installed.join("packages/esp32");
    let platform = data.join("hardware/esp32/3.3.12");
    let sdk = data.join("tools/esp32-libs/3.3.12");
    let bin = data.join("tools/esp-x32/2601/bin");
    let tool = data.join("tools/esptool_py/5.3.1/esptool.exe");
    let core = build.join("core/core.a");
    let proof: serde_json::Value =
        serde_json::from_slice(&fs::read(root.join("native-prebuild.json"))?)?;
    let expected = proof["dependencies"]
        ["packages/esp32/tools/esp-x32/2601/bin/xtensa-esp32-elf-g++.exe"]
        .as_u64();
    if expected.is_none()
        || proof["data"].as_str().map(Path::new) != Some(installed.as_path())
        || proof["assets"]["core/core.a"].as_u64().is_none()
        || !core.exists()
        || !tool.exists()
        || !sdk.is_dir()
        || !super::default_partitions(&build)
    {
        return Ok(false);
    }
    let folder = tempfile::tempdir_in(root)?;
    let work = folder.path();
    let cpp = work.join("Simulation.ino.cpp");
    fs::write(
        &cpp,
        format!("#include <Arduino.h>\n#line 1 {:?}\n{}", input, src),
    )?;
    let cpp_obj = work.join("sketch.o");
    let c_obj = work.join("io.o");
    let c = sketch.join("PinFlowPeripherals.c");
    let flags = sdk.join("flags");
    let gcc = bin.join("xtensa-esp32-elf-gcc.exe");
    let gpp = bin.join("xtensa-esp32-elf-g++.exe");
    let compile = |driver: &Path, opts: &str, source: &Path, object: &Path| {
        run(
            Command::new(driver)
                .args(["-MMD", "-c"])
                .arg(format!("@{}", flags.join(opts).display()))
                .args([
                    "-w",
                    "-Os",
                    "-Werror=return-type",
                    "-DF_CPU=240000000L",
                    "-DARDUINO=10607",
                    "-DARDUINO_ESP32_DEV",
                    "-DARDUINO_ARCH_ESP32",
                    r#"-DARDUINO_BOARD="ESP32_DEV""#,
                    r#"-DARDUINO_VARIANT="esp32""#,
                    "-DARDUINO_PARTITION_default",
                    r#"-DARDUINO_HOST_OS="windows""#,
                    r#"-DARDUINO_FQBN="esp32:esp32:esp32:FlashMode=dio""#,
                    "-DESP32=ESP32",
                    "-DCORE_DEBUG_LEVEL=0",
                    "-DARDUINO_RUNNING_CORE=1",
                    "-DARDUINO_EVENT_RUNNING_CORE=1",
                    "-DARDUINO_USB_CDC_ON_BOOT=0",
                ])
                .arg(format!("@{}/defines", flags.display()))
                .arg("-I")
                .arg(&sketch)
                .arg("-iprefix")
                .arg(format!("{}/include/", sdk.display()))
                .arg(format!("@{}/includes", flags.display()))
                .arg("-I")
                .arg(sdk.join("dio_qspi/include"))
                .arg("-I")
                .arg(platform.join("cores/esp32"))
                .arg("-I")
                .arg(platform.join("variants/esp32"))
                .arg(format!("@{}/build_opt.h", build.display()))
                .arg("-g0")
                .arg(source)
                .arg("-o")
                .arg(object),
            epoch,
        )
    };
    log("Compiling with verified ESP32 core…\n");
    let started=std::time::Instant::now();
    if jobs > 1 {
        thread::scope(|scope| {
            let io = scope.spawn(|| compile(&gcc, "c_flags", &c, &c_obj));
            let app = compile(&gpp, "cpp_flags", &cpp, &cpp_obj);
            io.join()
                .map_err(|_| io::Error::other("Compiler thread stopped"))??;
            app
        })?;
    } else {
        compile(&gcc, "c_flags", &c, &c_obj)?;
        compile(&gpp, "cpp_flags", &cpp, &cpp_obj)?;
    }
    log(&format!("Linking simulation firmware… (compile {} ms)\n",started.elapsed().as_millis()));
    let linking=std::time::Instant::now();
    // Only the symbol addresses are needed for QEMU's mailbox. Omit the
    // cross-reference report and DWARF data, while keeping the symbol table.
    let link_flags=work.join("link.flags");
    let flags_text=fs::read_to_string(flags.join("ld_flags"))?;
    fs::write(&link_flags,flags_text.replace("-Wl,--cref ", " "))?;
    let elf = work.join("Simulation.ino.elf");
    let image = work.join("Simulation.ino.bin");
    run(
        Command::new(&gpp)
            .arg(format!("-Wl,--Map={}", work.join(MAP).display()))
            .arg("-L")
            .arg(sdk.join("lib"))
            .arg("-L")
            .arg(sdk.join("ld"))
            .arg("-L")
            .arg(sdk.join("dio_qspi"))
            .args([
                "-Wl,--wrap=esp_panic_handler",
                "-Wl,--wrap=esp_bt_mem_release",
                "-Wl,--wrap=esp_bt_controller_mem_release",
                "-Wl,--wrap=_ZN4chip11DeviceLayer8Internal10ESP32Utils13InitWiFiStackEv",
                "-Wl,--wrap=_Z21esp_matter_mem_callocjj",
                "-Wl,--wrap=_Z22esp_matter_mem_reallocPvj",
                "-Wl,--wrap=_Z19esp_matter_mem_freePv",
            ])
            .arg(format!("@{}",link_flags.display()))
            .arg("-Wl,-S")
            .arg(format!("@{}/ld_scripts", flags.display()))
            .arg(runtime_flags().split_once('=').unwrap().1)
            .arg("-Wl,--start-group")
            .arg(&c_obj)
            .arg(&cpp_obj)
            .arg(core)
            .arg(format!("@{}/ld_libs", flags.display()))
            .args(["-Wl,--end-group", "-Wl,-EL", "-o"])
            .arg(&elf),
        epoch,
    )?;
    log(&format!("Packing simulation image… (link {} ms)\n",linking.elapsed().as_millis()));
    run(
        Command::new(tool)
            // PyInstaller unpacks DLLs on every invocation. Keep that work
            // private to this build, including simultaneous board builds.
            .env("TEMP", work)
            .env("TMP", work)
            .args([
                "--chip",
                "esp32",
                "elf2image",
                "--flash-mode",
                "dio",
                "--flash-freq",
                "80m",
                "--flash-size",
                "4MB",
                "--elf-sha256-offset",
                "0xb0",
                "-o",
            ])
            .arg(&image)
            .arg(&elf),
        epoch,
    )?;
    if fs::metadata(&image)?.len() > 1310720 {
        return Ok(false);
    }
    fs::copy(image, build.join("Simulation.ino.bin"))?;
    fs::copy(work.join(MAP), build.join(MAP))?;
    fs::copy(
        platform.join("tools/partitions/boot_app0.bin"),
        build.join("boot_app0.bin"),
    )?;
    fs::write(build.join("flash_args"),"--flash-mode dio --flash-freq 80m --flash-size 4MB\n0x1000 Simulation.ino.bootloader.bin\n0x8000 Simulation.ino.partitions.bin\n0xe000 boot_app0.bin\n0x10000 Simulation.ino.bin\n")?;
    fs::write(
        build.join("pinflow-direct.json"),
        serde_json::to_vec(&[
            platform.join("cores/esp32"),
            platform.join("variants/esp32"),
        ])?,
    )?;
    Ok(true)
}

#[test]
fn external_headers_stay_with_cli() {
    assert!(standalone("#include <WiFi.h>\n#include \"PinFlowRadio.h\""));
    assert!(standalone("# include <WiFi.h> // station\n#include <vector>\n#include \"time.h\" /* clock */"));
    assert!(standalone("#include <freertos/task.h>\n#include <esp_sleep.h>"));
    assert!(standalone("#include <esp_err.h>\n#include <optional>\n#include <freertos/timers.h>"));
    assert!(!standalone("#include <WiFi.h>\n#include <Servo.h> // external"));
    assert!(standalone("#include \"PinFlowR4.h\""));
    assert!(!standalone("#include \"PinFlowR4.h\"\n#include <Wire.h>"));
    assert!(!standalone("#include <vector"));
    assert!(!standalone(" # include <Servo.h>"));
    assert!(!standalone("#include CUSTOM_HEADER"));
}
