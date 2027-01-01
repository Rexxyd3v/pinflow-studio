import {useEffect,useState} from 'react';
import {buildLabels,type BuildPhase} from '../app/buildStage.ts';
import './buildActivity.css';

export type BuildStatus={phase:BuildPhase;target:string};

function CompileMessage({target}:{target:string}){
  const [showTarget,setShowTarget]=useState(false);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setShowTarget(true),5000);
    return ()=>window.clearTimeout(timer);
  },[]);
  return <span key={String(showTarget)}>{showTarget?'Building for '+target+'…':buildLabels.compiling}</span>;
}

export function BuildActivity({phase,target}:BuildStatus){
  const [hidden,hide]=useState(false);
  if(hidden)return null;
  // Reserve the final message for a real packing or size report from the compiler.
  const message=phase==='packing'||phase==='finishing'?'Almost there…':buildLabels[phase];
  return <div className="build-activity">
    <button type="button" className="build-spinner" aria-label="Hide build status"
      title={target+' · Hide status and keep working'} onClick={()=>hide(true)}>
      <svg viewBox="0 0 44 44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3.5">
        <circle cx="22" cy="22" r="19" opacity=".2"/>
        <circle className="build-arc" cx="22" cy="22" r="19" pathLength="100" strokeLinecap="round"/>
      </svg>
    </button>
    <div role="status" aria-atomic="true" aria-label={target}>
      {phase==='compiling'?<CompileMessage key={target} target={target}/>:<span key={message}>{message}</span>}
    </div>
  </div>;
}
