import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {GestureControl} from './GestureControl';
import {createPortal} from 'react-dom';
import {Camera,CameraOff,Maximize2,Minimize2,Minus,Video} from 'lucide-react';
import {cameraPreview,watchCamera,type CameraBridge} from './cameraBridge';

function cameraError(error:unknown){
  const name=error instanceof Error?error.name:'';
  if(name==='NotAllowedError')return 'Camera access denied. Check Windows Settings → Privacy & security → Camera and allow desktop apps.';
  if(name==='NotFoundError')return 'No webcam found. Connect a camera and try again.';
  if(name==='NotReadableError')return 'The webcam is busy or unavailable. Close other camera apps and try again.';
  return 'Could not open the webcam. Check your camera and device permissions.';
}

// The running board owns the feed, even when Files or the editor hides the inspector.
export function WebcamControl({camera,label,multipart}:{camera:CameraBridge;label:string;multipart:boolean}){
  const dialog=useRef<HTMLDialogElement>(null);
  const request=useRef(0);
  const [state,setState]=useState<'off'|'waiting'|'live'|'scene'>('off');
  const [error,setError]=useState('');
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [device,select]=useState('');
  useEffect(()=>{
    const popup=dialog.current!;
    popup.showModal();
    void navigator.mediaDevices?.enumerateDevices().then(list=>{
      setDevices(list.filter(d=>d.kind==='videoinput'&&d.deviceId));
    }).catch(()=>{});
    return ()=>{request.current++;popup.close();camera.disconnect();};
  },[camera]);

  function stop(){
    request.current++;
    camera.disconnect();
    setState('off');
  }
  async function start(){
    const id=++request.current;
    setError('');
    setState('waiting');
    let stream:MediaStream|undefined;
    const current=()=>id===request.current&&camera.active;
    const discard=()=>stream?.getTracks().forEach(t=>t.stop());
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{
        frameRate:{ideal:30},width:{ideal:640},height:{ideal:480},
        ...(device?{deviceId:{exact:device}}:{}),
      }});
      if(!current())return discard();
      const video=document.createElement('video');
      video.muted=true;
      video.playsInline=true;
      video.srcObject=stream;
      stream.getVideoTracks()[0].onended=()=>{
        if(!current())return;
        discard();
        stop();
        setError('Webcam disconnected. Reconnect it to continue.');
        dialog.current?.showModal();
      };
      await video.play();
      if(!current())return discard();
      camera.attach(video);
      setState('live');
      dialog.current?.close();
    }catch(e){
      discard();
      if(!current())return;
      setError(cameraError(e));
      setState('off');
    }
  }
  const live=state==='live';
  const streaming=live||state==='scene';
  const action=live?'Stop webcam':streaming?'Stop virtual camera':'Choose camera';
  return <>
    <button aria-label={action+' · '+label} title={action+' · '+label} aria-pressed={streaming}
      onClick={()=>streaming?stop():dialog.current?.showModal()}>
      {streaming?<CameraOff/>:<Camera/>}<span>{live?'Stop webcam':streaming?'Stop camera':'Camera'}</span>
    </button>
    {createPortal(<dialog ref={dialog} className="pair-dialog" style={{maxWidth:'min(420px,92vw)'}}
      aria-label="Camera source" onCancel={stop}>
      <h2>{label} · Camera source</h2>
      <p>Virtual camera shows the circuit through the OV2640 lens. Webcam uses your computer’s camera. The sketch can save photos to microSD and serve images over Wi-Fi while running, even in another tab.</p>
      {multipart&&<div>
        <label><input type="checkbox" defaultChecked={camera.fastMjpeg}
          onChange={e=>{camera.fastMjpeg=e.target.checked;}}/> Fast MJPEG preview</label>
        <p>Use only for raw video. After a matching first frame, the preview skips sketch processing. Leave off for overlays and filters.</p>
      </div>}
      {devices.length>1&&<label>Camera <select value={device} disabled={state==='waiting'} onChange={e=>select(e.target.value)}>
        <option value="">System default</option>
        {devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Camera '+(i+1)}</option>)}
      </select></label>}
      {error&&<p role="alert">{error}</p>}
      <div className="pair-options" style={{marginTop:16}}>
        <button onClick={()=>{stop();dialog.current?.close();}}>Not now</button>
        <button className="primary" disabled={state==='waiting'} onClick={()=>{setError('');camera.useScene();setState('scene');dialog.current?.close()}}>Virtual camera</button>
        <button onClick={start} disabled={state==='waiting'}>{state==='waiting'?'Opening webcam…':'Use webcam'}</button>
      </div>
    </dialog>,document.body)}
  </>;
}

