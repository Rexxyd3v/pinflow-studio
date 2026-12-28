# PinFlow Studio QA

## Current results

- **527 automated tests passed** with `npm test`. The desktop Rust run passed 27 tests and skipped one live HTTPS test. No online update was installed.
- Frontend type check and production bundle: **passed** (`npm run build`)
- ESP32-CAM user sketch: **compiled with the official ESP32-CAM Arduino SDK**
- ESP32-CAM simulation: **QEMU capture and repeated stream requests passed**
- Windows release EXE opened in fresh WebView2 profiles on this PC. All boards and the camera were simulated. Physical hardware was excluded by request.

The rebuilt EXE passed the JPEG filename check. Camera throughput and steering latency depend on concurrent work. The frontend build still reports a large JavaScript bundle warning.

## SSD1306 OLED

The I²C and SPI sketches use Adafruit SSD1306 2.5.18, Adafruit GFX 2.0.1 and Adafruit BusIO 1.17.4. Each sketch produced changing frame buffers in Uno, Nano and Mega 2560 AVR simulations and on the ESP32 DevKit V1 in QEMU. The original Adafruit 128×64 examples on Uno also passed the splash screen and single-pixel test at (10, 10), using I²C address 0x3D and software SPI respectively.

- Run `node scripts/verify-oled.ts uno I2C <firmware.hex>` or substitute `SPI`. For the original Adafruit demo append `--stock`. The PinFlow demos also accept `nano` and `mega` with their own compiled firmware.
- For ESP32 use `node scripts/verify-oled.ts espDev SPI <merged.bin> <esp-performance.exe> <picsimlab_win64>` or substitute `I2C`.
- Run `node scripts/verify-avr-desktop.mjs src-tauri/target/release/pinflow-studio-3d.exe oled` to open both Uno examples in WebView2, run the compiled firmware, check that the canvas changes and stop power.
- The display emulation models digital bus commands and pixel RAM. Current draw and scan timing are estimates. The ESP32 bridge has two SPI OLED routes per board.

## Workspace checks

Run `node scripts/verify-avr-desktop.mjs src-tauri/target/release/pinflow-studio-3d.exe breadboards` to check extension, movement, detaching, undo and redo. The breadboard tests cover matching sizes, rotated edges, occupied seats, mat limits, independent rails, mounted parts and project reload.

Run `node scripts/verify-avr-desktop.mjs src-tauri/target/release/pinflow-studio-3d.exe workspace` with Playwright Core and the Arduino AVR core installed. The test uses an isolated WebView2 profile.

- Place a Nano as the first board. Choose New project and press Escape. Verify that the Nano and its board selection remain. Repeat and choose Discard changes to start a blank project.
- Place an Uno and run an onboard LED sketch with no jumpers. Verify the AVR timer advances. Check Ctrl+K in Blocks and the Web Preview panel after closing Software updates.
- Before replacing a project or deleting an entire assembly, check that Cancel has initial focus. Cancel and Escape must leave the original work intact.

## Instruments and performance

Open **Circuit → Show circuit tools → More circuit tools**. Choose **Multimeter** or **Oscilloscope**. Select a terminal in a dropdown or press a probe button and pick a socket. Escape cancels probe placement.

