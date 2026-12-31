//! Pinned, verified QEMU-only recipe for standalone Arduino sketches.
//! Use the same GCC, linker, core and esptool as Arduino CLI. The CLI still
//! handles unknown recipes, prototype generation and all physical uploads.
use super::{runtime_flags, MAP, SHIMS};
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    thread,
    time::Duration,
};

type Sources=std::collections::BTreeMap<String,String>;

#[cfg(test)]
fn standalone(source: &str) -> bool {
    direct_project(source,&Sources::new())
}

// The fast path builds one C++ translation unit. Additional source files,
// generated prototypes and unsupported libraries need the CLI's discovery.
#[cfg(test)]
fn direct_project(main:&str,files:&Sources)->bool {
    direct_libraries(main,files).is_some()
}

// Known source-only library families. Resolve actual installed sources for
// each build, never substitute stub headers or a cached application image.
fn recipe(header:&str)->Option<&'static [&'static str]> {
    Some(match header {
        "Wire.h"=>&["Wire"],
        "SPI.h"=>&["SPI"],
        "ArduinoJson.h"|"ArduinoJson.hpp"=>&["ArduinoJson"],
        "HX711.h"=>&["HX711"],
        "Ultrasonic.h"=>&["Ultrasonic"],
        "OneWire.h"=>&["OneWire"],
        "DallasTemperature.h"=>&["DallasTemperature","OneWire"],
        "Keypad.h"=>&["Keypad"],
        "Adafruit_BMP280.h"=>&["Adafruit_BMP280_Library","Adafruit_Unified_Sensor","Adafruit_BusIO","Wire","SPI"],
        "Adafruit_BME280.h"=>&["Adafruit_BME280_Library","Adafruit_Unified_Sensor","Adafruit_BusIO","Wire","SPI"],
        "Adafruit_ST77xx.h"=>&["Adafruit_ST7735_and_ST7789_Library","Adafruit_GFX_Library","Adafruit_BusIO","Wire","SPI"],
        "Adafruit_I2CDevice.h"|"Adafruit_SPIDevice.h"|"Adafruit_BusIO_Register.h"=>&["Adafruit_BusIO","Wire","SPI"],
        "Adafruit_PWMServoDriver.h"=>&["Adafruit_PWM_Servo_Driver_Library","Adafruit_BusIO","Wire","SPI"],
        "Adafruit_MPU6050.h"=>&["Adafruit_MPU6050","Adafruit_Unified_Sensor","Adafruit_BusIO","Wire","SPI"],
        "DHT.h"|"DHT_U.h"=>&["DHT_sensor_library","Adafruit_Unified_Sensor"],
        "DFRobotDFPlayerMini.h"=>&["DFRobotDFPlayerMini"],
        "LiquidCrystal.h"=>&["LiquidCrystal"],
        "Adafruit_Sensor.h"=>&["Adafruit_Unified_Sensor"],
        "ESP32Servo.h"|"ESP32PWM.h"=>&["ESP32Servo"],
        "LiquidCrystal_I2C.h"=>&["LiquidCrystal_I2C","Wire"],
        "Adafruit_GFX.h"|"Adafruit_SPITFT.h"|"Adafruit_GrayOLED.h"=>
            &["Adafruit_GFX_Library","Adafruit_BusIO","Wire","SPI"],
        "Adafruit_SSD1306.h"=>&["Adafruit_SSD1306","Adafruit_GFX_Library","Adafruit_BusIO","Wire","SPI"],
        "Adafruit_ST7735.h"|"Adafruit_ST7789.h"=>
            &["Adafruit_ST7735_and_ST7789_Library","Adafruit_GFX_Library","Adafruit_BusIO","Wire","SPI"],
        _=>return None,
    })
}

