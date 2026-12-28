import {useEffect,useRef,useState} from 'react';
import type {CameraBridge} from './cameraBridge';
import {Hand} from 'lucide-react';
import {gestureFilter} from './gestureFilter';

export function GestureControl({camera,send}:{camera:CameraBridge;send?:(text:string)=>void}){
  const [enabled,enable]=useState(false);
  const [serial,setSerial]=useState(true);
  const [label,setLabel]=useState('');
  const [gesture,setGesture]=useState('');
  const output=useRef(send);
  output.current=send;
  const connected=enabled&&serial&&!!send;
  const sent=useRef('');
  const lastOutput=useRef(send);
  if(send)lastOutput.current=send;
  function release(){
    if(sent.current&&sent.current!=='None')lastOutput.current?.('GESTURE:None\n');
    sent.current='';
  }
  // Clear the receiver when the preview closes or the detector stops.
  useEffect(()=>()=>release(),[]);
  // A hand can already be steady when Serial becomes available.
  useEffect(()=>{
    if(!connected){release();return;}
    if(!gesture||gesture===sent.current)return;
    output.current?.('GESTURE:'+gesture+'\n');
    sent.current=gesture;
  },[connected,gesture]);
  useEffect(()=>{
    setGesture('');
    if(!enabled)return;
    let alive=true,timer=0,last='';
    let filter=gestureFilter();
    setLabel('Loading…');
    const worker=new Worker(new URL('./gestures.worker.ts',import.meta.url));
    function fail(detail?:string){
      if(!alive)return;
      release();
      enable(false);setLabel('Gesture detection failed'+(detail?' · '+detail.slice(0,160):'. Try again.'));
    }
    // Only one frame in flight. Always sample the newest preview frame.
    async function next(){
      if(!alive)return;
      try{
        const view=camera.gestureFrame();
        if(!view){
          if(last!=='None'){
            last='None';filter=gestureFilter();setGesture('None');setLabel('No camera frame');
          }
          timer=window.setTimeout(next,150);return;
        }
        const frame=await createImageBitmap(view,{resizeWidth:320,resizeHeight:240});
        if(alive)worker.postMessage(frame,[frame]);
        else frame.close();
      }catch{fail('Could not read the webcam frame.');}
    }
    worker.onerror=e=>fail(e.message||'Worker failed to load.');
    worker.onmessage=({data})=>{
      if(!alive)return;
      if(data.error){fail(String(data.error));return;}
      if(data.ready){void next();return;}
      const name=filter(String(data.name),data.score);
      if(last!==name){
        setLabel(name==='None'?'No gesture':name.replaceAll('_',' '));
        setGesture(name);
        last=name;
      }
      timer=window.setTimeout(next,90);
    };
    return ()=>{alive=false;clearTimeout(timer);worker.terminate();};
  },[enabled,camera]);
  return <div className="gesture-control">
    <button title="Detect hand gestures locally and send them over simulated Serial" aria-pressed={enabled} onClick={()=>{
      if(enabled)release();
      enable(!enabled);setLabel('');setSerial(true);
    }}>
      <Hand size={14}/> Gestures
    </button>
    <output aria-live="polite">{label}</output>
    {enabled&&<label title={send?'Send stable gestures to Serial':'Requires an available simulated serial connection'}>
      <input type="checkbox" checked={serial&&!!send} disabled={!send} onChange={e=>setSerial(e.target.checked)}/> Serial
    </label>}
  </div>;
}
