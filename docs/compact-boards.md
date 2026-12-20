# Arduino Nano and NodeMCU ESP8266 V2

Open **Circuit → Examples** and choose Blink or LCD for either board. The examples include a circuit and editable blocks. For a new circuit, select the matching target in the status bar. Use **DC power** for manual pin tests. The USB toggle represents the simulated supply. On a mounted board, use an exposed hole on the same connected strip as the pin.

## Classic Nano

The model uses a Mini-B socket, ATmega328P and two 15-pin headers on 2.54 mm pitch with 15.24 mm between rows. The PCB measures 43.18 × 17.78 mm before connector overhang. The six top ICSP contacts share D12, 5 V, D13, D11, RESET and GND in pin-number order. D0 and D1 share the UART. A0 through A5 can also be digital pins, A6 and A7 only accept analog input. A4 and A5 carry SDA and SCL.

The desktop simulator runs compiled AVR firmware at 16 MHz. The target is `arduino:avr:nano:cpu=atmega328` with the standard bootloader. A board with an older bootloader may require a different upload profile. The bench uses nominal 5 V logic, a 7–12 V VIN operating window, 20 mA pin warnings and an approximate 25 Ω output driver. AREF is exposed but the ADC model uses its internal reference options and nominal supply. ICSP contacts share electrical nets, without an external programmer emulation.

The Nano model and matching preview adapt Arduino's [Nano V3.3 design](https://docs.arduino.cc/hardware/nano/) for PinFlow Studio under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). PCB dimensions and connector placement were checked against the Eagle design. Package geometry, finishes, printed markings and illustrative traces are procedural. See the [Nano pinout](https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf).

## NodeMCU ESP8266 V2

The model represents the Amica-style [DevKit v1.0](https://github.com/nodemcu/nodemcu-devkit-v1.0) with ESP-12E, CP2102 and Micro-B connector, sold as NodeMCU V2. Its 48.26 × 25.4 mm board has two 15-pin headers spaced 22.86 mm apart. The Arduino CLI target is `esp8266:esp8266:nodemcuv2`.

| Board label | D0 | D1 | D2 | D3 | D4 | D5 | D6 | D7 | D8 | RX | TX |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| GPIO | 16 | 5 | 4 | 0 | 2 | 14 | 12 | 13 | 15 | 3 | 1 |

The [Arduino core pin map](https://github.com/esp8266/Arduino/blob/3.1.2/variants/nodemcu/pins_arduino.h) defines default SDA on D2 and SCL on D1. The simulator treats A0 as a 10-bit input with a nominal 220 kΩ / 100 kΩ divider. The GPIO2 and GPIO16 LED channels are active low. The model checks D4 high and D8 low at startup. Hold FLASH during reset to select the loader. GPIO6–11 are reserved for flash. The simulated regulator expects a nominal 5 V supply and the pins use 3.3 V logic with a 12 mA overload warning.

The ESP sketch preview interprets a bounded subset of Arduino C++ including pin I/O, ADC, PWM, Serial, simple loops, tone, basic Servo calls and supported I²C display commands. Wi-Fi, TCP/IP, arbitrary libraries and instruction-level ESP execution are outside the preview. The hardware build uses the installed Arduino core. The LCD example assumes a 3.3 V-compatible bus. The DC model approximates idle loads, output resistance and regulator limits. It does not predict thermal damage or radio current spikes.

## Reproduction

Run `py -3.11 scripts/compact_boards.py` with the same Blender Python 4.3 environment and font as the other board scripts. The geometry and the circuit share header coordinates from `src/boards/esp/espPins.ts`. The exporter writes self-contained GLBs and renders the matching palette thumbnails in `PinFlow-3D`. Run `node --test --test-isolation=none tests/*.test.ts` to check header geometry, placement, saved layouts and electrical behavior.
