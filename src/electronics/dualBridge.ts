import {pin,type Point} from '../circuit/bench.ts';
import type {Controls,Element,PowerReading} from './powerParts.ts';

type Bridge='tbBridge'|'lBridge';
function lines(kind:Bridge,key:string){
  const tb=kind==='tbBridge';
  const at=(s:string)=>pin(key,(tb?'TB ':'L298N ')+s);
  return {tb,at,vm:at(tb?'VM':'VS'),logic:at(tb?'VCC':'5V'),g:at('GND'),
    inputs:tb?['PWMA','AIN1','AIN2','PWMB','BIN1','BIN2']:['ENA','IN1','IN2','ENB','IN3','IN4'],
    out:(n:number)=>at(tb?['AO1','AO2','BO1','BO2'][n]:'OUT'+(n+1))};
}

export function stampBridge(kind:Bridge,key:string,p:Point,c:Controls,join:(a:string,b:string)=>void,
    supply:(a:string,b:string,v:number)=>void,add:(e:Element)=>void){
  const {tb,at,vm,logic,g,inputs,out}=lines(kind,key);
  function load(name:string,a:string,b:string,ohms:number,knee=0){
    add({key:key+name,a,b,kind:'load',ohms,knee});
  }
  if(tb){
    join(g,at('GND2'));join(g,at('GND3'));
    load(':standby',at('STBY'),g,200000);
  }else{
    if(c[key+':reg']){
      supply(logic,g,5);
      load(':regLoad',vm,g,280);
    }
    if(p.enableA!==false)join(logic,at('ENA'));
    if(p.enableB!==false)join(logic,at('ENB'));
  }
  load('',logic,g,tb?5500:220);
  load(':vm',vm,g,tb?25000:750);
  for(const name of inputs)load(':'+name,at(name),g,tb?200000:47000);
  for(let n=0;n<4;n++){
    const duty=c[key+':out'+n];
    if(duty===undefined||duty<0)continue; // high impedance when disabled
    // Average switching over the mechanical step. The bipolar bridge
    // dissipates more heat than the MOSFET output stage.
    load(':out'+n,out(n),duty?vm:g,tb?.25:1.25,duty?(duty-1)*(c[key+':rail']??0):0);
  }
}

export function readBridge(kind:Bridge,r:PowerReading,p:Point,next:Controls,diff:(a:string,b:string)=>number,
    pwm:(a:string,b:string)=>number|undefined,current:(id:string)=>number){
  const key=r.key,{tb,at,vm,logic,g,inputs}=lines(kind,key);
  const rail=r.volts=diff(vm,g),v=diff(logic,g);
  const reg=!tb&&p.regulator!==false;
  next[key+':reg']=Number(reg&&rail>=7&&rail<=12.05);
  const powered=v>=(tb?2.7:4.5)&&v<=5.55;
  const valid=rail>=(tb?2.5:4.5)&&rail<=(tb?13.5:35);
  function level(name:string){
    const pin=at(name),duty=pwm(pin,g);
    if(duty!==undefined)return duty;
    const value=diff(pin,g);
    return value<=(tb?.3*v:1.5)?0:value>=(tb?.7*v:2.3)&&value<=v+.4?1:NaN;
  }
  r.power=powered;r.indicatorMa=powered&&!tb?3:0;
  r.enabled=powered&&valid&&(!tb||level('STBY')===1);
  r.issue=reg&&!next[key+':reg']?'5V-EN needs 7–12 V on VS':!powered?'Check logic supply and ground':
    !valid?'Check motor supply':!r.enabled?'Standby · drive STBY high':'';
  r.channels=[];
  for(let i=0;i<2;i++){
    const [en,a,b]=inputs.slice(3*i,3*i+3).map(level);
    const good=[en,a,b].every(Number.isFinite);
    if(r.enabled&&!good)r.issue='Check input levels and shared ground';
    const enabled=r.enabled&&good;
    const drive=enabled?en*(a-b):0;
    const coast=!enabled||(!tb&&!en)||(tb&&!a&&!b&&en===1);
    r.channels.push(drive);
    for(let j=0;j<2;j++){
      const id=key+':out'+(i*2+j);
      const duty=next[id]=coast?-1:Math.max(0,j?-drive:drive);
      if(duty>0&&duty<1)next[key+':rail']=Math.round(rail*100)/100;
      if(duty)r.ma-=current(id);
      if(Math.abs(current(id))>(tb?1200:2000))r.issue='Channel '+(i?'B':'A')+' overloaded';
    }
  }
}
