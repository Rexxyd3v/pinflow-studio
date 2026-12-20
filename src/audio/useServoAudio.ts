import {useCallback,useEffect,useRef,useState} from 'react';

type Voice = {source:AudioBufferSourceNode; gain:GainNode};
type Player = {move:(key:string,speed:number)=>void; enable:()=>void; stop:()=>void};

// The HS-55 recording has a steady gear sound between 80 and 330 ms.
// Crossfade the ends so long sweeps don't repeat the click at power-on.
function gearLoop(ctx:AudioContext,recording:AudioBuffer) {
  const rate=recording.sampleRate;
  const begin=Math.round(rate*.08),end=Math.round(rate*.33),overlap=Math.round(rate*.025);
  const length=end-begin-overlap;
  if(end>recording.length)throw Error('Incomplete servo recording');
  const loop=ctx.createBuffer(1,length,rate);
  const input=recording.getChannelData(0),out=loop.getChannelData(0);
  out.set(input.subarray(begin+overlap,end));
  for(let i=0;i<overlap;i++){
    const phase=i*Math.PI/(2*overlap);
    const j=length-overlap+i;
    out[j]=out[j]*Math.cos(phase)+input[begin+i]*Math.sin(phase);
  }
  return loop;
}

export function useServoAudio(present:boolean,driven:boolean){
  const [muted,setMuted]=useState(false);
  const [volume,setVolume]=useState(.3);
  const [blocked,setBlocked]=useState(false);
  const player=useRef<Player|null>(null);
  const controls=useRef({muted,volume,driven});
  controls.current={muted,volume,driven};
  const move=useCallback((key:string,speed:number)=>player.current?.move(key,speed),[]);

  useEffect(()=>{
    if(!present)return;
    let ctx:AudioContext|undefined,buffer:AudioBuffer|undefined,loading=false,disposed=false;
    const voices=new Map<string,Voice>();
    async function enable(){
      if(disposed||loading||(ctx?.state==='running'&&buffer))return;
      loading=true;
      try{
        ctx??=new AudioContext();
        if(ctx.state!=='running')await ctx.resume();
        if(disposed)return;
        if(!buffer){
          const response=await fetch('/audio/micro-servo.mp3');
          if(!response.ok)throw Error('Servo recording unavailable');
          buffer=gearLoop(ctx,await ctx.decodeAudioData(await response.arrayBuffer()));
        }
        if(!disposed)setBlocked(ctx.state!=='running');
      }catch{if(!disposed)setBlocked(true);}
      finally{loading=false;}
    }
    function stop(){
      if(!ctx)return;
      const t=ctx.currentTime;
      for(const {source,gain} of voices.values()){
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0,t,.005);
        source.stop(t+.03);
      }
      voices.clear();
    }
    function move(key:string,speed:number){
      const settings=controls.current;
      if(!settings.driven||settings.muted||settings.volume===0||document.hidden||!(speed>0))return;
      if(!ctx||ctx.state!=='running'||!buffer)return;
      const now=ctx.currentTime;
      let voice=voices.get(key);
      if(!voice){
        const source=ctx.createBufferSource(),gain=ctx.createGain();
        source.buffer=buffer;source.loop=true;gain.gain.value=0;
        source.connect(gain).connect(ctx.destination);
        source.onended=()=>{
          if(voices.get(key)?.source===source)voices.delete(key);
          source.disconnect();gain.disconnect();
        };
        // Different starting phases keep simultaneous arm joints from sounding identical.
        source.start(now,Math.random()*buffer.duration);
        voice={source,gain};voices.set(key,voice);
      }
      const {source,gain}=voice;
      const rate=Math.min(1.25,.7+speed*.00065);
      source.playbackRate.setTargetAtTime(rate,now,.025);
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(settings.volume*.58/Math.sqrt(voices.size),now,.008);
      // Each moving frame extends the sound. The Web Audio clock stops it even
      // when the renderer stops requesting frames or a board loses power.
      gain.gain.setTargetAtTime(0,now+.048,.016);
      source.stop(now+.13);
    }
    const gesture=()=>{if(!controls.current.muted)void enable();};
    const visibility=()=>{if(document.hidden)stop();};
    player.current={move,enable,stop};
    document.addEventListener('pointerdown',gesture,true);
    document.addEventListener('keydown',gesture,true);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      disposed=true;player.current=null;
      document.removeEventListener('pointerdown',gesture,true);
      document.removeEventListener('keydown',gesture,true);
      document.removeEventListener('visibilitychange',visibility);
      stop();if(ctx)void ctx.close();
    };
  },[present]);
  useEffect(()=>{if(!driven||muted||volume===0)player.current?.stop();},[driven,muted,volume]);
  return {move,muted,volume,blocked,setVolume,
    enable:()=>player.current?.enable(),
    toggle:()=>{if(muted)player.current?.enable();setMuted(v=>!v);}};
}
