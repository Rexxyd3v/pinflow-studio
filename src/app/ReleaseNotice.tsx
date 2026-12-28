import {useCallback,useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {X} from 'lucide-react';

const automatic='pinflow.checkReleases';
const lastCheck='pinflow.lastReleaseCheck';
const daily=86400000;

export function ReleaseNotice({open,close,review,blocked}:{open:boolean;close:()=>void;review:()=>void;blocked:boolean}){
  const [enabled,enable]=useState(()=>localStorage.getItem(automatic)==='yes');
  const [release,setRelease]=useState('');
  const [message,report]=useState('');
  const [busy,setBusy]=useState(false);
  const [installing,install]=useState(false);
  const [launched,launch]=useState(false);
  const active=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const check=useCallback(async()=>{
    if(active.current)return;
    active.current=true;
    setBusy(true);
    report('Checking GitHub releases…');
    try{
      const tag=await invoke<string|null>('check_release');
      setRelease(tag??'');
      report(tag?'PinFlow Studio '+tag+' is available.':'You have the latest stable version.');
      if(!tag)localStorage.setItem(lastCheck,String(Date.now()));
    }catch(e){report(String(e));}
    finally{active.current=false;setBusy(false);}
  },[]);
  useEffect(()=>{
    if(!enabled)return;
    const due=()=>{
      const elapsed=Date.now()-Number(localStorage.getItem(lastCheck));
      if(!release&&!(elapsed>=0&&elapsed<daily))void check();
    };
    const start=window.setTimeout(due,4500);
    const timer=window.setInterval(due,daily);
    return ()=>{clearTimeout(start);clearInterval(timer);};
  },[enabled,release,check]);
  useEffect(()=>{
    if(open)dialog.current?.showModal();
    else dialog.current?.close();
  },[open]);
  const dismiss=()=>{
    if(installing)return;
    if(release)localStorage.setItem(lastCheck,String(Date.now()));
    setRelease('');
    close();
  };
  async function update(){
    if(!release||blocked||busy||installing||launched)return;
    install(true);
    report('Downloading and verifying '+release+'…');
    try{
      await invoke('install_release',{tag:release});
      launch(true);
      report('Setup opened. Close PinFlow Studio when prompted.');
    }catch(e){report(String(e));}
    finally{install(false);}
  }
  const view=()=>invoke('view_release').then(dismiss).catch(()=>report('Open github.com/Rexxyd3v/pinflow-studio/releases in your browser.'));
  return <>
    {release&&!open&&<div className="circuit-recovery" role="status">
      <span>{message}</span>
      <button onClick={review}>Review update</button>
      <button className="quiet" aria-label="Dismiss update" onClick={dismiss}><X/></button>
    </div>}
    <dialog className="pair-dialog" ref={dialog} aria-label="Software updates" onCancel={e=>{e.preventDefault();dismiss();}}>
      <h2>Software updates</h2>
      <label><input type="checkbox" checked={enabled} disabled={installing} onChange={e=>{
        const value=e.target.checked;
        localStorage.setItem(automatic,value?'yes':'no');
        enable(value);
        if(value)void check();
      }}/> Check GitHub daily for new versions</label>
      <p role="status">{message||'Only release information is requested. Your projects stay on this device.'}</p>
      {release&&blocked&&<p>Save changes and stop simulation or builds before updating.</p>}
      <div className="pair-options">
        <button disabled={installing} onClick={dismiss}>Close</button>
        {release?<><button disabled={installing} onClick={view}>View release</button>
        <button className="primary" disabled={blocked||installing||busy||launched} onClick={update}>Install {release}</button></>:
          <button className="primary" onClick={check} disabled={busy}>Check now</button>}
      </div>
    </dialog>
  </>;
}
