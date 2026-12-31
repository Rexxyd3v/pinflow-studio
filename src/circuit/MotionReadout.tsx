import {useEffect,useRef,useState,type RefObject} from 'react';
import type {GripReading,ReleaseCause} from '../robotics/armCargo.ts';
import type {createBench} from './scene/benchScene.ts';

const reasons:Record<ReleaseCause,string>={
  opened:'Claw opened',overload:'Too heavy for the available grip',slipped:'Slipped · close the claw further',
  'box collision':'Hit another box','obstacle collision':'Hit a component',
};

export function MotionReadout({scene,monitor,arm,rate,clock,running}:{
  scene:RefObject<ReturnType<typeof createBench>|null>;monitor:boolean;arm:boolean;rate:number;clock?:number;running:boolean;
}){
  const [grip,setGrip]=useState<GripReading>();
  const [fps,setFps]=useState(0);
  const [render,setRender]=useState('');
  const [speed,setSpeed]=useState<number>();
  const sample=useRef(clock);
  sample.current=clock;
  useEffect(()=>{
    let start=performance.now(),previous=sample.current;
    setSpeed(undefined);
    function refresh(){
      const data=scene.current?.telemetry();
      if(!data)return;
      if(arm)setGrip(data.grip);
      if(!monitor)return;
      setFps(data.fps);
      setRender(data.submissionMs.toFixed(1)+' ms CPU · '+data.calls+' draws · '+Math.round(data.triangles/1000)+'k triangles');
      const now=performance.now(),ms=sample.current;
      if(now-start>=1000){
        setSpeed(running&&ms!==undefined&&previous!==undefined&&ms>=previous?(ms-previous)/(now-start):undefined);
        start=now;previous=ms;
      }
    }
    refresh();
    const timer=setInterval(refresh,200);
    return ()=>clearInterval(timer);
  },[arm,monitor,rate,running,scene]);
  return <div className="motion-readout">
    {monitor&&<div><b>{fps?fps+' FPS':'Idle'}</b>
      <span>{!running?'Stopped':!rate?'Paused':speed===undefined?'Target '+rate+'×':speed.toFixed(2)+'× / '+rate+'× target'}</span>
    </div>}
    {monitor&&render&&<div title="Last 3D scene submission on the CPU. Excludes GPU and simulation time.">{render}</div>}
    {arm&&grip&&<div>
      <b>Grip</b>
      {grip.held>=0?<><span>{grip.force.toFixed(2)} N per jaw</span>
        <span data-alert={grip.grams>grip.capacity}>{grip.grams} g / {Math.round(grip.capacity)} g limit</span></>:
        <span data-alert={!!grip.release&&grip.release!=='opened'}>{grip.release?reasons[grip.release]:'No load'}</span>}
    </div>}
  </div>;
}
