use crate::toolchain::Build;
use serialport::{SerialPort, SerialPortInfo, SerialPortType};
use std::{
    io::{ErrorKind, Read, Write},
    sync::{Mutex, MutexGuard},
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

#[derive(Default)]
pub struct Hardware {
    pub operation: Mutex<()>,
    pub build: Mutex<Option<Build>>,
    pub serial: Mutex<Option<Box<dyn SerialPort>>>,
}

impl Hardware {
    pub fn start(&self) -> Result<MutexGuard<'_, ()>, String> {
        self.operation.try_lock().map_err(|_| "Wait for the current hardware operation to finish.".into())
    }

    pub fn close_serial(&self) -> Result<bool, String> {
        Ok(self.serial.lock().map_err(|_| "Serial access is unavailable.")?.take().is_some())
    }
}

#[derive(serde::Serialize)]
pub struct Port {
    name: String,
    detail: String,
}

pub fn verify_port(name: &str) -> Result<SerialPortInfo, String> {
    Ok(serialport::available_ports()
        .map_err(|error| format!("Could not enumerate serial ports. {error}"))?
        .into_iter()
        .find(|port| port.port_name == name)
        .ok_or_else(|| format!("{name} is unavailable. Check the USB data cable and refresh ports."))?)
}

#[tauri::command]
pub async fn list_ports() -> Result<Vec<Port>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let ports = serialport::available_ports()
            .map_err(|error| format!("Could not enumerate serial ports. {error}"))?;
        let mut ports: Vec<_> = ports.into_iter().map(|port| {
            let detail = match port.port_type {
                SerialPortType::UsbPort(info) => {
                    let product = info.product.or(info.manufacturer).unwrap_or_else(|| "USB serial".into());
                    format!("{product} ({:04X}:{:04X})", info.vid, info.pid)
                }
                SerialPortType::BluetoothPort => "Bluetooth serial".into(),
                SerialPortType::PciPort => "PCI serial".into(),
                SerialPortType::Unknown => "Serial device".into(),
            };
            Port { name: port.port_name, detail }
        }).collect();
        ports.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(ports)
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn serial_connect(app: AppHandle, port: String, baud: u32) -> Result<(), String> {
    if ![9600, 19200, 38400, 57600, 115200].contains(&baud) {
        return Err("Choose a supported serial baud rate.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Hardware>();
        let _operation = state.start()?;
        verify_port(&port)?;
        let mut connection = state.serial.lock().map_err(|_| "Serial access is unavailable.")?;
        if connection.is_some() {
            return Err("Disconnect the Serial Monitor before opening another connection.".into());
        }
        let device = serialport::new(&port, baud)
            .timeout(Duration::from_millis(40))
            .open()
            .map_err(|error| format!("Could not open {port}. Close any other serial monitor and check the USB cable. {error}"))?;
        *connection = Some(device);
        Ok(())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn serial_disconnect(state: State<'_, Hardware>) -> Result<(), String> {
    state.close_serial()?;
    Ok(())
}

#[tauri::command]
pub async fn serial_read(app: AppHandle) -> Result<Vec<u8>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Hardware>();
        let mut connection = state.serial.lock().map_err(|_| "Serial access is unavailable.")?;
        let device = connection.as_mut().ok_or("Serial Monitor is disconnected.")?;
        let mut data = vec![0; 8192];
        match device.read(&mut data) {
            Ok(count) => {
                data.truncate(count);
                Ok(data)
            }
            Err(error) if matches!(error.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) => Ok(Vec::new()),
            Err(error) => {
                *connection = None;
                Err(format!("Serial read failed. {error}"))
            }
        }
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn serial_write(app: AppHandle, text: String) -> Result<(), String> {
    if text.len() > 4096 {
        return Err("Serial messages are limited to 4096 bytes.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Hardware>();
        let mut connection = state.serial.lock().map_err(|_| "Serial access is unavailable.")?;
        let device = connection.as_mut().ok_or("Connect the Serial Monitor first.")?;
        device.write_all(text.as_bytes()).map_err(|error| format!("Could not send the serial message. {error}"))
    }).await.map_err(|error| error.to_string())?
}
