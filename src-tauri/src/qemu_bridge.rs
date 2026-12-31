//! Native PICSimLab 0.9.3 subprocess for Windows. All QEMU state lives in
//! this child. A bad guest cannot hand the editor a pointer to emulated RAM.
use std::{
    collections::VecDeque,
    env,
    ffi::{c_char, c_void, CString},
    fs,
    io::{self, BufRead, Write},
    os::windows::ffi::OsStrExt,
    path::Path,
    sync::{
        atomic::{AtomicU32, Ordering},
        mpsc::{sync_channel, Receiver, SyncSender},
        OnceLock,
    },
    thread,
    time::{Duration, Instant},
};

// The default Windows sleep quantum can turn a 1 ms mailbox wait into
// a whole display frame. Request precision only during radio traffic.
#[link(name = "winmm")]
extern "system" {
    fn timeBeginPeriod(period:u32) -> u32;
    fn timeEndPeriod(period:u32) -> u32;
}

struct RadioTimer;
impl RadioTimer {
    fn acquire() -> Option<Self> {
        if unsafe {timeBeginPeriod(1)} == 0 {Some(Self)} else {None}
    }
}
impl Drop for RadioTimer {
    fn drop(&mut self) { unsafe {timeEndPeriod(1);} }
}

#[link(name = "kernel32")]
extern "system" {
    fn AddDllDirectory(path: *const u16) -> *mut c_void;
    fn LoadLibraryExW(path: *const u16, file: *mut c_void, flags: u32) -> *mut c_void;
    fn GetProcAddress(lib: *mut c_void, name: *const c_char) -> *mut c_void;
}
fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain([0]).collect()
}

static EVENTS: OnceLock<SyncSender<String>> = OnceLock::new();
static UART_ROUTES: OnceLock<&'static [AtomicU32]> = OnceLock::new();
fn event(line: String) {
    if let Some(tx) = EVENTS.get() {
        let _ = tx.try_send(line);
    }
}
fn send(line: String) {
    if EVENTS.get().unwrap().send(line).is_err() {
        std::process::exit(0)
    }
}
extern "C" fn gpio(pin: i32, value: i32) {
    if (1..=40).contains(&pin) {
        event(format!("gpio {} {value}", pin - 1))
    }
}
extern "C" fn direction(pin: i32, value: i32) {
    if (1..=40).contains(&pin) {
        event(format!("direction {} {value}", pin - 1))
    }
}
extern "C" fn i2c(_: u8, _: u8, _: u16) -> i32 {
    0
}
extern "C" fn spi(_: u8, _: u16) -> u8 {
    255
}
extern "C" fn uart(port: u8, value: u8) {
    if port == 0 {
        event(format!("serial {value:02x}"))
    } else if let Some(route) = UART_ROUTES.get().and_then(|r| r.get((port-1) as usize)) {
        let pins=route.load(Ordering::Acquire);
        if pins & 0x10000 != 0 {
            event(format!("uart {port} {} {} {value:02x}",(pins>>8)&255,pins&255));
        }
    }
}
extern "C" fn rmt(_: u8, _: u32, _: u32) {}

const WORDS: usize = 3520;
const MAGIC: u32 = 0x50464d31;
struct Mailbox {
    // Valid until this process exits. All transfers use aligned words.
    words: &'static [AtomicU32; WORDS],
    baud: Option<&'static AtomicU32>,
    set_pin: unsafe extern "C" fn(i32, i32),
    receive: unsafe extern "C" fn(i32, *const u8, i32),
    lock: unsafe extern "C" fn(*const c_char, i32),
    unlock: unsafe extern "C" fn(),
    pause_cpus: unsafe extern "C" fn(),
    resume_cpus: unsafe extern "C" fn(),
    stop_ticks: unsafe extern "C" fn(),
    start_ticks: unsafe extern "C" fn(),
}
fn hex(data: &[u8]) -> String {
    const HEX: &[u8] = b"0123456789abcdef";
    if data.is_empty() {
        return "-".into();
    }
    let mut text = String::with_capacity(data.len() * 2);
    for b in data {
        text.push(HEX[(b >> 4) as usize] as char);
        text.push(HEX[(b & 15) as usize] as char);
    }
    text
}
fn decode(text: &str, limit: usize) -> Option<Vec<u8>> {
    if text == "-" {
        return Some(vec![]);
    }
    if !text.is_ascii() || text.len() % 2 != 0 || text.len() > 2 * limit {
        return None;
    }
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok())
        .collect()
}

