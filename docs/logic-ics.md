# 74HC and CD4000 logic ICs

In **Circuit → Components → Logic gates**, search for the gate name or IC number. Drag a chip across the breadboard's center gap. Hover over a free hole in the same strip to identify the pin. On a perfboard, use a solder bridge to connect different pads.

Viewed from above with the notch on the left, pin 1 is at the bottom left. Check the supply pins for your chip and share ground with the signal source. Tie unused CMOS inputs to a defined level. Leave NC pins open. With a real IC, add a 100 nF bypass capacitor close to the supply pins.

## 74HC series

All 13 models use pin 7 for GND and pin 14 for VCC (2–6 V).

Each table link opens the Texas Instruments datasheet for the corresponding package. Inputs are grouped by gate, in the same order as the outputs.

| IC | Function | Input pin groups | Outputs |
| --- | --- | --- | --- |
| [74HC00](https://www.ti.com/lit/ds/symlink/sn74hc00.pdf) | 4 NAND | 1,2 / 4,5 / 9,10 / 12,13 | 3,6,8,11 |
| [74HC02](https://www.ti.com/lit/ds/symlink/sn74hc02.pdf) | 4 NOR | 2,3 / 5,6 / 8,9 / 11,12 | 1,4,10,13 |
| [74HC04](https://www.ti.com/lit/ds/symlink/sn74hc04.pdf) | 6 inverters | 1 / 3 / 5 / 9 / 11 / 13 | 2,4,6,8,10,12 |
| [74HC08](https://www.ti.com/lit/ds/symlink/sn74hc08.pdf) | 4 AND | 1,2 / 4,5 / 9,10 / 12,13 | 3,6,8,11 |
| [74HC10](https://www.ti.com/lit/ds/symlink/sn74hc10.pdf) | 3 NAND | 1,2,13 / 3,4,5 / 9,10,11 | 12,6,8 |
| [74HC11](https://www.ti.com/lit/ds/symlink/sn74hc11.pdf) | 3 AND | 1,2,13 / 3,4,5 / 9,10,11 | 12,6,8 |
| [74HC20](https://www.ti.com/lit/ds/symlink/sn74hc20.pdf) | 2 NAND | 1,2,4,5 / 9,10,12,13 | 6,8 |
| [74HC21](https://www.ti.com/lit/ds/symlink/sn74hc21.pdf) | 2 AND | 1,2,4,5 / 9,10,12,13 | 6,8 |
| [74HC27](https://www.ti.com/lit/ds/symlink/sn74hc27.pdf) | 3 NOR | 1,2,13 / 3,4,5 / 9,10,11 | 12,6,8 |
| [74HC30](https://www.ti.com/lit/ds/symlink/cd74hc30.pdf) | 1 NAND | 1,2,3,4,5,6,11,12 | 8 |
| [74HC32](https://www.ti.com/lit/ds/symlink/sn74hc32.pdf) | 4 OR | 1,2 / 4,5 / 9,10 / 12,13 | 3,6,8,11 |
| [74HC86](https://www.ti.com/lit/ds/symlink/sn74hc86.pdf) | 4 XOR | 1,2 / 4,5 / 9,10 / 12,13 | 3,6,8,11 |
| [74HC266](https://www.ti.com/lit/ds/symlink/sn74hc266.pdf) | 4 open-drain XNOR | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |

For a **74HC266**, connect a pull-up resistor from each output in use to the logic supply. A typical starting value is 4.7 kΩ. Equal inputs release the output. Different inputs pull it LOW. Check MCU input voltage limits before wiring.

## CD4000 series

Use a 3–18 V supply for these simulated parts. The two 16-pin chips have different power pins. The inspector shows the correct pin numbers for each part.

| Package | Supply | Ground | Unconnected pins |
| --- | --- | --- | --- |
| 14-pin CD4000 | 14 VDD | 7 VSS | 6 and 8 on CD4002, CD4012 and CD4072 |
| CD4017 | 16 VDD | 8 VSS | None |
| CD4049 | **1 VCC** | 8 VSS | 13, 16 |

| IC | Function | Input pin groups | Outputs |
| --- | --- | --- | --- |
| [CD4001](https://www.ti.com/lit/ds/symlink/cd4001b.pdf) | 4 NOR | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4002](https://www.ti.com/lit/ds/symlink/cd4002b.pdf) | 2 four-input NOR | 2,3,4,5 / 9,10,11,12 | 1,13 |
| [CD4011](https://www.ti.com/lit/ds/symlink/cd4011b.pdf) | 4 NAND | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4012](https://www.ti.com/lit/ds/symlink/cd4012b.pdf) | 2 four-input NAND | 2,3,4,5 / 9,10,11,12 | 1,13 |
| [CD4013](https://www.ti.com/lit/ds/symlink/cd4013b.pdf) | 2 D flip-flops | CLK, RST, D, SET on 3,4,5,6 / 11,10,9,8 | Q, /Q on 1,2 / 13,12 |
| [CD4017](https://www.ti.com/lit/ds/symlink/cd4017b.pdf) | Decade counter | CLK 14, INH 13, RST 15 | Q0–Q9 on 3,2,4,7,10,1,5,6,9,11 and carry on 12 |
| [CD4030](https://www.ti.com/lit/ds/symlink/cd4030b.pdf) | 4 XOR | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4049](https://www.ti.com/lit/ds/symlink/cd4049ub.pdf) | 6 inverting level converters | 3 / 5 / 7 / 9 / 11 / 14 | 2,4,6,10,12,15 |
| [CD4069](https://www.ti.com/lit/ds/symlink/cd4069ub.pdf) | 6 unbuffered inverters | 1 / 3 / 5 / 9 / 11 / 13 | 2,4,6,8,10,12 |
| [CD4070](https://www.ti.com/lit/ds/symlink/cd4070b.pdf) | 4 XOR | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4071](https://www.ti.com/lit/ds/symlink/cd4071b.pdf) | 4 OR | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4072](https://www.ti.com/lit/ds/symlink/cd4072b.pdf) | 2 four-input OR | 2,3,4,5 / 9,10,11,12 | 1,13 |
| [CD4073](https://www.ti.com/lit/ds/symlink/cd4073b.pdf) | 3 three-input AND | 1,2,8 / 3,4,5 / 13,12,11 | 9,6,10 |
| [CD4081](https://www.ti.com/lit/ds/symlink/cd4081b.pdf) | 4 AND | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4077](https://www.ti.com/lit/ds/symlink/cd4077b.pdf) | 4 XNOR | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |
| [CD4093](https://www.ti.com/lit/ds/symlink/cd4093b.pdf) | 4 Schmitt-trigger NAND | 1,2 / 5,6 / 8,9 / 12,13 | 3,4,10,11 |

- **CD4013** copies D on a rising clock edge. SET and RST are active high and asynchronous. Both high force both outputs high. Releasing both together leaves the simulated state undefined until a valid edge or asynchronous input. Connect /Q to D to divide the clock by two.
- **CD4017** advances one active output from Q0 through Q9, then wraps to Q0. Hold INH and RST low and pulse CLK. A falling INH with CLK high also advances the count. RST high selects Q0. Carry is high on counts 0 through 4.
- **CD4093** remembers the previous input between thresholds. With 5 V supplied, sweep a potentiometer past about 2.9 V, then back through 1.9 V to see hysteresis.
- **CD4049** can sense a HIGH above its own supply for down-conversion. Its output HIGH follows VCC.

## Simulation

The inspector shows resolved pin levels. X means indeterminate and Z means an undriven output. The solver uses the connected supply, load and wiring. Ordinary CMOS inputs use nominal 30% and 70% thresholds. The CD4093 inputs and CD4017 clock use hysteresis.

Output resistance and overload warnings are approximations. The 74HC model uses 40 Ω and a 25 mA warning. CD4000 uses 300 Ω and a 10 mA warning, with a stronger 65 Ω sinking stage on CD4049. Consult the datasheet for guaranteed drive current at the chosen voltage.

Logic settles within each circuit step. On power-up the simulator starts the CD4013 in the cleared state and the CD4017 at Q0. Use a reset pulse for predictable startup on hardware. Both clock levels must be sampled for reliable counting. Short pulses between simulation steps can be missed. Nanosecond propagation delays, setup and hold violations, and analog oscillator behavior are outside this model.

## Models

The common 19.31 × 6.35 mm body and formed tin leads follow the [TI PDIP-14 package reference](https://www.ti.com/product/SN74HC00/part-details/SN74HC00N). Pin pitch is 2.54 mm, with 7.62 mm row spacing on perfboard. A separate shape adjusts the leads to PinFlow's 10.16 mm breadboard trench. Geometry, procedural texture and markings are generated locally. TI markings identify the represented products. No reference photos are embedded.

Run `node scripts/render-logic.mjs` with Edge, playwright-core and the project dependencies available to rebuild the two shared GLBs and all 29 thumbnails. Each instance receives its own device marking. Run `node --test --test-isolation=none tests/logicIC.test.ts tests/cd4000.test.ts` to check pinouts and behavior.
