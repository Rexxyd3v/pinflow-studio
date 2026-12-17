"""PinFlow ESP32 subprocess for the PICSimLab 0.9.3 Windows QEMU ABI."""
import argparse
import ctypes as c
import os
from pathlib import Path
import queue
import shutil
import sys
import tempfile
import threading
import time

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("runtime", type=Path, help="Extracted PICSimLab distribution")
    parser.add_argument("flash", type=Path, help="Arduino CLI merged ESP32 flash image")
    parser.add_argument("--standby", action="store_true")
    parser.add_argument("--private-flash", action="store_true", help="Flash is already a disposable per-machine copy")
    args = parser.parse_args()
    runtime = args.runtime.resolve(strict=True)
    library = runtime / "lib" / "qemu"
    firmware = args.flash.resolve(strict=True)
    with os.add_dll_directory(str(runtime)), tempfile.TemporaryDirectory(prefix="pinflow-qemu-") as scratch:
        qemu = c.CDLL(str(library / "libqemu-xtensa.dll"))
        run(qemu, library / "fw", firmware, Path(scratch), args.standby, args.private_flash)

def run(qemu, roms, firmware, scratch, standby, private_flash=False):
    flash = firmware if private_flash else scratch / "flash.bin"
    if not private_flash:
        shutil.copyfile(firmware, flash)
    efuse = scratch / "efuse.bin"
    efuse_data = bytearray(124)
    efuse_data[4:11] = bytes.fromhex("56341200fe247b")
    efuse_data[13] = 0x80
    efuse_data[22] = 0x10
    efuse.write_bytes(efuse_data)

    def bind(name, result, *arguments):
        function = getattr(qemu, name)
        function.argtypes = arguments
        function.restype = result
        return function

    init = bind("qemu_init", None, c.c_int, c.POINTER(c.c_char_p), c.c_void_p)
    register = bind("qemu_picsimlab_register_callbacks", None, c.c_void_p)
    uart = bind("qemu_picsimlab_uart_receive", None, c.c_int, c.c_char_p, c.c_int)
    lock = bind("bql_lock_impl", None, c.c_char_p, c.c_int)
    unlock = bind("bql_unlock", None)
    quit_qemu = bind("qmp_quit", None, c.c_void_p)

    # PICSimLab stores the pin count first, followed by GPIO numbers in header order.
    # This map gives GPIO n the header index n + 1.
    pinmap = (c.c_short * 41)(40, *range(40))
    gpio_callback = c.CFUNCTYPE(None, c.c_int, c.c_int)
    i2c_callback = c.CFUNCTYPE(c.c_int, c.c_uint8, c.c_uint8, c.c_uint16)
    spi_callback = c.CFUNCTYPE(c.c_uint8, c.c_uint8, c.c_uint16)
    uart_callback = c.CFUNCTYPE(None, c.c_uint8, c.c_uint8)
    rmt_callback = c.CFUNCTYPE(None, c.c_uint8, c.c_uint32, c.c_uint32)

    events = queue.Queue(maxsize=8192)
    def send_event(line):
        try:
            events.put_nowait(line)
        except queue.Full:
            pass

    callbacks = [
        gpio_callback(lambda pin, level: send_event(f"gpio {pin - 1} {level}") if 0 < pin <= 40 else None),
        gpio_callback(lambda pin, output: send_event(f"direction {pin - 1} {output}") if 0 < pin <= 40 else None),
        i2c_callback(lambda *_: 0),
        spi_callback(lambda *_: 255),
        uart_callback(lambda port, byte: send_event(f"serial {byte:02x}") if port == 0 else None),
        pinmap,
        rmt_callback(lambda *_: None),
    ]
    table = (c.c_void_p * len(callbacks))(*(c.cast(item, c.c_void_p) for item in callbacks))
    register(table)
    argv = ["qemu-system-xtensa", "-M", "esp32-picsimlab",
            "-L", str(roms), "-display", "none", "-monitor", "none",
            "-serial", "none", "-nic", "none",
            "-drive", f"file={flash},if=mtd,format=raw",
            "-drive", f"file={efuse},if=none,format=raw,id=efuse",
            "-global", "driver=nvram.esp32.efuse,property=drive,value=efuse",
            "-global", "driver=timer.esp32.timg,property=wdt_disable,value=true",
            "-accel", "tcg,thread=multi,tb-size=48",
            ]
    native_argv = (c.c_char_p * (len(argv) + 1))(*(os.fsencode(arg) for arg in argv), None)
    print('Starting PICSimLab QEMU', file=sys.stderr, flush=True)
    init(len(argv), native_argv, None)
    print('QEMU initialized', file=sys.stderr, flush=True)

    set_pin = bind("qemu_picsimlab_set_pin", None, c.c_int, c.c_int)
    internal = bind("qemu_picsimlab_get_internals", c.POINTER(c.c_uint32), c.c_int)
    baud = internal(7)

    # PinFlow's linker map is generated alongside the simulation image.
    # Only map the fixed mailbox inside classic ESP32 internal data RAM.
    symbols = firmware.with_name(firmware.name.removesuffix(".merged.bin") + ".map")
    address = next((int(parts[0], 16) for line in symbols.read_text(errors="replace").splitlines()
                    if len(parts := line.split()) == 2 and parts[1] == "pf_mailbox"
                    and parts[0].startswith("0x")), 0)
    memory = c.c_uint32 * 3520
    if address % 4 or not 0x3ffae000 <= address <= 0x40000000 - c.sizeof(memory):
        raise RuntimeError("Missing ESP32 simulation mailbox")
    map_ram = bind("cpu_physical_memory_map", c.c_void_p, c.c_uint64, c.POINTER(c.c_uint64), c.c_bool)
    length = c.c_uint64(c.sizeof(memory))
    pointer = map_ram(address, c.byref(length), True)
    if not pointer or length.value != c.sizeof(memory):
        raise RuntimeError("Could not map ESP32 simulation DRAM")
    io = memory.from_address(pointer)
    host = {1: 1, 4: 0}
    resume = threading.Event()
    if not standby:
        resume.set()

    def wire_data(base, count):
        if count > 128:
            return "nack"
        data = bytes((io[base + i//4] >> (8*(i%4))) & 255 for i in range(count))
        return data.hex() or "-"

    def put_wire_data(base, text):
        data = bytes.fromhex(text) if text != "-" else b""
        if len(data) > 128:
            raise ValueError("I2C payload too large")
        for i in range(0, len(data), 4):
            io[base + i//4] = int.from_bytes(data[i:i+4], "little")
        return len(data)

    radio_in = queue.Queue(maxsize=32)

    def peripherals():
        previous = {}
        timer = threading.Event()
        while True:
            timer.wait(.01)
            if io[0] != 0x50464D31:
                continue
            if not previous.get("ready"):
                # Freeze before Arduino setup, while the adapter awaits IO[1].
                # A new instance never inherits the previous run's RAM or flash.
                if not resume.is_set():
                    lock(b"pinflow-standby", 0)
                    try:
                        print("standby", flush=True)
                        resume.wait()
                    finally:
                        unlock()
                previous["ready"] = True
                send_event("ready")
            # Host-side deadlines must use real elapsed time, even under QEMU idle acceleration.
            io[1470] = int(time.monotonic() * 1000) & 0xffffffff
            # Publish the bus acknowledgement last after sensor values.
            for index, value in list(host.items()):
                if index not in (1, 4):
                    io[index] = value
            io[1], io[4] = host[1], host[4]
            if previous.get("bus") != io[5]:
                previous["bus"] = io[5]
                if io[5]:
                    send_event(f"bus {io[5] >> 8} {io[5] & 255}")
            # Each direction owns 4 KiB. Publish length after copying payload.
            size = io[1468]
            if size:
                if size <= 4096:
                    events.put("radio " + c.string_at(c.addressof(io) + 1472*4, size).hex())
                io[1468] = 0
            if not io[1469] and not radio_in.empty():
                packet = radio_in.get_nowait()
                c.memmove(c.addressof(io) + 2496*4, packet, len(packet))
                io[1469] = len(packet)
            if previous.get("spi_config", (0, 0)) != (io[1461], io[1462]):
                previous["spi_config"] = (io[1461], io[1462])
                send_event(f"spi-target 1 0 {io[1461]} {io[1462]}" if io[1461] else "spi-target 0")
            if previous.get("spi_call", 0) != io[1452]:
                previous["spi_call"] = io[1452]
                send_event("spi-call " + " ".join(str(io[i]) for i in range(1452, 1459)))
            if previous.get("spi_reply", 0) != io[1466]:
                previous["spi_reply"] = io[1466]
                send_event(f"spi-reply {io[1466]} {io[1467]}")
            if previous.get("address", 0) != io[6]:
                previous["address"] = io[6]
                send_event(f"wire-address {io[6]}")
            if previous.get("call", 0) != io[1312]:
                previous["call"] = io[1312]
                send_event(f"wire-call {io[1312]} {io[1313]} {io[1315]} {wire_data(1316, io[1314])}")
            if previous.get("reply", 0) != io[1418]:
                previous["reply"] = io[1418]
                send_event(f"wire-reply {io[1418]} {wire_data(1420, io[1419])}")
            for pin in range(34):
                state = io[128+pin], io[168+pin], io[208+pin]
                if previous.get(pin, (0, 0, 0)) != state:
                    previous[pin] = state
                    send_event(f"mode {pin} {state[0]} {state[1]} {state[2]}")
            size = (io[2] - io[3]) & 0xffffffff
            if 0 < size <= 1024:
                data = bytearray()
                address = None
                for i in range(size):
                    item = io[256+((io[3]+i)&1023)]
                    target = (item >> 8) or 39
                    if data and target != address:
                        events.put(f"lcd {data.hex()} {address}")
                        data.clear()
                    address = target
                    data.append(item & 255)
                events.put(f"lcd {data.hex()} {address}")
                io[3] += size

    threading.Thread(target=peripherals, daemon=True).start()

    def output():
        # Ignore the ROM's temporary serial settings while it loads flash.
        boot = bytearray()
        ready = False
        last = None
        while True:
            try:
                event = events.get(timeout=0.1)
            except queue.Empty:
                event = None
            if not ready and event and event.startswith("serial "):
                boot.append(int(event[7:], 16))
                if boot[-1] == 10:
                    ready = boot.startswith(b"entry ") or b"Guru Meditation" in boot
                    boot.clear()
            if ready and io[0] == 0x50464D31 and baud and baud[0] != last:
                last = baud[0]
                print(f"baud {last}", flush=True)
            if event:
                print(event, flush=True)

    def input_commands():
        for command in sys.stdin:
            if command.strip()=="start":
                resume.set()
                continue
            try:
                if command.startswith("radio "):
                    packet = bytes.fromhex(command[6:])
                    if 0 < len(packet) <= 4096 and not radio_in.full():
                        radio_in.put_nowait(packet)
                    continue
                if command.startswith("spi-result "):
                    _, ident, value = command.split()
                    if int(ident) == io[1452]:
                        io[1460] = int(value) & 255
                        io[1459] = int(ident)
                    continue
                if command.startswith("spi-shift "):
                    _, ident, value = command.split()
                    if io[1463]:
                        io[1465] = int(value) & 255
                        io[1464] = int(ident)
                    else:
                        send_event(f"spi-reply {int(ident)} 255")
                    continue
                if command.startswith("wire-result "):
                    _, ident, payload = command.split()
                    if int(ident) == io[1312]:
                        io[1349] = 0xffffffff if payload == "nack" else put_wire_data(1350, payload)
                        io[1348] = int(ident)
                    continue
                if command.startswith("wire-serve "):
                    _, ident, address, count, payload = command.split()
                    io[1383] = int(address)
                    io[1384] = put_wire_data(1386, payload)
                    io[1385] = int(count)
                    io[1382] = int(ident)
                    continue
                if command.startswith("sensor "):
                    pin, mv, level, echo = map(int, command[7:].split())
                    if 0 <= pin < 40:
                        host[8+pin], host[48+pin], host[88+pin] = mv, level, echo
                    continue
                if command.startswith("bus "):
                    _, pins, ack = command.split()
                    host[1], host[4] = 1 + int(ack), int(pins)
                    continue
                if command.startswith("pin "):
                    _, pin, level = command.split()
                    if 0 <= int(pin) < 40 and level in ("0", "1"):
                        set_pin(int(pin) + 1, int(level))
                    continue
                data = bytes.fromhex(command.strip())
            except ValueError:
                continue
            if not 0 < len(data) <= 128:
                continue
            lock(b"pinflow-qemu", 0)
            try:
                uart(0, data, len(data))
            finally:
                unlock()
        resume.set()
        lock(b"pinflow-qemu", 0)
        try:
            quit_qemu(None)
        finally:
            unlock()

    threading.Thread(target=output, daemon=True).start()
    threading.Thread(target=input_commands, daemon=True).start()
    bind("qemu_main_loop", None)()
    bind("qemu_cleanup", None)()

if __name__ == "__main__":
    main()
