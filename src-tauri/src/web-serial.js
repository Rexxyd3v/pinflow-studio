// Runs before the site's own scripts in the top-level Web Preview document.
(() => {
  if (window !== top || !isSecureContext || !/^https?:$/.test(location.protocol)) return;
  const native = navigator.serial;
  const serial = new EventTarget();
  const id = crypto.randomUUID();
  let physical = false, pending, granted = false, open = false;
  let rx, tx = [], baud = 0, cycle = 0, rate = 0;
  const fail = message => new DOMException(message, 'NetworkError');
  const port = new EventTarget();
  port.readable = port.writable = null;
  port.getInfo = () => ({});
  port.open = async options => {
    if (!granted || open) throw fail('Virtual USB unavailable');
    baud = options?.baudRate;
    if (!Number.isInteger(baud) || Math.abs(rate-baud)>baud*0.04)
      throw fail('Baud rate must match Serial.begin()');
    open = true;
    const session = ++cycle;
    port.readable = new ReadableStream({
      start(controller) { rx = controller; },
      cancel() { rx = null; }
    }, {highWaterMark:65536, size: chunk => chunk.byteLength});
    port.writable = new WritableStream({
      write(chunk) {
        if (!open || session !== cycle) throw fail('Virtual USB disconnected');
        const bytes = ArrayBuffer.isView(chunk)
          ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
          : new Uint8Array(chunk);
        if (bytes.length + tx.length > 4096) throw fail('Serial buffer full');
        tx.push(...bytes);
      }
    });
  };
  function release() {
    open = granted = false;
    tx = [];
    rx?.close();
    rx = port.readable = port.writable = null;
  }
  port.close = async () => { release(); };
  function disconnect() {
    if (!granted) return;
    release();
    port.dispatchEvent(new Event('disconnect'));
    const event = new Event('disconnect');
    Object.defineProperty(event,'target',{value:port});
    serial.dispatchEvent(event);
  }
  serial.getPorts = async () => physical ? native.getPorts() : granted ? [port] : [];
  serial.requestPort = options => {
    if (physical) return native.requestPort(options);
    if (!navigator.userActivation.isActive || pending || granted)
      return Promise.reject(new DOMException('Click Connect to select a free port','SecurityError'));
    if (options?.filters?.length)
      return Promise.reject(new DOMException('Virtual port has no USB device ID','NotFoundError'));
    return new Promise((resolve,reject)=>{pending={resolve,reject};});
  };
  native?.addEventListener('disconnect',e=>{
    if (!physical) return;
    const event = new Event('disconnect');
    Object.defineProperty(event,'target',{value:e.target});
    serial.dispatchEvent(event);
  });
  Object.defineProperty(navigator,'serial',{value:serial});
  Object.defineProperty(window,'__pinflowUsb',{value(packet) {
    physical = packet.physical && !!native;
    if (packet.id === id && packet.origin === location.origin) {
      if (pending && packet.answer) {
        if (packet.answer === 'allow' && packet.rate) {
          granted = true;
          rate = packet.rate;
          pending.resolve(port);
        } else pending.reject(new DOMException('No port selected','NotFoundError'));
        pending = undefined;
      }
      if (packet.detach || physical || !packet.rate || (open && packet.rate !== rate)) disconnect();
      if (open && rx && packet.bytes.length) {
        if (rx.desiredSize < packet.bytes.length) disconnect();
        else rx.enqueue(Uint8Array.from(packet.bytes));
      }
    }
    return {id, request:!!pending, granted, open, baud, bytes:tx.splice(0,packet.capacity)};
  }});
  addEventListener('pagehide',disconnect);
})();
