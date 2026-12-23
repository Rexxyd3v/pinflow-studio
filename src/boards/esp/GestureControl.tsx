import {useEffect,useRef,useState,type RefObject} from 'react';
import {Hand} from 'lucide-react';

export function GestureControl({canvas,send}:{canvas:RefObject<HTMLCanvasElement|null>;send?:(text:string)=>void}){
  const [enabled,enable]=useState(false);
  const [serial,setSerial]=useState(false);
  const [label,setLabel]=useState('');
  const [gesture,setGesture]=useState('');
  const output=useRef(send);
  output.current=send;
  const connected=enabled&&serial&&!!send;
  const sent=useRef('');
  // A hand can already be steady when Serial becomes available.
  useEffect(()=>{
    if(!connected){sent.current='';return;}
    if(!gesture||gesture===sent.current||(gesture==='None'&&!sent.current))return;
    output.current?.('GESTURE:'+gesture+'\n');
    sent.current=gesture;
  },[connected,gesture]);
  useEffect(()=>{
    setGesture('');
    if(!enabled)return;
    let alive=true,timer=0,previous='',last='',count=0;
    setLabel('Loading…');
    const worker=new Worker(new URL('./gestures.worker.ts',import.meta.url));
    function fail(){
      if(!alive)return;
      enable(false);setSerial(false);setLabel('Gesture model unavailable');
    }
    // Only one frame in flight. Always sample the newest preview frame.
    async function next(){
      const view=canvas.current;
      if(!alive)return;
      if(!view||!view.offsetWidth||document.hidden){timer=window.setTimeout(next,300);return;}
      try{
        const frame=await createImageBitmap(view,{resizeWidth:320,resizeHeight:240});
        if(alive)worker.postMessage(frame,[frame]);
        else frame.close();
      }catch{fail();}
    }
    worker.onerror=fail;
    worker.onmessage=({data})=>{
      if(!alive)return;
      if(data.error){fail();return;}
      if(data.ready){void next();return;}
      const name=String(data.name);
      count=name===previous?count+1:1;
      previous=name;
      if(count>=3&&last!==name){
        setLabel(name==='None'?'No gesture':name.replaceAll('_',' '));
        setGesture(name);
        last=name;
      }
      timer=window.setTimeout(next,90);
    };
    return ()=>{alive=false;clearTimeout(timer);worker.terminate();};
  },[enabled,canvas]);
  return <div className="gesture-control">
    <button title="Detect hand gestures locally" aria-pressed={enabled} onClick={()=>{enable(!enabled);setLabel('');setSerial(false);}}>
      <Hand size={14}/> Gestures
    </button>
    <output aria-live="polite">{label}</output>
    {enabled&&<label title={send?'Send stable gestures to Serial':'Requires an available simulated serial connection'}>
      <input type="checkbox" checked={serial&&!!send} disabled={!send} onChange={e=>setSerial(e.target.checked)}/> Serial
    </label>}
  </div>;
}
