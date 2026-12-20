import {contactClosed} from '../../electronics/physicalEffects.ts';
import {dfSerial,type PlayerEvent,type PlayerLink} from '../../audio/dfSerial.ts';
import {installSpi} from './avrSpi.ts';
import type {SpiPort} from '../../simulation/spi.ts';
import {installWire,type AvrWire} from './avrWire.ts';
import {
  AVRIOPort, AVRTimer, AVRUSART, AVRADC, CPU, PinState, avrInstruction,
  portBConfig, portCConfig, portDConfig, timer0Config, timer1Config, timer2Config, usart0Config, adcConfig,
} from 'avr8js';

import { echoDuration, emptyDigitalWiring, type DigitalWiring } from '../../electronics/digital.ts';
import { ServoPulses } from '../../electronics/servo.ts';
import type { LcdNetwork } from '../../electronics/lcd.ts';

export const cyclesPerMs = 16000;

// Arduino CLI emits Intel HEX with byte addresses. The AVR CPU addresses 16-bit words.
export function decodeUno(hex: string) {
  const program = new Uint16Array(16384);
  const bytes = new Uint8Array(program.buffer);
  let ended = false;
  let hasCode = false;
  for (const line of hex.trim().split(/\r?\n/)) {
    if (ended || !/^:(?:[0-9a-f]{2}){5,}$/i.test(line)) throw new Error('Invalid firmware record.');
    const record = line.slice(1).match(/../g)!.map(pair => parseInt(pair, 16));
    const [length, high, low, type] = record;
    if (record.length !== length + 5 || record.reduce((sum, b) => sum + b, 0) % 256) {
      throw new Error('Corrupt firmware record.');
    }
    const address = high * 256 + low;
    if (type === 0 && address + length <= bytes.length) {
      bytes.set(record.slice(4, -1), address);
      hasCode ||= length > 0;
    } else if (type === 1 && length === 0 && address === 0) {
      ended = true;
    } else if (!([2, 4].includes(type) && length === 2 && !record[4] && !record[5])) {
      throw new Error('Firmware is outside Uno flash memory.');
    }
  }
  if (!ended || !hasCode) throw new Error('Incomplete Uno firmware.');
  return program;
}

export type UnoSerial = { incoming:number[]; outgoing:number[]; listening:boolean;baud?:number };

// AVR8js 0.21 clears RXC on writes to UCSR0A/B, including the Arduino core's
// transmit interrupt toggles. A byte received during Serial.print must remain
// pending until UDR is read or the receiver is disabled.
export function createUnoUart(cpu:CPU) {
  const uart=new AVRUSART(cpu,usart0Config,cyclesPerMs*1000);
  const {UCSRA,UCSRB,rxCompleteInterrupt}=usart0Config;
  const rx={address:rxCompleteInterrupt,flagRegister:UCSRA,flagMask:0x80,
    enableRegister:UCSRB,enableMask:0x80,constant:true};
  for(const address of [UCSRA,UCSRB]){
    const write=cpu.writeHooks[address];
    cpu.writeHooks[address]=(...args)=>{
      const unread=cpu.data[UCSRA]&rx.flagMask;
      const handled=write(...args);
      if(unread){
        if(uart.rxEnable)cpu.setInterruptFlag(rx);
        else cpu.clearInterrupt(rx);
      }
      return handled;
    };
  }
  return uart;
}

// WebView2 batches many serial writes into a single poll. Keep the bursts
// below the 64-byte AVR ring buffer and pace them by simulated UART time,
// independent of how often Windows schedules the worker.
export function runUsbSlice(runFor:(ms:number)=>number,ms:number,serial:UnoSerial,usb:number[]){
  const interval=32*10*1000/Math.min(2_000_000,Math.max(1,serial.baud||9600));
  let outputs:number;
  do {
    if(usb.length&&!serial.incoming.length&&serial.listening)
      serial.incoming.push(...usb.splice(0,32));
    // Leave a second frame interval for parsing and responses. The UART
    // still shifts individual bytes at the rate configured by the sketch.
    const step=usb.length?Math.min(ms,interval*2):ms;
    outputs=runFor(step);
    ms-=step;
  }while(ms>0);
  return outputs;
}

