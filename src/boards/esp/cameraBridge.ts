import {accessory,net,pin,type Layout} from '../../circuit/bench.ts';
import {espPins} from './espPins.ts';

type SceneCapture=(key:string,ctx:CanvasRenderingContext2D,still:boolean)=>boolean|'unchanged';
let sceneCapture:SceneCapture|undefined;
export function registerSceneCamera(capture:SceneCapture){
  sceneCapture=capture;
  return ()=>{if(sceneCapture===capture)sceneCapture=undefined;};
}
const previews=new Map<string,string>();
const events=new EventTarget();
export function cameraPreview(key:string){return previews.get(key);}
export function watchCamera(key:string,update:()=>void){
  events.addEventListener(key,update);
  return ()=>events.removeEventListener(key,update);
}
export function cameraUSB(layout:Layout,key:string){
  return !!accessory(layout,key,'camMb')&&layout.parts[key]?.usb!==false;
}
// The gesture host can drive an exposed UART0 RX without claiming a USB port.
const rxIndex=espPins('espCam').findIndex(p=>p.name==='RX0');
export function gestureInputAvailable(layout:Layout,key:string){
  const part=layout.parts[key];
  if(!part||part.hidden)return false;
  if(accessory(layout,key,'camMb'))return cameraUSB(layout,key);
  const rx=pin(key,'CAM RX0');
  const hole=part.holes?.[rxIndex];
  const input=net(hole??rx);
  if(layout.wires.some(w=>net(w.a)===input||net(w.b)===input))return false;
  return !hole||!Object.values(layout.parts).some(p=>p!==part&&!p.hidden&&p.holes?.some(h=>net(h)===input));
}
export function cameraQuery(line:string){
  if(!line.startsWith('radio 63616d7c'))return;
  return new TextDecoder().decode(Uint8Array.from(line.slice(14).match(/../g)??[],x=>parseInt(x,16)));
}

function paint(key:string,ctx:CanvasRenderingContext2D,video?:HTMLVideoElement,still=false){
  if(!video)return sceneCapture?.(key,ctx,still)??false;
  const track=(video.srcObject as MediaStream|null)?.getVideoTracks()[0];
  if(!track||track.readyState!=='live'||track.muted||!track.enabled||video.readyState<2||!video.videoWidth||!video.videoHeight)return false;
  const {width,height}=ctx.canvas;
  const scale=Math.max(width/video.videoWidth,height/video.videoHeight);
  const w=video.videoWidth*scale,h=video.videoHeight*scale;
  ctx.drawImage(video,(width-w)/2,(height-h)/2,w,h);
  return true;
}

const maxFrameBytes=512*1024;
function jpeg(canvas:HTMLCanvasElement,quality:number,budget:number){
  // Preserve the requested resolution. Only reduce quality when the ESP's
  // largest contiguous allocation cannot hold the original JPEG.
  for(let q=quality;;q=Math.min(63,q+8)){
    const url=canvas.toDataURL('image/jpeg',.95-q*.012);
    const raw=atob(url.slice(url.indexOf(',')+1));
    if(!raw.length)return;
    if(raw.length<=budget){
      const bytes=new Uint8Array(raw.length);
      for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
      return {url,bytes};
    }
    if(q===63)return;
  }
}

// Permit credentials and AP/station changes to the supplied controller.
// Even a one-line change elsewhere (including authentication or pixel processing)
// must go back through the sketch's real handler.
export function roverPreview(source:string,example:string){
  const normalized=(code:string)=>code.trim().replaceAll('\r\n','\n')
    .replace(/^  WiFi\.softAP\("[^"\\\n]*", "[^"\\\n]*"\);$/m,'  /* network */')
    .replace(/^  WiFi\.begin\("[^"\\\n]*",\s*"[^"\\\n]*"\);\s*while\s*\(WiFi\.status\(\)\s*!=\s*WL_CONNECTED\)\s*delay\(\d+\);$/m,'  /* network */')
    .replace('Serial.println(WiFi.localIP());','Serial.println(WiFi.softAPIP());');
  return normalized(source)===normalized(example);
}

// A slow viewer immediately retries overdue frames. Leave time for radio
// controls after repeated misses, but never delay a capture or a drive command.
export function previewPacer(){
  let previous=-Infinity,misses=0;
  return (now:number)=>{
    const gap=now-previous;
    previous=now;
    if(gap>500||gap<=0)misses=0;
    else if(gap>50)misses=Math.min(5,misses+1);
    else if(gap<46)misses=Math.max(0,misses-1);
    return misses>=3?Math.min(16,Math.round(gap/6)):0;
  };
}