impl Mailbox {
    fn read(&self, i: usize) -> u32 {
        self.words[i].load(Ordering::Acquire)
    }
    fn put(&self, i: usize, val: u32) {
        self.words[i].store(val, Ordering::Release)
    }
    fn bytes(&self, base: usize, count: u32, max: u32) -> String {
        if count > max {
            return "nack".into();
        }
        let data = (0..count.div_ceil(4))
            .flat_map(|i| self.read(base + i as usize).to_le_bytes())
            .collect::<Vec<_>>();
        hex(&data[..count as usize])
    }
    fn copy(&self, base: usize, data: &[u8]) -> u32 {
        for (i, chunk) in data.chunks(4).enumerate() {
            let mut b = [0; 4];
            b[..chunk.len()].copy_from_slice(chunk);
            self.put(base + i, u32::from_le_bytes(b));
        }
        data.len() as u32
    }
    fn command(
        &self,
        text: &str,
        host: &mut [u32; 128],
        radio: &mut VecDeque<Vec<u8>>,
    ) -> Option<()> {
        let mut parts = text.split_ascii_whitespace();
        let n = |s: &str| s.parse::<u32>().ok();
        match parts.next()? {
            "sensor" => {
                let pin = n(parts.next()?)? as usize;
                if pin < 40 {
                    for i in [8, 48, 88] {
                        host[i + pin] = n(parts.next()?)?;
                    }
                }
            }
            "bus" => {
                host[4] = n(parts.next()?)?;
                host[1] = 1 + n(parts.next()?)?;
                for index in [7, 0] {
                    let route = parts.next().and_then(n).unwrap_or(0);
                    host[index] = if (0..5).all(|i| (route >> (6*i)) & 63 < 34) {route} else {0};
                }
            }
            "pin" => {
                let pin = n(parts.next()?)?;
                let level = n(parts.next()?)?;
                if pin < 40 && level <= 1 {
                    unsafe { (self.set_pin)(pin as i32 + 1, level as i32) }
                }
            }
            "radio" => {
                let packet = decode(parts.next()?, 4096)?;
                if !packet.is_empty() && radio.len() < 32 {
                    radio.push_back(packet)
                }
            }
            "spi-result" => {
                let id = n(parts.next()?)?;
                if id == self.read(1452) {
                    self.put(1460, n(parts.next()?)? & 255);
                    self.put(1459, id)
                }
            }
            "spi-shift" => {
                let id = n(parts.next()?)?;
                if self.read(1463) != 0 {
                    self.put(1465, n(parts.next()?)? & 255);
                    self.put(1464, id)
                } else {
                    send(format!("spi-reply {id} 255"))
                }
            }
            "wire-result" => {
                let id = n(parts.next()?)?;
                let data = parts.next()?;
                if id == self.read(1312) {
                    let size = if data == "nack" {
                        u32::MAX
                    } else {
                        self.copy(1350, &decode(data, 128)?)
                    };
                    self.put(1349, size);
                    self.put(1348, id);
                }
            }
            "wire-serve" => {
                let id = n(parts.next()?)?;
                let addr = n(parts.next()?)?;
                let count = n(parts.next()?)?;
                self.put(1383, addr);
                self.put(1384, self.copy(1386, &decode(parts.next()?, 128)?));
                self.put(1385, count);
                self.put(1382, id);
            }
            "start" => {}
            data => {
                let (port,payload) = if data=="uart" {
                    let port=n(parts.next()?)?;
                    if !(1..=2).contains(&port) {return None}
                    let rx=n(parts.next()?)?;
                    let tx=n(parts.next()?)?;
                    if rx>=40 || tx>=34 || self.read(247+port as usize)!=(0x10000 | (rx<<8) | tx){return None}
                    (port as i32,parts.next()?)
                }else{(0,data)};
                let bytes = decode(payload, 128)?;
                if !bytes.is_empty() {
                    unsafe {
                        (self.lock)(c"pinflow-uart".as_ptr(), 0);
                        (self.receive)(port, bytes.as_ptr(), bytes.len() as i32);
                        (self.unlock)();
                    }
                }
            }
        }
        Some(())
    }
    fn run(self, rx: Receiver<String>, mut paused: bool) {
        let mut prev = [0u32; WORDS];
        let mut host = [0u32; 128];
        host[1] = 1;
        let mut radio = VecDeque::new();
        let mut start = Instant::now();
        let mut ready = false;
        let mut previous_baud = 0;
        let mut fast_until = start;
        let mut precise_until = start;
        let mut radio_timer=None;
        // Hold the same QEMU lock used for warm standby. Keep incoming
        // serial and radio data ordered, and exclude the hold from millis.
        let dispatch = |line: String, host: &mut [u32; 128], radio: &mut VecDeque<Vec<u8>>, epoch: &mut Instant| {
            if line != "pause" {
                self.command(&line, host, radio);
                return;
            }
            let since = Instant::now();
            let mut pending = Vec::new();
            // The lock alone leaves the guest clock running. Quiesce all
            // vCPUs and suspend timekeeping together to avoid catch-up bursts.
            unsafe {
                (self.lock)(c"pinflow-pause".as_ptr(), 0);
                (self.stop_ticks)();
                (self.pause_cpus)();
            }
            while let Ok(cmd) = rx.recv() {
                if cmd == "resume" { break; }
                if cmd != "pause" && pending.len() < 1024 { pending.push(cmd); }
            }
            *epoch += since.elapsed();
            unsafe {
                (self.start_ticks)();
                (self.resume_cpus)();
                (self.unlock)();
            }
            for cmd in pending { self.command(&cmd, host, radio); }
        };
        loop {
            // Wake on incoming host data. Do not delay controls by a full poll.
            // Leave the standby start message in the queue until the CPU is ready.
            if ready {
                // Keep timer precision between consecutive controller heartbeats.
                // Only the short reply window needs the higher polling rate.
                let now=Instant::now();
                if now>=precise_until {radio_timer=None;}
                let wait=if now<fast_until {1}else{5};
                match rx.recv_timeout(Duration::from_millis(wait)) {
                    Ok(line)=>{
                        if line=="pause" {radio_timer=None;}
                        dispatch(line, &mut host, &mut radio, &mut start);
                    },
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout)=>{},
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected)=>return,
                }
            }else{thread::sleep(Duration::from_millis(5));}
            if self.read(0) != MAGIC {
                continue;
            }
            if !ready {
                if paused {
                    unsafe {
                        (self.lock)(c"pinflow-standby".as_ptr(), 0);
                    }
                    send("standby".into());
                    while let Ok(cmd) = rx.recv() {
                        if cmd == "start" {
                            break;
                        }
                    }
                    unsafe {
                        (self.unlock)();
                    }
                    paused = false;
                }
                ready = true;
                send("ready".into());
            }
            for line in rx.try_iter().take(512) {
                if line=="pause" {radio_timer=None;}
                dispatch(line, &mut host, &mut radio, &mut start);
            }
            self.put(1470, start.elapsed().as_millis() as u32);
            for (i, v) in host.iter().enumerate().skip(8) {
                self.put(i, *v)
            }
            self.put(7,host[7]);
            self.put(1471,host[0]);
            self.put(1, host[1]);
            self.put(4, host[4]);
            if let Some(baud) = self.baud {
                let rate = baud.load(Ordering::Acquire);
                if rate != previous_baud {
                    previous_baud = rate;
                    send(format!("baud {rate}"))
                }
            }
            let size = self.read(1468);
            if size != 0 {
                if size <= 4096 {
                    send(format!("radio {}", self.bytes(1472, size, 4096)))
                }
                self.put(1468, 0);
            }
            if self.read(1469) == 0 {
                if let Some(data) = radio.pop_front() {
                    // Poll promptly for replies during a request or image burst,
                    // then return to idle cadence without a permanent busy loop.
                    let now=Instant::now();
                    fast_until=now+Duration::from_millis(24);
                    precise_until=now+Duration::from_millis(600);
                    if radio_timer.is_none(){radio_timer=RadioTimer::acquire();}
                    self.put(1469, self.copy(2496, &data))
                }
            }
            let mut changed = |i: usize| {
                let value = self.read(i);
                std::mem::replace(&mut prev[i], value) != value
            };
            if changed(5) && self.read(5) != 0 {
                send(format!("bus {} {}", self.read(5) >> 8, self.read(5) & 255))
            }
            if changed(1461) | changed(1462) {
                send(if self.read(1461) > 0 {
                    format!("spi-target 1 0 {} {}", self.read(1461), self.read(1462))
                } else {
                    "spi-target 0".into()
                })
            }
            if changed(1452) {
                send(format!(
                    "spi-call {}",
                    (1452..1459)
                        .map(|i| self.read(i).to_string())
                        .collect::<Vec<_>>()
                        .join(" ")
                ));
            }
            if changed(1466) {
                send(format!("spi-reply {} {}", self.read(1466), self.read(1467)))
            }
            if changed(6) {
                send(format!("wire-address {}", self.read(6)))
            }
            if changed(1312) {
                send(format!(
                    "wire-call {} {} {} {}",
                    self.read(1312),
                    self.read(1313),
                    self.read(1315),
                    self.bytes(1316, self.read(1314), 128)
                ))
            }
            if changed(1418) {
                send(format!(
                    "wire-reply {} {}",
                    self.read(1418),
                    self.bytes(1420, self.read(1419), 128)
                ))
            }
            for pin in 0..34 {
                if changed(128 + pin) | changed(168 + pin) | changed(208 + pin) {
                    send(format!(
                        "mode {pin} {} {} {}",
                        self.read(128 + pin),
                        self.read(168 + pin),
                        self.read(208 + pin)
                    ));
                }
            }
            let first = self.read(3);
            let size = self.read(2).wrapping_sub(first);
            if (1..=1024).contains(&size) {
                let mut data = Vec::new();
                let mut address = 0;
                for i in 0..size {
                    let word = self.read(256 + (first.wrapping_add(i) & 1023) as usize);
                    let dest = if word >> 8 == 0 { 39 } else { word >> 8 };
                    if address != dest && !data.is_empty() {
                        send(format!("lcd {} {address}", hex(&data)));
                        data.clear();
                    }
                    address = dest;
                    data.push(word as u8);
                }
                send(format!("lcd {} {address}", hex(&data)));
                self.put(3, first.wrapping_add(size));
            }
        }
    }
}