fn source_plan(names:&[&str],platform:&Path,user:&Path,files:&Sources)->io::Result<Option<(Vec<PathBuf>,Vec<PathBuf>)>>{
    let mut includes=Vec::new();
    let mut sources=Vec::new();
    let mut roots=Vec::new();
    if user.try_exists()? {
        for entry in fs::read_dir(user)? {
            let dir=entry?.path();
            if dir.is_dir(){roots.push(dir);}
        }
    }
    for &name in names {
        let builtin=matches!(name,"Wire"|"SPI");
        let root=if builtin{platform.join("libraries").join(name)}else{user.join(name)};
        let modern=root.join("src").is_dir();
        let dir=if modern{root.join("src")}else{root.clone()};
        let header=match name{
            "Adafruit_GFX_Library"=>"Adafruit_GFX.h".into(),
            "Adafruit_Unified_Sensor"=>"Adafruit_Sensor.h".into(),
            "DHT_sensor_library"=>"DHT.h".into(),
            "Adafruit_BMP280_Library"=>"Adafruit_BMP280.h".into(),
            "Adafruit_BME280_Library"=>"Adafruit_BME280.h".into(),
            "Adafruit_PWM_Servo_Driver_Library"=>"Adafruit_PWMServoDriver.h".into(),
            "Adafruit_BusIO"=>"Adafruit_I2CDevice.h".into(),
            "Adafruit_ST7735_and_ST7789_Library"=>"Adafruit_ST77xx.h".into(),
            _=>format!("{name}.h"),
        };
        if !dir.join(&header).is_file()||root.join("utility").is_dir(){return Ok(None)}
        let props=fs::read_to_string(root.join("library.properties"))?;
        if props.lines().any(|l|matches!(l.split('=').next().unwrap_or("").trim(),"precompiled"|"ldflags"|"dot_a_linkage")){return Ok(None)}
        if files.keys().any(|p|Path::new(p).file_name()==Some(header.as_ref())) ||
            roots.iter().any(|p|*p!=root&&(p.join(&header).is_file()||p.join("src").join(&header).is_file())){return Ok(None)}
        let mut scan=vec![dir.clone()];
        while let Some(folder)=scan.pop(){
            for entry in fs::read_dir(folder)?{
                let entry=entry?;
                let path=entry.path();
                let kind=entry.file_type()?;
                if kind.is_symlink(){return Ok(None)}
                if kind.is_dir(){
                    if modern{scan.push(path);}
                }else if kind.is_file(){
                    match path.extension().and_then(|s|s.to_str()){
                        Some("cpp"|"c")=>sources.push(path),
                        Some("a"|"S"|"s"|"cc"|"cxx")=>return Ok(None),
                        _=>{}
                    }
                }
            }
        }
        includes.push(dir);
    }
    sources.sort();
    Ok(Some((includes,sources)))
}
fn direct_libraries(main:&str,files:&Sources)->Option<Vec<&'static str>> {
    let mut buses=Vec::new();
    (files.keys().all(|path|matches!(
        path.rsplit('.').next().unwrap_or_default().to_ascii_lowercase().as_str(),
        "h"|"hpp"|"hh"|"hxx"|"inl"|"inc"|"tpp"
    )) && supported_includes(main,files,&mut buses)
        && files.values().all(|text|supported_includes(text,files,&mut buses))
        && (buses.is_empty() || !main.contains("PinFlowR4.h"))).then_some(buses)
}

