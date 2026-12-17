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

First compilation below 60 seconds remains a performance target. Existing
measurements range from 43.5 to 126.8 seconds with prepared dependencies.
An installer containing a portable precompiled SDK is not yet implemented.
Current dependency profiles contain machine-specific paths and are prepared
locally. They must not be advertised as a portable SDK bundle.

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
