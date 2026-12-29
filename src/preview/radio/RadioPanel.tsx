import {Wifi,LockKeyhole,Eye,EyeOff} from 'lucide-react';
import {wifiPage,hasPageScript,type WifiPage} from './wifiPage';
import {createElement,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {RadioNetwork,RadioDevice,ResponseData} from './radio';
import './radio.css';

type Navigate=(url:string,method?:string,body?:string)=>void;

// Convert only basic controls. Never mount firmware markup, scripts or remote resources.
function controls(html:string,base:string,go:Navigate){
  const template=document.createElement('template');
  template.innerHTML=html;
  const follow=(path:string,method='GET',data='')=>{
    try{
      const url=new URL(path,base);
      if(method==='GET'&&data)url.search=data;
      go(url.href,method,method==='POST'?data:'');
    }catch{go('');}
  };
  function render(n:Node,key:number,depth=0):ReactNode{
    if(n.nodeType===Node.TEXT_NODE)return n.textContent;
    if(!(n instanceof Element)||depth>20)return null;
    const tag=n.tagName.toLowerCase(),get=(name:string)=>n.getAttribute(name)??'';
    if(['script','style','template','title','iframe','object','svg'].includes(tag))return null;
    if(tag==='input'){
      const type=['number','range','text','submit','hidden'].includes(get('type'))?get('type'):'text';
      return <input key={key} type={type} name={get('name')} min={get('min')} max={get('max')} step={get('step')}
        placeholder={get('placeholder')} defaultValue={get('value')}/>;
    }
    const children=Array.from(n.childNodes,(child,i)=>render(child,i,depth+1));
    if(tag==='a')return <button type="button" key={key} onClick={()=>follow(get('href'))}>{children}</button>;
    if(tag==='button')return <button key={key} name={get('name')} value={get('value')}>{children}</button>;
    if(tag==='form')return <form key={key} onSubmit={e=>{
      e.preventDefault();
      const params=new URLSearchParams();
      const submitter=(e.nativeEvent as SubmitEvent).submitter;
      for(const [name,value] of new FormData(e.currentTarget,submitter))params.append(name,String(value));
      follow(get('action'),get('method').toUpperCase()==='POST'?'POST':'GET',params.toString());
    }}>{children}</form>;
    if(tag==='br')return <br key={key}/>;
    return createElement(['h1','h2','h3','p','label','b','strong','div','pre'].includes(tag)?tag:'span',{key},children);
  }
  return Array.from(template.content.childNodes,(n,i)=>render(n,i));
}

export function NetworkRow({air,network,changed}:{air:RadioNetwork;network:RadioNetwork['wifiNetworks'][number];changed:()=>void}){
  const [open,expand]=useState(false);
  const [failed,fail]=useState(false);
  const [visible,reveal]=useState(false);
  function reset(){
    expand(false);reveal(false);fail(false);
  }
  return <div className="wifi-network">
    <div className="radio-row">
      <Wifi aria-hidden/>
      <div style={{flex:1,minWidth:0}}><b>{network.name}</b>
        <div>{network.connected?'Connected · '+network.clientIP:network.secured?'Secured':'Open network'}</div>
      </div>
      {network.secured&&<LockKeyhole aria-label="Password required"/>}
      {network.wps&&!network.connected&&<button onClick={()=>{if(air.joinWps(network.name)){reset();changed();}}}>Join via WPS</button>}
      {network.connected?<button onClick={()=>{air.disconnectWifi();reset();changed()}}>Disconnect</button>:
        <button onClick={()=>{
          if(open)reset();
          else if(network.secured)expand(true);
          else if(air.connectWifi(network.name,''))changed();
        }}>{open?'Cancel':'Connect'}</button>}
    </div>
    {open&&!network.connected&&<form autoComplete="off" onSubmit={e=>{
      e.preventDefault();
      const field=e.currentTarget.elements.namedItem('key') as HTMLInputElement;
      if(!air.connectWifi(network.name,field.value)){
        fail(true);field.focus();field.select();return;
      }
      field.value='';reset();changed();
    }}>
      <input type={visible?'text':'password'} name="key" aria-label="Wi-Fi password" required
        autoFocus autoComplete="new-password" maxLength={63} placeholder="Wi-Fi password"
        aria-invalid={failed} onChange={()=>fail(false)}/>
      <button type="button" aria-label={visible?'Hide password':'Show password'} onClick={()=>reveal(!visible)}>{visible?<EyeOff/>:<Eye/>}</button>
      <button>Join</button>
      {failed&&<span role="alert">Incorrect password. Try again.</span>}
    </form>}
  </div>;
}

export function chooseHtml(air:RadioNetwork,url:string,open:(page:WifiPage)=>void,report:(s:string)=>void){
  const input=document.createElement('input');
  input.type='file';input.accept='.html,.htm';
  const source=[...air.devices.values()].find(d=>d.addresses.includes(new URL(url).hostname));
  input.onchange=async()=>{
    const file=input.files?.[0];
    if(!file)return;
    report('');
    try{
      if(file.size>1024*1024)throw new Error('Choose an HTML file up to 1 MiB.');
      const page=wifiPage(air,url,{status:200,type:'text/html',body:await file.text()},file.name);
      if(!source||air.devices.get(source.key)!==source||!page.active())throw new Error('Server disconnected.');
      open(page);
    }catch(e){report(String(e));}
  };
  input.click();
}

export function WifiPanel({air,open}:{air:RadioNetwork;open:(url:string,page?:WifiPage)=>void}){
  const [address,setAddress]=useState(''),[method,setMethod]=useState('GET'),[body,setBody]=useState('');
  const [response,setResponse]=useState<(ResponseData&{url:string;id:number})>();
  const [busy,setBusy]=useState(false);
  const [,refresh]=useState(0);
  const [problem,report]=useState('');
  const sequence=useRef(0);
  function openHtml(url:string){
    chooseHtml(air,url,page=>open(page.origin+page.path,page),report);
  }
  const go:Navigate=async(url,verb='GET',payload='')=>{
    const id=++sequence.current;report('');
    setAddress(url);setMethod(verb);setBody(payload);setBusy(true);
    const result=await air.request(url,verb,payload);
    if(id!==sequence.current)return;
    setBusy(false);
    if(hasPageScript(result)){
      try{open(url,wifiPage(air,url,result));}catch(e){report(String(e));}
      return;
    }
    setResponse({...result,url,id});
  };
  const page=useMemo(()=>response&&/^text\/html\b/i.test(response.type)?
    controls(response.body,response.url,go):null,[response,air]);
  const urls=air.urls(),networks=air.wifiNetworks;
  const pairing=networks.some(n=>n.wps);
  useEffect(()=>{
    if(!pairing)return;
    const t=window.setInterval(()=>refresh(n=>n+1),1000);
    return ()=>window.clearInterval(t);
  },[pairing]);
  const joined=networks.some(n=>n.connected);
  function changed(){
    ++sequence.current;setBusy(false);setResponse(undefined);report('');
    setAddress('');setBody('');setMethod('GET');refresh(n=>n+1);
  }
  if(!air.wifiEnabled)return <div className="radio-panel"><button className="enable-radio" onClick={()=>{air.setWifiEnabled(true);changed()}}>Turn on Wi-Fi</button></div>;
  return <div className="radio-panel">
    <strong>Virtual Wi-Fi</strong>
    <p>{networks.length?'Use the credentials on the router or in the access point sketch.':air.hasRouter?'Check router power and Wi-Fi.':'Waiting for WiFi.softAP() or WiFi.begin("PinFlow").'}</p>
    {networks.map(n=><NetworkRow key={n.name+n.gateway} air={air} network={n} changed={changed}/>)}
    {[...air.devices.values()].map(d=><div key={d.key} className="radio-node">
      <b>{d.label}</b>
      {d.ap&&<div>AP · {d.ap.name} · {d.ap.prefix}1</div>}
      {d.join&&<div>{d.join.name} · {air.stationHint(d)}</div>}
      {!d.ap&&!d.join&&<div>Offline</div>}
    </div>)}
    {urls.map(s=><div className="radio-row" key={s.url}>
      <button className="endpoint" onClick={()=>open(s.url)}>Open {s.url}</button>
      <button className="endpoint" title={'Open a local HTML controller for '+s.label} onClick={()=>openHtml(s.url)}>Open HTML</button>
    </div>)}
    {problem&&<small role="alert">{problem}</small>}
    {joined&&<form onSubmit={e=>{e.preventDefault();go(address||urls[0]?.url,method,body)}}>
      <select aria-label="HTTP method" value={method} onChange={e=>setMethod(e.target.value)}><option>GET</option><option>POST</option></select>
      <input aria-label="Virtual URL" placeholder={urls[0]?.url||'http://192.168.4.1/'} value={address} onChange={e=>setAddress(e.target.value)}/>
      <button disabled={busy||(!address&&!urls.length)}>{busy?'Waiting…':'Send'}</button>
      {method==='POST'&&<textarea aria-label="POST body" placeholder="Form data or raw text" value={body} onChange={e=>setBody(e.target.value)}/>}
    </form>}
    {joined&&response&&<section key={response.id}>
      <p>HTTP {response.status} · {response.type} · {response.url}</p>
      {page?<div className="radio-page">{page}</div>:<pre>{response.body}</pre>}
      {page&&<details><summary>Response source</summary><pre>{response.body}</pre></details>}
    </section>}
  </div>;
}

function Classic({air,d}:{air:RadioNetwork;d:RadioDevice}){
  const [message,setMessage]=useState(''),[ending,setEnding]=useState('\n');
  const own=d.peer==='@phone';
  return <>
    <div className="radio-row"><b>{d.classic}</b>
      <button disabled={d.master||!!d.peer&&!own} onClick={()=>air.classicLink(d)}>
        {own?'Disconnect':d.peer?'Linked to '+air.devices.get(d.peer)?.label:d.master?'Controller':'Connect'}</button>
    </div>
    <pre ref={node=>{if(node)node.scrollTop=node.scrollHeight}}>{d.terminal||'No messages yet'}</pre>
    <form onSubmit={e=>{e.preventDefault();if(air.write(d,message+ending))setMessage('')}}>
      <input aria-label="Bluetooth message" placeholder="Message" value={message} maxLength={900} onChange={e=>setMessage(e.target.value)}/>
      <select aria-label="Line ending" value={ending} onChange={e=>setEnding(e.target.value)}>
        <option value={'\n'}>LF</option><option value={'\r\n'}>CRLF</option><option value="">None</option>
      </select>
      <button disabled={!own||!(message+ending)}>Send</button>
    </form>
  </>;
}

function Ble({air,d}:{air:RadioNetwork;d:RadioDevice}){
  const [,refresh]=useState(0);
  return <>
    <div className="radio-row"><b>{d.ble}</b>
      <button onClick={()=>{air.bleLink(d);refresh(n=>n+1)}}>{d.connected?'Disconnect':'Connect'}</button>
    </div>
    {d.connected&&[...d.chars].map(([id,c])=><section key={id}>
      <p>Service {c.service} · Characteristic {c.uuid}</p>
      <div className="radio-row">
        {!!(c.flags&1)&&<button onClick={()=>air.access(d,id)}>Read</button>}
        {!!(c.flags&4)&&<button aria-pressed={c.subscribed} onClick={()=>{c.subscribed=!c.subscribed;refresh(n=>n+1)}}>{c.subscribed?'Unsubscribe':'Subscribe'}</button>}
        <output>{c.value}</output>
      </div>
      {!!(c.flags&10)&&<form onSubmit={e=>{
        e.preventDefault();
        if(air.access(d,id,String(new FormData(e.currentTarget).get('message'))))e.currentTarget.reset();
      }}>
        <input aria-label="BLE value" name="message" maxLength={900} placeholder="Text value"/><button>Write</button>
      </form>}
    </section>)}
    {(d.connected||d.notifications)&&<>
      <div className="terminal-head">Terminal<button disabled={!d.notifications} onClick={()=>{d.notifications=''}}>Clear</button></div>
      <pre className="ble-log" role="log" aria-label="BLE messages" ref={el=>{if(el)el.scrollTop=el.scrollHeight}}>{d.notifications||'Waiting for messages…'}</pre>
    </>}
  </>;
}

export function BluetoothPanel({air,ble}:{air:RadioNetwork;ble:boolean}){
  const [,refresh]=useState(0);
  if(!air.bluetoothEnabled)return <div className="radio-panel">
    <button className="enable-radio" onClick={()=>{air.setBluetoothEnabled(true);refresh(n=>n+1)}}>Turn on Bluetooth</button>
  </div>;
  const devices=[...air.devices.values()].filter(d=>ble?d.ble&&(d.advertising||d.connected):d.classic);
  return <div className="radio-panel">
    <strong>{ble?'Bluetooth Low Energy':'Bluetooth Classic'}</strong>
    <p>{devices.length?'Available devices in this circuit':ble?'Waiting for a BLE server to advertise.':'Waiting for BluetoothSerial.begin() on an ESP32.'}</p>
    {devices.map(d=><div className="radio-node" key={d.key}><p>{d.label}</p>
      {ble?<Ble air={air} d={d}/>:<Classic air={air} d={d}/>}
    </div>)}
  </div>;
}