export class CameraBridge{
  // A matching first JPEG cannot guarantee that later frames are unmodified.
  fastMjpeg=false;
  private key:string;
  private sensor?:string;
  private frame?:ReturnType<typeof jpeg>;
  private video?:HTMLVideoElement;
  private virtual=false;
  private preview?:CanvasRenderingContext2D;
  private scaled?:CanvasRenderingContext2D;
  private largeUntil=-Infinity;
  private nextPaint=-Infinity;
  private paintedFrame=-1;
  private sentFrame=-1;
  private cancelFrame?:()=>void;
  private encoded?:string;
  private streamed?:{width:number;quality:number;url:string};
  private scaledReady=false;
  private generation=0;
  private lastCapture?:{width:number;quality:number};
  openStream(first:string){
    const capture=this.lastCapture;
    if(!this.fastMjpeg||!capture||!this.source||first!==previews.get(this.key))return;
    const generation=this.generation;
    const {width,quality}=capture;
    return ()=>{
      if(!this.fastMjpeg||this.generation!==generation||!this.source)return;
      const canvas=width===320?this.qvga():this.previewFrame(width)?.canvas;
      if(!canvas)return;
      if(this.streamed?.width!==width||this.streamed.quality!==quality)
        this.streamed={width,quality,url:canvas.toDataURL('image/jpeg',.95-quality*.012)};
      return this.streamed.url;
    };
  }
  private previewFrame(width:number,still=false){
    if(!this.sensor||!this.source||(this.virtual&&!sceneCapture))return;
    if(this.video){
      const track=(this.video.srcObject as MediaStream|null)?.getVideoTracks()[0];
      if(!track||track.readyState!=='live'||track.muted||!track.enabled||this.video.readyState<2)return;
    }
    const now=performance.now();
    // One render/readback per frame, shared by the circuit and Wi-Fi viewers.
    if(width>320)this.largeUntil=now+150;
    else if(width===320&&now<this.largeUntil)width=640;
    if(!this.preview||this.preview.canvas.width!==width){
      const canvas=document.createElement('canvas');
      canvas.width=width; canvas.height=width*3/4;
      this.paintedFrame=-1;
      this.preview=canvas.getContext('2d',{willReadFrequently:true})??undefined;
      this.nextPaint=-Infinity;
    }
    if(!this.preview)return;
    // Share one frame across viewers without skipping the next one when
    // the previous paint ran a few milliseconds late.
    const frame=this.video?.getVideoPlaybackQuality?.().totalVideoFrames??0;
    if(frame?frame!==this.paintedFrame:still||now>=this.nextPaint){
      const painted=paint(this.key,this.preview,this.video,still);
      if(!painted)return;
      this.paintedFrame=frame;
      this.nextPaint=still?now+1000/30:Math.max(now+1000/30-8,this.nextPaint+1000/30);
      if(painted!=='unchanged'){
        this.encoded=this.streamed=undefined;
        this.scaledReady=false;
      }
    }
    return this.preview;
  }
  private qvga(still=false){
    const ctx=this.previewFrame(320,still);
    if(!ctx)return;
    // The preview already needs base64. Avoid decoding and sending JPEG bytes
    // back through the SD mailbox, then re-encoding them for WebView2.
    if(this.scaledReady&&this.scaled&&ctx.canvas.width!==320)return this.scaled.canvas;
    let output=ctx;
    if(ctx.canvas.width!==320){
      // Keep the controller at QVGA even when the local monitor is expanded.
      if(!this.scaled){
        const canvas=document.createElement('canvas');
        canvas.width=320;canvas.height=240;
        this.scaled=canvas.getContext('2d',{willReadFrequently:true})??undefined;
      }
      if(!this.scaled)return;
      output=this.scaled;
      output.drawImage(ctx.canvas,0,0,320,240);
      this.scaledReady=true;
    }
    return output.canvas;
  }
  private pace=previewPacer();
  private acquiring?:Promise<string|undefined>;
  nextJpeg(){
    // Concurrent viewers share a single readback and camera callback.
    if(this.acquiring)return this.acquiring;
    const task=this.acquireJpeg().finally(()=>{if(this.acquiring===task)this.acquiring=undefined;});
    return this.acquiring=task;
  }
  private async acquireJpeg(){
    const generation=this.generation;
    const rest=this.pace(performance.now());
    if(rest)await new Promise(resolve=>setTimeout(resolve,rest));
    if(generation!==this.generation)return;
    const video=this.video;
    // A camera and an HTTP timer can run at 30 Hz with different phases.
    // Wait briefly for a new video frame instead of sending a duplicate.
    // This never blocks the rover's independent drive requests.
    if(video&&this.sentFrame>0&&video.getVideoPlaybackQuality?.().totalVideoFrames===this.sentFrame
       &&typeof video.requestVideoFrameCallback==='function'){
      await new Promise<void>(resolve=>{
        const finish=()=>{
          if(this.cancelFrame!==cancel)return;
          this.cancelFrame=undefined;
          clearTimeout(timer);
          resolve();
        };
        const cancel=()=>{video.cancelVideoFrameCallback(id);finish();};
        this.cancelFrame=cancel;
        const id=video.requestVideoFrameCallback(finish);
        const timer=setTimeout(cancel,34);
      });
    }
    if(this.generation!==generation||video&&this.video!==video)return;
    const data=this.liveJpeg();
    if(data)this.sentFrame=this.paintedFrame;
    return data;
  }
  liveJpeg(){
    const canvas=this.qvga();
    if(!canvas)return;
    return this.encoded??=canvas.toDataURL('image/jpeg',.78).split(',')[1];
  }
  useScene(){
    this.disconnect();
    this.virtual=true;
    events.dispatchEvent(new Event(this.key));
  }
  get source(){return this.virtual?'Virtual camera':this.video?'Webcam':'';}
  gestureFrame(){
    // Independent of the visible monitor, including when editing blocks/code.
    return this.video?this.previewFrame(320)?.canvas:undefined;
  }
  live(ctx:CanvasRenderingContext2D){
    if(!this.sensor||!this.source)return false;
    const frame=this.previewFrame(ctx.canvas.width);
    if(!frame)return false;
    ctx.drawImage(frame.canvas,0,0,ctx.canvas.width,ctx.canvas.height);
    return true;
  }
  get active(){return !!this.sensor;}
  attach(video:HTMLVideoElement){
    this.disconnect();
    this.video=video;
    events.dispatchEvent(new Event(this.key));
  }
  disconnect(){
    this.generation++;
    this.cancelFrame?.();
    this.pace=previewPacer();
    this.acquiring=undefined;
    this.lastCapture=undefined;
    this.virtual=false;
    this.paintedFrame=this.sentFrame=-1;
    this.preview=this.scaled=undefined;
    this.largeUntil=-Infinity;
    this.encoded=this.streamed=undefined;
    this.scaledReady=false;
    this.nextPaint=-Infinity;
    const stream=this.video?.srcObject as MediaStream|null;
    if(this.video)this.video.srcObject=null;
    this.video=undefined;
    stream?.getTracks().forEach(track=>track.stop());
    this.frame=undefined;
    previews.delete(this.key);
    events.dispatchEvent(new Event(this.key));
  }
  private offset=0;
  constructor(key:string){this.key=key;}
  reset(){
    this.sensor=undefined;
    this.fastMjpeg=false;
    this.disconnect();
  }
  request(command:string,layout:Layout,enabled:boolean){
    const [op,arg,q,limit]=command.split('|');
    const sensor=accessory(layout,this.key,'ovLens');
    if(!enabled||!sensor){this.reset();return null;}
    if(op==='open'){
      this.reset();this.sensor=sensor;
      return new Uint8Array();
    }
    if(this.sensor!==sensor)return null;
    const n=Number(arg);
    if(op==='frame'){
      const budget=limit===undefined?maxFrameBytes:Number(limit);
      if(!Number.isSafeInteger(budget)||budget<1||budget>maxFrameBytes)return null;
      if(![160,320,640].includes(n)||!Number.isInteger(Number(q))||Number(q)<0||Number(q)>63)return null;
      if(!this.video&&!this.virtual)return null;
      const canvas=n===320?this.qvga(true):this.previewFrame(n,true)?.canvas;
      this.frame=canvas&&jpeg(canvas,Number(q),budget);
      this.offset=0;
      if(!this.frame)return null;
      this.lastCapture={width:n,quality:Number(q)};
      const length=new Uint8Array(4);
      new DataView(length.buffer).setUint32(0,this.frame.bytes.length,true);
      return length;
    }
    if(op!=='read'||!this.frame||this.offset!==n)return null;
    const data=this.frame.bytes.subarray(n,n+3000);
    this.offset+=data.length;
    if(this.offset===this.frame.bytes.length){
      previews.set(this.key,this.frame.url);
      events.dispatchEvent(new Event(this.key));
      this.frame=undefined;
    }
    return data;
  }
}
