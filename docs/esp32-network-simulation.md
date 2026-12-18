# ESP32 network simulation

PinFlow runs compiled Xtensa firmware in QEMU. Simulation redirects supported Arduino headers to PinFlowRadio.h. Library source files that resolve the generated compatibility headers share the same radio state as the sketch. Hardware builds keep the original sketch and installed libraries.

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