| Check | Coverage and limits |
|---|---|
| Multimeter | Compare 5V to GND and reverse the leads. Check signed branch current, an open circuit, a short and series or parallel resistors. Resistance requires an isolated passive network. Continuity uses a 30 Ω threshold. |
| Oscilloscope | A and B share COM. Direct AVR probes capture edge times. ESP PWM uses reported frequency and duty. Known PWM-driven RC filters use a triggered steady-state estimate, verified at 5 kHz with both probe polarities. Other voltages sample the DC model at about 30 Hz and can alias. Acquisition pauses during startup. |
| Audio and heat | Tested temperature-dependent DC winding resistance, bridge current limiting and thermal foldback. Parameters are estimates for miniature speakers. The model limits electrical power and does not reproduce every audible distortion. |
| Wire losses | Enable wire losses and check the selected wire. The model estimates conductor temperature from current, copper cross section and passive cooling. Terminal resistance stays fixed. Rerouting a jumper preserves heat for the same endpoints. |
| Software updates | Open Software updates in the project menu. Daily checks are opt-in. Install requires an explicit click and a saved, idle project. PinFlow rechecks the stable release, downloads the named setup file from GitHub and verifies its length and SHA-256 against release metadata before starting Windows Setup. Releases without a digest require manual download. |
| Custom MJPEG | `scripts/verify-mjpeg.ts` and `tests/fixtures/StreamQA` passed in QEMU. Two sequences of 12 frames retained a handler-local counter, with and without Content-Length. The display requests one frame at a time. A different route or a 750 ms wait for the next request ends the current handler. The test uses a byte fixture for sequencing. |
| File edits | Headless Edge blocked rename, deletion and parent folder moves with an unsaved draft. Repeated SD appends updated the live CSV chart. Run `scripts/verify-card-editors.mjs`. |
| First simulation compile | With the verified ESP32 3.3.12 SDK installed and the app build running, fresh board workspaces took 45.4 s for Wi-Fi and 45.6 s for the camera rover. StreamQA took 50.1 s separately. Timings exclude SDK installation and boot. Results vary with load and include paths. Third-party libraries and automatic prototype generation can require Arduino CLI. |
| Two-board soak | In 600 s both QEMU boards completed 72 reconnects and 726 of 726 Bluetooth echoes. Combined private memory stayed at 211 MiB at the first and last sample. This check excludes WebView2 memory and longer runs. |
| Windows EXE | The 47,852,544-byte executable passed the desktop restart test with circuit, code and blocks. Uno D9 measured 5.000 Vpp at 490.2 Hz and 49.8% duty. The instruments test covered the update dialog, meter polarity, current, resistance lockout, both channels, timebase, vertical scale, hold, resume and Escape. |
| Render performance | On Intel UHD 620 the original and new EXEs averaged 47.9 and 47.4 ms per display callback over the first 12 frames of 4WD. The new EXE averaged 29.4 callbacks/s over the next 5 s. The 4-DOF zoom test measured 36.7 and 16.3 ms per step. Dragging with 17 existing wires measured 52.5 and 43.5 ms per pointer event. These are short samples of UI scheduling, not GPU present timings. |
| Desktop multi-board | Two Uno R3s and one Nano ran together for 180 seconds. All 36 checks saw active serial output, three running boards and no page errors. Each board stopped, restarted and reset individually. All three code tabs passed. Six sampled JS heap readings ranged from 111 to 124 MiB. |
| Simulated rover under load | With the desktop multi-board test running, 2,284 requests passed. The rover rejected a stale turn after stop and saved two distinct photos. Across 120 press and release events, input to QEMU GPIO took 51 ms at the median, 182 ms at p95 and 750 ms at worst. Edge decoded 26.18 frames/s with 26.13 distinct frames/s. Both rover runs used a synthetic 30 FPS camera and exclude physical input and full 3D redraw latency. |
| Simulated rover alone | 2,317 requests passed with two separate captures and stale command rejection. The same 120 events measured 24 ms median, 35 ms p95 and 83 ms maximum input to QEMU GPIO. Edge averaged 30.00 distinct frames/s. The 50 ms limit was exceeded on individual events even in this run. |

## Earlier Windows desktop results

The executable was `src-tauri/target/release/pinflow-studio-3d.exe`. The AVR, SD and scene results used the original build (47,733,248 bytes). The camera retest used the updated build (47,651,328 bytes). Each scenario used a separate WebView2 profile. The microSD restart test reused its own profile. A clean Windows installation remains unverified.

