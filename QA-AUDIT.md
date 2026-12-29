# PinFlow Studio QA retest

## Fixes verified

| Area | Regression check |
| --- | --- |
| Board selection | Different Uno and Nano sketches survive a board change and a restart. |
| Blocks | A sequence of 256 Wait blocks with numeric inputs saves and reopens. Nested inputs and document size still have limits. |
| DS18B20 | Two probes sharing D2 retain their identities and report 17 °C and 37 °C independently in either order. |
| Simulation | A missing selected board prompts the user to place it. Passive circuits retain DC mode. |
| LED failures | Damage stays with the active circuit and clears when another project replaces it. |
| Undo and redo | Circuit history survives switching between Circuit, Code and Blocks. |
| Probe cables | FC-28 and FC-37 leads clear the breadboard in the reported bend case at all four rotations. |
| Example catalog | Removed the two unsupported ESP8266 examples and their board assets. The 28 remaining example files load. |

## DHT11

The three-pin module mounts upright on Mini, Half and Full breadboards. The tests check rotation, pin alignment, independent strips, occupied holes, power loss and save/reopen. On the simulated Uno, an installed `DHT.h` sketch read **27 °C and 64% RH** on D2 with GND and 5V connected through the breadboard.

## Test scope

- 699 JavaScript and TypeScript tests passed. 27 Rust tests passed. One live HTTPS test was skipped.
- The rebuilt Windows EXE passed the `project-flow`, `upgrade`, `oled`, `workspace` and `dht11` scenarios in [the desktop test runner](scripts/verify-avr-desktop.mjs). The optional DHT11 check needs an installed Arduino DHT library.
- No physical board was flashed. This retest did not include an extended ESP32 run.