fn supported_includes(source: &str,files:&Sources,buses:&mut Vec<&'static str>) -> bool {
    // Every simulation workspace contains the radio adapter. Do not route a
    // hardware-only include through CLI discovery. Leave the code itself and
    // conditional evaluation to GCC, and be conservative with nested branches.
    let mut hardware_only=false;
    source.lines().all(|line| {
        let directive=line.trim();
        if directive==r#"#if !__has_include("PinFlowRadio.h")"# {
            if hardware_only { return false; }
            hardware_only=true;
            return true;
        }
        if hardware_only {
            if directive.starts_with("#if") { return false; }
            if directive.starts_with("#endif") || directive.starts_with("#else") || directive.starts_with("#elif") {
                hardware_only=false;
            }
            return true;
        }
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
        if let Some(deps)=recipe(name) {
            for &dep in deps{if !buses.contains(&dep){buses.push(dep);}}
            return true;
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
                | "cctype" | "climits" | "cfloat" | "cinttypes"
                | "bit" | "complex" | "iomanip" | "iterator" | "sstream" | "stack" | "variant"
                | "deque" | "list" | "set" | "queue" | "tuple" | "bitset" | "optional"
                | "unordered_map" | "unordered_set" | "numeric" | "limits" | "type_traits"
                | "cstddef" | "cstdio" | "cstdlib" | "chrono" | "atomic" | "span"
                | "esp_attr.h" | "esp_log.h" | "esp_err.h" | "esp_chip_info.h"
                | "esp_mac.h" | "esp_idf_version.h" | "esp_random.h" | "driver/ledc.h"
                | "freertos/semphr.h" | "freertos/timers.h" | "freertos/event_groups.h"
                | "freertos/FreeRTOS.h" | "freertos/task.h" | "freertos/queue.h"
                | "esp_system.h" | "esp_timer.h" | "esp_sleep.h" | "driver/gpio.h"
        ) || files.contains_key(name) || files.contains_key(&format!("include/{name}"))
          || name.strip_suffix(".h").is_some_and(|n| SHIMS.contains(&n))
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
    files: &Sources,
    log: &impl Fn(&str),
) -> io::Result<bool> {
    if !cfg!(windows) || !properties.iter().any(|s| s == super::FIXED_PARTITIONS) {
        return Ok(false);
    }
    let epoch = crate::compiler::epoch();
    let sketch = root.join("Simulation");
    let input = sketch.join("Simulation.ino");
    let src = fs::read_to_string(&input)?;
    let Some(buses)=direct_libraries(&src,files) else { return Ok(false) };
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
    let (includes,sources)=if buses.is_empty(){(vec![],vec![])}else{
        let Some(user)=crate::native_cache::user_libraries() else{return Ok(false)};
        let Some(plan)=source_plan(&buses,&platform,&user,files)? else{return Ok(false)};
        plan
    };
    let objects:Vec<_>=(0..sources.len()).map(|i|work.join(format!("lib{i}.o"))).collect();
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
                .arg("-I")
                .arg(sketch.join("include"))
                .arg("-iprefix")
                .arg(format!("{}/include/", sdk.display()))
                .arg(format!("@{}/includes", flags.display()))
                .arg("-I")
                .arg(sdk.join("dio_qspi/include"))
                .arg("-I")
                .arg(platform.join("cores/esp32"))
                .arg("-I")
                .arg(platform.join("variants/esp32"))
                .args(includes.iter().flat_map(|p|[std::ffi::OsStr::new("-I"),p.as_os_str()]))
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
    let mut units=vec![(&gpp,"cpp_flags",cpp,&cpp_obj),(&gcc,"c_flags",c,&c_obj)];
    for (source,obj) in sources.into_iter().zip(&objects){
        let (driver,opts)=if source.extension()==Some("c".as_ref()){(&gcc,"c_flags")}else{(&gpp,"cpp_flags")};
        units.push((driver,opts,source,obj));
    }
    // Schedule large library sources first to reduce the final single-worker tail.
    // Keep sketch diagnostics first and preserve the original linker order.
    units[2..].sort_by_cached_key(|(_,_,path,_)|std::cmp::Reverse(fs::metadata(path).map(|m|m.len()).unwrap_or(0)));
    // Keep slots occupied while longer translation units finish.
    let next=std::sync::atomic::AtomicUsize::new(0);
    thread::scope(|scope| -> io::Result<()> {
        let workers:Vec<_>=(0..jobs.clamp(1,units.len())).map(|_|scope.spawn(||->io::Result<()>{
            use std::sync::atomic::Ordering::Relaxed;
            while let Some((driver,opts,source,obj))=units.get(next.fetch_add(1,Relaxed)){
                if let Err(e)=compile(driver,opts,source,obj){next.store(units.len(),Relaxed);return Err(e)}
            }
            Ok(())
        })).collect();
        for handle in workers{handle.join().map_err(|_|io::Error::other("Compiler thread stopped"))??;}
        Ok(())
    })?;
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
            .args(&objects)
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
        serde_json::to_vec(&[platform.join("cores/esp32"),platform.join("variants/esp32")]
            .into_iter().chain(includes).collect::<Vec<_>>())?,
    )?;
    Ok(true)
}

#[test]
fn header_only_projects_use_the_core_without_ignoring_other_translation_units() {
    let mut files=Sources::from([("include/Config.h".into(),"#include <WiFi.h>".into())]);
    let main="#include \"Config.h\"";
    assert!(direct_project(main,&files));
    files.insert("src/helper.cpp".into(),"int helper(){ return 1; }".into());
    assert!(!direct_project(main,&files));
    files.remove("src/helper.cpp");
    files.insert("include/Config.h".into(),"#include <Servo.h>".into());
    assert!(!direct_project(main,&files));
}

#[test]
fn bus_libraries_are_compiled_once_including_nested_headers(){
    assert_eq!(direct_libraries("#include <OneWire.h>\n#include <Keypad.h>\n#include <DallasTemperature.h>\n#include <sstream>",&Sources::new()).unwrap(),vec!["OneWire","Keypad","DallasTemperature"]);
    let sensors="#include <Adafruit_MPU6050.h>\n#include <DHT.h>\n#include <Adafruit_PWMServoDriver.h>\n#include <Adafruit_SPIDevice.h>\n#include <Ultrasonic.h>";
    assert_eq!(direct_libraries(sensors,&Sources::new()).unwrap(),vec!["Adafruit_MPU6050","Adafruit_Unified_Sensor","Adafruit_BusIO","Wire","SPI","DHT_sensor_library","Adafruit_PWM_Servo_Driver_Library","Ultrasonic"]);
    let files=Sources::from([("src/bus.h".into(),"#include <SPI.h>\n#include <Wire.h>".into())]);
    assert_eq!(direct_libraries("#include <Wire.h>\n#include \"src/bus.h\"", &files),Some(vec!["Wire","SPI"]));
    assert!(!direct_project("#include <Wire.h>\n#include <Servo.h>", &files));
}

