# SPI between simulated boards

Open **Project menu → Hybrid SPI example** in the Windows app. Choose **Run simulation**, then **Hybrid → Serial output**. The two boards start independently. A controller that finishes booting first may read `255` until the target is ready.

The controller selects the target, sends `40`, then clocks a second byte to read `41`. The target's firmware prepares its reply **after** receiving the first byte. Both transfers send and receive a byte at the same time. The value on MISO during the first transfer is the byte the target had already loaded.

| Sample file | Controller | Target | Reply mechanism |
| --- | --- | --- | --- |
| [Arduino pair](../examples/spi-avr.pinflow.json) | Uno | Nano | AVR SPI interrupt and SPDR |
| [Hybrid SPI](../examples/spi-hybrid.pinflow.json) | ESP32 DevKit V1 | Uno | AVR SPI interrupt and SPDR |
| [ESP32 pair](../examples/spi-esp.pinflow.json) | ESP32 DevKit V1 | ESP32 DevKit V1 | ESP-IDF blocking target transaction |

For the standalone examples use **Open project → Hybrid → Run all**.

## Simulated wiring

| Signal | Uno or classic Nano | ESP32 pins in the examples |
| --- | --- | --- |
| SCK | D13 | GPIO18 |
| MOSI | D11 | GPIO23 |
| MISO | D12 | GPIO19 |
| CS / SS | D10 | GPIO5 |
| Ground | GND | GND |

Connect like-named signals. Each target needs a separate select line when sharing the bus. The controller can use a different digital output as CS. The examples use mode 0, MSB first and 500 kHz.

In the mixed simulation, the Uno drives MISO through a 1 kΩ series resistor with 2 kΩ from the ESP32 input to ground. PinFlow checks the simulated high level on the return path. These are simulation fixtures. Verify logic levels, timing and power separately before building a physical circuit.

## What the simulator checks

- Look in **Hybrid** for the last transfer status. With CS high, an absent target, or an open return line, the simulator uses `0xFF` for undriven MISO. That byte can also be valid data.
- Disconnecting only MISO still lets the target receive MOSI. Missing ground, crossed signals, incompatible modes, and overlapping target selections prevent normal exchanges.
- Changing bit order on just one endpoint reverses the bits of each byte. The simulator models transfers in whole bytes. It does not resolve individual clock edges, bus capacitance or timing margins.
- AVR targets use the hardware SPI registers and interrupt vector. The ESP32 controller uses Arduino SPI. ESP32 targets support blocking `spi_slave_transmit` with a fixed number of whole bytes and DMA disabled. Use one-byte descriptors for the request and reply pattern in the example. Queued ESP-IDF transactions, early termination of longer descriptors by CS, and DMA are outside this model.
- Each byte travels between independent firmware engines. Large buffers and the first ESP32 build may take time. The adapter is linked only for simulated firmware.