export type CameraControls={rover?:boolean;capture?:()=>void;status?:string;toggle?:()=>void;paused?:boolean};
export type LiveBoard={key:string;bridge:CameraBridge;id:number;sendGesture?:(text:string)=>void};
export function LiveCamera({boards}:{boards:LiveBoard[]}){
  const [selected,select]=useState('');
  const board=boards.find(b=>b.key===selected)??boards[0];
  const camera=board.bridge;
  const source=useSyncExternalStore(cb=>watchCamera(board.key,cb),()=>camera.source);
  const [size,resize]=useState<'small'|'large'|'hidden'>('small');
  const ref=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const ctx=ref.current?.getContext('2d');
    if(!source||!ctx||size==='hidden')return;
    let timer=0,deadline=performance.now();
    const render=()=>{
      const visible=ctx.canvas.offsetWidth&&document.visibilityState==='visible';
      if(visible&&!camera.live(ctx))ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
      // Rendering time is part of the frame period. Never queue missed frames.
      const now=performance.now();
      deadline=Math.max(now-12,deadline+1000/30);
      timer=window.setTimeout(render,visible?Math.max(1,deadline-now):250);
    };
    render();
    return ()=>clearTimeout(timer);
  },[source,camera,size]);
  if(!source&&boards.length===1)return null;
  return <div className="camera-feed" data-size={size}>
    <header>
      <Video size={15}/>{boards.length>1?<select aria-label="Camera board" value={board.key} onChange={e=>select(e.target.value)}>
        {boards.map(b=><option key={b.key}>{b.key}</option>)}</select>:source}
      {size!=='hidden'&&<button aria-label="Minimize live view" onClick={()=>resize('hidden')}><Minus/></button>}
      <button aria-label={size==='small'?'Expand live view':'Restore live view'} onClick={()=>resize(size==='small'?'large':'small')}>
        {size==='large'?<Minimize2/>:<Maximize2/>}
      </button>
    </header>
    {source==='Webcam'&&<div hidden={size==='hidden'}>
      <GestureControl key={board.id} camera={camera} send={board.sendGesture}/>
    </div>}
    {source&&size!=='hidden'&&<canvas aria-label="Live camera view" ref={ref} width={size==='large'?640:320} height={size==='large'?480:240}/>}
  </div>;
}

export function CameraMonitor({board,enabled,controls}:{board:string;enabled:boolean;controls?:CameraControls}){
  const image=useSyncExternalStore(cb=>watchCamera(board,cb),()=>cameraPreview(board));
  return <section className="lcd-monitor">
    <h2>OV2640 <small>{enabled&&image?'Last JPEG':'Waiting'}</small></h2>
    {enabled&&image?<img style={{display:'block',width:'100%',borderRadius:4}} src={image} alt="Last JPEG captured by the sketch"/>:
      <p>{enabled?'Select a source and request a frame.':'Run the sketch and choose a camera.'}</p>}
    {controls&&<>
      <button disabled={!enabled||!controls.capture} onClick={controls.capture}>Capture photo</button>
      {controls.rover?<p>Web Preview → Wi-Fi<br/>Rover-CAM · rover2026<br/>http://192.168.4.1/</p>:<button disabled={!enabled||!controls.toggle} onClick={controls.toggle}>{controls.paused?'Resume auto':'Pause auto'}</button>}
      <p aria-live="polite">{controls.status||'Photos save to microSD.'}</p>
    </>}
  </section>;
}
