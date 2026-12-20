import {compileEsp,type Task,type Value} from './espLanguage.ts';
import {EspLcd,lcdHelper} from '../../electronics/lcd.ts';
import {solveDC} from '../../electronics/dc.ts';
import {wifiPins,espPins} from './espPins.ts';
import {echoDuration} from '../../electronics/digital.ts';
import {kindOf,type Layout} from '../../circuit/bench.ts';
import type {EspDrive} from './espDrive.ts';
export {withDrive,type EspDrive} from './espDrive.ts';
import type {BenchFeedback} from './espFirmware.ts';

const common={LED_BUILTIN:2,BUILTIN_LED:2,LED_BUILTIN_AUX:16,SDA:4,SCL:5,
  HIGH:1,LOW:0,true:1,false:0,INPUT:0,OUTPUT:1,INPUT_PULLUP:2,INPUT_PULLDOWN_16:4,OUTPUT_OPEN_DRAIN:3,
  RISING:1,FALLING:2,CHANGE:3,PI:Math.PI,TWO_PI:2*Math.PI,DEC:10,HEX:16,OCT:8,BIN:2,MSBFIRST:1,LSBFIRST:0};
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n));
function fail(msg:string):never{throw new Error('ESP preview · '+msg);}
function format(value:Value='',base?:number){
  if(Array.isArray(value))return new TextDecoder().decode(Uint8Array.from(value.slice(0,value.includes(0)?value.indexOf(0):value.length).map(Number)));
  if(typeof value==='string')return value;
  if(base===undefined)return String(value);
  if(Number.isInteger(value)&&[2,8,10,16].includes(base))return value.toString(base).toUpperCase();
  return value.toFixed(clamp(base,0,9));
}

