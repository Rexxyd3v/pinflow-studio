# Semiconductors in PinFlow

Open **Components → Semiconductors** or search by part number. Click a placed part to edit its properties in the Inspector. The circuit saves the settings separately for each instance.

## Packages and pins

For flat packages, read the pins left to right with the printed face toward you and the leads down. The metal can has a locator tab at the emitter. PinFlow spreads the three leads onto separate 2.54 mm breadboard strips. The band on each diode marks its cathode (K).

| Part and reference | Package | Pin order in PinFlow | Inspector |
| --- | --- | --- | --- |
| [1N4007](https://www.vishay.com/docs/88503/1n4001.pdf) | DO-41 | A, K | Rectifier profile |
| [1N4148](https://www.vishay.com/docs/81857/1n4148.pdf) | DO-35 glass | A, K | Signal diode profile |
| [1N5819](https://www.vishay.com/docs/88525/1n5817.pdf) | DO-41 | A, K | Schottky profile |
| [BC547](https://www.mouser.com/datasheet/2/308/BC547-1118654.pdf) | TO-92 | C, B, E | NPN gain |
| [BC557](https://www.onsemi.com/download/data-sheet/pdf/bc556bta-d.pdf) | TO-92 | C, B, E | PNP gain |
| [2N2222](https://web.stanford.edu/class/ee133/datasheets/2n2222.pdf) | TO-18 metal can | E, B, C | NPN gain |
| [TIP120](https://www.onsemi.com/pdf/datasheet/tip120-d.pdf) | TO-220 | B, C, E | Darlington gain |
| [IRFZ44N](https://www.infineon.com/part/IRFZ44N) | TO-220 | G, D, S | Gate threshold and on-resistance |
| [2N7000](https://www.digikey.com/htmldatasheets/production/257926/0/0/1/2n7000-datasheet.pdf) | TO-92 | S, G, D | Gate threshold and on-resistance |

PinFlow uses original geometry and part markings. Package photo references include [TIP120](https://www.adafruit.com/product/976), [IRFZ44N](https://commons.wikimedia.org/wiki/File:IRFZ44N_N-Channel_power_MOSFET_transistor_(1).jpg) and [2N7000](https://www.motorobit.com/2n7000-transistor-n-channel-mosfet-to92).

## Try an LED switch

In a simulated Uno project, connect 5 V through a 220 Ω resistor to the LED anode. Wire the LED cathode to the BC547 collector, the emitter to ground and D3 through 1 kΩ to the base. Drive D3 HIGH and LOW. Open the transistor Inspector to compare current, voltage drop and heat. To see the effect of gain, change the base resistor to 100 kΩ and move the gain slider.

## Scope of the simulation

- Diode profiles set the voltage knee, slope resistance and forward and reverse ratings. Changing the part also changes the package when appropriate.
- BJT gain sets the ratio of collector to base current in the active region. The solver also models cutoff and saturation.
- The MOSFET channel begins conducting near the selected threshold. The on-resistance setting is referenced to 10 V gate-to-source drive. A separate body diode conducts from source to drain.
- The sliders represent component variation. Real parts have fixed characteristics that vary with operating conditions. Current limits in the Inspector are ratings, not guaranteed sustained currents.
- These are approximate DC and low-frequency models with estimated heating. Gate charge, switching delays, reverse recovery, RF behavior and detailed safe operating areas are outside the model. Verify physical wiring against the exact manufacturer's pinout, particularly for 2N2222 variants.
