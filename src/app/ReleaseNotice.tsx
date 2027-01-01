import {useCallback,useEffect,useRef,useState} from 'react';
import {Channel,invoke} from '@tauri-apps/api/core';
import {ArrowUpCircle,ExternalLink,X} from 'lucide-react';
import {version} from '../../package.json';

type Release={tag:string;notes:string;size:number};
type Progress={done:number;total:number;speed:number;phase:string};
type Status='idle'|'checking'|'downloading'|'ready'|'failed'|'applying';
type Props={open:boolean;close:()=>void;review:()=>void;blocked:boolean};
const automatic='pinflow.checkReleases';
const daily=86400000;
const mb=(value:number)=>(value/1048576).toFixed(1)+' MB';
const speed=(value:number)=>value>=1048576?mb(value)+'/s':Math.round(value/1024)+' KB/s';

export function ReleaseNotice({open,close,review,blocked}:Props){
  const [enabled,enable]=useState(()=>localStorage.getItem(automatic)!=='no');
  const [channel,select]=useState(()=>localStorage.getItem('pinflow.channel')==='beta'?'beta':'stable');
  const [release,setRelease]=useState<Release>();
  const [message,report]=useState('');
  const [status,setStatus]=useState<Status>('idle');
  const [progress,setProgress]=useState<Progress>();
  const [recovery,setRecovery]=useState('');
  const busy=useRef(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const current=useRef({open,blocked});
  current.current={open,blocked};
  const last='pinflow.lastReleaseCheck.'+channel;
  const skip='pinflow.skipRelease.'+channel;
  const active=status==='downloading'||status==='applying';
  const ready=status==='ready';
  const checking=status==='checking';
  const check=useCallback(async(manual=false)=>{
    if(busy.current)return;
    busy.current=true;
    setStatus('checking');
    report('Checking for updates…');
    try{
      const result=await invoke<Release|null>('check_release',{beta:channel==='beta'});
      const hidden=!manual&&result?.tag===localStorage.getItem(skip);
      setRelease(result&&!hidden?result:undefined);
      report(result?'':'You have the latest '+channel+' version.');
      if(!result||hidden)localStorage.setItem(last,String(Date.now()));
    }catch(e){report(String(e));}
    finally{busy.current=false;setStatus('idle');}
  },[channel,last,skip]);
  useEffect(()=>{
    void invoke<string|null>('release_started').then(reason=>{
      if(reason){setRecovery(reason);localStorage.setItem('pinflow.lastReleaseCheck.'+channel,String(Date.now()));}
    }).catch(()=>{});
  },[]);
  useEffect(()=>{
    if(!enabled||release||recovery)return;
    let retryAt=0;
    let timer:number;
    const due=()=>{
      clearTimeout(timer);
      const elapsed=Date.now()-Number(localStorage.getItem(last));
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
  },[enabled,release,recovery,check,last]);
  useEffect(()=>{
    if(open)dialog.current?.showModal();
    else dialog.current?.close();
  },[open]);
  const dismiss=()=>{
    if(active||status==='failed'||ready){
      close();
      return;
    }
    if(release){
      localStorage.setItem(last,String(Date.now()));
      setRelease(undefined);
    }
    setRecovery('');
    if(!checking)report('');
    close();
  };
  async function update(){
    if(!release||busy.current||(ready&&blocked))return;
    busy.current=true;
    report('');
    try{
      if(!ready){
        setStatus('downloading');
        setProgress(undefined);
        const events=new Channel<Progress>();
        events.onmessage=setProgress;
        await invoke('download_release',{tag:release.tag,progress:events});
      }
      // Closing the dialog while downloading always defers restart.
      if(!current.current.open||current.current.blocked||defer.current){
        setStatus('ready');
        return;
      }
      setStatus('applying');
      await invoke('install_release',{tag:release.tag});
    }catch(e){
      report(String(e));
      setStatus('failed');
    }finally{busy.current=false;}
  }
  const defer=useRef(false);
  function hide(){
    if(status==='applying')return;
    if(active)defer.current=true;
    dismiss();
  }
  const percent=progress&&progress.total?Math.min(100,Math.floor(progress.done*100/progress.total)):0;
  const headline=status==='applying'?'Restarting PinFlow…':active?'Downloading '+percent+'%':
    ready?'Ready to restart':status==='failed'?'Update interrupted':'PinFlow '+release?.tag+' is available';
  return <>
    {(release||recovery)&&!open&&<aside className="release-toast" aria-label="Software update">
      <ArrowUpCircle aria-hidden="true"/>
      <div><strong>{recovery?'Update recovery':headline}</strong>
        <button className="quiet" onClick={review}>Review update</button>
      </div>
      {!active&&<button className="quiet" aria-label="Remind me tomorrow" onClick={()=>{
        if(release)localStorage.setItem(last,String(Date.now()));
        setRelease(undefined);setStatus('idle');setRecovery('');report('');
      }}><X/></button>}
    </aside>}
    <dialog className="pair-dialog update-dialog" ref={dialog} aria-label="Software updates" onCancel={e=>{e.preventDefault();hide();}}>
      <h2>Software updates <button className="quiet" disabled={status==='applying'} onClick={hide} aria-label="Close"><X/></button></h2>
      <div className="update-row">
        <span>Installed · v{version}</span>
        <select aria-label="Release channel" disabled={active||checking} value={channel} onChange={e=>{
          const next=e.target.value;
          select(next);localStorage.setItem('pinflow.channel',next);
          setRelease(undefined);report('');setStatus('idle');
        }}>
          <option value="stable">Stable</option><option value="beta">Beta + stable</option>
        </select>
      </div>
      <label><input type="checkbox" checked={enabled} disabled={active||checking} onChange={e=>{
        const value=e.target.checked;
        localStorage.setItem(automatic,value?'yes':'no');
        enable(value);
        if(value&&!release)void check(true);
      }}/> Check GitHub daily for new versions</label>
      {recovery&&<p role="alert">{recovery}</p>}
      {release&&<section>
        <div className="update-row">
          <strong>PinFlow {release.tag}</strong>
          <button className="quiet" onClick={()=>invoke('view_release',{tag:release.tag}).catch(()=>report('Could not open GitHub.'))}>GitHub <ExternalLink size={14}/></button>
        </div>
        <div className="update-notes">{release.notes||'No release notes provided.'}</div>
        {status==='downloading'&&<div className="update-transfer">
          <progress aria-label="Download progress" max={100} value={percent}/>
          <div className="update-row"><span>{progress?.phase??'Checking signature'} · {percent}%</span>
          {progress&&<span>{mb(progress.done)} / {mb(progress.total)} · {speed(progress.speed)}</span>}</div>
        </div>}
        <p>{status==='applying'?'Applying the update and restarting PinFlow…':
          blocked?'Save changes and stop simulation or builds before restarting.':
          ready?'Verified. Restart when you’re ready.':
          active?'Keep this window open to restart automatically, or continue working.':
          'Only changed files are needed when available. Full installer '+mb(release.size)+'.'}</p>
      </section>}
      {message&&<p role="status">{message}</p>}
      <div className="pair-options">
        {release&&!active&&<button className="quiet" onClick={()=>{
          localStorage.setItem(skip,release.tag);
          localStorage.setItem(last,String(Date.now()));
          setRelease(undefined);setStatus('idle');report('');close();
        }}>Skip this version</button>}
        {release&&status!=='applying'&&<button onClick={hide}>{active?'Continue working':ready||status==='failed'?'Later':'Remind me tomorrow'}</button>}
        {release?<button className="primary" disabled={active||(ready&&blocked)} onClick={()=>{defer.current=blocked;void update()}}>
          {status==='applying'?'Restarting…':active?'Downloading…':ready?'Restart to update':status==='failed'?
          (blocked?'Retry download':'Retry and restart'):blocked?'Download':'Update and restart'}</button>:
          <button className="primary" onClick={()=>void check(true)} disabled={checking}>Check now</button>}
      </div>
    </dialog>
  </>;
}