export function espSketch(source:string,key:string){
  const kind=kindOf(key);
  if(kind!=='espDev'&&kind!=='nodeMcu'&&kind!=='nodeWifi')fail('Expected an ESP board.');
  const wifi=kind==='nodeWifi';
  const pins=espPins(kind);
  const defaults={key,sda:wifi?4:21,scl:wifi?5:22};
  const constants:Record<string,number>=wifi?{...common,...wifiPins,ESP8266:1,ARDUINO_ARCH_ESP8266:1}:{...common,ESP32:1,ARDUINO_ARCH_ESP32:1,SDA:21,SCL:22,ADC_0db:0,ADC_2_5db:1,ADC_6db:2,ADC_11db:3,ADC_12db:3,INPUT_PULLDOWN:8,TX:1,RX:3,A0:36};
  if(!wifi)['C','Cs','D','Eb','E','F','Fs','G','Gs','A','Bb','B'].forEach((note,i)=>constants['NOTE_'+note]=i);
  if(!wifi)for(const p of pins)if(p.gpio!==undefined)constants['GPIO_NUM_'+p.gpio]=p.gpio;
  source=source.replaceAll('\r\n','\n');
  const generated=source.includes(lcdHelper.trim());
  if(generated)source=source.replace(lcdHelper.trim(),'uint8_t pfLight=8;').replace(/pfPort\(0\)/g,'pfPort(pfLight)');
  const compile=compileEsp(source,constants,call);
  const channels=new Map<number,{hz:number;bits:number;duty:number}>();
  const inverted=new Set<number>();
  const fades=new Map<number,{from:number;to:number;start:number;duration:number;done?:string}>();
  const routes=new Map<number,number>();
  let adcBits=wifi?10:12;
  const rx:number[]=[],tx:number[]=[];
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  let baud=0,timeout=1000,now=0,epoch=0,wait=0,frame=false,loader=false,started=false;
  const attenuations=new Map<number,number>();
  let adcMax=3.3;
  const adcRanges=[.95,1.25,1.75,3.3];
  const frequencies=new Map<number,number>(),ranges=new Map<number,number>();
  let frequency=1000,range=255,us=0;
  let layout:Layout,pressed:ReadonlySet<string>,feedback:BenchFeedback|undefined;
  let result:ReturnType<typeof solveDC>|undefined;
  let gpio:EspDrive['gpio']={},bus={...defaults},drive:EspDrive={...bus,gpio:{}};
  const screens=new Map<string,{address:number;control:number;entry:number;light:number}>();
  let wireClock=100000,wireTimeout=50,wireEnabled=true;
  let lcd=new EspLcd(),wireAddress=-1,wireData:number[]=[],wireRead:number[]=[];
  let pwm:Record<number,number>={},tones:Record<number,{hz:number;duty:number}>={},servoPulseUs:Record<number,number>={};
  const ends=new Map<number,number>(),rise=new Map<number,number>(),triggers=new Map<number,number>();
  const outputs=new Set<number>(),openDrain=new Set<number>();
  const servos=new Map<string,{pin:number;lo:number;hi:number}>();
  const interrupts=new Map<number,{mode:number;fn:string;high:boolean}>();
  const echoes=new Map<number,{start:number;end:number;raised:boolean}>();
  const previousRise=new Map<number,number>();
  const manual=new Map<number,{width:number;until:number}>();
  let enabled=true,atLoopEnd=false;
  let seed=1;
  let program=compile.run();
  function reset(){
    gpio={};bus={...defaults};pwm={};tones={};servoPulseUs={};lcd=new EspLcd();
    echoes.clear();manual.clear();previousRise.clear();outputs.clear();openDrain.clear();ends.clear();rise.clear();triggers.clear();servos.clear();
    frequencies.clear();ranges.clear();attenuations.clear();adcMax=3.3;
    inverted.clear();fades.clear();channels.clear();routes.clear();adcBits=wifi?10:12;
    screens.clear();wireAddress=-1;wireData=[];wireRead=[];wireEnabled=true;wireClock=100000;wireTimeout=50;
    baud=wait=us=rx.length=0;decoder.decode();timeout=frequency=1000;range=255;
    started=loader=atLoopEnd=false;seed=1;interrupts.clear();enabled=true;program=compile.run();result=undefined;
  }
  function circuit(){
    if(!result){
      const active={...layout,parts:{...layout.parts,[key]:{...layout.parts[key],gpio}}};
      result=solveDC(active,0,0,feedback?.failed,lcd.network.frames(),pressed,feedback?.distances,feedback?.charge,undefined,bus);
      lcd.network.update(result.bus);
    }
    return result;
  }
  function board(){return circuit().esp.find(r=>r.key===key)??fail('Place the matching NodeMCU in Circuit.');}
  function pin(n:number,input=false){
    const p=pins.find(p=>p.gpio===n);
    if(!p)fail('GPIO'+n+' is unavailable or reserved for flash.');
    if(wifi&&n===17)fail('A0 is analog input only.');
    if(p.inputOnly&&!input)fail('GPIO'+n+' is input only.');
    return n;
  }
  function applyChannel(channel:number){
    const timer=channels.get(channel);
    if(!timer)fail('Configure an LEDC channel first.');
    const {hz,bits,duty}=timer;
    const raw=duty>=2**bits-1?1:clamp(duty/2**bits,0,1);
    for(const [n,index] of routes){
      if(index!==channel)continue;
      const ratio=inverted.has(n)?1-raw:raw;
      clearWave(n);outputs.add(n);
      gpio[n]=ratio?'high':'low';pwm[n]=ratio;
      if(ratio>0&&ratio<1)tones[n]={hz,duty:ratio};
      const width=1e6*ratio/hz;
      if(hz>=34&&hz<=66&&width>=480&&width<=2520)servoPulseUs[n]=width;
    }
  }
  function updateAnalog(n:number){
    const duty=pwm[n],hz=frequencies.get(n)??frequency;
    if(duty===undefined)return;
    delete servoPulseUs[n];
    if(duty>0&&duty<1){
      tones[n]={hz,duty};
      const width=1e6*duty/hz;
      if(hz>=34&&hz<=66&&width>=480&&width<=2520)servoPulseUs[n]=width;
    }
  }
  function clearWave(n:number){
    delete pwm[n];delete tones[n];delete servoPulseUs[n];ends.delete(n);result=undefined;
  }
  function edge(n:number,high:boolean){
    const irq=interrupts.get(n);
    if(!irq||high===irq.high)return;
    irq.high=high;
    if(!enabled||!(irq.mode&(high?1:2)))return;
    callback(irq.fn);
  }
  function callback(fn:string){
    const handler=compile.interrupt(fn);
    let budget=128;
    while(!handler.next().done)if(frame||!--budget)fail('Interrupt handler must be short and cannot wait.');
  }
  let handlingEcho=false;
  function flushEcho(){
    if(handlingEcho||!echoes.size)return;
    const current=us;
    handlingEcho=true;
    try{
      for(const [n,e] of echoes){
        if(!circuit().digital.sonar.some(s=>s.echo===n)){echoes.delete(n);continue;}
        if(!e.raised&&current>=e.start){us=e.start;e.raised=true;edge(n,true);}
        if(current>=e.end){us=e.end;echoes.delete(n);edge(n,false);}
      }
    }finally{us=current;handlingEcho=false;}
  }
  function write(n:number,high:boolean){
    pin(n);
    if(!outputs.has(n))fail('Set GPIO'+n+' to OUTPUT first.');
    clearWave(n);
    const wasHigh=gpio[n]==='high';
    if(high&&openDrain.has(n))delete gpio[n];else gpio[n]=high?'high':'low';
    if(high&&!wasHigh){
      previousRise.set(n,rise.get(n)??-Infinity);
      rise.set(n,us);
    }
    if(!high&&wasHigh){
      const start=rise.get(n)??us,width=us-start,period=start-(previousRise.get(n)??-Infinity);
      if(width>=480&&width<=2520&&period>=15000&&period<=30000)manual.set(n,{width,until:us+65000});
      else manual.delete(n);
      if(width>=10){
        triggers.set(n,us);
        if(Object.keys(layout.parts).some(k=>k.startsWith('sonar')&&!layout.parts[k].hidden)){
          for(const s of circuit().digital.sonar)if(s.trig===n){
            const duration=echoDuration(s.distance)/16;
            if(duration)echoes.set(s.echo,{start:us+200,end:us+200+duration,raised:false});
            else echoes.delete(s.echo);
          }
        }
      }
    }
  }
  function serial(data:Uint8Array){
    if(!baud)return 0;
    if(tx.length+data.length>16384)fail('Too much serial output. Add a delay.');
    tx.push(...data);return data.length;
  }
  function enqueue(bytes:Uint8Array){if(baud)rx.push(...bytes.subarray(0,4096-rx.length));}
  function* pause(ms:number):Task<number>{
    wait=now+Math.max(0,ms);frame=true;yield;
    return 0;
  }
  function* call(name:string,args:Value[]):Task<Value>{
    const [a,b,c,d,e]=args.map(Number);
    const [obj,method]=name.split('.');
    if(obj.startsWith('@Servo:')){
      const old=servos.get(obj);
      if(method==='setPeriodHertz'&&a===50)return 0;
      if(method==='attached')return +!!old;
      if(method==='attach'||method==='detach'){
        if(old){clearWave(old.pin);delete gpio[old.pin];servos.delete(obj);}
        if(method==='detach')return 0;
        const n=pin(a),lo=b||(wifi?1000:544),hi=c||(wifi?2000:2400);
        if(lo<400||hi>2600||lo>=hi)fail('Invalid servo endpoints.');
        clearWave(n);outputs.delete(n);gpio[n]='low';servos.set(obj,{pin:n,lo,hi});
        servoPulseUs[n]=clamp(d||1500,lo,hi);
        return 1;
      }
      if(!old)return 0;
      const {pin:n,lo,hi}=old;
      if(method==='read')return Math.round(((servoPulseUs[n]??1500)-lo)*180/(hi-lo));
      if(method==='readMicroseconds')return servoPulseUs[n]??0;
      if(method==='write'||method==='writeMicroseconds'){
        servoPulseUs[n]=method==='write'&&a<200?lo+Math.round(clamp(a,0,180)*(hi-lo)/180):clamp(a,lo,hi);
        return 0;
      }
    }
    if(obj.startsWith('@LiquidCrystal_I2C:')){
      circuit();
      const commands:Record<string,number>={clear:1,home:2,scrollDisplayLeft:24,scrollDisplayRight:28};
      const flags:Record<string,number>={display:4,noDisplay:-4,cursor:2,noCursor:-2,blink:1,noBlink:-1};
      const entry:Record<string,number>={leftToRight:2,rightToLeft:-2,autoscroll:1,noAutoscroll:-1};
      const screen=screens.get(obj)??{address:a,control:12,entry:6,light:8};
      lcd.address=screen.address;lcd.light=screen.light;
      if(method==='constructor'){
        if(b!==16||c!==2)fail('Use a 16×2 LCD.');
        screens.set(obj,screen);
      }else if(method==='init'||method==='begin'){
        screen.control=12;screen.entry=6;lcd.init(screen.address);
      }else if(Object.hasOwn(flags,method)||Object.hasOwn(entry,method)){
        const key=Object.hasOwn(flags,method)?'control':'entry';
        const bit=(key==='control'?flags:entry)[method];
        screen[key]=bit>0?screen[key]|bit:screen[key]&~(-bit);
        lcd.send(screen[key]);
      }else if(method==='command')lcd.send(a);
      else if(method==='setCursor')lcd.cursor(a,b);
      else if(method==='print'||method==='println')lcd.print(format(args[0],b));
      else if(method==='write')lcd.send(a,1);
      else if(method==='createChar'){
        const rows=args[1];
        if(!Array.isArray(rows)||rows.length!==8)fail('Expected eight glyph rows.');
        lcd.send(64|((a&7)<<3));
        for(const row of rows)lcd.send(Number(row)&31,1);
      }else if(method==='backlight'||method==='noBacklight'||method==='setBacklight')lcd.backlight(method==='backlight'||method==='setBacklight'&&!!a);
      else if(Object.hasOwn(commands,method))lcd.send(commands[method]);
      else fail('Unsupported LCD method '+method);
      screen.light=lcd.light;
      return 0;
    }
    if(generated&&name.startsWith('pf')){
      circuit();
      if(name==='pfLcdBegin'){lcd.init(0x27);return 0;}
      if(name==='pfLcdPrint'){lcd.cursor(b,a);lcd.print(String(args[2]).slice(0,16-b));return 0;}
      if(name==='pfSend'){lcd.send(a,b);return 0;}
      if(name==='pfPort'){lcd.backlight(!!a);return 0;}
    }
    if(!wifi&&name.startsWith('ledc')){
      const legacy=name.endsWith('Pin')||name==='ledcSetup';
      const byChannel=name==='ledcWriteChannel'||name==='ledcSetup'||!routes.has(a)&&channels.has(a)&&![ 'ledcAttach','ledcAttachChannel'].includes(name);
      const channel=name==='ledcAttachPin'?b:byChannel?a:routes.get(a);
      if(name==='ledcAttach'||name==='ledcAttachChannel'||name==='ledcSetup'){
        if(!legacy)pin(a);
        const id=legacy?a:name==='ledcAttachChannel'?d:Array.from({length:16},(_,i)=>i).find(i=>!channels.has(i));
        if(id===undefined||id<0||id>15||b<=0||c<1||c>20)return 0;
        if(!legacy)routes.set(a,id);
        fades.delete(id);
        channels.set(id,{hz:b,bits:c,duty:0});applyChannel(id);
        return legacy?b:1;
      }
      if(channel===undefined)return 0;
      const timer=channels.get(channel);
      if(!timer)return 0;
      switch(name){
        case 'ledcAttachPin':routes.set(pin(a),channel);break;
        case 'ledcDetachPin':case 'ledcDetach':
          inverted.delete(a);routes.delete(a);clearWave(a);delete gpio[a];outputs.delete(a);
          if(![...routes.values()].includes(channel)){channels.delete(channel);fades.delete(channel);}
          return 1;
        case 'ledcOutputInvert':if(b)inverted.add(a);else inverted.delete(a);break;
        case 'ledcFade':case 'ledcFadeWithInterrupt':{
          const done=args[4];
          if(d<=0||b<0||c<0||Math.max(b,c)>=2**timer.bits)return 0;
          if(name==='ledcFadeWithInterrupt'&&typeof done!=='string')fail('Expected fade callback.');
          timer.duty=b;
          fades.set(channel,{from:b,to:c,start:now,duration:d,done:typeof done==='string'?done:undefined});
          break;
        }
        case 'ledcWriteNote':
          if(b<0||b>11||c<0||c>8)return 0;
          fades.delete(channel);
          timer.hz=Math.round(440*2**((c*12+b-57)/12));
          timer.duty=2**(timer.bits-1);
          applyChannel(channel);return timer.hz;
        case 'ledcWrite':case 'ledcWriteChannel':fades.delete(channel);timer.duty=b;break;
        case 'ledcRead':return timer.duty;
        case 'ledcReadFreq':return timer.hz;
        case 'ledcWriteTone':fades.delete(channel);if(b)timer.hz=b;timer.duty=b?2**(timer.bits-1):0;break;
        case 'ledcChangeFrequency':if(b<=0||c<1||c>20)return 0;timer.bits=c;timer.hz=b;break;
        default:fail('Unsupported LEDC function '+name);
      }
      applyChannel(channel);return name==='ledcWriteTone'||name==='ledcChangeFrequency'?b:1;
    }
    switch(name){
      case '@frame':atLoopEnd=true;yield* pause(0);atLoopEnd=false;return 0;
      case 'yield':return yield* pause(0);
      case 'millis':return (now-epoch)>>>0;
      case 'micros':return us>>>0;
      case 'delay':return yield* pause(a);
      case 'delayMicroseconds':
        us+=Math.max(0,a);flushEcho();
        if(a>=1000)return yield* pause(a/1000);
        return 0;
      case 'digitalPinToInterrupt':return pin(a,true);
      case 'interrupts':enabled=true;return 0;
      case 'noInterrupts':enabled=false;return 0;
      case 'detachInterrupt':interrupts.delete(pin(a,true));return 0;
      case 'attachInterrupt':{
        if((pin(a,true)===16&&wifi)||typeof args[1]!=='string'||![1,2,3].includes(c))fail('Invalid interrupt pin, function or edge.');
        const high=board().contacts.find(p=>p.gpio===a)?.logic==='HIGH';
        interrupts.set(a,{mode:c,fn:args[1],high});return 0;
      }
      case 'pinMode':
        pin(a,b===0);manual.delete(a);rise.delete(a);clearWave(a);outputs.delete(a);openDrain.delete(a);
        if(b===0)delete gpio[a];
        else if(b===1||b===3){outputs.add(a);gpio[a]='low';if(b===3)openDrain.add(a);}
        else if(b===2&&(!wifi||a!==16))gpio[a]='up';
        else if((wifi&&b===4&&a===16)||(!wifi&&b===8))gpio[a]='down';
        else fail('Unsupported pull mode on GPIO'+a);
        return 0;
      case 'digitalWrite':write(a,!!b);return 0;
      case 'analogSetAttenuation':case 'analogSetPinAttenuation':{
        const local=name==='analogSetPinAttenuation',max=adcRanges[local?b:a];
        if(wifi||!max)fail('Invalid ESP32 ADC attenuation.');
        if(local){
          if(!pins.some(p=>p.gpio===a&&p.adc))fail('GPIO'+a+' has no ADC.');
          attenuations.set(a,max);
        }else{adcMax=max;attenuations.clear();}
        return 0;
      }
      case 'analogSetWidth':
      case 'analogReadResolution':
        if(wifi||a<1||a>16)fail('Unsupported ADC resolution.');
        adcBits=a;return 0;
      case 'analogReadMilliVolts':case 'analogRead':case 'digitalRead':{
        if(name!=='digitalRead'&&!pins.some(p=>p.gpio===a&&p.adc))fail(wifi?'Use A0 for analogRead.':'GPIO'+a+' has no ADC.');
        if(name==='digitalRead'){
          pin(a,true);
          if(circuit().digital.sonar.some(s=>s.echo===a))return Number(!!echoes.get(a)?.raised);
        }
        const contact=board().contacts.find(p=>p.gpio===a)!;
        if(contact.issue)fail(contact.issue);
        if(contact.v===undefined)fail(contact.name+' is floating. Check the wiring and common ground.');
        const fullScale=wifi?3.2:attenuations.get(a)??adcMax;
        const mv=Math.round(clamp(contact.v,0,fullScale)*1000);
        if(name==='analogReadMilliVolts')return mv;
        if(name==='analogRead')return Math.round(mv/(1000*fullScale)*(2**adcBits-1));
        if(contact.logic==='Undefined')fail(contact.name+' is between logic thresholds.');
        return +(contact.logic==='HIGH');
      }
      case 'analogWriteFrequency':
        pin(a);frequencies.set(a,clamp(b,1,1000000));
        updateAnalog(a);
        return 0;
      case 'analogWriteFreq':
        frequency=clamp(a,1,40000);
        for(const n of Object.keys(pwm).map(Number))updateAnalog(n);
        return 0;
      case 'analogWriteResolution':case 'analogWriteRange':{
        const next=name==='analogWriteRange'?a:2**(args.length===2?b:a)-1;
        if(!Number.isInteger(next)||next<1||next>65535)fail('Invalid PWM range.');
        if(args.length===2){pin(a);ranges.set(a,next);}
        else range=next;
        return 0;
      }
      case 'analogWrite':case 'tone':case 'noTone':{
        pin(a);clearWave(a);outputs.add(a);gpio[a]='low';
        if(name==='analogWrite'){
          const duty=pwm[a]=clamp(b/(ranges.get(a)??range),0,1);
          if(duty>0)gpio[a]='high';
          updateAnalog(a);
        }else if(name==='tone'&&b>0){
          tones[a]={hz:b,duty:.5};
          if(c>0)ends.set(a,now+c);
        }
        return 0;
      }
      case 'pulseIn':case 'pulseInLong':{
        pin(a,true);
        const sensor=circuit().digital.sonar.find(s=>s.echo===a);
        const stamp=sensor&&triggers.get(sensor.trig);
        if(sensor)triggers.delete(sensor.trig);
        const width=sensor&&stamp!==undefined&&us-stamp<=40000&&b?echoDuration(sensor.distance)/16:0;
        const max=args.length>2?c:1000000;
        const valid=width>0&&width+200<=max;
        const duration=valid?width+200:max;
        us+=duration;flushEcho();
        if(duration>=25000)yield* pause(duration/1000);
        return valid?width:0;
      }
      case 'Wire.end':wireEnabled=false;wireAddress=-1;wireRead=[];wireData=[];return 1;
      case 'Wire.setPins':
      case 'Wire.begin':
        if(name==='Wire.begin')wireEnabled=true;
        if(c>0)wireClock=c;
        bus.sda=pin(args.length>=2?a:bus.sda);bus.scl=pin(args.length>=2?b:bus.scl);
        if(bus.sda===bus.scl)fail('SDA and SCL need different pins.');
        result=undefined;return 1;
      case 'Wire.setClock':if(a<=0)return 0;wireClock=a;return 1;
      case 'Wire.getClock':return wireClock;
      case 'Wire.setTimeOut':wireTimeout=clamp(a,0,65535);return 0;
      case 'Wire.getTimeOut':return wireTimeout;
      case 'Wire.beginTransmission':wireAddress=a;wireData=[];return 0;
      case 'Wire.write':{
        const data=Array.isArray(args[0])?args[0].map(Number):typeof args[0]==='string'?[...encoder.encode(args[0])]:[a];
        const count=Math.min(128-wireData.length,args.length>1?Math.max(0,b):data.length,data.length);
        for(const v of data.slice(0,count))wireData.push(v&255);
        return count;
      }
      case 'Wire.endTransmission':{
        circuit();const ok=wireEnabled&&lcd.network.connect(wireAddress);
        if(ok)for(const value of wireData)lcd.network.write(value);
        lcd.network.stop();wireAddress=-1;wireData=[];
        return ok?0:2;
      }
      case 'Wire.requestFrom':
        circuit();wireRead=wireEnabled&&lcd.network.connect(a)?Array(clamp(b|0,0,128)).fill(lcd.network.read()):[];
        lcd.network.stop();return wireRead.length;
      case 'Wire.available':return wireRead.length;
      case 'Wire.read':return wireRead.shift()??-1;
      case 'Serial.begin':baud=a;return 0;
      case 'Serial.end':baud=rx.length=0;return 0;
      case 'Serial.flush':return 0;
      case 'Serial.getTimeout':return timeout;
      case 'Serial.find':case 'Serial.findUntil':{
        const stop=method==='findUntil'?String(args[1]??''):'';
        const needle=String(args[0]),deadline=now+timeout;
        let tail='';
        while(rx.length||now<deadline){
          if(!rx.length){yield* pause(0);continue;}
          tail=(tail+String.fromCharCode(rx.shift()!)).slice(-Math.max(1,needle.length,stop.length));
          if(tail.endsWith(needle))return 1;
          if(stop&&tail.endsWith(stop))return 0;
        }
        return 0;
      }
      case 'Serial.setTimeout':timeout=clamp(a,0,60000);return 0;
      case 'Serial.available':return rx.length;
      case 'Serial.availableForWrite':return 128;
      case 'Serial.peek':return rx[0]??-1;
      case 'Serial.read':return rx.shift()??-1;
      case 'Serial.readBytes':case 'Serial.readBytesUntil':{
        const until=name==='Serial.readBytesUntil';
        const dest=args[until?1:0];
        if(!Array.isArray(dest))fail('Serial.readBytes requires a byte array.');
        const size=clamp((until?c:b)|0,0,dest.length);
        const deadline=now+timeout;
        while(rx.length<size&&now<deadline&&!(until&&rx.includes(a)))yield* pause(0);
        let i=0;
        while(rx.length&&i<size){
          const byte=rx.shift()!;
          if(until&&byte===a)break;
          dest[i++]=byte;
        }
        return i;
      }
      case 'Serial.readStringUntil':case 'Serial.readString':case 'Serial.parseInt':case 'Serial.parseFloat':{
        const numeric=name.startsWith('Serial.parse');
        let end=now+timeout,last=rx.length;
        while(now<end && !(name==='Serial.readStringUntil'&&rx.includes(a))){
          if(numeric&&/[\d][^\d.]/.test(String.fromCharCode(...rx)))break;
          yield* pause(0);
          if(last!==rx.length){end=now+timeout;last=rx.length;}
        }
        if(numeric){
          const match=(name==='Serial.parseInt'?/-?\d+/:/-?\d*\.?\d+/).exec(String.fromCharCode(...rx));
          rx.splice(0,match?match.index+match[0].length:rx.length);
          return Number(match?.[0]??0);
        }
        const endAt=name==='Serial.readStringUntil'?rx.indexOf(a):-1;
        const bytes=rx.splice(0,endAt<0?rx.length:endAt+1);
        if(endAt>=0)bytes.pop();
        return new TextDecoder().decode(Uint8Array.from(bytes));
      }
      case 'Serial.write':return serial(typeof args[0]==='number'?Uint8Array.of(a):Array.isArray(args[0])?
        Uint8Array.from(args[0].slice(0,b).map(Number)):encoder.encode(String(args[0])).slice(0,b));
      case 'Serial.print':case 'Serial.println':
        return serial(encoder.encode(format(args[0],b)+(method==='println'?'\r\n':'')));
      case 'Serial.printf':{
        let j=1;
        return serial(encoder.encode(String(args[0]).replace(/%%|%(?:\.(\d+))?l?([duifscxX])/g,(token,digits,type)=>{
          if(token==='%%')return '%';
          const value=args[j++];
          if(type==='f')return Number(value).toFixed(clamp(Number(digits??6),0,9));
          if(type==='c')return String.fromCharCode(Number(value));
          if(type==='x'||type==='X')return Number(value).toString(16);
          return format(value);
        })));
      }
      case 'String':return format(args[0],b);
      case 'F':case 'PSTR':return args[0];
      case 'map':if(b===c)fail('Empty map input range.');return d+Math.trunc((a-b)*(e-d)/(c-b));
      case 'constrain':return clamp(a,b,c);
      case 'min':return Math.min(a,b);
      case 'max':return Math.max(a,b);
      case 'abs':return Math.abs(a);
      case 'sq':return a*a;
      case 'sqrt':return Math.sqrt(a);
      case 'pow':return Math.pow(a,b);
      case 'sin':return Math.sin(a);
      case 'cos':return Math.cos(a);
      case 'round':return Math.round(a);
      case 'ceil':return Math.ceil(a);
      case 'floor':return Math.floor(a);
      case 'int':case 'long':return Math.trunc(a);
      case 'float':case 'double':return a;
      case 'byte':case 'uint8_t':case 'lowByte':return a&255;
      case 'highByte':return (a>>8)&255;
      case 'bit':return 1<<a;
      case 'bitRead':return (a>>b)&1;
      case 'strlen':return format(args[0]).length;
      case 'strcmp':return format(args[0]).localeCompare(format(args[1]));
      case 'atoi':return parseInt(format(args[0]))||0;
      case 'atof':return parseFloat(format(args[0]))||0;
      case 'isDigit':return +(a>=48&&a<=57);
      case 'isAlpha':return +/[a-z]/i.test(String.fromCharCode(a));
      case 'isSpace':return +/\s/.test(String.fromCharCode(a));
      case 'radians':return a*Math.PI/180;
      case 'degrees':return a*180/Math.PI;
      case 'tan':return Math.tan(a);
      case 'atan2':return Math.atan2(a,b);
      case 'log':return Math.log(a);
      case 'exp':return Math.exp(a);
      case 'randomSeed':seed=a>>>0;return 0;
      case 'random':{
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const low=args.length>1?a:0,high=args.length>1?b:a;
        return low+Math.floor(seed/4294967296*Math.max(0,high-low));
      }
      default:return fail('Unsupported function '+name+'().');
    }
  }
  return {
    send(command:string){enqueue(encoder.encode(command));},
    writeBytes:enqueue,
    tick(ms:number,next:Layout,buttons:ReadonlySet<string>,state?:BenchFeedback){
      now=ms;tx.length=0;frame=false;
      if(layout!==next||buttons!==pressed||feedback!==state)result=undefined;
      layout=next;pressed=buttons;feedback=state;
      const carrier=board();
      if(!carrier.enabled){
        if(started)reset();
      }else{
        if(!started){
          if(carrier.strapFault)fail('Boot straps require D4 HIGH and D8 LOW.');
          started=true;loader=carrier.bootLow;epoch=ms;
        }
        us=Math.max(us,(now-epoch)*1000);
        for(const [n,end] of ends)if(now>=end)clearWave(n);
        if(!loader){
          for(const [channel,fade] of [...fades]){
            const progress=clamp((now-fade.start)/fade.duration,0,1);
            const timer=channels.get(channel);
            if(!timer){fades.delete(channel);continue;}
            timer.duty=Math.round(fade.from+progress*(fade.to-fade.from));
            applyChannel(channel);
            if(progress===1){fades.delete(channel);if(fade.done&&enabled)callback(fade.done);}
          }
          flushEcho();
          for(const n of interrupts.keys())if(!circuit().digital.sonar.some(s=>s.echo===n))
            edge(n,carrier.contacts.find(p=>p.gpio===n)?.logic==='HIGH');
        }
        // Yield even on tight loops. No guest source runs as host JavaScript.
        let budget=512;
        const resumed=wait>0;
        wait=ms>=wait?0:wait;
        while(!loader&&!frame&&ms>=wait&&budget-->0)program.next();
        if(resumed&&frame&&atLoopEnd&&!loader&&budget>0){
          frame=false;
          while(!frame&&ms>=wait&&budget-->0)program.next();
        }
      }
      const levels=board().contacts.filter(c=>c.logic==='HIGH'&&c.gpio!==undefined).map(c=>c.gpio!);
      if(bus.sda!==drive.sda||bus.scl!==drive.scl||JSON.stringify(gpio)!==JSON.stringify(drive.gpio))drive={...bus,gpio:{...gpio}};
      const bytes=Uint8Array.from(tx),text=decoder.decode(bytes,{stream:true}).replaceAll('\r\n','\n');
      const servoRanges:Record<number,[number,number]>={};
      for(const {pin,lo,hi} of servos.values())if(servoPulseUs[pin]!==undefined)servoRanges[pin]=[lo,hi];
      if(JSON.stringify(drive.servoRanges??{})!==JSON.stringify(servoRanges))drive={...drive,servoRanges};
      const pulses={...servoPulseUs};
      for(const [n,pulse] of manual){
        if(us>=pulse.until||n in pwm||n in tones)manual.delete(n);
        else pulses[n]=pulse.width;
      }
      return {ms,text,bytes,baud,pwm:{...pwm},servoPulseUs:pulses,tones:{...tones},lcd:lcd.network.frames(),esp:drive,levels,loader,listening:baud>0,queued:rx.length,outputs:0,driven:0};
    }
  };
}
