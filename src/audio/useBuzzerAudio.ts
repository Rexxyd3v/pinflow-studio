import {useEffect,useRef,useState} from 'react';
import type {buzzerStates} from '../electronics/buzzer';

type Voice={osc:OscillatorNode;gain:GainNode};
export function useBuzzerAudio(devices:ReturnType<typeof buzzerStates>) {
  const [muted,mute]=useState(false);
  const [blocked,setBlocked]=useState(false);
  const audio=useRef<AudioContext|null>(null);
  const voices=useRef(new Map<string,Voice>());
  function enable() {
    const ctx=audio.current;
    if(ctx && ctx.state==='suspended') void ctx.resume().catch(()=>setBlocked(true));
  }
  useEffect(()=>()=>{
    const ctx=audio.current;
    if(ctx) {ctx.onstatechange=null;void ctx.close();}
    audio.current=null;
    voices.current.clear();
  },[]);
  useEffect(()=>{
    const playing=devices.filter(d=>d.hz && d.level>0 && !muted);
    if(!audio.current && playing.length) {
      try {
        const ctx=audio.current=new AudioContext();
        ctx.onstatechange=()=>setBlocked(ctx.state!=='running');
        setBlocked(ctx.state!=='running');
        enable();
      } catch {setBlocked(true);return;}
    }
    const ctx=audio.current;
    if(!ctx) return;
    const now=ctx.currentTime;
    for(const [key,v] of voices.current) {
      if(playing.some(d=>d.key===key)) continue;
      v.gain.gain.setTargetAtTime(0,now,.003);
      v.osc.stop(now+.02);
      voices.current.delete(key);
    }
    for(const d of playing) {
      let v=voices.current.get(d.key);
      if(!v) {
        const osc=ctx.createOscillator(),gain=ctx.createGain();
        osc.type=d.active?'square':'triangle';
        gain.gain.value=0;
        osc.connect(gain).connect(ctx.destination);
        osc.onended=()=>{osc.disconnect();gain.disconnect();};
        osc.start();
        v={osc,gain};
        voices.current.set(d.key,v);
      }
      v.osc.frequency.setTargetAtTime(d.hz,now,.002);
      v.gain.gain.setTargetAtTime(.035*d.level/playing.length,now,.005);
    }
  },[devices,muted]);
  return {muted,blocked,toggle:()=>{
    if(blocked && !muted) enable();
    else mute(!muted);
  }};
}
