# Uploading to an AI Thinker ESP32-CAM without the CAM-MB

Use 3.3 V UART logic. Power the AI Thinker module from a stable regulated 5 V supply at its **5V** pin. Join the grounds. Leave the adapter power lead disconnected when using external power. Disconnect power while rewiring.

| ESP32-CAM | USB to 3.3 V UART | Uno R3 as a USB serial bridge |
| --- | --- | --- |
| U0R / GPIO3 | TX | D0 (RX), translated from 5 V to 3.3 V |
| U0T / GPIO1 | RX | D1 (TX), translated from 3.3 V to 5 V |
| GND | GND | GND |

On a classic Uno R3 with a separate USB serial interface, bridge RESET to GND to hold its ATmega328P inactive during the upload. The D0 and D1 labels refer to that microcontroller. Use a UART level translator with the correct direction on each line. A native USB board may need different firmware or wiring. Never put 5 V logic on an ESP32 input.

1. Connect GPIO0 to GND. Keep GPIO2 floating or low. Power on and press the ESP32-CAM RST button.
2. In PinFlow, select **AI Thinker ESP32-CAM** and the adapter or Uno COM port. Close any other serial monitor. Click **Upload**.
3. Disconnect GPIO0 from GND and press ESP32-CAM RST again to run the sketch. Remove the Uno RESET jumper before reusing the Uno normally.

See [Espressif serial connections](https://docs.espressif.com/projects/esptool/en/latest/esp32/esptool/serial-connection.html), [boot selection](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html), [Uno R3 schematic](https://docs.arduino.cc/resources/schematics/A000066-schematics.pdf) and [AI Thinker wiring](https://randomnerdtutorials.com/program-upload-code-esp32-cam/).
