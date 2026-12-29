import {useEffect,useState} from 'react';
import {Eye,EyeOff,Power,Wifi,Globe} from 'lucide-react';
import {credentialError,routerDefaults,routerList,type RouterSettings} from '../preview/radio/router.ts';
import type {RadioNetwork} from '../preview/radio/radio.ts';
import type {Layout} from './bench.ts';

export function RouterInspector({id,air,layout,change,press}:{
  id:string;air:RadioNetwork;layout:Layout;change:(next:RouterSettings)=>void;
  press:(action:'reset'|'wps'|'wifi'|'power')=>void
}){
  const current=layout.parts[id].router??routerDefaults(id);
  const [ssid,name]=useState(current.ssid);
  const [password,pass]=useState(current.password);
  const [show,reveal]=useState(false);
  const [,refresh]=useState(0);
  useEffect(()=>{
    name(current.ssid);pass(current.password);reveal(false);
  },[id,current.ssid,current.password]);
  useEffect(()=>{
    const timer=window.setInterval(()=>refresh(i=>i+1),800);
    return ()=>window.clearInterval(timer);
  },[]);
  const state=air.routerStatus(id);
  const dirty=ssid!==current.ssid||password!==current.password;
  const taken=routerList(layout.parts).some(r=>r.key!==id&&r.ssid===ssid)
    ||[...air.devices.values()].some(d=>d.ap?.name===ssid);
  const error=credentialError(ssid,password)||(taken?'This SSID is already in use. Choose another name.':'');
  const waiting=[...air.devices.values()].filter(d=>d.join&&!d.ip);
  return <section className="router-options">
    <div className="part-actions">
      <button aria-pressed={current.power} onClick={()=>press('power')}><Power/>Power {current.power?'on':'off'}</button>
      <button aria-pressed={current.power&&current.wifi} disabled={!current.power} onClick={()=>press('wifi')}><Wifi/>Wi-Fi {current.power&&current.wifi?'on':'off'}</button>
    </div>
    <form autoComplete="off" onSubmit={e=>{
      e.preventDefault();
      if(dirty&&!error)change({...current,ssid,password});
    }}>
      <label>Network name (SSID)
        <input required autoComplete="off" spellCheck={false} maxLength={32} value={ssid} onChange={e=>name(e.target.value)}/>
      </label>
      <label>Wi-Fi password
        <input type={show?'text':'password'} maxLength={63} placeholder="Open network" autoComplete="new-password"
          spellCheck={false} value={password} onChange={e=>pass(e.target.value)}/>
      </label>
      <button type="button" className="router-eye" onClick={()=>reveal(!show)} aria-label={show?'Hide password':'Show password'}>{show?<EyeOff/>:<Eye/>}</button>
      <small>Use a test password. Projects save it as plain text.</small>
      {error&&<small role="alert">{error}</small>}
      <button className="open-sketch" disabled={!dirty||!!error}>Apply network settings</button>
    </form>
    <label className="router-internet"><input type="checkbox" checked={current.uplink}
      onChange={e=>change({...current,uplink:e.target.checked})}/>Use PC internet</label>
    <small><Globe size={14}/>{!current.power?'Powered off':!current.wifi?'Wi-Fi off':!state.gateway?'Network unavailable':
      state.uplink?'PC internet enabled':'Local network only'}</small>
    {state.gateway&&<p>Gateway · {state.gateway}</p>}
    <h2>Connections</h2>
    {state.preview&&<p>Web Preview · connected</p>}
    {state.devices.map(d=><p key={d.ip}>{d.label} · {d.ip}</p>)}
    {!state.devices.length&&!state.preview&&<p>No connected devices</p>}
    {waiting.map(d=><p key={d.key}>{d.label} · {air.stationHint(d)}</p>)}
    <small>Use this SSID and password in WiFi.begin() on the ESP32.</small>
    <div className="part-actions">
      <button disabled={!state.gateway||!current.password||state.wps} onClick={()=>press('wps')}>{state.wps?'Pairing…':'Start WPS'}</button>
      <button onClick={()=>press('reset')}>Reset</button>
    </div>
    <small>{state.wps?'Open Web Preview → Wi-Fi → Join via WPS within 2 minutes.':
      'Press WPS to pair Web Preview on a secured network. Hold 2 seconds to toggle Wi-Fi.'}</small>
  </section>;
}
