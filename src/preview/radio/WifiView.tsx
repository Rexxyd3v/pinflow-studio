import {useLayoutEffect,useRef,useState} from 'react';
import {invoke} from '@tauri-apps/api/core';
import {listen} from '@tauri-apps/api/event';
import type {WifiPage} from './wifiPage.ts';
import type {ResponseData} from './radio.ts';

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
    // Keep continuations private to this view. Each entry represents a route
    // already served by a sketch, never a guess based on a URL like /stream.
    const streams=new Map<string,()=>Promise<ResponseData>>();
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
      const token=path.split('?',1)[0];
      const next=method==='GET'?streams.get(token):undefined;
      const r:ResponseData=await (next?next():page.request(method,path,body))
        .catch(()=>({status:502,type:'text/plain',body:'Virtual request failed'}));
      if(!alive)return;
      let stream:string[]|undefined;
      if(!next&&method==='GET'&&r.multipart&&r.status===200){
        const url='/__pf_live/'+crypto.randomUUID();
        let read=page.openStream(r);
        let previous=r.continuation;
        if(streams.size>=8)streams.delete(streams.keys().next().value!);
        streams.set(url,async()=>{
          const image=read?.();
          if(image)return {status:200,type:'image/jpeg',body:image};
          // Changed camera source or sketch-generated pixels require firmware.
          const result=await page.request('GET',path,'',previous);
          previous=result.continuation;
          read=page.openStream(result);
          return result;
        });
        stream=[path,url];
      }
      // The bridge writes UTF-8. WebView2 otherwise guesses the encoding of inline HTML.
      const mime=/^text\//i.test(r.type)&&!/(?:^|;)\s*charset\s*=/i.test(r.type)
        ? r.type+'; charset=utf-8' : r.type;
      await invoke('wifi_reply',{id,status:r.status,mime,body:r.body,disposition:r.disposition,headers:r.headers,stream})
        .catch(e=>report(String(e)));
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