pub fn run() -> Result<(), String> {
    let args = env::args().collect::<Vec<_>>();
    let runtime = Path::new(args.get(2).ok_or("Missing runtime")?);
    let firmware = Path::new(args.get(3).ok_or("Missing firmware")?);
    let library = runtime.join("lib/qemu");
    let disposable = args.iter().any(|a| a == "--private-flash");
    let scratch = if disposable {
        None
    } else {
        Some(tempfile::tempdir().map_err(|e| e.to_string())?)
    };
    let work = scratch
        .as_ref()
        .map(|t| t.path())
        .unwrap_or(firmware.parent().ok_or("No flash directory")?);
    let private = work.join("flash.bin");
    let flash = if disposable {
        firmware
    } else {
        fs::copy(firmware, &private).map_err(|e| e.to_string())?;
        &private
    };
    let standby = args.iter().any(|a| a == "--standby");
    let efuse = work.join("efuse.bin");
    let mut contents = [0u8; 124];
    contents[4..11].copy_from_slice(&[0x56, 0x34, 0x12, 0x00, 0xfe, 0x24, 0x7b]);
    contents[13] = 0x80;
    contents[22] = 0x10;
    fs::write(&efuse, contents).map_err(|e| e.to_string())?;
    let address = if let Some(value) = args.iter().find_map(|a| a.strip_prefix("--mailbox=")) {
        value.parse::<u64>().map_err(|_| "Invalid mailbox")?
    } else {
        let name = firmware.file_name().unwrap_or_default().to_string_lossy();
        crate::esp_cache::mailbox(
            &firmware.with_file_name(format!("{}.map", name.trim_end_matches(".merged.bin"))),
        )?
    };
    const SIZE: u64 = (WORDS * 4) as u64;
    if address % 4 != 0 || !(0x3ffae000..=0x40000000 - SIZE).contains(&address) {
        return Err("Invalid mailbox address".into());
    }
    let (tx, out) = sync_channel::<String>(16384);
    EVENTS.set(tx).map_err(|_| "Bridge already running")?;
    thread::spawn(move || {
        let mut stream = io::BufWriter::new(io::stdout().lock());
        while let Ok(first) = out.recv() {
            for line in std::iter::once(first).chain(out.try_iter().take(255)) {
                if writeln!(stream, "{line}").is_err() {
                    std::process::exit(0)
                }
            }
            if stream.flush().is_err() {
                std::process::exit(0)
            }
        }
    });
    // The ABI matches PICSimLab's 64-bit Windows distribution. Function pointers,
    // argv strings and the callback table outlive the main loop.
    unsafe {
        if AddDllDirectory(wide(runtime).as_ptr()).is_null() {
            return Err(io::Error::last_os_error().to_string());
        }
        let dll = LoadLibraryExW(
            wide(&library.join("libqemu-xtensa.dll")).as_ptr(),
            std::ptr::null_mut(),
            0x1100,
        );
        if dll.is_null() {
            return Err(format!("Loading QEMU: {}", io::Error::last_os_error()));
        }
        macro_rules! bind {
            ($name:literal,$ty:ty) => {{
                let ptr = GetProcAddress(dll, concat!($name, "\0").as_ptr().cast());
                if ptr.is_null() {
                    return Err(format!("Missing QEMU export {}", $name));
                }
                std::mem::transmute::<*mut c_void, $ty>(ptr)
            }};
        }
        let init = bind!(
            "qemu_init",
            unsafe extern "C" fn(i32, *const *const c_char, *mut c_void)
        );
        let register = bind!(
            "qemu_picsimlab_register_callbacks",
            unsafe extern "C" fn(*const *const c_void)
        );
        let main_loop = bind!("qemu_main_loop", unsafe extern "C" fn());
        let map = bind!(
            "cpu_physical_memory_map",
            unsafe extern "C" fn(u64, *mut u64, bool) -> *mut [AtomicU32; WORDS]
        );
        let internal = bind!(
            "qemu_picsimlab_get_internals",
            unsafe extern "C" fn(i32) -> *const AtomicU32
        );
        let pinmap: [i16; 41] = std::array::from_fn(|i| if i == 0 { 40 } else { i as i16 - 1 });
        let callbacks = [
            gpio as *const c_void,
            direction as *const c_void,
            i2c as *const c_void,
            spi as *const c_void,
            uart as *const c_void,
            pinmap.as_ptr().cast(),
            rmt as *const c_void,
        ];
        register(callbacks.as_ptr());
        let roms = library.join("fw");
        let raw = [
            "qemu-system-xtensa",
            "-M",
            "esp32-picsimlab",
            "-L",
            &roms.to_string_lossy(),
            "-display",
            "none",
            "-monitor",
            "none",
            "-serial",
            "none",
            "-nic",
            "none",
            "-drive",
            &format!(
                "file={},if=mtd,format=raw",
                flash.display().to_string().replace(',', ",,")
            ),
            "-drive",
            &format!(
                "file={},if=none,format=raw,id=efuse",
                efuse.display().to_string().replace(',', ",,")
            ),
            "-global",
            "driver=nvram.esp32.efuse,property=drive,value=efuse",
            "-global",
            "driver=timer.esp32.timg,property=wdt_disable,value=true",
            "-accel",
            "tcg,thread=multi,tb-size=48",
        ]
        .map(|arg| CString::new(arg).unwrap());
        let argv = raw
            .iter()
            .map(|v| v.as_ptr())
            .chain([std::ptr::null()])
            .collect::<Vec<_>>();
        init(raw.len() as i32, argv.as_ptr(), std::ptr::null_mut());
        let mut size = SIZE;
        let memory = map(address, &mut size, true);
        if memory.is_null() || !memory.is_aligned() || size != SIZE {
            return Err("Could not map ESP32 memory".into());
        }
        let bridge = Mailbox {
            words: &*memory,
            baud: internal(7).as_ref(),
            lock: bind!("bql_lock_impl", unsafe extern "C" fn(*const c_char, i32)),
            unlock: bind!("bql_unlock", unsafe extern "C" fn()),
            stop_ticks: bind!("cpu_disable_ticks", unsafe extern "C" fn()),
            start_ticks: bind!("cpu_enable_ticks", unsafe extern "C" fn()),
            pause_cpus: bind!("pause_all_vcpus", unsafe extern "C" fn()),
            resume_cpus: bind!("resume_all_vcpus", unsafe extern "C" fn()),
            receive: bind!(
                "qemu_picsimlab_uart_receive",
                unsafe extern "C" fn(i32, *const u8, i32)
            ),
            set_pin: bind!("qemu_picsimlab_set_pin", unsafe extern "C" fn(i32, i32)),
        };
        let _ = UART_ROUTES.set(&bridge.words[248..250]);
        let (input, rx) = sync_channel(1024);
        thread::spawn(move || {
            for line in io::stdin().lock().lines().map_while(Result::ok) {
                if line.len() <= 16384 && input.send(line).is_err() {
                    break;
                }
            }
            std::process::exit(0);
        });
        thread::spawn(move || bridge.run(rx, standby));
        main_loop();
        // No QEMU pointers may be used during cleanup. Leave teardown to the
        // OS in this dedicated worker, like a normal Stop from the parent.
        std::process::exit(0);
    }
}
