# ESP32 compilation in PinFlow Studio

The Compile action now offers cancellation, including a queued build. Cancellation
targets the compiler launched by PinFlow. Hardware upload is a separate operation.
The percentage in Build output represents estimated stages, not measured compiler
work completed. The build is successful only after Arduino CLI exits successfully
and the expected firmware artifact exists.

Obsolete hardware workspaces untouched for 30 days are cleared at most once an
hour. The current workspace, workspaces locked by another process, recent
workspaces and unrelated directories are preserved. The current toolchain cache
and QEMU workspace remain available.

QEMU uses a disposable per-machine flash image directly instead of copying it
twice. The original cache image remains separate from that writable image.

Fresh-project backend tests with the matching SDK measured 27.2 seconds for
GPIO/Serial and 35.6 seconds for WiFi/WebServer. These measurements include
SDK import and compilation of new source. No sketch firmware is reused.
The Windows installer includes a relocatable SDK for ESP32 Arduino 3.3.12 and
the esp32:esp32:esp32 target, with core objects and WiFi/WebServer dependencies.
On a fresh cache, PinFlow verifies installed dependency contents and bundle file
checksums, rewrites paths and generates a local index. A different core version,
modified dependencies or damaged objects cause a normal Arduino CLI build.
The matching Arduino CLI and board package must already be installed. The bundle
does not install board packages. Its corresponding platform sources and license
notices are included in the installer.

Run scripts/build-esp-sdk.ps1 after a release build to generate the installer SDK
from a new isolated factory workspace. Generated SDK resources are excluded from
Git. The bundle currently covers DevKit V1 and NodeMCU ESP-32S. New chip families
and board configurations require their own validated bundles.

The optimized path uses Arduino CLI's isolated native core cache instead of
forcing a custom build path that disables whole-core archive reuse. Verified
partition, bootloader and configuration assets replace eight Windows file-copy
hooks for the fixed 3.3.12 default target. GCC, Arduino preprocessing, dependency
discovery, linking and firmware generation still run normally.

PinFlow snapshots the resulting firmware and upload metadata using native file
copies. It disables redundant sketch export and its PowerShell helpers. Existing
upload snapshots remain separate from the shared compiler workspace. Installed
core discovery is reused while package directories and CLI configuration remain
unchanged.

Other core versions, custom project preparation files or custom CLI layouts use
the regular path. New libraries can require fresh compilation. The measurements
are specific to the tested machine and projects. QEMU's instrumented firmware
build has a separate cache and is not covered by these hardware timings.

PinFlow prepares Arduino CLI dependencies before the first explicit hardware
compile. Both ESP32 DevKit V1 and NodeMCU ESP-32S currently use the same
`esp32:esp32:esp32` target. The actual project still goes through Arduino CLI.

## When work starts

- PinFlow detects the installed ESP32 core through Arduino CLI. Core installation
  happens outside PinFlow. For a non-ESP project the desktop app waits 25 seconds
  before preparing the common WiFi and WebServer, BluetoothSerial, Wire and SPI
  profiles. The app must be visible when preparation starts.
- In an ESP32 project the selected sketch takes priority. After 3.5 seconds
  with a stable list of headers, PinFlow generates a temporary sketch with
  those includes and empty setup and loop functions. Ordinary edits to the
  function bodies leave that timer alone.
- Preparation handles simple literal .h and .hpp includes. Conditional includes,
  project macros, unusual header paths and missing libraries can make a seed
  incomplete or fail. Compile still invokes Arduino CLI on the original sketch.
- A foreground build waits for matching preparation. On Windows an unrelated
  speculative SDK build yields when its child processes can be stopped together.
  A single compiler slot per app process serializes builds. The job count depends
  on available memory and logical processors, with limits of 4 in the background
  and 8 in the foreground.

## Reuse and isolation

The app cache under `esp-hardware-v1` separates board target, core version and
CLI installation. Each workspace keeps one active include profile and up to
eight parked profiles. Header order matters. The workspace includes local copies
of sketch source and build artifacts, which may contain credentials.
Keep this cache private.

The dependency index checks library source timestamps, file sizes, library
metadata and platform configuration. Arduino CLI owns discovery, object reuse,
compilation and linking. The “dependencies prepared” message is an index match.
The CLI can still rebuild affected files. A locked or unavailable workspace
falls back to a temporary hardware build. Upload uses the successful build's
separate firmware snapshot. QEMU uses a separate build with simulation flags.

## Measuring first compile

1. Record the board, core version, headers and available CPU and memory. Time
   SDK preparation separately. A new installation can take several minutes.
2. Open a new sketch with those headers and a different body. Click Compile
   once. Record the elapsed time from the click to Build succeeded, including
   queue time. Check the dependency status and worker count in Build output.
3. Repeat with a different new project on the other supported ESP32 board.
   Add a deliberate compile error and check that the build fails and upload
   remains unavailable.
4. Change the include set, let preparation finish, then switch back. Also
   test a library update and an interrupted background build. Measure
   simulation startup and device upload separately from hardware compilation.

## ESP32 simulation

Each ESP32 tab owns a stable sketch and build path under
`esp32-simulation-v1/boards`. Run All can compile two independent sketches
within a shared job budget. Hardware compilation and uploads still take the
exclusive compiler lock. Use Stop all to prepare up to two clean paused
machines for the next run. Each expires after two minutes. Background
preparation starts after two idle seconds on a previously run tab.

Run `scripts/build-qemu-sdk.ps1` from the repository root to make the optional
`esp-sdk/qemu` directory beside the EXE. It uses the QEMU link wrappers and
DIO configuration and exports core and Network objects, never project
firmware. Without a matching package the app uses normal Arduino CLI
compilation. Additional libraries still need compiling on first use.

For timings, prepare NetworkSockets via `node scripts/prepare-radio-test.ts NetworkSockets`.
Set PINFLOW_ESP_SDK to the absolute esp-sdk directory. Run the esp-performance
Cargo example with three absolute paths for an empty output folder, Arduino
CLI and the generated NetworkSockets.ino. It checks the original tab again
after compiling a second tab, then tests two simultaneous edits and cache hits.
Use scripts/benchmark-esp-boot.ts with the example executable, merged image
and PICSimLab folder to compare process startup with standby resume. Set
PINFLOW_QEMU_TEST to that executable for the radio and peripheral tests.
PINFLOW_PYTHON_BRIDGE=1 selects the legacy bridge in the app.

The QEMU SDK also includes the C peripheral adapter object when exported from
a matching factory build. Adapter and radio header revisions are recorded in
its manifest. The importer relocates source paths before workspace paths in
dependency files and discovery caches. A mismatched adapter revision rejects
that SDK. A changed sketch is always compiled and linked. File verification
is reused within a process only while file size and modification time match.

Build queue cancellation checks now wake periodically even if no active
compiler exits. The esp-speed example runs the release build for measurement
and changes a Serial string that is present in the firmware. Debug harness
measurements include unoptimized host-side verification and should not be
used as release performance figures.
