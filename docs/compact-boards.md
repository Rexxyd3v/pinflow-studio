# Arduino Nano

Open **Circuit → Examples** and choose Blink or LCD for Nano. The examples include a circuit and editable blocks. For a new circuit, select the matching target in the status bar. Use **DC power** for manual pin tests. The USB toggle represents the simulated supply. On a mounted board, use an exposed hole on the same connected strip as the pin.

## Classic Nano

The model uses a Mini-B socket, ATmega328P and two 15-pin headers on 2.54 mm pitch with 15.24 mm between rows. The PCB measures 43.18 × 17.78 mm before connector overhang. The six top ICSP contacts share D12, 5 V, D13, D11, RESET and GND in pin-number order. D0 and D1 share the UART. A0 through A5 can also be digital pins, A6 and A7 only accept analog input. A4 and A5 carry SDA and SCL.

The desktop simulator runs compiled AVR firmware at 16 MHz. The target is `arduino:avr:nano:cpu=atmega328` with the standard bootloader. A board with an older bootloader may require a different upload profile. The bench uses nominal 5 V logic, a 7–12 V VIN operating window, 20 mA pin warnings and an approximate 25 Ω output driver. AREF is exposed but the ADC model uses its internal reference options and nominal supply. ICSP contacts share electrical nets, without an external programmer emulation.

The Nano model and matching preview adapt Arduino's [Nano V3.3 design](https://docs.arduino.cc/hardware/nano/) for PinFlow Studio under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). PCB dimensions and connector placement were checked against the Eagle design. Package geometry, finishes, printed markings and illustrative traces are procedural. See the [Nano pinout](https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf).
