# Wireless servo

Open **Project menu → Wireless servo example** in PinFlow Studio for Windows. Choose **Hybrid → Run all**. Wait for both ESP32 boards to start, then choose **Done**. Open **Web Preview** in Circuit to use the virtual desktop. The first run compiles two sketches.

The ESP32 DevKit V1 hosts the access point and controls the simulated servo on GPIO18. The NodeMCU ESP-32S joins the access point and reads the angle every two seconds. Both sketches run in QEMU. The virtual network stays inside this project. An Arduino Uno or Nano can participate through a wired connection to an ESP32.

## Try the controls

| Desktop app | Action | Expected result |
| --- | --- | --- |
| Chrome | Open the DevKit address, enter 64 and click **Move** | The sketch replies with `Angle 64` and changes the servo signal |
| Wi-Fi | Choose **POST**, enter `http://192.168.4.1/move` and send `angle=112` | The servo moves to 112 degrees |
| BT Serial | Connect to **Arm serial**, leave the ending on **LF** and send `140` | The terminal echoes `Angle 140` |
| BLE Terminal | Connect to **Arm BLE**, subscribe to **ffe1** and write `48` | A notification shows `Angle 48`. **Read** returns the last BLE response |

Open **Hybrid → Serial output** to see the second board report `Remote angle 48`. The value is the commanded angle. The SG90 has no position feedback in this example. Remove the signal wire to see the difference between the commanded angle and the servo's movement.

## Desktop and Phone

Use the switch at the top of **Web Preview** to change the viewport. The active app, browser page and radio connections are shared. Switching views keeps the page open. On Phone, use **Home** to open the dock and **Recent apps** to return to a running tool. The phone's **Browser** opens the same page as **Chrome** on Desktop.

### Desktop apps

Open an app from a shortcut or the Start menu. Use the taskbar to switch apps. Double-click the title bar to maximize or restore a window. Drag the title bar to move a restored window and its lower-right corner to resize it.

- **Chrome** is a Chrome-style browser powered by WebView2. Enter the board address, usually `192.168.4.1`, to open its controller. Minimize the window to keep the page running. Closing the window clears the current page.
- **Settings** controls Wi-Fi, Bluetooth and the wallpaper. Open the Wi-Fi row to join a network or the Bluetooth row to list available boards. Turning off Bluetooth disconnects both desktop terminals. Board-to-board links continue running.
- **BT Serial** connects to **Arm serial**. Enter `140` with the LF line ending and press **Send**.
- **BLE Terminal** connects to **Arm BLE**. Press **Subscribe**, enter `48` and press **Write**. Check the TX and RX lines. **Read** queries the characteristic, while **Clear** clears the terminal history.

## Live JavaScript controls

See [Live Wi-Fi servo](WifiServo/README.md) for a protected access point and a standalone slider. Select **Connect**, enter the password configured in the sketch, and select **Join**. An incorrect password leaves the server inaccessible. **Disconnect** ends the session. Single open networks connect automatically for compatibility.

Use **Open HTML** beside the connected board's address to load a self-contained HTML file up to 1 MiB. Use relative URLs such as `fetch('/status')`. HTML served by the board with a script or inline event handler opens in the interactive view automatically. Its requests go to the selected board. Put styles and scripts inline or serve them from that board.

## Using your own sketch

- For a shared virtual LAN, call `WiFi.begin("PinFlow")` without a password. Alternatively, start a named network with `WiFi.softAP(name, password)` on one ESP32 and join with matching credentials on the other. Use an open AP or a password of at least eight characters. Use simulation-only credentials since the project stores sketch text.
- Check `WiFi.status()`, `WiFi.localIP()` or `WiFi.softAPIP()`. The Wi-Fi app lists current addresses. The first access point normally gets `192.168.4.1`. Multiple APs have separate subnets.
- Register GET or POST handlers with `WebServer.on()`, call `begin()` and call `handleClient()` regularly in `loop()`. Read query and form fields with `arg(name)` or the raw POST body with `arg("plain")`. Send a response with `send(status, type, body)`. Use `HTTPClient` on another board on the same virtual network.
- Use `BluetoothSerial.begin(name)` for a terminal, or `begin(name, true)` and `connect(peerName)` for another simulated ESP32. A Classic endpoint has one peer at a time. Disconnect BT Serial before pairing the boards.
- For BLE, create a server, service and characteristic with `BLEDevice`. Register callbacks, start the service and advertise. BLE Terminal supports text reads, writes and notifications according to the characteristic properties. Subscribe before calling `notify()`.

## Simulation limits

The adapter handles a subset of the Arduino-ESP32 APIs through direct library includes. The regular hardware compile and upload paths use the original sketch and libraries. This example targets simulation. It has not been verified on a physical board.

Web Preview accepts simulated HTTP text responses up to 128 KiB, split into small packets. Requests and replies to a second board’s HTTPClient are limited to 4 KiB including framing. The HTTP timeout is six seconds. Use the Wi-Fi app for virtual requests. Simple pages use the built-in form viewer. Scripted pages run in a separate Windows WebView with virtual HTTP access to the selected server. Enter a running board’s IP in the address bar to view the page in place. Use Wi-Fi settings for network management and manual HTTP requests. Other browser addresses use normal browser networking.

There is no internet gateway, physical Bluetooth pairing, radio interference model, TLS, MQTT, UDP, WebSocket or BLE central sketch support in this version.
