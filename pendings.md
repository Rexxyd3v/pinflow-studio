# PinFlow Studio — Arduino and component backlog

This pass covers Uno R3, classic Nano and the circuit parts in [bench.ts](src/circuit/bench.ts). Results come from simulation and browser tests. ESP and Raspberry Pi work remains deferred.

Checked items have simulation evidence. The board and component tables are regression checklists. They do not certify physical accuracy.

## Completed Arduino work

- [x] Standard SD.h on both boards. [CardQA](tests/fixtures/CardQA/CardQA.ino) created a folder, wrote and flushed data, deleted a file and read back the payload. Nano mounted the same virtual card after Uno and appended the second line. The deleted file stayed absent. Card data lives in local IndexedDB. Copying a project JSON between computers requires a separate file transfer.
- [x] [CardFaultQA](tests/fixtures/CardFaultQA/CardFaultQA.ino) ran on simulated Uno and classic Nano with standard SD.h. A sparse full 4 GB FAT32 card returned zero bytes written and set the write error. Cutting power after a flush and 700 additional bytes preserved only the flushed line. Run [the harness](scripts/verify-sd-faults.ts) after compiling both sketches.
- [x] [Storage fault tests](tests/sdFaults.test.ts) cover cluster and directory space, malformed records, cyclic FAT links, partial SPI blocks and blob integrity. Headless Chromium verified recovery across worker restarts, transaction rollback and rejection of a same-length corrupted file. Files saved before CRC32 support have size checks only until rewritten. A damaged file blocks mounting. Open it in Files and choose **Recover file** to verify and restore its local mirror, then restart the simulation. Only new or rewritten files have mirrors. Changes and deletions update both records in one transaction. This protects against missing or damaged payload records. Losing the database or damaging both records requires an external backup.
- [x] Desktop and Phone share the card file manager. Upload folder keeps relative paths. FAT directories use 8.3 aliases per folder. The AVR worker reopens a changed card and discards stale mount results.
- [x] [PlayerQA](tests/fixtures/PlayerQA/PlayerQA.ino) tested the installed DFRobot library with SoftwareSerial on both boards. Volume, total tracks, folders, folder count, playback state, track number, pause, resume, stop and missing-track error 6 passed. The fixture consumes ACKs with player.available() before querying.
- [x] Browser playback tested MP3 folder priority, next/previous wrapping, repeat, natural completion, mute, speaker disconnection, ejection, power loss and decode failure. A missing MP3 folder falls back to root-level four-digit tracks for existing projects.
- [x] Standalone IO keys and resistor keys are handled in an active AVR simulation. [Circuit tests](tests/avrComponents.test.ts) cover IO1, ADKEY2 and distinct DAC L/R voltages. DAC outputs are sampled estimates. The virtual USB drive supports media selection alongside the SD card. USB packets and physical flash controllers are outside this model. The key ladder follows the [DFRobot ADKey reference](https://wiki.dfrobot.com/dfr0792/docs/18970).
- [x] Uno RESET and IOREF and Nano AREF wiring corrected. [AnalogQA](tests/fixtures/AnalogQA/AnalogQA.ino) read 204, 930 and 512 for a 1 V input with default, internal and 2 V external references. Grounded external reference returns zero as a simulator fallback. It is not a valid measurement.
- [x] [TimerQA](tests/fixtures/TimerQA/TimerQA.ino) with D5 connected to D2 tested six PWM outputs near 50%, rising interrupts, pulseIn, a 1500 us servo pulse, a 1 kHz tone, noTone, micros and millis on both boards.
- [x] Generated Blockly Blink firmware ran HIGH, LOW, HIGH on both boards with npm run test:firmware -- uno nano. Nano now has a separate old bootloader upload option. No physical board was flashed.
- [x] Automated placement, rotation, duplication, serialization and removal covered all 37 non-ESP catalog entries. Added checks for floating LEDs, load transfer, traction, braking, reversal and grip loss. Existing tests cover arm motion, box pickup, car mounting and collision.
- [x] Reviewed both backgrounds with Uno, Nano and the full breadboard at 920 x 550. Software-rendered Chromium averaged 984 ms per forced redraw on dark and 890 ms on light across eight frames each. This is a headless baseline only.

## Rendering follow-up

- [x] Reuse shadows for camera and indicator changes. Update socket overlays without redrawing the scene. Skip unchanged lamp, meter, button and RGB states.
- [x] [Zoom benchmark](scripts/benchmark-arduino-render.mjs) uses the same 920 × 550 Uno, Nano and full breadboard scene on both backgrounds. During eight zoom steps the observed average dropped from 838 to 687–775 ms on dark and 903 to 737–743 ms on light over two runs. Final screenshots matched the originals byte for byte. The earlier forced-redraw baseline above is a different workload.
- [x] Twelve identical simulation updates and socket overlay passes produced zero additional draw calls. Changing the board LED resumed rendering.
- [x] The renderer now crops an overscanned frame during orthographic zoom and pan. Orbit, geometry, lighting, selection and settled view changes trigger full rendering. At 920 × 550, simultaneous Blink firmware on Uno and Nano averaged 149 ms dark and 210 ms light per zoom step in headless Chromium. The preview restored full resolution and both D13 outputs kept changing.
- [x] Reused jumper routes retain their occupied lanes. On a full breadboard with 30 flat wires the latest headless run spent 11.6 ms per preview update on the CPU. This excludes GPU presentation. Four moving servo joints reached their targets. Software rendering still struggled with the arm at 1246 ms per frame. At a distance the arm uses a simpler transparent shell and hides the internal motor and gears. Zooming in restores full detail.

## P0 — Audio and storage regression checks

- [x] Uno and Nano simulation previously passed the D4 INPUT_PULLUP BUSY sequence. Idle HIGH, play LOW, pause HIGH, resume LOW, stop HIGH.
- [x] DFPlayer Mini — test natural end, mute, silent passages, missing track, decode failure, removal and power loss. Confirm the Arduino reads the pin through actual wiring. An unpowered module must release BUSY.
- [x] Speaker — [Uno and Nano checks](tests/arduinoRegression.test.ts) cover SPK1 to SPK2, unplug, short, 4/8/16 Ω, mute, cooling and reconnection. A short disables the bridge output in the model, preserving decoder BUSY and UART. A burned coil stays open. Load and temperature values are estimates.
- [x] MicroSD module — [circuit tests](tests/cardBus.test.ts) cover D11 MOSI, D12 MISO, D13 SCK, D7/D9/D10 CS, missing leads, swapped data, conflicting CS and two readers sharing the bus. [CardBusQA](tests/fixtures/CardBusQA/CardBusQA.ino) ran on both AVR targets with D10 and D9.
- [x] PiFlow microSD — compiled SD.h on both targets, sought to byte 510 and overwrote five bytes crossing a sector boundary. Previously a same-size edit could disappear on remount because SD.h does not always rewrite the directory. The [browser harness](scripts/verify-sd-bus.mjs) checked the patched payload, two colliding 8.3 aliases, and a live card swap. The saved project was reopened after closing and relaunching Chromium with the same profile. The Windows EXE also wrote Start and Sample with SDLog. Both lines survived a process restart and project reload in the same isolated WebView2 profile.
- [x] Card files — TXT, CSV, XLSX, MP3 and arbitrary binary uploads and downloads matched byte-for-byte on both runs. CSV and XLSX displayed the expected cell. To move a project, download the files in Files and copy them along with the project. Open the project on the other machine and upload the files to the corresponding card, preserving folder names. The project contains the card ID only. Downloading individual files does not preserve their folder structure.

## AVR regression results

- [x] [Board and component checks](tests/arduinoRegression.test.ts) ran on Uno and classic Nano. D0–D13 and A0–A5 source and sink, six Uno and eight Nano analog inputs, VIN with and without a return, reset pins, fuse recovery, trimmer reversal, pushbutton, ultrasonic power, LED colors, RGB channel faults and LCD wiring passed. Previously a failed GPIO could recover on the second cooldown step. It now stays high impedance until replacement or a fresh simulation.
- [x] The AVR upload log check rejects terminal avrdude errors even if a wrapper resolves successfully. It allows intermediate retries. Physical bootloader uploads remain unverified.
- [x] [SPI and I²C](scripts/verify-avr-buses.ts) reopened the saved two-board examples, compiled their separate sketches, and ran each pair with circuit-derived routing. Nano received 41 and Uno received 42 on both buses. The test suite also covers missing ground, conflicting targets and MISO contention.
- [x] Both compiled [LCD examples](scripts/verify-lcd.ts) displayed the startup text and the ready message after the delay.
- [x] [Web Serial](scripts/verify-arm-serial.ts) exercised the compiled arm sketch on both boards. It checked idle position, four independent commands, actual simulated pulse widths, CRLF, detach and reconnect. A 40-command slider burst on both Uno and Nano verified that all replies arrived in order and the last target reached the servo outputs.
- [x] [Live render benchmark](scripts/benchmark-arduino-render.mjs) with two Blink hex files and a full breadboard measured 495 ms dark and 529 ms light per zoom step across eight steps each. Both workers reported six D13 transitions. The headless software renderer restored both 920 × 550 views. These numbers predate the camera preview cache.

### Repeat the AVR checks

Run `npm test` and `npx tsc --noEmit` from the project root. The firmware checks require Arduino CLI with the AVR platform and the relevant Arduino libraries. Browser checks use Playwright Core, Chromium and fresh local profiles. Set `PINFLOW_CHROMIUM` to override the browser executable.

- Compile [CardBusQA](tests/fixtures/CardBusQA/CardBusQA.ino) and [CardFaultQA](tests/fixtures/CardFaultQA/CardFaultQA.ino) for `arduino:avr:uno` and `arduino:avr:nano`. Use `.verification/<sketch>-<board>` as the output folder, for example `.verification/CardBusQA-uno`. Run `node scripts/verify-sd-bus.mjs` and `node scripts/verify-sd-faults.ts`. Use the [SD reader project](examples/SDLog.pinflow.json) as the first circuit. The second reader shares the three SPI lines and uses D9.
- Run `node scripts/verify-avr-buses.ts` and `node scripts/verify-lcd.ts uno nano`. Set `PINFLOW_ARDUINO_CLI` when the compiler is outside PATH.
- Compile the exported `armSketch` from [robotArm.ts](src/robotics/robotArm.ts) as `ArmQA.ino` into `.verification/ArmQA-uno` and `.verification/ArmQA-nano`. Run `node scripts/verify-arm-serial.ts`.
- Run `npm run test:firmware -- uno nano` and pass the two generated Blink hex paths to `node scripts/benchmark-arduino-render.mjs` in Uno, Nano order.

- Run `node scripts/verify-avr-desktop.mjs` on Windows after a release build. It creates fresh WebView2 profiles under .verification and uses the supplied project files. Pass a path to the EXE as the first argument to override the Cargo release location.

## P1–P3 verification

- [x] **P1 electrical tests**. The [Uno and Nano regression matrix](tests/arduinoRegression.test.ts) covers servo stall heating, disconnection, LDR polarity, RC response, relay release, buzzers, all four holders, buck output, brownouts and encoder inputs. The AVR reset model requires 65 ms of stable supply after a brownout. Temperature, torque and recovery timing are estimates.
- [x] **P1 timers**. [Timer checks](scripts/verify-avr-timers.mjs) measured the six PWM pins and confirmed that Servo and tone take Timer1 and Timer2 while Timer0 continues. Both boards reported 97 rising edges, a 492 µs high pulse on D2 from D5 and 20 rising edges with a 200 Hz encoder input over 100 ms.
- [x] **P2 wheel pickup**. Select an encoder disc on a mounted motor and choose a free Uno or Nano D2 or D3 in the inspector. The virtual optical fork draws about 10 mA at 5 V through its built-in harness. Count RISING interrupts with 20 pulses per revolution. One channel reports speed only. Wiring another signal to the pin disables the pickup.
- [x] **P2 arm clearance**. [Swept link checks](src/robotics/armCollision.ts) advance in steps of at most 0.2° and stop the obstructed joint. A blocked, driven joint draws stall current. Overlapping parts at the initial pose allow withdrawal. Boxes use their separate grip and release model.
- [x] **P2 rendering and contact**. Software GL reduces resolution during motion and restores it at rest. In the [scene benchmark](scripts/benchmark-arduino-render.mjs) an elbow stopped at 43° against a wheel, reversed and reached 0° after removal. Idle checks recorded zero redundant draws. Software GL still took about 1.29 seconds per arm frame during the release build. On Windows Intel UHD 620 the release test averaged 17.25 ms per arm zoom step, 25.21 ms per jumper drag event and 38.04 ms between display frames in the 4WD sample. The drag check now targets the free D11 socket from D13 after a fixed pixel offset failed to show a span. These short tests do not establish sustained frame rates.
- [x] **P2 storage and P3 media**. [Browser and firmware checks](scripts/verify-avr-media.mjs) recovered a damaged payload, rejected recovery after deletion, played tracks from USB and SD with both AVR sketches, checked BUSY and verified stereo DAC samples, disable, enable and ejection. Choose **Mount USB drive** in the DFPlayer inspector. Upload files in Web Preview → Files, then call the DFRobot library's `outputDevice(DFPLAYER_DEVICE_U_DISK)`. The drive and its recovery records use local storage. DAC levels represent sampled decoded audio and nominal output impedance.
- [ ] **P3 physical uploads**. Arduino CLI found no connected board. Uno, Nano and Nano old-bootloader profiles compiled. Actual uploads and hardware measurements remain unverified.

Compile [TimerQA](tests/fixtures/TimerQA/TimerQA.ino) and [UsbPlayerQA](tests/fixtures/UsbPlayerQA/UsbPlayerQA.ino) for Uno and Nano into `.verification/<sketch>-<board>`. Run `node scripts/verify-avr-timers.mjs` and `node scripts/verify-avr-media.mjs`.

## P1 — Arduino boards

| Area | Acceptance check on Uno R3 and classic Nano |
| --- | --- |
| Uno R3 | Check D0–D13, A0–A5 as ADC and digital pins, D13 LED, A4/A5 and SDA/SCL aliases, reset, VIN, 5 V, 3V3 and GND. |
| Nano | Check row orientation, all 30 pins, both grounds and resets, A0–A5 digital aliases and analog-only A6/A7. Verify breadboard seating after rotation. |
| Upload | [boards.ts](src/boards/boards.ts) uses ATmega328P for Nano. Verify both bootloader options on matching hardware. Verify failed uploads never show success. |
| GPIO | Compare INPUT, INPUT_PULLUP, OUTPUT, floating pins, open circuits, opposing outputs, source/sink overload and permanent pin failure. |
| Timers | Measure PWM on D3, D5, D6, D9, D10 and D11. Exercise Servo, tone, millis, micros, pulseIn and interrupts together. Compare timer conflicts with compiled AVR behavior. |
| Power | Test USB alone, external power alone, missing ground, short, load sag, fuse cooldown and brownout recovery. Require a single clean restart after stable power returns. |
| Serial | Check hardware UART D0/D1, SoftwareSerial, baud mismatch, CR/LF, monitor and Web Serial reconnect. Verify one board cannot consume another board's data. |
| Shared buses | Run Uno + Nano with separate sketches. Check crossed UART, I2C pull-ups, address conflicts, missing acknowledgements, SPI chip select and MISO contention. |
| Editor | Verify board-specific pin choices, library discovery, code/blocks round-trip and independent run/reset/stop after reopening a multi-board project. |

## P1 — Component checks

Run each electrical check with both AVR boards where applicable. Test correct wiring, a disconnected lead and recovery after reconnecting. Record faults observed before changing the model.

| Component | What to check |
| --- | --- |
| Mini 170, half 400 and full 830 breadboards | Verify five-hole strips, center gap, rail continuity and breaks against the rendered layout. Test adjacent parts and duplicate boards without shared nets. |
| Jumper wires | Check flat and raised routing, bends, header insertion, screw terminals, contact resistance and reconnection after moving a part. |
| Resistor | Match resistance to bands, tolerance, measured current and heat. Compare series and parallel networks. |
| LED | Check all colors, polarity, brightness against current, direct-drive failure and unequal current sharing with a shared resistor. |
| Common-cathode RGB LED | Verify R/GND/G/B order, separate resistors, PWM mixing and independent channel damage. |
| Capacitor | Compare charge and discharge to RC timing. Check polarity, leakage, voltage rating and stored charge after disconnect. |
| Diode | Verify cathode stripe, selected profile, forward drop, reverse leakage, breakdown and flyback protection. |
| LDR | Verify lux response in both divider orientations, manual versus scene light and analog readings. |
| Trimmer | Sweep endpoints and midpoint. Reverse supply terminals and confirm the wiper reading reverses. |
| Pushbutton | Verify paired legs, rotation, INPUT_PULLUP, hold/release and optional bounce on loose and breadboard-mounted buttons. |
| Active and passive buzzers | Check active DC sound, passive tone frequency and duty, noTone, power removal and overlapping sounds. |
| LCD 16×2 I2C | Check addressing, backlight, cursor, custom characters, scrolling, startup animations and recovery after bus loss. |
| HC-SR04 | Check trigger width, echo timing, timeout, manual distance, nearest scene obstacle and rotated sensors. |
| SG90 servo | Verify pulse calibration, travel limits, speed, load, stall current, heat, power loss and movement sound. Separate requested angle from shaft position. |
| 1, 2, 3 and 4-cell holders | Verify visible cells, series voltage, charge, sag, discharge, overload and reverse connections. |
| Buck converter | Check input/output readout, display selector, indicator LEDs, setpoint, dropout, load efficiency and thermal shutdown. |
| Relay module | Check 5 V and 12 V variants, trigger polarity, isolated COM/NO/NC, contact bounce, coil release and inductive load switching. |
| L9110S | Check power LED, both input pairs, forward/reverse, braking, PWM, supply drop and overload on both channels. |
| TT gearmotor and wheel | Check shaft alignment, polarity, RPM, acceleration, coasting, stall, overheating and wheel direction. |

## P2 — Assemblies and workspace

- [x] The [4-DOF preset](examples/4dof-robot-arm.pinflow.json) uses two series cells and a 5 V buck converter for the four servos. Only ground and D3, D5, D6 and D9 connect to the Uno. In the simulated sustained load test the original wiring drew 1044 mA through USB and tripped the fuse. The revised wiring drew 20 mA from USB and kept all four servo rails at 5 V. These are simulated values. For a saved project with the original wiring, stop simulation and choose **Add servo supply** in the arm inspector. The action is undoable and is offered only when the required space and original connections are available.

- [x] **2WD and 4WD chassis** — run straight, turn, reverse after impact and stop. Compare traction, payload and braking. Check mounted electronics move with the clear deck.
- [x] **Caster, encoder discs, brackets and spacers** — verified mounting coordinates, encoder shaft alignment, spacer and bracket seats. The caster formerly froze during a pivot. It now uses actual displacement at its mount and stops on impact. Discs are passive until the optional optical pickup is selected. Clearance checks use component footprints.
- [x] **4-DOF robot arm and boxes** — idle, four Web Serial joints, pickup, release, missed grasps and slipping passed. Rerouted the three moving servo bundles around the stationary acrylic. [Lead clearance tests](tests/armRig.test.ts) sample 245 base, shoulder and elbow combinations across 0–180 degrees and check all 12 leads against the floor, deck, turntable and six link envelopes. This is a sampled geometry test. The swept obstacle test below covers the moving links and gripper against component bounds. Cable and triangle-level contact remain outside its coverage.
- [x] **Every part** — all 37 non-ESP entries passed rotation, arrow movement, duplication, grouping, translation, deletion and layout reload with physics settings. [Workspace smoke test](scripts/verify-arduino-workspace.mjs) dragged a speaker onto the startup circuit and clicked Undo. Previously the speaker remained in recovery storage. The test now verifies that the speaker disappears and the original board and wires persist.
- [x] The Windows [desktop test](scripts/verify-avr-desktop.mjs) opened [Three AVR boards](examples/three-avr.pinflow.json) and verified simultaneous serial output on two Uno R3 boards and one Nano. Stopping one board left the others running and producing output. Run, Stop and Reset succeeded for each board in the board manager and in all three Code tabs. Stop all returned to zero sessions.
- [x] **Windows rendering** — WebView2 on Intel UHD 620 with Direct3D 11 showed the D13 hover ring, caption and Uno selection outline in the 14-wire arm project. Eight alternating wheel events averaged 19.8 ms per frame with a verified projection change. Dragging another jumper averaged 31.8 ms per pointer event. The 4WD simulation averaged a 33.7 ms animation frame interval over 12 frames. Short automated samples include scheduling time and do not predict sustained FPS.

## Completion criteria

- [x] Reproduced faults have circuit fixtures or deterministic minimal layouts and regression checks. The SD, GPIO and Undo observations are above. [Chassis tests](tests/arduinoRegression.test.ts) also cover the rotated deck exceeding the bench boundary when the solver used unrotated dimensions. The solver now uses the rotated footprint.
- [x] Run TypeScript checks and the full suite. Record Uno and Nano simulation results separately from physical hardware results. Mark unavailable hardware as unverified.
- [x] Windows release smoke tests loaded Three AVR boards, SDLog, the 4-DOF robot arm, the 4WD car and the 2WD car. TypeScript and 375 automated tests passed. No physical board was detected by Arduino CLI, so real Uno and Nano uploads remain unverified.

## Deferred — outside the Arduino pass

- [ ] Verify DFPlayer UART, BUSY and SD.h on both ESP32 variants in QEMU.

### ESP32 performance and connectivity

- [ ] Benchmark first compile on both ESP32 boards using Blink, WiFi with WebServer, Bluetooth and a custom sketch. Record CPU, RAM, SDK version and cache state. Report cold and prebuilt SDK results separately. Target under 60 seconds per first compile.
- [ ] Measure QEMU startup separately from compilation, ending at the first sketch GPIO change or serial message. Repeat with two boards running.
- [ ] Run the two-board Wi-Fi button example. Confirm the host can reach the station at its assigned IP, GET /on reaches WebServer and GPIO23 lights the LED. Repeat after reconnecting.
- [ ] Check Virtual USB, Wi-Fi and BLE sessions across Desktop and Phone, preview minimize and restore, and Circuit, Blocks and Code tab switches.
- [ ] Verify that boot-mode errors and serial timeouts always mark hardware uploads as failed.

### Future boards

- [ ] Prototype Raspberry Pi GPIO and screen preview. Decide which apps must run before choosing a runtime.
- [ ] Prototype ESP32-CAM with permission-based webcam input, frame preview and a hand gesture example.

### Packaging

- [ ] When installer work resumes, check the bundled ESP SDK on a clean Windows machine without an existing Arduino cache.
