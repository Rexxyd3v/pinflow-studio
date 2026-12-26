# PinFlow Studio QA

## Current results

- **494 automated tests passed** with `npm test`. The desktop Rust suite passed 24 tests and skipped the live HTTPS check. The compiler harness passed 19 tests, some shared with the desktop suite.
- Frontend type check and production bundle: **passed** (`npm run build`)
- ESP32-CAM user sketch: **compiled with the official ESP32-CAM Arduino SDK**
- ESP32-CAM simulation: **QEMU capture and repeated stream requests passed**
- Windows release EXE opened in fresh WebView2 profiles on this PC. All boards and the camera were simulated. Physical hardware was excluded by request.

The rebuilt EXE passed the JPEG filename check. Live preview ran near the 30 FPS target in the short virtual camera test. The frontend build still reports a large JavaScript bundle warning.

## Instruments and performance

Open **Circuit → Show circuit tools → More circuit tools**. Choose **Multimeter** or **Oscilloscope**. Select a terminal in a dropdown or press a probe button and pick a socket. Escape cancels probe placement.

| Check | Coverage and limits |
|---|---|
| Multimeter | Compare 5V to GND and reverse the leads. Check signed branch current, an open circuit, a short and series or parallel resistors. Resistance requires an isolated passive network. Continuity uses a 30 Ω threshold. |
| Oscilloscope | A and B share COM. Test a known pulse train, disconnected references, timebase, scale and hold. The display samples the DC model at about 30 Hz. Fast edges can alias. Board timing data supplies PWM estimates when available. |
| File edits | Headless Edge blocked rename, deletion and parent folder moves with an unsaved draft. Repeated SD appends updated the live CSV chart. Run `scripts/verify-card-editors.mjs`. |
| First simulation compile | Fresh workspaces on this PC took 42.6 s for Wi-Fi and 13.7 s for the rover with the installed ESP32 3.3.12 SDK. One rover run coincided with a host timeout and reported 1,026 s. The fast path requires verified matching assets. External libraries and sketches requiring prototype generation can fall back to Arduino CLI. |
| Two-board soak | In 600 s both QEMU boards completed 72 reconnects and 726 of 726 Bluetooth echoes. Combined private memory stayed at 211 MiB at the first and last sample. This check excludes WebView2 memory and longer runs. |
| Windows EXE | The 47,725,568-byte executable passed `scripts/verify-avr-desktop.mjs` in `instruments` mode using the trimmer circuit. The check covered polarity, current, resistance lockout, both channels, timebase, vertical scale, hold, resume and Escape. |
| Simulated rover | The release runner passed 483 requests and saved two distinct photos. The Edge test used a synthetic 30 FPS source. Across 24 press and release events, input to QEMU GPIO took 31 ms at the median, 49 ms at p95 and 74 ms at worst. The preview decoded 28.40 distinct frames/s. Neither target was sustained throughout. This bench does not measure physical input or full 3D redraw latency. |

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

1. **P1 — Sustained video.** Measure a moving rover and concurrent controls over a longer run. The browser requests one JPEG at a time. After the first multipart frame matches the sensor, the preview reads that source directly. Sketch code inside the stream loop does not execute once per preview frame. Processed frames that differ from the sensor continue through firmware.
2. **P2 — Header coverage.** The preview forwards Content-Disposition and supplies its own cache and security headers. Additional sketch response headers require individual support.
3. **P2 — Split large frontend bundles.** Lazy-load the editor, 3D tools, and camera tooling to reduce initial load time. Vite currently warns that a generated chunk exceeds 500 kB.
4. **P3 — Windows clean-launch smoke test.** Verify first launch, missing-resource handling, and project open/save from the built EXE.
