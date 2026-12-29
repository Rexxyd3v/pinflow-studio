# 4×4 membrane keypad

Open **Examples → Basics → Uno · 4×4 keypad**, run the simulation, and press a blue or red key. The Serial Monitor prints its character once per press at 115200 baud. Select the keypad to type digits, A–D, `*`, or `#` from the computer keyboard. Click and drag the border or ribbon to move the part.

## Wiring

Hold the keypad face up with the ribbon pointing down. The eight female sockets run from left to right. Each key closes the contact between its row and column. The keypad has no power pins.

| Connector | R1 | R2 | R3 | R4 | C1 | C2 | C3 | C4 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Uno R3, classic Nano, Mega 2560 | D9 | D8 | D7 | D6 | D5 | D4 | D3 | D2 |
| ESP32 DevKit V1, NodeMCU ESP-32S, WROOM-32U | GPIO23 | GPIO22 | GPIO21 | GPIO19 | GPIO18 | GPIO25 | GPIO32 | GPIO33 |

[Uno-Keypad.ino](Uno-Keypad.ino) selects the pin set at compile time. Wire the ESP32 manually if changing boards. The sketch uses standard Arduino GPIO calls and debounces changes for 15 ms. It drives one column LOW at a time and leaves the others as inputs.

Check the wiring by pressing `1` (R1–C1), `A` (R1–C4), `*` (R4–C1), and `D` (R4–C4). If a whole row or column is missing, check that ribbon contact. This matrix has no isolation diodes. Holding three corners of a rectangle can also register the fourth corner.

The [membrane keypad variant](https://abra-electronics.com/electromechanical/keypads/kb-mem-4x4-matrix-membrane-keypad-w-header-kb-mem-4x4.html) used for the model has a 70 × 77 mm face, an 85 mm tail including its connector, and 2.54 mm pin spacing. Physical keypads can use other pin orders.
