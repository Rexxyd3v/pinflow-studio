# Live Wi-Fi servo

The ESP32 DevKit V1 controls an SG90 through GPIO18. The controller sends a new setpoint as you drag the slider. It keeps at most one request in flight and sends the latest angle when the board replies.

## PinFlow Studio for Windows

1. Open **Live-WiFi-Servo.pinflow.json** and click **Run simulation**.
2. Open **Web Preview** in Circuit and launch **Chrome** on Desktop or **Browser** on Phone.
3. Once the ESP32 address appears, type `192.168.4.1` into the address bar or click the board shortcut. Use the displayed address if another access point has already taken that IP.
4. Choose **Connect** on **ESP32-Servo**, enter `ServoLab18` and click **Join**. Use test credentials since sketches are saved as plain text.
5. This sketch has a separate controller file. Click **Open HTML** below the address bar and select **data/index.html**. For sketches that serve their own HTML, the page opens directly at the board URL.
6. Drag the slider, use a preset or type an exact angle and press Enter. The large value is the requested angle. **Board setpoint** shows the value returned by the sketch. The servo has no position sensor in this circuit.
7. Switch between **Desktop** and **Phone** to compare the two layouts. On Desktop, minimize the browser and reopen it from the taskbar to keep your page and connection. To change the viewport, restore the window and drag its lower-right corner. To leave the network, open **Settings → Wi-Fi → Disconnect**.

Opening the HTML file directly from Explorer does not connect it to a simulated board.

## Editing the example

Edit the HTML file and reopen it with **Open HTML**. You do not need to recompile for page edits. The sketch in the project mirrors **WifiServo.ino**. After editing the INO separately, replace the code in the project's ESP32 tab to use the changes in simulation.

To change the sample network name or password, edit the arguments of `WiFi.softAP("ESP32-Servo", "ServoLab18")` in the Code tab and restart the simulation. Use an ASCII password of 8 to 63 characters.

| Route | Purpose |
| --- | --- |
| GET `/status` | Return the last accepted setpoint as JSON |
| GET `/servo?angle=135` | Send a setpoint from 0 to 180 |
| POST `/servo` | Accept form data such as `angle=45` |

On a physical ESP32, the sketch expects **data/index.html** at **/index.html** on LittleFS. Uploading the sketch alone does not install the filesystem. This example was developed for simulation.