| ID | Steps | Expected result | Observed result |
|---|---|---|---|
| APP-02 | Start the EXE with a fresh profile and import the three-AVR project | Workspace shows the imported project | Pass |
| AVR-01 | Run two Uno boards and one Nano. Inspect all three serial outputs. Stop, resume and reset each board individually | Other boards continue to send data | Pass |
| AVR-02 | Select each code tab, stop and restart it, then stop all boards | Running board count changes from 3 to 2 and back, then reaches 0 | Pass |
| SD-01 | Run SDLog, stop, restart the EXE and reopen SDLog | Stored text still contains Start and Sample in order | Pass |
| UI-01 | Open the 4-DOF arm, hover D13, zoom and drag a jumper toward D11 with 17 existing wires | Pin hover and live wire span appear | Pass. Drag averaged 28.2 ms per pointer event in one run |
| UI-02 | Open 4WD, run the simulation, stop, then open 2WD | Both scenes load and the running 4WD scene renders | Pass. Mean frame interval was 49.5 ms over 12 frames on Intel UHD 620 |
| CAM-06 | Open the supplied sketch in Web Preview with a virtual camera. Count successful image loads over 12 seconds | Target of 30 frames per second | Previously 29 and 31 loads in isolation (2.4–2.6 FPS). After the fix, 348 in 12.008 seconds and 361 in 12.014 seconds (29.0–30.0 FPS), zero errors. Sustained 30 FPS remains unverified |
| CAM-07 | Fetch /capture, decode the blob and then click Capture Photo | Both paths produce a decodable image | Pass. HTTP 200, JPEG of 8,613 bytes, both 320 × 240 |
| CAM-08 | Read the Content-Disposition header of /capture | Sketch requests inline with filename capture.jpg | Pass after fix. Received `inline; filename=capture.jpg`. A regression test also checks isolation between responses |
| CAM-09 | Sample the displayed image height on each animation frame after the first successful load | Image area stays stable between requests | Pass. Minimum and maximum height were both 396.75 CSS pixels. All 348 loads reported positive dimensions |
| CAM-10 | Sample the stream pixels, minimize Web Preview, set Flex angle from 90° to 15° and restore the view | The live image changes and Capture Photo still works | Pass. The 64 × 48 pixel samples differed. The new JPEG decoded at 320 × 240 and retained the filename |

### Reproduction

Run `node scripts/verify-avr-desktop.mjs src-tauri/target/release/pinflow-studio-3d.exe boards`. Repeat with `sd` and `scene`. The harness needs Playwright Core and installed AVR tools.

For the camera checks, import the supplied Live Camera sketch into the ESP32-CAM kit. In a test copy, set the SSID to `PinFlow` and the password to an empty string for the built-in virtual LAN. Run the simulation, choose Virtual camera and open the advertised IP in Web Preview. Count completed image loads, including their dimensions, over 12 seconds. Inspect the same-origin GET /capture response headers before clicking Capture Photo. Image loads measure delivery rate and do not establish that consecutive frames show different scene content.

## Regression test cases

| ID | Test | Expected result | Result |
|---|---|---|---|
| CAM-01 | Compile the provided sketch for AI Thinker ESP32-CAM | Official SDK accepts `WebServer`, camera, Wi-Fi, and stream APIs | Pass |
| CAM-02 | Boot the sketch in QEMU and connect to its configured virtual Wi-Fi | Camera initializes and the server becomes reachable | Pass |
| CAM-03 | Open the root page | Camera page and stream image are returned | Pass |
| CAM-04 | Request `/capture` | JPEG response has valid content type and intact bytes | Pass |
| CAM-05 | Request `/stream` twice in QEMU | Both responses preserve the supplied byte fixture | Pass. The fixture repeats identical bytes. See CAM-06 for desktop decoding |
| NET-01 | Send fragmented binary response data | Ordered fragments are reassembled without changing bytes | Pass |
| NET-02 | Send malformed or out-of-order binary fragments | Request fails safely with an error response | Pass |
| NET-03 | Run HTTP, UART, Wi-Fi, and BLE regression tests | Existing simulated board and web-preview behavior remains intact | Pass |
| CIR-01 | Run circuit, power, component, and project persistence tests | Existing circuit behavior and saved state remain intact | Pass |
| APP-01 | Launch the built Windows executable on a clean Windows install | App opens and bundled runtime resources are available | Not run |
| HW-01 | Physical AI Thinker board | Hardware verification | Deferred by request |

## Enhancements

1. **Video.** Check time from user input to visible motion in the rendered scene. Fast MJPEG preview is opt-in for raw streams and skips subsequent firmware processing after a matching first frame.
2. **Header coverage.** Preview forwards Content-Disposition, ETag, Last-Modified, language, retry, range and selected X- headers. Browser policy and cache headers remain under PinFlow control.
3. **Startup.** Startup code is about 225 kB before compression. The application, Three.js and Blockly are split out. The libraries still exceed 500 kB each and load when the workspace opens.
4. **Windows release.** The release workflow uses a separate clean runner to install, check both cores and restart with a project. This remains unverified until a workflow run completes. Locally run `node scripts/verify-avr-desktop.mjs releases/PinFlow-Studio.exe startup` for the restart check alone.