#[test]
fn external_headers_stay_with_cli() {
    assert!(standalone("#if !__has_include(\"PinFlowRadio.h\")\n#include <LittleFS.h>\n#endif"));
    assert!(!standalone("#if !__has_include(\"PinFlowRadio.h\")\n#else\n#include <Servo.h>\n#endif"));
    assert!(!standalone("#if !__has_include(\"PinFlowRadio.h\")\n#endif\n#include <LittleFS.h>"));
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

#[test]
fn mixed_external_libraries_keep_one_copy_of_shared_dependencies(){
    assert_eq!(direct_libraries("#include <ESP32PWM.h>\n#include <ESP32Servo.h>\n#include <LiquidCrystal.h>\n#include <DFRobotDFPlayerMini.h>\n#include <Adafruit_Sensor.h>",&Sources::new()).unwrap(),
        ["ESP32Servo","LiquidCrystal","DFRobotDFPlayerMini","Adafruit_Unified_Sensor"]);
    let source="#include <ArduinoJson.h>\n#include <Adafruit_SSD1306.h>\n#include <LiquidCrystal_I2C.h>\n#include <Adafruit_GFX.h>\n#include <SPI.h>";
    assert_eq!(direct_libraries(source,&Sources::new()).unwrap(),
        ["ArduinoJson","Adafruit_SSD1306","Adafruit_GFX_Library","Adafruit_BusIO","Wire","SPI","LiquidCrystal_I2C"]);
    assert!(!standalone(&format!("{source}\n#include <UnknownBoard.h>")));
}

#[test]
fn sketchbook_conflict_or_link_flags_defer_to_cli(){
    let tmp=tempfile::tempdir().unwrap();
    let user=tmp.path();
    let lib=user.join("HX711");
    fs::create_dir(&lib).unwrap();
    fs::write(lib.join("HX711.h"),"").unwrap();
    fs::write(lib.join("HX711.cpp"),"").unwrap();
    let props=lib.join("library.properties");
    let plan=||source_plan(&["HX711"],user,user,&Sources::new()).unwrap();
    fs::write(&props,"ldflags=-lm").unwrap();
    assert!(plan().is_none());
    fs::write(&props,"name=HX711").unwrap();
    assert_eq!(plan().unwrap().1,[lib.join("HX711.cpp")]);
    fs::create_dir(user.join("Other")).unwrap();
    fs::write(user.join("Other/HX711.h"),"").unwrap();
    assert!(plan().is_none());
}

#[cfg(windows)]
#[test]
#[ignore="requires a local ESP32 simulation SDK and installed display libraries"]
fn cold_display_build(){
    let old=PathBuf::from(std::env::var_os("PINFLOW_BENCH_SDK").unwrap());
    let temp=tempfile::tempdir().unwrap();
    let root=temp.path();
    let previous=super::build_dir(&old);
    let dir=super::build_dir(root);
    fs::create_dir_all(dir.join("core")).unwrap();
    for name in ["core/core.a","partitions.csv","build_opt.h"]{
        fs::copy(previous.join(name),dir.join(name)).unwrap();
    }
    fs::copy(old.join("native-prebuild.json"),root.join("native-prebuild.json")).unwrap();
    let sketch=root.join("Simulation");
    fs::create_dir(&sketch).unwrap();
    for name in ["PinFlowPeripherals.c","PinFlowRadio.h"]{
        fs::copy(old.join("Simulation").join(name),sketch.join(name)).unwrap();
    }
    fs::write(sketch.join("Simulation.ino"),r#"#include <ArduinoJson.h>
#include <Wire.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <LiquidCrystal_I2C.h>
#include <Adafruit_I2CDevice.h>
#include <Adafruit_Sensor.h>
#include <HX711.h>
Adafruit_SSD1306 display(128,64,&Wire,-1);
LiquidCrystal_I2C lcd(0x27,16,2);
void setup(){
  Serial.begin(115200);
  Wire.begin(); SPI.begin();
  JsonDocument doc;
  doc["width"]=display.width();
  serializeJson(doc, Serial);
}
void loop(){delay(100);}
"#).unwrap();
    let start=std::time::Instant::now();
    assert!(build(root,7,&[super::FIXED_PARTITIONS.into()],&Sources::new(),&|s|print!("{s}")).unwrap());
    println!("Fresh display build finished in {:?}",start.elapsed());
}
