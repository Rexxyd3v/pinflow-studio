# ESP32 firmware simulation

Select the ESP32 DevKit or NodeMCU ESP-32S in the Windows app, place the corresponding board on the circuit, and click **Run simulation**. The desktop app compiles and boots the sketch in QEMU. ESP8266 projects require an earlier release.

For a wired peripheral project, open [ESP32 Servo Control](../examples/esp32-servo-control.pinflow.json). Run the simulation. Move the trimmer from 50% to 100% to change the commanded angle from 90° to 180°. Hold the pushbutton to command 0° and release it to resume trimmer control. The LCD shows the commanded position. It does not measure shaft position. This example requires ESP32Servo and LiquidCrystal_I2C.

Open [ESP32 Serial Echo](../examples/esp32-serial-echo.pinflow.json), run in firmware mode and wait for `PINFLOW_QEMU_READY` in Serial Monitor. Send `abc` with a newline. Expect `ECHO:abc` and the red LED on GPIO23 to turn on. Serial Monitor and Web Preview Virtual USB share UART0. Disconnect the website before sending monitor input.

## Runtime

The local Windows release looks for the following files.

- [PICSimLab 0.9.3 for Windows x64](https://github.com/lcgamboa/picsimlab/releases/tag/v0.9.3) extracted as `picsimlab_win64` beside the executable, or its absolute path in `PINFLOW_PICSIMLAB`. Keep the original DLLs, dependencies, ROMs and license files together. The runner uses the PICSimLab callback ABI and requires this version.
- 64-bit Python 3.11 at `%LOCALAPPDATA%\Programs\Python\Python311\python.exe` or an absolute executable path in `PINFLOW_PYTHON`. No pip packages are required.
- Arduino CLI and the Arduino ESP32 board package. Tested with core 3.3.12.

The simulation builds a separate 4 MB DIO image in a temporary directory. Firmware runs in a local Xtensa QEMU process with networking disabled. The virtual timer-group watchdog is disabled for boot compatibility. Timing and watchdog behavior differ from hardware. Stop discards flash changes. Compile and Upload use the normal hardware configuration.

## Components and limits

UART0 and digital outputs use the PICSimLab callbacks. A simulation-only linker adapter connects Arduino HAL calls to the circuit through a shared ESP32 DRAM buffer. The adapter is in scripts/esp32-peripherals.c. The board still runs the compiled sketch and libraries. Register-level drivers that bypass these calls, Wi-Fi, Bluetooth and SPI peripherals are outside this bridge. Run only trusted sketches.

- Use Wire on bus 0 and a PCF8574 LCD set to 0x27 or 0x3F. The circuit checks power, common return, SDA and SCL. Display data retains enable edges, backlight and eight custom character slots.
- Use Arduino analogWrite, LEDC or tone for dimming, RGB and sound. The circuit uses peak current for LED damage and duty for brightness. It models steady PWM settings, not sub-frame glitches or fades. Use a servo signal near 50 Hz with a powered SG90 and shared ground. Raw servo pulses use 544–2400 microseconds. The mechanical load slider affects speed and estimated current, including stalls.
- Digital inputs include weak pulls on supported pins. ADC uses a linear 0–3.3 V approximation, 12 bits by default. Floating inputs have no noise model. The HC-SR04 uses a trigger and pulseIn or pulseInLong with a simulated 58 microseconds per centimeter. For the simulated 5 V ECHO use a divider with 1 kΩ from ECHO to the input and 2 kΩ from that input to common ground. Direct ECHO connections report overvoltage. Interrupt-based echo libraries are outside this model.
- The DC solver approximates each full holder at 3.7 V initially and 50 mΩ per cell, and models the buck converter with 1.5 V dropout, 85% conversion efficiency and a 3 A limit estimated from load conductance. Discharge uses a linear voltage estimate and integrated current. Thermal shutdown and battery chemistry are outside the model. The circuit includes relay contacts, piecewise diode conduction, capacitor charge, and per-channel LED failure. Warnings for other devices do not imply permanent damage.

## Integration test

The [fixture sketch](../examples/ESP32Peripherals/ESP32Peripherals.ino) uses ESP32Servo 3.2.1 and LiquidCrystal_I2C 2.0.0. Its wiring is defined in [the test netlist](../tests/espBoardFixture.ts). The netlist reuses shared supply nodes for testing. The sketch alone does not populate the 3D workspace.

To reproduce the test, compile a temporary copy with the same DIO settings and linker flags as src-tauri/src/emulator.rs. Keep the generated .map beside the merged image. Run `node scripts/test-esp32-peripherals.ts <image.ino.merged.bin> <picsimlab_win64>`. The harness boots both boards, changes the light, button, wiper and target distance, and checks the returned signals and circuit responses.
