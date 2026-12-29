# PinFlow Studio QA review

## Retest of the Windows build

The original findings and reproduction steps below describe the previous build. See [the retest results](QA-RETEST.md) for changes and remaining limits.

## Original review

The most disruptive failure in the Windows app is a running line tracer returning to the starting straight after a tab switch. The most consequential simulation error is a short circuit on one board disabling a second, electrically independent circuit. Fix both before tuning the line follower again.

Review target — working tree based on `f60a1f9`, plus the existing Windows release. The working tree includes uncommitted work. The EXE was tested separately and was not rebuilt. Its SHA-256 is `1D9DD700B6D433974CBB6B2782F2F2116D78F4B98973544A699253BDD5662876`.

| Priority | Count | Evidence |
| --- | ---: | --- |
| P1 | 4 | 1 desktop failure, 1 solver failure, 1 conditional recovery risk, 1 cache issue found in code |
| P2 | 8 | 6 targeted probes and 2 findings from code review |
| P3 | 4 | 2 editor probes, 1 simulation limitation and 1 performance measurement |

**Evidence key.** Desktop means the actual Windows EXE. Probe means a focused test of the implementation with specified inputs, sometimes with a simulated host. Review means the failure path was identified in source and still needs an end-to-end test. The 16 items include risks and limitations.

## P1 — Simulation accuracy and project recovery

### 01 · Switching to Code resets the moving vehicle — Desktop

Open [2WD Line Tracer](../examples/2wd-line-tracer.pinflow.json), use Top view and the 180 × 120 cm mat. Run until the first bend, switch to Code for about three seconds, then return to Circuit and restore the same view. The clock kept advancing, but the car appeared back on the starting straight. A second run showed the same loss of progress on the straight.

| Stage | Simulation clock | Position of Uno SCL marker, approximate mm | Serial behavior |
| --- | --- | --- | --- |
| Start | Before run | −344, 421 | Waiting |
| Bend | 5.00 s | −702, 258 | Left 286, Right 931, turning right |
| Back from Code | 7.70 s | −384, 421 | Left 501, Right 522, straight |
| Continuing | 8.24 s | −447, 421 | Left 512, Right 512, straight |

