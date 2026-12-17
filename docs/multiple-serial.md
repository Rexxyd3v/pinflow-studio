# Multiple serial monitors and virtual ports

Open [Dual serial](../examples/dual-serial.pinflow.json) in PinFlow Studio for Windows. Choose **Hybrid → Run all** and wait for both boards. Close the dialog and open **Serial monitor → All boards**. Send a different message in each pane. The Uno echoes at 9600 baud and the Nano at 115200. Each pane has its own draft, line ending, pause and clear controls. Pause freezes the displayed text while incoming bytes continue to accumulate in the bounded log.

## Web Preview

To try the included controller, run `node examples/dual-serial.mjs` in the repository and open `http://127.0.0.1:8765/` in Web Preview. The local server serves only [the sample page](../examples/dual-serial.html). Press Ctrl+C in the terminal to stop it.

1. Keep **Virtual USB** selected. In the page click **Connect Uno**. Approve **Arduino Uno R3** in the PinFlow bar.
2. Click **Connect Nano** and approve **Arduino Nano** separately. Try sending messages from both forms.
3. Disconnect just the Uno in the PinFlow bar. Its monitor becomes writable again. The Nano stays connected to the page.

A site needs a separate Web Serial request for each connection. A page with one Connect button that only manages one port can use either board. PinFlow does not add additional controls to that page. Sites must run in a secure top-level document such as HTTPS or localhost. Device-ID filters are not supported on virtual ports.

The selected monitor does not change the website's access. Only the connected monitor's input is locked. Closing or reloading the preview, changing origin or ending a board session revokes the corresponding virtual connections. Minimizing the pane keeps them active. These are simulated endpoints inside Web Preview. The existing physical hardware monitor still connects to one COM port at a time.
