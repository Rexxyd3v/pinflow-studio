import {useEffect,useRef,useState} from 'react';
import {desktop,native} from '../../app/desktop';
import {isAvr,type BoardId} from '../boards';

// The signature stays stable during ordinary typing. No sketch body, project
// credentials or user-supplied compiler flags are sent to speculative builds.
export function useEspPreparation(board:BoardId,headers:readonly string[],version:string|null|undefined,paused:boolean){
  const [status,setStatus]=useState('');
  const [generation,refresh]=useState(0);
  const prepared=useRef(new Set<string>());
  const profile=isAvr(board)?null:JSON.stringify([...new Set(headers.filter(h=>/^[\w.+/-]+\.h(?:pp)?$/.test(h)))]);

  useEffect(()=>{
    if(!desktop||!version||parseInt(version,10)<3||paused)return;
    const key=JSON.stringify([isAvr(board)?'esp32':board,version,generation,profile]);
    if(prepared.current.has(key))return;
    let stopped=false;
    let timer:number;
    async function prepare(){
      if(stopped)return;
      if(document.hidden){timer=window.setTimeout(prepare,8000);return;}
      setStatus(profile===null?'Preparing ESP32 core and libraries…':'Preparing ESP32 dependencies…');
      try{
        const result=await native.prepareEspSdk(isAvr(board)?'esp32':board,profile===null?null:JSON.parse(profile));
        if(stopped)return;
        if(result==='ready'){
          if(prepared.current.size>=32)prepared.current.delete(prepared.current.values().next().value!);
          prepared.current.add(key);
          timer=window.setTimeout(()=>setStatus(''),3000);
        }
        if(result==='busy'||result==='interrupted')timer=window.setTimeout(prepare,10000);
        setStatus(result==='ready'?'ESP32 dependencies ready':'');
      }catch{if(!stopped)setStatus('');} // Foreground compile still works with a temporary workspace.
    }
    // After discovery of a new core, use idle time for the common SDK. When an
    // ESP project is already open, prepare only the libraries it actually uses.
    timer=window.setTimeout(prepare,profile===null?25000:1400);
    return ()=>{stopped=true;window.clearTimeout(timer);setStatus('');};
  },[board,profile,paused,version,generation]);
  return {status,invalidate:()=>{prepared.current.clear();refresh(v=>v+1);}};
}
