# PinFlow Studio

An interactive 3D electronics workbench for building Arduino circuits, programming with blocks or C++, and working with real hardware.

PinFlow Studio brings circuit assembly, visual programming, firmware simulation, library management, and Arduino uploading into one desktop application. It is designed for learning electronics and experimenting with projects before building them on a physical breadboard.

## Interactive 3D circuits

Build circuits with detailed component models, connect individual pins, and explore the workspace through top and orbit views. Components can be moved, rotated, and placed on breadboards.

Jumper wires support adjustable bends, flat and raised routing, 24 preset colors, and custom colors. Selection highlighting and keyboard controls help with precise placement.

![Top view of an Arduino and breadboard circuit in dark mode](docs/screenshots/circuit-top-dark.png)

![Interactive 3D circuit workspace in dark mode](docs/screenshots/circuit-3d-dark.png)

## Blocks and Arduino C++

Create programs with visual blocks or type and paste Arduino C++ sketches in the code editor. Supported C++ syntax can be represented as editable blocks, while unsupported syntax remains available in C++ blocks.

The editor includes syntax highlighting, a program outline, and access to the libraries used by a sketch.

![Visual block programming workspace](docs/screenshots/blocks.png)

![Arduino C++ code editor with syntax highlighting](docs/screenshots/code.png)

## Circuit simulation

Run Arduino Uno firmware and observe supported components respond to the program. The workbench includes LEDs, RGB LEDs, resistors, pushbuttons, an I2C 16×2 LCD, an SG90 servo, and an HC-SR04 ultrasonic sensor.

Electrical models account for breadboard connections, resistor values, LED current and polarity, RGB channel mixing, and power and signal requirements for supported components. DC power mode allows basic powered circuits to be explored without a sketch.

Simulation uses simplified component models and supports a limited set of hardware behaviors.

![Arduino Uno connected to an I2C 16×2 LCD in the simulation workspace](docs/screenshots/lcd-circuit.png)

## Real hardware and debugging

Compile sketches and upload them to a connected Arduino from the Windows application. The library manager provides Arduino library search, version selection, and installation.

A serial monitor can receive output and send commands to the simulated Uno or a connected physical board. The pin monitor displays digital pin states, signal traces, and estimated frequency and duty cycle.

## Light and dark workspaces

PinFlow Studio includes light and dark themes, adjustable panels, project saving, and searchable component and block libraries.

![Interactive 3D circuit workspace in light mode](docs/screenshots/circuit-3d-light.png)
