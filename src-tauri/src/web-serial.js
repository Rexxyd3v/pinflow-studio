// Runs before the site's own scripts in the top-level Web Preview document.
(() => {
  if (window !== top || !isSecureContext || !/^https?:$/.test(location.protocol)) return;
  const native = navigator.serial;
  const serial = new EventTarget();
  const id = crypto.randomUUID();
  let physical = false, pending;
  const grants = new Map();
  const fail = message => new DOMException(message, 'NetworkError');
  function notify(port) {
    const event = new Event('disconnect');
    Object.defineProperty(event,'target',{value:port});
    serial.dispatchEvent(event);
  }
  function grant(token,rate) {
    const port = new EventTarget();
    let open=false,rx,tx=[],baud=0;
    const active=()=>grants.get(token)?.port===port;
    function release(disconnected) {
      if (!active()) return;
      grants.delete(token);
      open=false;
      tx=[];
      rx?.close();
      rx=port.readable=port.writable=null;
      if(disconnected){port.dispatchEvent(new Event('disconnect'));notify(port);}
    }
    port.readable=port.writable=null;
    port.getInfo=()=>({});
    port.open=async options=>{
      if (!active()||open) throw fail('Virtual USB unavailable');
      baud=options?.baudRate;
      if(!Number.isInteger(baud)||baud<=0||Math.abs(rate-baud)>baud*0.04)
        throw fail('Baud rate must match Serial.begin()');
      open=true;
      port.readable=new ReadableStream({
        start(controller){rx=controller;},
        cancel(){rx=null;}
      },{highWaterMark:65536,size:chunk=>chunk.byteLength});
      port.writable=new WritableStream({
        write(chunk){
          if(!open||!active())throw fail('Virtual USB disconnected');
          const bytes=ArrayBuffer.isView(chunk)
            ?new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength)
            :new Uint8Array(chunk);
          if(bytes.length+tx.length>4096)throw fail('Serial buffer full');
          tx.push(...bytes);
        }
      });
    };
    port.close=port.forget=async()=>release(false);
    grants.set(token,{port,release,poll(packet,limit){
      if(!packet||packet.rate!==rate||physical){release(true);return;}
      if(open&&rx&&packet.bytes.length){
        if(rx.desiredSize<packet.bytes.length){release(true);return;}
        rx.enqueue(Uint8Array.from(packet.bytes));
      }
      return {token,open,baud,bytes:tx.splice(0,Math.min(limit,packet.capacity))};
    }});
    return port;
  }
  serial.getPorts=async()=>physical?native.getPorts():Array.from(grants.values(),g=>g.port);
  serial.requestPort=options=>{
    if(physical)return native.requestPort(options);
    if(!navigator.userActivation.isActive||pending)
      return Promise.reject(new DOMException('Click Connect to select a free port','SecurityError'));
    if(options?.filters?.length)
      return Promise.reject(new DOMException('Virtual port has no USB device ID','NotFoundError'));
    return new Promise((resolve,reject)=>{pending={resolve,reject};});
  };
  native?.addEventListener('disconnect',e=>{if(physical)notify(e.target);});
  Object.defineProperty(navigator,'serial',{value:serial});
  Object.defineProperty(window,'__pinflowUsb',{value(packet){
    const ports=[];
    if(packet.id===id&&packet.origin===location.origin){
      physical=packet.physical&&!!native;
      const entries=new Map((packet.ports||[]).map(p=>[p.token,p]));
      if(pending&&(packet.answer||physical)){
        const chosen=entries.get(packet.answer);
        if(!physical&&chosen?.rate&&!grants.has(chosen.token))pending.resolve(grant(chosen.token,chosen.rate));
        else pending.reject(new DOMException('No port selected','NotFoundError'));
        pending=undefined;
      }
      // Bound the combined JSON response, sharing capacity between all open ports.
      const quota=Math.floor(4096/Math.max(1,grants.size));
      for(const [token,g] of grants){
        const result=g.poll(entries.get(token),quota);
        if(result)ports.push(result);
      }
    }
    return {id,seq:packet.seq,request:!!pending,ports};
  }});
  addEventListener('pagehide',()=>{for(const g of grants.values())g.release(true);});
})();
