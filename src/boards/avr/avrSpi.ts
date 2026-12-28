import {AVRSPI,spiConfig,portBConfig,type CPU} from 'avr8js';
import type {SpiPort} from '../../simulation/spi.ts';

export function installSpi(cpu:CPU,port:SpiPort,lowPins:()=>number[],mega=false,display?:import("../../electronics/lcd.ts").LcdNetwork){
  const outputMask=mega?6:0x28,misoMask=mega?8:16;
  const spi=new AVRSPI(cpu,mega?{...spiConfig,spiInterrupt:48}:spiConfig,16_000_000);
  const {SPCR,SPSR,SPDR}=spiConfig;
  const target=()=>!!(cpu.data[SPCR]&0x40)&&!spi.isMaster;
  const config=()=>({mode:(cpu.data[SPCR]>>2)&3,lsb:!!(cpu.data[SPCR]&0x20),mosi:mega?51:11,miso:mega?50:12,sck:mega?52:13});
  const control=cpu.writeHooks[SPCR]!,write=cpu.writeHooks[SPDR]!;
  let pending=0,next=0,preload=0,readStatus=false;
  cpu.writeHooks[SPCR]=(value,old,addr,mask)=>{
    const wasTarget=target();
    control(value,old,addr,mask);
    cpu.data[SPCR]=value;
    if(target()||wasTarget)port.send({target:target()?{...config(),cs:mega?53:10}:null});
    if(!(value&0x40)||target()){pending=0;spi.reset();}
    return true;
  };
  // In target mode SPDR is the byte for the next transfer. The received
  // byte must remain readable even if firmware has already queued a reply.
  cpu.readHooks[SPSR]=()=>{
    readStatus=!!(cpu.data[SPSR]&0xc0);
    return cpu.data[SPSR];
  };
  const acknowledge=()=>{
    if(readStatus){cpu.data[SPSR]&=0x3f;readStatus=false;}
  };
  cpu.readHooks[SPDR]=()=>{acknowledge();return cpu.data[SPDR];};
  cpu.writeHooks[SPDR]=(value,old,addr,mask)=>{
    acknowledge();
    if(target()||!(cpu.data[SPCR]&0x40)){
      preload=value;
      if(!target())cpu.data[SPDR]=value;
      return true;
    }
    return write(value,old,addr,mask);
  };
  spi.onByte=byte=>{
    pending=++next;
    const low=lowPins();
    const ddr=cpu.data[portBConfig.DDR];
    if((ddr&outputMask)!==outputMask){
      pending=0;cpu.addClockEvent(()=>spi.completeTransfer(255),spi.transferCycles);return;
    }
    if(display?.spiByte(byte,low,mega?51:11,mega?52:13,!(cpu.data[SPCR]&0x2c))){
      pending=0;cpu.addClockEvent(()=>spi.completeTransfer(255),spi.transferCycles);return;
    }
    if(port.cards?.size){
      const selected=[...port.cards].filter(([cs])=>low.includes(cs));
      if(selected.length||byte===255&&low.length===0){
        const result=selected.length===1&&!(cpu.data[SPCR]&0x2c)&&!(ddr&misoMask)?selected[0][1](byte):255;
        pending=0;
        cpu.addClockEvent(()=>spi.completeTransfer(result),spi.transferCycles);
        return;
      }
    }
    port.send({call:{...config(),id:pending,byte,low,hz:spi.spiFrequency}});
  };
  port.receive=command=>{
    if('result' in command){
      if(!pending||pending!==command.result.id)return;
      pending=0;
      cpu.addClockEvent(()=>spi.completeTransfer(command.result.byte),spi.transferCycles);
      return;
    }
    const {id,byte}=command.shift;
    const enabled=target();
    const result=enabled&&(cpu.data[portBConfig.DDR]&misoMask)?preload:255;
    if(enabled){
      preload=byte;
      readStatus=false;
      spi.completeTransfer(byte);
    }
    // Keep this byte's preloaded MISO value, but give the compiled target
    // ISR a turn before the controller worker can send the next byte.
    // Otherwise two worker messages can overwrite SPDR in one host tick.
    cpu.addClockEvent(()=>port.send({reply:{id,byte:result}}),512);
  };
  return target;
}
