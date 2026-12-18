# TT gearmotor, 65 mm wheel and L9110S

Open [the Uno demo](../examples/tt-motor.pinflow.json) and run the simulation. The motor cycles through full speed, reduced PWM, braking and reverse. The wheel follows the shaft. The assembly stays on the workbench. Vehicle motion and tyre contact forces are outside this model.

Drag the **Wheel · 65 mm** onto either white TT shaft. Leave clearance on the shaft side. Move or rotate the motor to carry the wheel along, or drag the wheel away to detach it. The Load slider sets opposing torque as a percentage of the nominal 6 V stall torque.

| L9110S header, top to bottom with clamps on the left | Uno or classic Nano | ESP32 DevKit V1 or NodeMCU ESP-32S |
| --- | --- | --- |
| A-IB | D6 | GPIO26 |
| A-IA | D5 | GPIO25 |
| VCC | Motor supply positive | Motor supply positive |
| GND | Shared ground | Shared ground |
| B-IA and B-IB | Optional second pair of outputs | Optional second pair of outputs |

The demo connects the motor to A1 and A2. For the second channel, connect a second motor to B1 and B2. Equal inputs brake. Unequal inputs drive the motor. Swapping the motor leads reverses the direction. The sketch selects its pins at compile time. Change the circuit wiring to match when changing board families.

## Model assumptions

- The reference shows a yellow dual-shaft gearbox. The [Adafruit TT motor](https://www.adafruit.com/product/3777) provides a size and current reference. The simulator uses 4 Ω winding resistance, 0.0268 V of back EMF per RPM and a nominal 160 mA running loss. The wheel increases modeled inertia. Printed dimensions in the photographs were unavailable for the wheel, so the mesh uses a nominal 65 × 24 mm tyre.
- The 30 × 23 mm module follows the supplied photos. The [HTCSemi L9110S data sheet](https://atta.szlcsc.com/upload/public/pdf/source/20210908/D8BF1C3FBE402ED629B22686F3714125.pdf) gives the truth table and the voltage drops used to estimate bridge resistance. This model averages PWM. It reports channel overcurrent above 800 mA and motor overvoltage above 6 V. It does not model switching spikes, thermal damage or cell protection. The demo is a simulation, not a hardware current rating.
- All meshes are procedural. Run `py -3.11 scripts/drive_parts.py` with the same Blender Python dependencies as the power modules to export the GLBs and palette renders. No photograph is embedded in the assets.
