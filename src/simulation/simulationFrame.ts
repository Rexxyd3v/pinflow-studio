import type {AudioLoad} from '../electronics/speaker.ts';
import type {EspDrive} from '../boards/esp/espDrive.ts';
import type {LcdFrames} from '../electronics/lcd.ts';
import {channelStride,type BoardDrive} from '../boards/boardSignals.ts';

export type Sample = {matrix?:string;rises?:BoardDrive['rises'];aux?:BoardDrive['aux'];extended?:number[];baud?:number;pullups?:number;tx?:boolean;rx?:boolean;esp?:EspDrive;levels?:number[];loader?:boolean;ms:number;outputs:number;driven:number;servoPulseUs?:Record<number,number>;pwm?:Record<number,number>;tones?:Record<number,{hz:number;duty:number}>;lcd?:LcdFrames;listening?:boolean;queued?:number};
export type FrameSource={audioLoad?:Record<string,AudioLoad>;key:string;address?:number;state:Sample};

// Keep stable circuit inputs when an AVR worker only updates time or serial text.
// Exclude binary displays, ESP peripherals and mutable audio samples.
export function stableBoardFrame(){
  let previous:ReturnType<typeof boardFrame>|undefined,signature='';
  return (sources:FrameSource[])=>{
    const next=boardFrame(sources);
    if(Object.keys(next.lcd).length||sources.some(s=>s.state.esp||Object.keys(s.audioLoad??{}).length)){
      previous=undefined;
      return next;
    }
    const key=JSON.stringify(next);
    if(previous&&key===signature)return previous;
    signature=key;
    return previous=next;
  };
}

export function boardFrame(sources:FrameSource[]){
  const drives:BoardDrive[]=[];
  const pwm:NonNullable<Sample['pwm']>={},tones:NonNullable<Sample['tones']>={},servoPulseUs:NonNullable<Sample['servoPulseUs']>={};
  const lcd:LcdFrames={};
  for(const {key,state,address,audioLoad} of sources){
    const {esp,outputs,driven,pullups,tx,rx}=state;
    const offset=drives.length*channelStride;
    drives.push({key,address,...(state.matrix?{matrix:state.matrix}:{}),...(state.rises?{rises:state.rises}:{}),...(state.extended?{extended:state.extended,aux:state.aux}:{}),...(state.tones?{tones:state.tones}:{}),...(audioLoad?{audioLoad}:{}),esp,outputs,driven,pullups,tx,rx});
    for(const [n,value] of Object.entries(state.pwm??{}))pwm[offset+Number(n)]=value;
    for(const [n,value] of Object.entries(state.tones??{}))tones[offset+Number(n)]=value;
    for(const [n,value] of Object.entries(state.servoPulseUs??{}))servoPulseUs[offset+Number(n)]=value;
    for(const [name,frame] of Object.entries(state.lcd??{})){
      if(!lcd[name]||frame.initialized) lcd[name]=frame;
    }
  }
  return {drives,pwm,tones,servoPulseUs,lcd};
}
