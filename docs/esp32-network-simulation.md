# ESP32 network simulation

PinFlow runs compiled Xtensa firmware in QEMU. Simulation redirects supported Arduino headers to PinFlowRadio.h. Library source files that resolve the generated compatibility headers share the same radio state as the sketch. Hardware builds keep the original sketch and installed libraries.

## Try the Wi-Fi router

1. Choose **Project menu → Examples → Communication → ESP32 · Wi-Fi router** and run the simulation.
2. In Web Preview, open **Wi-Fi**. Connect to `PinFlow Lab` with the example password `pinflow123`.
3. Choose **Open** beside the ESP32 address and switch the onboard LED on and off. The sample uses standard [WiFi and WebServer calls](../examples/ESP32-Router/ESP32-Router.ino).
4. For a custom network, drag **Networking → Wi-Fi router** to the mat. Click its case, edit the SSID and password, and apply them. Use the same values in `WiFi.begin()`. Project files and sketches contain these values in plain text. Use a separate test password.

The router uses simulated adapter power. Press Power to disconnect or reconnect it. Hold WPS/Wi-Fi for two seconds to toggle wireless. A short press enables **Join via WPS** in Web Preview for two minutes on a secured network. Hold Reset for ten seconds and confirm to restore defaults. These controls follow the [Archer AX10 layout](https://www.tp-link.com/ar/document/27597/). WPS is simulated inside PinFlow only. The Ethernet and power sockets are visual details.

With a router present, the built-in LAN is replaced by the placed routers. Each has its own subnet. The first uses gateway `192.168.20.1` and normally assigns `192.168.20.10` to the first ESP32. The PC internet setting controls outbound requests from simulated devices. Turning it off leaves local Wi-Fi working. The internet lamp indicates that the desktop route is enabled and the OS reports connectivity. It does not check a remote service.

## Connecting a sketch

Use `WiFi.begin("PinFlow", "")` and wait for `WL_CONNECTED` to join the simulated LAN. The desktop app can then send **real outbound traffic through the computer**. This also applies to stations attached to a simulated access point with an upstream connection. Run trusted sketches only. An isolated virtual AP has no internet route.

| Interface | Behavior |
| --- | --- |
| Wi-Fi | STA, AP and AP+STA, credentials, scans, connection events, static IPv4, reconnect and virtual hostnames on /24 networks |
| UDP | Virtual binary datagrams, source address and port, broadcast and multicast. Each socket queues up to eight packets of up to 1,472 bytes. |
| TCP | Virtual client and server streams, accept queues, partial writes and 16 KiB receive windows. Desktop clients also support external TCP and TLS. |
| HTTP | Virtual WebServer GET and POST. External HTTPClient requests support headers, GET, POST, PUT, PATCH and DELETE. The native bridge limits responses to 128 KiB of UTF-8 text. Firmware mailbox limits also apply to requests. |
| TLS | Desktop HTTPS and WiFiClientSecure verify certificates by default. An explicit CA replaces system roots. Calling setInsecure disables verification. |
| DNS | Virtual hostnames and .local names use a circuit registry. External lookups use the desktop resolver when an uplink is available. |
| ESP-NOW | Virtual MAC addresses, peers, unencrypted unicast and broadcast, binary payloads and callbacks between simulated boards on the same channel |
| Bluetooth Classic | Virtual master and server pairing, binary streams, onData callbacks and terminal |
| BLE | Virtual scanning, connection, service and characteristic discovery, reads, acknowledged writes, subscriptions and notifications. One central client per firmware. |

## Limits

Virtual servers stay inside the circuit. External UDP, encrypted ESP-NOW, full BLE pairing, descriptors and MTU negotiation are unavailable. Radio range, interference and physical adapters are outside the model. Libraries using direct ESP-IDF or lwIP calls may bypass the adapters. Test third-party libraries with actual traffic.

NVS Preferences can be written and reopened in a running simulation. Each run uses private flash, so stopping resets changes. Initial SPIFFS formatting can take several minutes. The extended fixture skips SPIFFS unless PINFLOW_TEST_SPIFFS is defined.

## Verification

Run npm test for routing, reconnect, address conflicts, binary transfers, disconnects and flow control. Build the native test bridge with Cargo. Prepare each fixture with the script below and compile the generated sketch with the simulation DIO and peripheral linker flags.

~~~text
cargo build --manifest-path src-tauri/Cargo.toml --example radio-bridge-test
node scripts/prepare-radio-test.ts NetworkSockets
node scripts/prepare-radio-test.ts NetworkExtended
node scripts/test-radio-sockets.ts <NetworkSockets.ino.merged.bin> <PICSimLab folder>
node scripts/test-radio-extended.ts <NetworkExtended.ino.merged.bin> <PICSimLab folder> <radio-bridge-test.exe>
~~~

Both runners start two separate QEMU boards. NetworkSockets checks binary UDP and TCP in both directions. NetworkExtended checks shared library state, NVS, Wi-Fi events, static addressing, ESP-NOW, BLE read/write/notify and verified HTTPS and TLS to example.com. The latter requires internet access.
