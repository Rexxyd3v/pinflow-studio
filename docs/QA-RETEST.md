# PinFlow Studio Windows retest

## Vehicle physics, board controls and SD operations

EXE SHA-256 `87D2CE985A6D811CE50E4F3A40350A33429BC26C6A175DCB1900441C96BA3F51`

- 778 app tests and 27 Rust tests passed. The live HTTPS test was skipped.
- The 3D benchmark at 120 RPM measured 387.17 mm over one simulated second at both 10 and 25 FPS. It verified a restart after removing an obstacle, individual reset, camera tracking and framing of two moving cars.
- The Windows fleet test verified Run all, independent motion, Stop all and Run selected on two simulated Unos. Four AVR Blink workers also ran for 180 seconds without a reset. This checks continuity, not real-time speed under load.
- The browser storage test covered nested mkdir, rename, remove, rmdir and rejection of nonempty folder deletion. The ESP32 compiler accepted the simulation header with SD and SD_MMC. This was not an end-to-end QEMU run.

Repeat with `node scripts/benchmark-arduino-render.mjs`, `node scripts/verify-recovery-storage.mjs`, `node scripts/verify-avr-desktop.mjs releases/PinFlow-Studio.exe fleet` and `node scripts/soak-avr.mjs Blink.ino.hex 180 4` using compiled ATmega328P Blink firmware.

## Multiple chassis and interaction follow-up

[Two 2WD cars](../examples/dual-2wd.pinflow.json) contains two independent Uno sketches. Open the file and choose **Hybrid → Run all**. The camera stays on the shared mat with multiple chassis. Each vehicle needs its own onboard circuit. Wires that cross between vehicles or connect to fixed parts prevent driving.

The new EXE passed simultaneous motion in opposite directions and Stop all with two simulated Unos. The 3D test also checked jumper attachment, external tethers and reset. All 777 application tests and 27 offline Rust tests passed. One live network test was skipped.

On the same Intel UHD 620, the follow-up EXE averaged 14.2 ms per zoom step and 20.1 ms per wire drag event. The separate five-second 4WD run measured 23.7 callbacks/s. These short runs are subject to scheduling variation.

Run `node scripts/verify-avr-desktop.mjs releases/PinFlow-Studio.exe fleet` to repeat the two-board test. Use `scene` for the 3D timings.

EXE SHA-256 `AAE0DE369670184C6C6E73D874DA5C81C1610AC95B764E8C2A6630AF03A6C3EB`

## Previous build

The IDs below match the [original QA review](QA-REVIEW.md). Tests used disposable project data. All electrical faults were simulated.

## P1

- **01 · Running line tracer.** The simulation keeps its scene and sensor feedback when the editor hides Circuit. The desktop test switches to Code on the first bend and Blocks on the next lap. It checked the projected Uno position on return and watched for lost-line messages. The release EXE passed both switches and all 14 gates in 180 seconds, covering two laps.
- **02 · Supply faults.** The solver disconnects sources on the conflicting voltage path. With a simulated short on U2, the other Uno and servo stayed at 5 V with isolated supplies or a shared ground. Both lost power when sharing both rails. Removing the short restored the supplies. A third board also stayed powered during a 3.3 V versus 5 V conflict.
- **03 · Autosave.** One editor holds the lock per storage profile. A second tab waits and opens after the first closes. The browser test confirmed that a rename in the first tab appeared in the second tab after takeover. Locking requires Web Locks support.
- **04 · Firmware cache.** The cache checks the target board and sketch. Library installation and manual compilation invalidate simulation firmware and pending preparation. After changing a private test header and explicitly compiling unchanged code, both Run and three-board Run all printed the new version. External library edits require an explicit Compile.

## P2

- **05** An unrelated part edit or mat change preserves the moving pose when the vehicle still fits. Changing the chassis placement or shrinking the mat past the vehicle resets it.
- **06** Virtual USB waits for delivery before closing. Closing preserves access, while forgetting revokes it. The stream tests use a simulated host.
- **07–08** ESP32 crash detection requires more than ordinary serial text. Header replacement preserves conditional includes. Tests cover a split crash report and disabled first includes.
- **09** LCD Blocks use board-specific I²C defaults. ESP32-CAM defaults to GPIO 13 and 14. Tests cover generated code and invalid assignments. The QEMU gesture example displayed `ESP32-CAM` and `Thumb Up` on the simulated LCD and pulsed GPIO 4 with a test gesture.
- **10** ESP storage distinguishes directories from files and lists children one level at a time. Tests cover an empty folder, nested files and later siblings. QEMU captured a simulated JPEG and saved it to SD_MMC.
- **11** Portable projects include DFPlayer USB files. Two imports of one archive received different volume IDs and preserved the nested file contents.
- **12** Map blocks reject equal constant input bounds and guard against equal runtime bounds. Reversed nonzero ranges remain valid.

## P3

- **13–14** Blocks warn about serial output before initialization and filter pins by operation and board. Imported invalid pins remain visible for correction.
- **15** The previous build permitted only the first visible chassis to move. The follow-up above supersedes this restriction.
- **16** Motion quality adapts during sustained load. Wire previews avoid redundant routing and shadow work. Timing measurements count display callbacks, which can differ from frames presented by the GPU.

### Intel UHD 620 measurements

| Test | Original review | EXE, 60 s driving | EXE, 5 s driving |
| --- | ---: | ---: | ---: |
| Moving 4WD display callbacks/s | 20.3 over 5 s | 26.7 | 26.4 |
| Median / p95 display interval | Unmeasured | 35.9 / 71.3 ms | 35.7 / 71.1 ms |
| Arm zoom, 8 steps, mean per step | 14.3 ms | 40.3 ms | 58.0 ms |
| Arm wire drag, 10 steps, mean per step | 28.1 ms | 61.6 ms | 26.9 ms |

The driving interval applies only to the 4WD measurement. Each run measured zoom and drag separately. Driving improved on this machine. Zoom was slower in both samples, and drag time varied substantially. These short interaction samples include scheduling and input delivery, so they do not isolate the cause. See the follow-up above for the new timings.

## Verification

TypeScript checks, 770 application tests and 27 Rust tests passed before the EXE build. The live HTTPS test was excluded. Restarting the EXE restored the saved circuit, Blocks and code. Two Unos and a Nano also passed independent stop, restart, reset and Code tab tests. No physical hardware, installer, live camera or library installation was used.

Tested EXE SHA-256 `59B2D91D650D64BF65DDA0861E41BA94241385140BF3A07CA8D4ADF4D5434BB3`.

### Repeat the checks

From the project root, point `PINFLOW_CHROMIUM` at a local Chrome executable. The scripts use `playwright-core`. The desktop checks require WebView2 and the configured Arduino AVR toolchain. The browser check serves the production frontend on loopback.

```powershell
node scripts/verify-recovery-storage.mjs
$env:PINFLOW_LONG_SCENE='1'
foreach ($case in 'tracer','firmware-cache','scene','startup','boards') {
    node scripts/verify-avr-desktop.mjs releases/PinFlow-Studio.exe $case
    if ($LASTEXITCODE) { throw "Failed $case" }
}
```
