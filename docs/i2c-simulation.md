# I²C between simulated boards

In PinFlow Studio for Windows, open the project menu beside the project name. Choose **Hybrid I²C example**, click **Run simulation**, then open **Hybrid → Serial output**. For the project files below, open the file and select **Hybrid → Run all**. The example sketches use address `0x12`. The controller sends a byte and the target returns that byte plus one. While the second sketch is still starting, the controller can print `Waiting for target`. Once both boards are running, look for `Sent 40 received 41` followed by `Sent 41 received 42`.

| Project | Controller | Target |
| --- | --- | --- |
| [Uno to Nano](../examples/i2c-avr.pinflow.json) | Uno | Nano |
| [ESP32 to Uno](../examples/i2c-esp.pinflow.json) | ESP32 DevKit V1 | Uno |
| [Uno to ESP32](../examples/i2c-reverse.pinflow.json) | Uno | ESP32 DevKit V1 |

Try **Stop** on the target board. The controller should start waiting again. Select **Run** for the target and check that the count continues.

## Wiring in the simulator

- Connect SDA to SDA, SCL to SCL, and the boards' grounds together. On the Uno and classic Nano the lines are A4 and A5. The Uno's separate SDA and SCL labels refer to those same nets.
- The ESP32 samples use GPIO21 and GPIO22. When a sketch assigns other pins to `Wire`, move the wires to match. The mixed-board examples include two simulated 4.7 kΩ pull-ups to the ESP32's 3.3 V rail.
- Give each target on the same bus its own address. Check the **Hybrid** panel for missing ground, crossed lines, address conflicts, and ESP32 overvoltage. The UART status describes a separate connection.
- These projects are simulation examples. Verify voltage levels and level shifting separately before using physical boards.

## Scope

PinFlow runs the compiled sketches. It routes transactions from `Wire` to the addressed target's `onReceive` and `onRequest` callbacks. The examples use `endTransmission(false)` followed by `requestFrom` for a combined write and read. Use the main `Wire` bus and a nonzero 7-bit target address. Keep messages within 32 bytes when either board is AVR. The ESP32 bridge supports up to 128 bytes per direction.

This is a transaction-level simulation with asynchronous CPU updates. It does not reproduce SCL timing across boards, multi-controller arbitration, clock stretching, or electrical transients. The ESP32 adapter runs only in simulation builds. Physical uploads use the original sketch and board libraries.