export function createUno(hex: string, pins?:{driven:number;pullups?:number;servoPulseUs?:Record<number,number>;pwm?:Record<number,number>;tones?:Record<number,{hz:number;duty:number}>}, bus?:LcdNetwork, inputs?:{wiring:DigitalWiring;serial?:UnoSerial;wire?:AvrWire;spi?:SpiPort;players?:PlayerLink[];player?:(event:PlayerEvent)=>void;finish?:(key:string,index:number,cmd?:number)=>void}) {
  const cpu = new CPU(decodeUno(hex));
  const b = new AVRIOPort(cpu, portBConfig);
  const c = new AVRIOPort(cpu, portCConfig);
  const d = new AVRIOPort(cpu, portDConfig);
  const pulses=new ServoPulses();
  const gpio=Array.from({length:20},(_,pin)=>({port:pin<8?d:pin<14?b:c,bit:pin<8?pin:pin<14?pin-8:pin-14}));
  const state=(pin:number)=>gpio[pin].port.pinState(gpio[pin].bit);
  const players=inputs?.player&&dfSerial(cpu,n=>state(n)===PinState.High,updateInputs,inputs.player);
  if(inputs&&players)inputs.finish=players.ended;
  let previousLinks:PlayerLink[]|undefined;
  const spiTarget=inputs?.spi&&installSpi(cpu,inputs.spi,()=>
    gpio.flatMap((_,n)=>state(n)===PinState.Low?[n]:[]));
  const rising=new Float64Array(20).fill(-Infinity);
  const falling=new Float64Array(20).fill(-Infinity);
  const duty=new Float64Array(20);
  const periods=new Float64Array(20), widths=new Float64Array(20);
  let wiring=emptyDigitalWiring;
  const echoes=new Map<string,{start:number;busy:boolean;high:boolean}>();

  // Maintain phase in CPU cycles, independently of rendering and worker
  // message frequency. Edges drive the same INT0/INT1 path as a wired input.
  const pickups=new Map<number,{key:string;high:boolean;period:number;edge:()=>void;deadline:number}>();
  function updatePickups(){
    const sensors=wiring.encoders??[];
    for(const [pin,p] of pickups)if(!sensors.some(s=>s.pin===pin&&s.key===p.key)){
      cpu.clearClockEvent(p.edge);
      pickups.delete(pin);
    }
    for(const {key,pin,hz} of sensors){
      const period=hz>0?Math.max(100,cyclesPerMs*1000/hz):0;
      let p=pickups.get(pin);
      if(!p){
        const state={key,high:false,period:0,deadline:0,edge(){
          if(!state.period)return;
          state.high=!state.high;
          updateInputs();
          state.deadline+=state.period*(state.high?.44:.56);
          cpu.addClockEvent(state.edge,Math.max(1,Math.round(state.deadline-cpu.cycles)));
        }};
        pickups.set(pin,p=state);
      }
      if(p.period===period)continue;
      cpu.clearClockEvent(p.edge);
      const remaining=p.period?Math.max(0,(p.deadline-cpu.cycles)/p.period):.56;
      p.period=period;
      if(period){
        p.deadline=cpu.cycles+remaining*period;
        cpu.addClockEvent(p.edge,Math.max(1,Math.round(remaining*period)));
      }
    }
  }
  const contactState=new Map<number,{level:boolean;start:number}>();
  function updateInputs() {
    const levels=gpio.map((_,pin)=>state(pin)===PinState.InputPullUp);
    for(const net of wiring.nets) {
      const sense=net.level ?? (net.pins.some(pin=>state(pin)===PinState.High) ||
        (!net.pins.some(pin=>state(pin)===PinState.Low) && net.pins.some(pin=>levels[pin])));
      for(const pin of net.pins) levels[pin]=sense;
    }
    for(const sensor of wiring.sonar) {
      const echo=echoes.get(sensor.key)?.high??false;
      const net=wiring.nets.find(net=>net.pins.includes(sensor.echo));
      for(const pin of net?.pins??[sensor.echo]) levels[pin]=echo;
    }
    for(const pin of wiring.switchPins??[]){
      const prior=contactState.get(pin);
      if(!prior||prior.level!==levels[pin]){
        const next={level:levels[pin],start:prior?cpu.cycles:-Infinity};
        contactState.set(pin,next);
        if(prior)for(const ms of [1,2,4,6])cpu.addClockEvent(()=>updateInputs(),ms*cyclesPerMs);
      }
      const edge=contactState.get(pin)!;
      levels[pin]=contactClosed(edge.level,(cpu.cycles-edge.start)/cyclesPerMs);
    }
    for(const [pin,p] of pickups)levels[pin]=p.high;
    players?.levels(levels);
    gpio.forEach(({port,bit},pin)=>port.setPin(bit,levels[pin]));
  }

  function triggerSensors(pin:number,high:boolean) {
    for(const sensor of wiring.sonar) {
      if(sensor.trig!==pin) continue;
      const echo=echoes.get(sensor.key)!;
      if(high) {echo.start=cpu.cycles;continue;}
      if(echo.busy || cpu.cycles-echo.start<160 || !Number.isFinite(echo.start)) continue;
      echo.start=-Infinity;
      const duration=echoDuration(sensor.distance);
      if(!duration) continue;
      echo.busy=true;
      cpu.addClockEvent(()=>{
        if(echoes.get(sensor.key)!==echo) return;
        echo.high=true;
        updateInputs();
        cpu.addClockEvent(()=>{
          if(echoes.get(sensor.key)!==echo) return;
          echo.high=echo.busy=false;
          updateInputs();
        },duration);
      },3200);
    }
  }
  if(pins || inputs) for(const [port,base,count] of [[d,0,8],[b,8,6],[c,14,6]] as const) {
    port.addListener((value,old)=>{
      const changed=value^old;
      for(let bit=0;bit<count;bit++) if(changed&(1<<bit)) {
        const pin=base+bit, high=!!(value&(1<<bit));
        if(high)inputs?.spi?.cards?.get(pin)?.deselect?.();
        if(state(pin)!==PinState.High && state(pin)!==PinState.Low) continue;
        const us=cpu.cycles/(cyclesPerMs/1000);
        if(!high)players?.falling(pin);
        pulses.edge(pin,high,us);
        if(high) {
          const period=us-rising[pin], on=falling[pin]-rising[pin];
          // Derive the audible waveform from pin edges, even when the UI
          // samples a complete number of periods and sees only LOW.
          periods[pin]=period>=50 && period<=33334 && on>0 && on<period?period:0;
          widths[pin]=on;
          duty[pin]=period>=350 && period<=4500 && on>0 && on<period?on/period:0;
          rising[pin]=us;
        } else {
          falling[pin]=us;
        }
        triggerSensors(pin,high);
      }
      if(inputs) updateInputs();
    });
  }
  for (const config of [timer0Config, timer1Config, timer2Config]) new AVRTimer(cpu, config);
  const uart=createUnoUart(cpu);
  const serial=inputs?.serial;
  // Each byte takes one frame at the baud rate set by the sketch. Queue the
  // next frame only after the AVR receives this one, even within a single tick.
  function receive() {
    if(!serial?.incoming.length || uart.rxBusy) return;
    if(!uart.rxEnable) serial.incoming.length=0;
    else uart.writeByte(serial.incoming.shift()!);
  }
  if(serial) {
    uart.onByteTransmit=byte=>{if(uart.txEnable) serial.outgoing.push(byte);};
    uart.onRxComplete=receive;
  }
  const adc=new AVRADC(cpu, adcConfig);
  // A grounded reference cannot produce a meaningful conversion. Avoid a
  // divide by zero in AVR8js and use zero as an invalid reading.
  const convert=adc.onADCRead.bind(adc);
  adc.onADCRead=input=>{
    if(adc.avcc>0&&adc.referenceVoltage>0)convert(input);
    else cpu.addClockEvent(()=>adc.completeADCRead(0),adc.sampleCycles);
  };
  if(bus)installWire(cpu,bus,inputs?.wire);
  let target = 0;
  return function runFor(ms: number) {
    if(players&&inputs?.players!==previousLinks){
      previousLinks=inputs?.players;
      players.update(previousLinks??[]);
      updateInputs();
    }
    if(inputs && inputs.wiring!==wiring) {
      const previous=wiring;
      wiring=inputs.wiring;
      updatePickups();
      adc.avcc=wiring.avcc??5;
      adc.aref=wiring.aref??adc.avcc;
      for(let i=0;i<8;i++) adc.channelValues[i]=wiring.analog?.[i]??0;
      for(const [key] of echoes) if(!wiring.sonar.some(sensor=>sensor.key===key)) echoes.delete(key);
      for(const sensor of wiring.sonar) {
        const old=previous.sonar.find(previous=>previous.key===sensor.key);
        if(!old || sensor.trig!==old.trig || sensor.echo!==old.echo)
          echoes.set(sensor.key,{start:-Infinity,busy:false,high:false});
      }
      updateInputs();
    }
    receive();
    target += ms * cyclesPerMs;
    while (cpu.cycles < target) {
      avrInstruction(cpu);
      cpu.tick();
    }
    if(serial) {serial.listening=uart.rxEnable;serial.baud=uart.baudRate;}
    let outputs = 0, driven=0,pullups=0;
    for (const [pin,{port,bit}] of gpio.entries()) {
      // The SPI adapter shifts MISO independently of the PORT latch.
      if(pin===12&&spiTarget?.())continue;
      const state=port.pinState(bit);
      if(state===PinState.InputPullUp) pullups|=1<<pin;
      if(state===PinState.High || state===PinState.Low) driven|=1<<pin;
      if (state === PinState.High) outputs |= 1 << pin;
    }
    if(pins) {
      pins.driven=driven;
      pins.pullups=pullups;
      const us=cpu.cycles/(cyclesPerMs/1000);
      pins.servoPulseUs=pulses.sample(us,driven);
      pins.pwm={};
      pins.tones={};
      for(let pin=0;pin<20;pin++) {
        const period=periods[pin];
        if((driven&(1<<pin)) && period && us-rising[pin]<period*1.55)
          pins.tones[pin]={hz:Math.round(1e6/period),duty:widths[pin]/period};
        if((driven&(1<<pin)) && duty[pin]>0 && us-rising[pin]<period*1.55) pins.pwm[pin]=duty[pin];
      }
    }
    return outputs;
  };
}
