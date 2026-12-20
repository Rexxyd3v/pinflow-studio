import {useLayoutEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {WifiPage} from './wifiPage.ts';

type RequestEvent=[string,number,string,string,string];

export type WifiNavigation=(action:'reload'|'back'|'forward'|'navigate',path?:string)=>void;

export function WifiView({page,navigation,location}:{
  page:WifiPage;navigation:{current:WifiNavigation|null};location:(url:string)=>void
}){
  const update=useRef(location);
  update.current=location;
  const ref=useRef<HTMLDivElement>(null);
  const [problem,report]=useState('');
  const connected=page.active();
  useLayoutEffect(()=>{
    if(!connected)return;
    const label='wifi-preview-'+crypto.randomUUID();
    let alive=true,last='',frame=0,opened=false,visible=false;
    let pending=Promise.resolve();
    function action(action:string,bounds?:number[],path=page.path){
      pending=pending.then(()=>invoke<void>('wifi_view',{label,action,bounds,path}))
        .catch(e=>{if(alive)report(String(e));});
    }
    navigation.current=(name,path)=>action(name,undefined,path);
    const offLocation=listen<[string,string]>('wifi-location',({payload:[source,path]})=>{
      if(alive&&source===label&&path.startsWith('/'))update.current(page.origin+path);
    });
    const off=listen<RequestEvent>('wifi-request',async({payload:[source,id,method,path,body]})=>{
      if(!alive||source!==label)return;
      const r=await page.request(method,path,body).catch(()=>({status:502,type:'text/plain',body:'Virtual request failed'}));
      // The bridge writes UTF-8. WebView2 otherwise guesses the encoding of inline HTML.
      const mime=/^text\//i.test(r.type)&&!/(?:^|;)\s*charset\s*=/i.test(r.type)
        ? r.type+'; charset=utf-8' : r.type;
      if(alive)await invoke('wifi_reply',{id,status:r.status,mime,body:r.body}).catch(e=>report(String(e)));
    });
    function align(){
      if(!alive)return;
      const r=ref.current!.getBoundingClientRect();
      if(r.width>1&&r.height>1){
        const bounds=[r.left,r.top,r.width,r.height].map(n=>Math.max(0,Math.round(n*devicePixelRatio)));
        if(!opened)action('open',bounds);
        else {
          if(last!==bounds.join())action('bounds',bounds);
          if(!visible)action('show');
        }
        visible=opened=true;last=bounds.join();
      }else if(visible){action('hide');visible=false;}
      frame=requestAnimationFrame(align);
    }
    Promise.all([off,offLocation]).then(align).catch(e=>report(String(e)));
    return ()=>{
      alive=false;cancelAnimationFrame(frame);
      navigation.current=null;
      void off.then(fn=>fn());
      void offLocation.then(fn=>fn());
      if(opened)action('close');
    };
  },[page,connected,navigation]);
  return <section className="wifi-live">
    {problem&&<small role="alert">{problem}</small>}
    <div ref={ref}>{!connected&&<p>Board disconnected. Reload to reconnect.</p>}</div>
  </section>;
}
