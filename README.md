<h1 align="center">
  <img src="public/pinflow.svg" width="36" height="36" align="absmiddle" alt=""> PinFlow Studio
</h1>

PinFlow Studio is a Windows desktop app for building 3D circuits, programming Arduino and ESP32 boards, and testing firmware before uploading it to hardware.

Wire a pushbutton to an input, write a sketch, then press the button in the simulation and watch the pin change. The circuit, visual blocks, and C++ code stay together in one project.

![Four-axis robot arm with a separate motor supply and three boxes in the PinFlow Studio workspace](docs/screenshots/circuit-3d-light.png)

## Build and inspect a circuit

Place parts on a breadboard or solder connections on a perforated PCB. Switch between top and orbit views to trace a wire, check a pin label, or inspect a component from underneath. Wires can lie flat, arch over parts, or follow bends you set by hand.

Drag matching breadboards edge to edge or right-click one and choose **Extend breadboard**. Joined boards move and rotate together with their mounted parts. Connect the rails with jumpers if you want to share power. Hold **Alt** while placing a board to prevent snapping, or choose **Detach breadboard** to separate it later.

| Orbit view | Top view |
| --- | --- |
| ![Four-wheel robot with two motor drivers on a clear acrylic chassis](docs/screenshots/circuit-3d-dark.png) | ![Overhead view of the same robot showing the battery, regulator, Arduino and motor wiring](docs/screenshots/circuit-top-dark.png) |

The built-in examples range from a blinking LED to a four-axis arm, two- and four-wheel robots, and an ESP32-CAM rover. The **Examples** submenu groups them by topic in the project menu.

## Program with blocks or C++

Build a sketch with blocks or paste Arduino C++ into the editor. PinFlow converts supported statements into visual blocks and keeps other syntax in editable C++ blocks.

In **Code**, choose **Code tools** (…) → **Open code folder** to import a copy of a sketch, including headers and nested `src` files. Select a file in the project tree or the file menu above the editor. Compile and Run use the board's whole sketch. Blocks edits the main file. Saving keeps the files inside the PinFlow project and leaves the original folder untouched.

Type `#` for directives or press **Ctrl+Space** for suggestions. Use the arrow keys and **Enter** or **Tab** to insert a suggestion, or **Esc** to dismiss it. The desktop app reads headers from installed Arduino libraries and the selected board core.

Open **Code tools** (…) to manage project files, apply code to blocks, download the current file, or export all source files as a ZIP. Use **Ctrl+F** to find text, **Ctrl+H** to replace it and **Ctrl+T** to format the active file. Select **Output** to see build results, serial output and upload logs. Click a linked compiler message to jump to its location.

In Circuit, open **Camera views** (Orbit) for the performance monitor and rendering quality. With the arm running, the grip readout shows estimated force per jaw, payload and grip capacity. It also reports why the claw released a box.

| Blocks | Code |
| --- | --- |
| ![Visual programming workspace with an LCD sketch and circuit preview](docs/screenshots/blocks.png) | ![Arduino C++ editor with syntax highlighting and a sketch outline](docs/screenshots/code.png) |

## Simulate and debug

PinFlow runs compiled AVR firmware with AVR8js and ESP32 firmware with QEMU. The circuit simulation models breadboard connections, LED polarity and current, power limits, and motor loads. A serial monitor shows board messages and accepts commands. The pin monitor plots digital signals and estimates frequency and duty cycle.

![Arduino Uno wired to a 16×2 I²C character display](docs/screenshots/lcd-circuit.png)

The 128×64 SSD1306 OLED modules show text, graphics and animation drawn by the sketch. The four-pin module uses I²C at 0x3C or 0x3D. The seven-pin module uses SPI. Both examples use the standard Adafruit SSD1306 and GFX libraries.

**Hybrid projects** give each board its own sketch. Boards can run together, exchange data over UART, I²C, or SPI, and display their serial output in separate panes.

## Control a project from the web

Web Preview includes desktop and phone views. A compatible Web Serial page can connect to a simulated board over Virtual USB. ESP32 projects can also serve a controller page over simulated Wi-Fi or exchange messages through the Bluetooth terminal.

The ESP32-CAM can capture the virtual scene or use a computer webcam with permission. Its virtual microSD card stores images you can inspect in the Files app.

![ESP32-CAM mounted on a two-wheel rover in the 3D workspace](docs/screenshots/rover.png)

## Supported boards and hardware

| Family | Boards |
| --- | --- |
| Arduino AVR | Uno R3, classic Nano, Mega 2560 |
| Arduino Renesas | UNO R4 WiFi (compatibility simulation) |
| ESP32 | DevKit V1, NodeMCU ESP-32S, ESP32-WROOM-32U, AI Thinker ESP32-CAM |

The desktop app can search for Arduino libraries, install specific versions, compile sketches, and upload them to a connected board. Simulation covers selected peripherals and library behavior. Electrical and mechanical models are approximations, so verify the design on hardware.

### UNO R4 WiFi

Open **Examples → Basics → UNO R4 WiFi · Heartbeat** to flash the 12 × 8 matrix and D13 LED. The example starts the simulated **PinFlow-R4** access point with password `matrix123`.

**Compile** and **Upload** use the original sketch and Arduino's `arduino:renesas_uno:unor4wifi` target. Install the Arduino UNO R4 Boards core with `arduino-cli core install arduino:renesas_uno` if it is missing.

**Run simulation** uses the ESP32 QEMU backend with an UNO pin mapping, 5 V circuit model, selected WiFiS3 operations and matrix frame commands. It requires the ESP32 simulation tools. Renesas machine code, direct register access, DAC, CAN, Bluetooth, RTC, Qwiic and complete third-party library compatibility are outside this simulation.

The R4 model and thumbnail adapt the [Arduino UNO R4 WiFi ABX00087 CAD](https://docs.arduino.cc/hardware/uno-r4-wifi/) by Arduino. The rebuilt meshes, finishes and routing are distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [the generator](scripts/uno_r4_wifi.py).

## Save and share

PinFlow restores the last workspace from autosave. A `.pinflow` project keeps the circuit layout, wiring, blocks, and sketches together. A portable export can also include the virtual SD card files.
