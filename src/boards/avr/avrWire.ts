import {AVRTWI,twiConfig,type CPU} from 'avr8js';
import type {WireEvent,WireCommand,WireCall} from '../../simulation/i2c.ts';
import type {LcdNetwork} from '../../electronics/lcd.ts';

export type AvrWire={
  targets:number[];
  send:(event:WireEvent)=>void;
  receive?:(command:WireCommand)=>void;
};

export function installWire(cpu:CPU,bus:LcdNetwork,port?:AvrWire,mega=false){
  const config=mega?{...twiConfig,twiInterrupt:78}:twiConfig;
  const twi=new AVRTWI(cpu,config,16_000_000);
  const {TWCR,TWDR,TWSR,TWAR,twiInterrupt}=config;
  const transfer=(fn:()=>void)=>cpu.addClockEvent(fn,Math.round(9*16_000_000/twi.sclFrequency));
  let address=0,out:number[]=[],input:number[]=[],sequence=0;
  let waiting:((data:number[]|null)=>void)|undefined;
  function flush(read:number,done:(data:number[]|null)=>void){
    if(!address||!port){done(null);return;}
    waiting=done;
    port.send({call:{id:++sequence,address,read,data:out}});
    address=0;out=[];
  }
  twi.eventHandler={
    start(){twi.completeStart();},
    stop(){
      bus.stop();
      flush(0,()=>twi.completeStop());
    },
    connectToSlave(next,write){
      const begin=()=>{
        input=[];
        if(bus.connect(next,write)){transfer(()=>twi.completeConnect(true));return;}
        if(!port?.targets.includes(next)){transfer(()=>twi.completeConnect(false));return;}
        address=next;
        if(write)transfer(()=>twi.completeConnect(true));
        else flush(32,data=>{
          input=data??[];
          transfer(()=>twi.completeConnect(data!==null));
        });
      };
      // Wire.endTransmission(false) retains a write until a repeated START.
      if(address&&(address!==next||write))flush(0,begin);
      else begin();
    },
    writeByte(value){
      if(address)out.push(value);
      transfer(()=>twi.completeWrite(address?out.length<=32:bus.write(value)));
    },
    readByte(){transfer(()=>twi.completeRead(input.shift()??bus.read()));},
  };
  if(!port)return;

  // AVR8js implements controller states only. Deliver target states through
  // the actual TWI interrupt so the compiled Wire ISR owns both callbacks.
  const interrupt={address:twiInterrupt,flagRegister:TWCR,flagMask:0x80,enableRegister:TWCR,enableMask:1};
  let active:WireCall|undefined;
  let index=0,answer:number[]=[],advertised=0;
  const enabled=()=>!!(cpu.data[TWCR]&4);
  const announce=()=>{
    const address=enabled()?cpu.data[TWAR]>>1:0;
    if(address!==advertised){advertised=address;port.send({address});}
  };
  function signal(status:number,value?:number){
    transfer(()=>{
      if(!active)return;
      if(value!==undefined)cpu.data[TWDR]=value;
      cpu.data[TWSR]=(cpu.data[TWSR]&7)|status;
      cpu.setInterruptFlag(interrupt);
    });
  }
  function finish(data:number[]|null){
    cpu.data[TWSR]|=0xf8;
    if(active)port!.send({reply:{id:active.id,data}});
    active=undefined;
  }
  const control=cpu.writeHooks[TWCR]!;
  cpu.writeHooks[TWAR]=(value)=>{cpu.data[TWAR]=value;announce();return true;};
  cpu.writeHooks[TWCR]=(value,old,addr,mask)=>{
    const status=cpu.data[TWSR]&0xf8;
    const handled=control(value,old,addr,mask);
    announce();
    if(!active)return handled;
    if(!enabled()){finish(null);return handled;}
    if(!(value&0x80))return handled;
    switch(status){
      case 0x60: case 0x80: // SLA+W or received byte
        if(index<active.data.length)signal(0x80,active.data[index++]);
        else signal(0xa0);
        break;
      case 0xa0: // STOP or repeated START
        if(active.read)signal(0xa8);
        else finish([]);
        break;
      case 0xa8: case 0xb8: // SLA+R or transmitted byte
        answer.push(cpu.data[TWDR]);
        signal((value&0x40)&&answer.length<active.read?0xb8:0xc0);
        break;
      case 0xc0:finish(answer);break;
    }
    return handled;
  };
  port.receive=command=>{
    if('result' in command){
      if(command.result.id!==sequence)return;
      const done=waiting;waiting=undefined;done?.(command.result.data);
      return;
    }
    const call=command.serve;
    if(active||call.address!==advertised||call.data.length>32||!(cpu.data[TWCR]&0x40)){
      port.send({reply:{id:call.id,data:null}});return;
    }
    active=call;index=0;answer=[];
    if(call.data.length)signal(0x60);
    else if(call.read)signal(0xa8);
    else finish([]);
  };
}