The marker was measured from the top-view projection, not the chassis center. [App.tsx L960](../src/App.tsx#L960) unmounts Bench outside Circuit when there are no cameras. [Bench L323–324](../src/circuit/Bench.tsx#L323) removes the feedback callback and [L453](../src/circuit/Bench.tsx#L453) disposes the scene. [The simulation loop](../src/simulation/useSimulation.ts#L212) still advances. [The scene](../src/circuit/scene/benchScene.ts#L520) initializes a new pose.

**Fix and verify.** Keep vehicle pose, velocity and sensor stepping with the running simulation across view changes. Suspend only drawing. Switch through Code and Blocks during several bends. Compare vehicle progress and sensor readings against an uninterrupted run at equal simulation time. Stop and Reset must still return to the initial pose.

### 02 · A fault disables unrelated power supplies — Solver probe

Two independent simulated Unos, no shared wire. Uno 1 powers a servo from 5V/GND with D9 as signal. Adding a simulated short between U2 5V and U2 GND correctly identified U2, but also changed Uno 1 AVCC from 5 V to 0 V and its servo from 5 V to 0 V with `Supply fault`. This test is for simulation only.

[dc.ts](../src/electronics/dc.ts#L98) uses a global fault in downstream checks including [AVCC](../src/electronics/dc.ts#L921). Scope supply shutdown to affected sources and paths. Verify separate supplies, shared ground with separate positive rails, and genuinely shared positive rails. Keep the original fault warning.

### 03 · One window can displace another unsaved session — Conditional probe

Using the real [session functions](../src/app/session.ts#L48) with one shared in-memory storage object, save A, save B, then edit A twice. Both current and previous records recovered A. B was no longer recoverable from those slots. This models concurrent windows sharing a profile. Two actual desktop windows were not tested. Explicitly saved project files were unaffected by this probe.

[The app autosaves on multiple events](../src/App.tsx#L709). Give live sessions distinct recovery records or enforce a single editor per profile. Test concurrent edits, backgrounding, crash recovery and independent reopen before claiming multi-window safety.

### 04 · AVR Run can select stale firmware after a library change — Review

[Run checks cached HEX](../src/simulation/useSimulation.ts#L523) by board instance and sketch text before consulting the latest compile. [Cache cleanup](../src/simulation/useSimulation.ts#L444) follows the project epoch. [Library installation](../src/App.tsx#L942) invalidates other build state but leaves this cache intact. The same source can therefore run an older binary after a successful recompile.

Use one build identity covering target, source and dependency versions. In a disposable profile run a sketch that prints a library version, update that library, explicitly compile and run unchanged code. Check single-board and Run all. No installed library was changed during this audit.

## P2 — Functional defects and compatibility gaps

| ID and evidence | What happens | Correction and acceptance test |
| --- | --- | --- |
| 05 · Vehicle edits · Review | [Scene update](../src/circuit/scene/benchScene.ts#L1036) resets the vehicle whenever the parts object changes or the mat is resized. An unrelated part edit reaching this path can erase progress. | Reset only for explicit reset or a change requiring repositioning. Edit a detached component during motion and verify continuity. Handle a smaller mat with an explicit boundary check. |
| 06 · Virtual USB · Probe | With the [real Web Serial wrapper](../src-tauri/src/web-serial.js#L20) and a mocked host, a normal poll delivered bytes 65, 66. Awaiting a write of 88, 10 then immediately closing lost that command before the next poll. Reopening returned `Virtual USB unavailable`. Close and forget share the same handler. | Drain pending writes or return a delivery failure. Keep permission on close. Test write → close → reopen on the same handle, forget, disconnect and a stalled host. |
| 07 · False ESP32 panic · Probe | Feeding the ordinary serial message `Test: Guru Meditation Error: 0 errors` into [espFirmware](../src/boards/esp/espFirmware.ts#L79) yielded `panic=true`. [The simulation](../src/simulation/useSimulation.ts#L401) treats that as fatal. | Require corroborating emulator or crash evidence. Keep ordinary text visible and preserve genuine panic logs. Test split packets and a real simulated crash. |
| 08 · Conditional ESP includes · Probe | [Header substitution](../src/boards/esp/peripheralHeaders.ts#L12) consumes the first SD include even when inside `#if 0`, then deletes the active `#else` include. The resulting sketch calls SD_MMC without its declaration. | Preserve each branch and guard duplicate declarations in the replacement header. Test SD, SD_MMC and esp_camera with inactive first includes. |
| 09 · ESP32-CAM LCD Blocks · Probe | Generating LCD Clear gave no diagnostics. It emitted `blockLcd.init()` without setting Wire pins. [The generator](../src/editor/generator.ts#L284) reserves 21/22, which the [CAM headers](../src/boards/esp/espPins.ts#L13) do not expose. The [working example](../examples/ESP32-CAM-Gestures-LCD/ESP32-CAM-Gestures-LCD.ino#L38) initializes 13/14. | Use board-specific, configurable pins and validate other assignments including SD_MMC. Check both generated code and visible LCD output in simulation. |
| 10 · ESP SD directory listing · Review | [The bridge](../src/storage/sdBridge.ts#L62) can list a directory name but rejects its file lookup. [The File adapter](../src/storage/PinFlowSD.h#L85) recognizes only the root as a directory. An invalid handle can end an ordinary enumeration loop before later files appear. | Pass entry type and directory path through the bridge. Test an empty directory, a nested file and a sibling file after the directory. Verify rewind and end of list. |
| 11 · DFPlayer USB portability · Probe | [Portable export](../src/app/portable.ts#L9) includes microSD IDs only. A DFPlayer with a USB drive retained the original local USB ID after pack and unpack. Local copies can share a drive and a new machine lacks the contents. The menu promises SD export only. | Either include USB volumes with new IDs or explicitly warn and detach them. Import twice and verify the copies cannot change each other’s USB files. |
| 12 · Zero-width Map input · Probe | [Blocks](../src/editor/generator.ts#L321) emitted `map(3, 5, 5, 0, 10)` with no diagnostic. The input span is zero, causing division by zero in the map calculation. | Reject equal constant bounds and handle equal runtime values explicitly. Preserve reversed, nonzero ranges. |

Minimal input for issue 08

```cpp
#if 0
#include <SD.h>
#else
#include <SD_MMC.h>
#endif
void setup() { SD_MMC.begin(); }
void loop() {}
```

## P3 — Editor guidance, simulation scope and performance

| ID and evidence | Finding | Follow-up |
| --- | --- | --- |
| 13 · Block ordering · Probe | [The generator](../src/editor/generator.ts#L281) accepted `Serial.println(777)` before `Serial.begin(9600)` in setup. A later initialization satisfies the presence check. | Warn on a definite use before initialization. Respect control flow and intentional pin preloading. |
| 14 · Pin choices · Probe | [The digital output dropdown](../src/editor/blocks.ts#L93) offered 79 values. Uno validation rejected 59. The D0 through D8 aliases failed digital validation on every configured board. ESP32 PWM default 9 was rejected as reserved for flash. | Derive options and defaults from the selected board and operation. Keep invalid imported assignments visible with a correction prompt. |
| 15 · Multiple cars · Limitation | [The scene](../src/circuit/scene/benchScene.ts#L1044) selects the first visible chassis and tracks one vehicle pose. Multiple controller simulations do not imply independent vehicle motion. | Show the active vehicle and warn on a second chassis, or support distinct poses and collision checks per chassis. |
| 16 · 4WD rendering · Measurement | Intel UHD 620, moving 4WD, 20.3 animation callbacks per second over five seconds. A separate 12-interval sample averaged 52.1 ms. Dragging with 17 wires averaged 28.1 ms per pointer event. These are timings on one machine, not GPU frame counts. | Profile drawing, shadows, wire routing and input separately. Retest over 60 seconds with median and 95th percentile times before setting a performance target. |

## Test coverage

- TypeScript type checking passed. The app suite passed **757/757**. Rust passed **27**, with one live HTTPS test ignored.
- **13/13** standard Windows scenarios passed in isolated test profiles using the [desktop runner](../scripts/verify-avr-desktop.mjs). Cases covered startup, project flow, breadboards, workspace, keypad, instruments, SD persistence, OLED, router, scene, multiple boards, legacy project upgrade and DHT11. The additional tab-switch test failed outside that suite.
- All **32** example files parsed. Regenerating Blocks showed no difference where saved code was nonempty. **30** included circuits and were passed through the DC solver. Two files were code-only. Parsing and generation do not prove that every sketch runs correctly.
- **830** returned layouts passed validation after move, rotation, duplication or removal. Fifty additional rotation requests returned no placement and were excluded. Layout validity alone does not establish electrically correct wiring or visual fit.
- No physical board upload, real webcam accuracy test, live HTTPS connection, clean installer run or extended soak test. This review does not certify all possible circuits, third-party sketches or machines.

## Regression order

1. Add repeatable tab-switch and independent-power tests before changing simulation behavior.
2. Verify two-window recovery and changed-library execution in disposable profiles.
3. Cover USB close, ESP serial detection, conditional headers, CAM LCD output, folder enumeration and portable storage.
4. Run editor validation and rendering benchmarks again. Repeat the desktop tests on the release candidate.

