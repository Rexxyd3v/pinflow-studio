# ESP32 circuits

ESP32 DevKit and NodeMCU ESP-32S run compiled firmware in the Windows app. See [ESP32 firmware simulation](esp32-firmware.md) for the runtime and [Servo Control](../examples/esp32-servo-control.pinflow.json) for a wired project.

The ESP8266 and interpreted GPIO preview have been retired. Use an earlier build to open legacy ESP8266 projects. Switching an ESP8266 design to ESP32 requires checking the wiring and updating the sketch.

## Connect a Web Serial controller

1. Save your current work. In the Windows app, open Web Preview with an empty address and choose the matching robot arm example.
2. Run simulation. Select Virtual USB and wait for the board to show Ready.
3. Use Connect on the controller page. Confirm the displayed origin and grant access to the virtual board. The example uses 115200 baud.
4. Move a joint. A controller can also send four comma-separated angles followed by a newline. Send a question mark followed by a newline to query the commanded angles.
5. Disconnect the site before sending input from Serial Monitor.

Virtual USB is internal to Web Preview. It does not add a COM port to Windows. The website needs to use Web Serial.

## Component settings and limits

- In the circuit inspector, choose 0x27 or 0x3F for each LCD. Match the address in the sketch. Generated LCD blocks default to 0x27. The controller tracks cursor, blink, display shift, entry direction and autoscroll separately.
- The motor model maps 544–2400 µs to 0–180 degrees. A command is not position feedback.
- ESP32 firmware simulations map 1650 mV to 2048 at default 12-bit resolution.
- Use pulseIn for the HC-SR04 in QEMU. Interrupt-based echo libraries are outside the bridge.
- The SG90 load slider is relative to a simulated stall at 5 V. Travel slows as load increases. At 5 V the illustrative model draws 10 mA at idle, 160 mA in unloaded motion and up to 700 mA stalled.
- Battery capacity is per series pack. Each run starts with the selected capacity. Simulated voltage drops linearly from 3.7 V to 3 V per cell before cutoff. Discharge integrates load current. Reverse current raises a warning and does not recharge the pack.
- The 20 ms circuit step models relay contact delay, capacitor ESR (0.35 Ω) and leakage (100 MΩ). Select a powered resistor to see estimated dissipation and temperature for a ¼ W part. The estimate starts at 25 °C with a 15 s time constant. PWM heat estimates use the sampled drive state and can overestimate dissipation.

These are educational approximations. They omit detailed motor inertia, battery chemistry, relay bounce and switching ripple. Power estimates are not component ratings.
