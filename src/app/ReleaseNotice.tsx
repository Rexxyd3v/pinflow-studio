import {useCallback,useEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {ArrowUpCircle,X} from 'lucide-react';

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
  const generation=useRef(0);
  const dialog=useRef<HTMLDialogElement>(null);
  const check=useCallback(async()=>{
    if(active.current)return;
    active.current=true;
    const request=++generation.current;
    setBusy(true);
    report('Checking GitHub releases…');
    try{
      const tag=await invoke<string|null>('check_release');
      if(request!==generation.current)return;
      setRelease(tag??'');
      report(tag?'PinFlow Studio '+tag+' is available.':'You have the latest stable version.');
      if(!tag)localStorage.setItem(lastCheck,String(Date.now()));
    }catch(e){if(request===generation.current)report(String(e));}
    finally{if(request===generation.current){active.current=false;setBusy(false);}}
  },[]);
  useEffect(()=>{
    if(!enabled||release||launched)return;
    let retryAt=0;
    let timer:number;
    const due=()=>{
      clearTimeout(timer);
      const elapsed=Date.now()-Number(localStorage.getItem(lastCheck));
      const delay=elapsed>=0&&elapsed<daily?daily-elapsed:retryAt-Date.now();
      if(delay<=0){
        retryAt=Date.now()+3600000;
        void check();
      }
      timer=window.setTimeout(due,delay>0?delay:3600000);
    };
    timer=window.setTimeout(due,4500);
    window.addEventListener('online',due);
    window.addEventListener('focus',due);
    return ()=>{clearTimeout(timer);window.removeEventListener('online',due);window.removeEventListener('focus',due);};
  },[enabled,release,launched,check]);
  useEffect(()=>{
    if(open)dialog.current?.showModal();
    else dialog.current?.close();
  },[open]);
  const dismiss=()=>{
    if(installing)return;
    generation.current++;
    active.current=false;
    setBusy(false);
    if(release)localStorage.setItem(lastCheck,String(Date.now()));
    if(!launched)report('');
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
    {release&&!open&&<aside className="release-toast" aria-label="Software update available">
      <ArrowUpCircle aria-hidden="true"/>
      <div><strong role="status">PinFlow {release} is available</strong>
        <button className="quiet" onClick={review}>Review update</button>
      </div>
      <button className="quiet" aria-label="Dismiss update" title="Remind me tomorrow" onClick={dismiss}><X/></button>
    </aside>}
    <dialog className="pair-dialog" ref={dialog} aria-label="Software updates" onCancel={e=>{e.preventDefault();dismiss();}}>
      <h2>Software updates</h2>
      <label><input type="checkbox" checked={enabled} disabled={installing} onChange={e=>{
        const value=e.target.checked;
        localStorage.setItem(automatic,value?'yes':'no');
        enable(value);
        if(value)void check();
        else if(busy){generation.current++;active.current=false;setBusy(false);report('Automatic checks off.');}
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
