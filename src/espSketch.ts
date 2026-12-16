import {EspLcd,lcdHelper,type EspI2c} from './lcd.ts';
import {solveDC} from './dc.ts';
import {kindOf,type Layout} from './bench.ts';
import {wifiPins,allowedPull,type GpioMode} from './espPins.ts';

export type EspDrive=EspI2c & {gpio:Record<string,GpioMode>};
export function withDrive(layout:Layout,drive?:EspDrive):Layout {
  if(!drive || !layout.parts[drive.key]) return layout;
  return {...layout,parts:{...layout.parts,[drive.key]:{...layout.parts[drive.key],gpio:drive.gpio}}};
}

// Bounded Arduino GPIO preview. Only the grammar below runs. Unsupported
// instructions abort the preview, and sketch text never becomes JavaScript.
type Expr=()=>number;
type Instruction=()=>void;
const comparison:Record<string,(a:number,b:number)=>number>={
  '==':(a,b)=>+(a===b),'!=':(a,b)=>+(a!==b),'>':(a,b)=>+(a>b),'<':(a,b)=>+(a<b),
  '>=':(a,b)=>+(a>=b),'<=':(a,b)=>+(a<=b),
};
export function espSketch(source:string,key:string) {
  const wifi=kindOf(key)==='nodeWifi';
  const defaults=wifi?{sda:4,scl:5}:{sda:21,scl:22};
  const gpio:EspDrive['gpio']={};
  const pwm:Record<number,number>={};
  const servos=new Map<string,number>();
  const servoPulseUs:Record<number,number>={};
  const tones:Record<number,{hz:number;duty:number}>={};
  let range=255;
  const constants=new Map<string,number>([['HIGH',1],['LOW',0],['true',1],['false',0],['LED_BUILTIN',2],['SDA',defaults.sda],['SCL',defaults.scl]]);
  if(wifi) {
    for(const [label,n] of Object.entries(wifiPins)) constants.set(label,n);
    constants.set('LED_BUILTIN_AUX',16);
  }
  const glyphs=new Map<string,Expr[]>();
  const variables=new Map<string,number>();
  function fail(detail:string):never {throw new Error((wifi?'ESP8266':'ESP32')+' GPIO preview · '+detail);}
  if(source.length>50000) fail('Sketch too large for preview.');
  source=source.replaceAll('\r\n','\n');
  const lcd=new EspLcd();
  const bus:EspI2c={key,...defaults};
  let device='',address:Expr=()=>0x27;
  const clampHelper='unsigned long pfClamp(double value, unsigned long maximum) {\n  if (!(value > 0)) return 0;\n  if (value >= maximum) return maximum;\n  return (unsigned long)value;\n}';
  source=source.replace(clampHelper,'');
  const generated=source.includes(lcdHelper.trim());
  if(generated) source=source.replace(lcdHelper.trim(),'');
  const tokens=(source.match(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])'|0[xX][0-9a-fA-F]+|0[bB][01]+|[a-zA-Z_]\w*(?:\.\w+)?|\d+|==|!=|>=|<=|[^\s]/g)??[]).filter(t=>{
    if(t.startsWith('//')||t.startsWith('/*')||/^#\s*include\s*[<"](?:Arduino|Wire|Servo|ESP32Servo|LiquidCrystal_I2C)\.h[>"]\s*(?:\/\/.*)?$/.test(t)) return false;
    const define=/^#\s*define\s+(\w+)\s+(0x[\da-fA-F]+|\d+|D[0-8]|LED_BUILTIN|A0)\s*(?:\/\/.*)?$/.exec(t);
    if(define && (constants.has(define[2]) || Number.isFinite(Number(define[2])))) {constants.set(define[1],constants.get(define[2])??Number(define[2]));return false;}
    return true;
  });
  const setup:Instruction[]=[],loop:Instruction[]=[];
  let code=setup,i=0,pc=0,waitUntil=0,now=0,baud=0;
  const rx:number[]=[],tx:number[]=[];
  const encoder=new TextEncoder(),decoder=new TextDecoder();
  const chars=new Set<string>();
  function enqueue(data:Uint8Array) {
    if(baud) rx.push(...data.subarray(0,4096-rx.length));
  }
  function transmit(bytes:Uint8Array){
    if(!baud)return;
    if(tx.length+bytes.length>16384)fail('Too much serial output in one tick. Add a delay.');
    tx.push(...bytes);
  }
  let layout:Layout,pressed:ReadonlySet<string>;
  let reading:ReturnType<typeof solveDC>['esp'][number]|undefined;
  function circuit() {
    if(!reading) {
      const result=solveDC(withDrive(layout,{...bus,gpio}),0,0,undefined,{},pressed,{}, {},undefined,bus);
      lcd.network.update(result.bus);
      reading=result.esp.find(r=>r.key===key);
    }
    if(!reading) fail('Place the matching board in Circuit first.');
    return reading;
  }
  function contact(n:number) {
    const c=circuit().contacts.find(c=>c.gpio===n);
    if(!c) fail('GPIO'+n+' is unavailable or reserved for flash on this board.');
    return c;
  }
  function read(n:number,analog:boolean) {
    const c=contact(n);
    if(!analog && wifi && n===17) fail('A0 is analog input only.');
    if(analog && !c.adc) fail('GPIO'+n+' has no ADC.');
    if(c.issue) fail(c.issue);
    if(c.v===undefined) fail('GPIO'+n+' is floating. Check the wiring and common ground.');
    // The NodeMCU's 220k/100k input divider scales 3.2 V to 1 V.
    if(analog && wifi) return Math.round(Math.min(1,Math.max(0,c.v/3.2))*1023);
    // Nominal 12-bit transfer at 11 dB, without calibration or noise.
    if(analog) return Math.round(Math.min(1,Math.max(0,c.v/3.1))*4095);
    if(c.logic==='Undefined') fail('GPIO'+n+' is between logic thresholds.');
    return Number(c.logic==='HIGH');
  }
  function take(value:string) {
    if(tokens[i]!==value) return false;
    i++;
    return true;
  }
  function expect(value:string) {
    if(!take(value)) fail('Expected '+value+' near '+(tokens[i]??'end of sketch'));
  }
  function atom():Expr {
    if(take('!')) {const v=atom();return ()=>Number(!v());}
    if(take('(')) {
      if(take('uint8_t')||take('byte')) {expect(')');const v=atom();return ()=>v()&255;}
      const v=expression();expect(')');return v;
    }
    const t=tokens[i++];
    if(/^(?:\d+|0x[\da-f]+|0b[01]+)$/i.test(t)) return ()=>Number(t);
    if(/^B[01]{1,8}$/.test(t)) return ()=>parseInt(t.slice(1),2);
    if(/^'\\[nrt0]'$/.test(t))return ()=>({n:10,r:13,t:9,'0':0})[t[2]]!;
    if(/^'.'$/.test(t)) return ()=>t.charCodeAt(1);
    if(constants.has(t)) return ()=>constants.get(t)!;
    if(t==='map'||t==='pfClamp') {
      expect('(');
      const args=Array.from({length:t==='map'?5:2},(_,j)=>{if(j) expect(',');return expression();});
      expect(')');
      return ()=>{
        const [x,a,b,c,d]=args.map(read=>Math.trunc(read()));
        if(t==='pfClamp') return Math.min(a,Math.max(0,x));
        if(a===b) fail('map() input range cannot be zero.');
        return c+Math.trunc((x-a)*(d-c)/(b-a));
      };
    }
    if(t==='digitalRead'||t==='analogRead') {
      expect('(');const pin=atom();expect(')');
      return ()=>read(pin(),t==='analogRead');
    }
    if(t==='Serial.available'||t==='Serial.read'||t==='millis') {
      expect('(');expect(')');
      return ()=>{
        if(t==='millis') return now;
        if(t==='Serial.available') return rx.length;
        return rx.shift()??-1;
      };
    }
    if(!/^[A-Za-z_]\w*$/.test(t??'')) fail('Unsupported expression near '+t);
    return ()=>variables.get(t)??fail('Unknown variable '+t);
  }
  function math(priority=0):Expr {
    let lhs=atom();
    const precedence:Record<string,number>={'+':1,'-':1,'*':2,'/':2,'%':2};
    while(Object.hasOwn(precedence,tokens[i]) && precedence[tokens[i]]>priority) {
      const op=tokens[i++],a=lhs,b=math(precedence[op]);
      lhs=()=>{
        const x=a(),y=b();
        if((op==='/'||op==='%')&&!y) fail('Division by zero.');
        return op==='+'?x+y:op==='-'?x-y:op==='*'?x*y:op==='%'?x%y:Math.trunc(x/y);
      };
    }
    return lhs;
  }
  function expression():Expr {
    const left=math();
    if(!Object.hasOwn(comparison,tokens[i])) return left;
    const op=comparison[tokens[i++]],right=math();
    return ()=>op(left(),right());
  }
  function printable():()=>string {
    if(take('String')) {expect('(');const inner=printable();expect(')');return inner;}
    if(tokens[i]?.startsWith('"')) {
      const text=String(JSON.parse(tokens[i++]));
      return ()=>text;
    }
    const n=expression();return ()=>String(n());
  }
  function lcdStatement(name:string) {
    if(name==='LiquidCrystal_I2C') {
      device=tokens[i++];expect('(');address=expression();
      expect(',');const cols=atom();expect(',');const rows=atom();
      code.push(()=>{if(cols()!==16||rows()!==2) fail('Use a 16×2 LCD.');});
    } else if(name==='Wire.begin') {
      expect('(');
      if(tokens[i]!==')') {
        const data=expression();expect(',');const clock=expression();
        if(take(',')) expression();
        code.push(()=>{
          const a=data(),b=clock();
          if(a===b||contact(a).inputOnly||contact(b).inputOnly) fail('Invalid I²C pins.');
          bus.sda=a;bus.scl=b;reading=undefined;circuit();
        });
      }
    } else if(generated && name==='pfLight') {
      expect('=');const light=atom();expect(';');expect('pfPort');expect('(');expect('0');
      code.push(()=>lcd.backlight(!!light()));
    } else {
      expect('(');
      const method=name.split('.')[1];
      const commands:Record<string,number>={clear:1,home:2,display:12,noDisplay:8,scrollDisplayLeft:24,scrollDisplayRight:28};
      if(method==='init'||method==='begin'||name==='pfLcdBegin') {
        if(method==='begin' && tokens[i]!==')') {expect('16');expect(',');expect('2');}
        code.push(()=>lcd.init(address()));
      } else if(method==='setCursor') {
        const x=expression();expect(',');const y=expression();
        code.push(()=>lcd.cursor(x(),y()));
      } else if(method==='print') {
        const text=printable();code.push(()=>lcd.print(text()));
      } else if(method==='createChar') {
        const slot=expression();expect(',');const rows=glyphs.get(tokens[i++]);
        if(!rows) fail('Expected an eight-byte LCD character.');
        code.push(()=>{
          lcd.send(64|((slot()&7)<<3));
          for(const row of rows) lcd.send(row()&31,1);
        });
      } else if(method==='write') {
        const n=expression();code.push(()=>lcd.send(n(),1));
      } else if(method==='backlight'||method==='noBacklight') {
        code.push(()=>lcd.backlight(method==='backlight'));
      } else if(Object.hasOwn(commands,method)) code.push(()=>lcd.send(commands[method]));
      else if(name==='pfLcdPrint') {
        const y=expression();expect(',');const x=expression();expect(',');const text=printable();
        code.push(()=>{lcd.cursor(x(),y());lcd.print(text().slice(0,16-x()));});
      } else if(name==='pfSend') {
        const byte=expression();expect(',');const rs=expression();code.push(()=>lcd.send(byte(),rs()));
      } else fail('Unsupported LCD command '+name);
    }
    expect(')');expect(';');
  }
  function statement() {
    if(take('{')) {while(!take('}')) statement();return;}
    if(take('for')) {
      // Run a counted loop on the same instruction clock so delays yield
      // intermediate frames instead of drawing the entire animation at once.
      expect('(');expect('int');const counter=tokens[i++];expect('=');
      const start=atom();expect(';');expect(counter);expect('<');const end=atom();expect(';');
      const prefix=tokens[i]==='+';
      if(!prefix) expect(counter);
      expect('+');expect('+');if(prefix) expect(counter);
      expect(')');
      code.push(()=>variables.set(counter,start()));
      const check=code.length;
      let after=0;
      code.push(()=>{if(variables.get(counter)!>=end()) pc=after;});
      statement();
      code.push(()=>{variables.set(counter,variables.get(counter)!+1);pc=check;});
      after=code.length;
      return;
    }
    if(take('while')) {
      // Yield at the existing instruction budget, including for a stalled UART.
      expect('(');const condition=expression();expect(')');
      const check=code.length;
      let after=0;
      code.push(()=>{if(!condition())pc=after;});
      statement();
      code.push(()=>{pc=check;});
      after=code.length;
      return;
    }
    if(take('if')) {
      expect('(');const condition=expression();expect(')');
      const block=code;
      let skip=0;
      code.push(()=>{if(!condition()) pc=skip;});
      statement();
      if(take('else')) {
        let end=0;
        block.push(()=>{pc=end;});
        skip=block.length;
        statement();
        end=block.length;
      } else skip=block.length;
      return;
    }
    take('const');take('unsigned');
    const declaration=['int','bool','byte','char','uint8_t','long','double'].includes(tokens[i]);
    const character=tokens[i]==='char';
    if(declaration) i++;
    const name=tokens[i++];
    if(!name) fail('Unexpected end of sketch.');
    if(name==='Wire.begin'||name==='LiquidCrystal_I2C'||(device && name.startsWith(device+'.'))||
      (generated && ['pfLcdBegin','pfLcdPrint','pfSend','pfLight'].includes(name))) {
      lcdStatement(name);return;
    }
    if(character)chars.add(name);
    if(name==='Servo') {
      const object=tokens[i++];expect(';');servos.set(object,-1);return;
    }
    const [obj,method]=name.split('.');
    if(servos.has(obj)) {
      expect('(');const v=method==='detach'?undefined:expression();expect(')');expect(';');
      code.push(()=>{
        const n=servos.get(obj)!;
        if(method==='attach') {
          const pin=v!();if(contact(pin).inputOnly) fail('Servo requires an output-capable GPIO.');
          servos.set(obj,pin);gpio[pin]='low';servoPulseUs[pin]=1500;
        } else if(method==='detach') {
          delete servoPulseUs[n];delete gpio[n];servos.set(obj,-1);
        } else if(method==='write'||method==='writeMicroseconds') {
          const value=v!();
          if(n>=0) servoPulseUs[n]=method==='write'?544+Math.round(Math.min(180,Math.max(0,value))*1856/180):Math.min(2400,Math.max(544,value));
        } else fail('Unsupported Servo method '+method);
        reading=undefined;
      });
      return;
    }
    if(wifi && ['analogWriteRange','tone','noTone','analogWrite'].includes(name)) {
      expect('(');const first=expression();
      const second=take(',')?expression():undefined;
      expect(')');expect(';');
      code.push(()=>{
        const pin=first();
        if(name==='analogWriteRange') {
          if(pin<15||pin>65535) fail('Invalid PWM range.');
          range=pin;return;
        }
        if(contact(pin).inputOnly) fail('A0 is analog input only.');
        const value=second?.()??0;
        delete pwm[pin];delete tones[pin];
        if(name==='analogWrite') {
          pwm[pin]=Math.min(1,Math.max(0,value/range));
          gpio[pin]=pwm[pin]>0?'high':'low';
        } else {
          if(name==='tone' && value>0) tones[pin]={hz:value,duty:.5};
          gpio[pin]='low';
        }
        reading=undefined;
      });
      return;
    }
    if(declaration && take('[')) {
      take('8');expect(']');expect('=');expect('{');
      const rows=Array.from({length:8},(_,j)=>{if(j) expect(',');return atom();});
      take(',');expect('}');expect(';');glyphs.set(name,rows);return;
    }
    if(declaration || tokens[i]==='=') {
      const value=take('=')?expression():()=>0;
      code.push(()=>{
        if(!declaration && !variables.has(name)) fail('Unknown variable '+name);
        variables.set(name,value());
      });
    } else if(['digitalWrite','pinMode','delay','Serial.begin','Serial.end','Serial.write','Serial.print','Serial.println'].includes(name)) {
      expect('(');
      if(name==='Serial.end') {
        code.push(()=>{baud=0;rx.length=0;});
      } else if(name==='Serial.write'||name==='Serial.print'||name==='Serial.println') {
        const asByte=name==='Serial.write'||((chars.has(tokens[i])||tokens[i]?.startsWith("'")) && tokens[i+1]===')');
        const literal=tokens[i]?.startsWith('"')?String(JSON.parse(tokens[i++])):tokens[i]===')'?'':undefined;
        const value=literal===undefined?expression():undefined;
        code.push(()=>{
          if(literal!==undefined)transmit(encoder.encode(literal));
          else if(asByte)transmit(Uint8Array.of(value!()));
          else transmit(encoder.encode(String(value!())));
          if(name==='Serial.println')transmit(Uint8Array.of(13,10));
        });
      } else {
        const n=expression();
        if(name==='delay') code.push(()=>{waitUntil=now+Math.max(0,n());});
        else if(name==='Serial.begin') code.push(()=>{const speed=n();baud=Number.isSafeInteger(speed)&&speed>0?speed:0;});
        else {
          expect(',');
          const mode=name==='pinMode'?tokens[i++]:undefined;
          const value=mode?undefined:expression();
          if(mode && !['OUTPUT','INPUT','INPUT_PULLUP','INPUT_PULLDOWN','INPUT_PULLDOWN_16'].includes(mode)) fail('Unsupported mode '+mode);
          code.push(()=>{
            const pin=n(),c=contact(pin);
            if(wifi && (pin===17 || (mode==='INPUT_PULLUP' && !allowedPull('nodeWifi',pin,'up')) ||
              mode==='INPUT_PULLDOWN' || (mode==='INPUT_PULLDOWN_16' && pin!==16))) fail('Unsupported GPIO mode on '+c.name);
            if(!wifi && mode==='INPUT_PULLDOWN_16') fail('This mode is for the ESP8266 only.');
            delete pwm[pin];delete tones[pin];
            if(c.inputOnly && mode!=='INPUT') fail('GPIO'+pin+' is input only and has no internal pull.');
            if(mode==='INPUT') delete gpio[pin];
            else if(mode) gpio[pin]=mode==='INPUT_PULLUP'?'up':mode.startsWith('INPUT_PULLDOWN')?'down':'low';
            else {
              if(!['low','high'].includes(gpio[pin])) fail('Set GPIO'+pin+' to OUTPUT first.');
              gpio[pin]=value!()?'high':'low';
            }
            reading=undefined;
          });
        }
      }
      expect(')');
    } else fail('Unsupported instruction '+name+'. Use DC power for manual testing.');
    expect(';');
  }
  let hasSetup=false,hasLoop=false;
  while(i<tokens.length) {
    if(!take('void')) {code=setup;statement();continue;}
    const name=tokens[i++];
    if(name==='setup'&&!hasSetup) {hasSetup=true;code=setup;}
    else if(name==='loop'&&!hasLoop) {hasLoop=true;code=loop;}
    else fail('Unsupported function '+name);
    expect('(');take('void');expect(')');expect('{');
    while(!take('}')) statement();
  }
  if(!hasSetup || !hasLoop) fail('Expected setup() and loop().');
  code=setup;
  let starting=true,loader=false;
  let drive:EspDrive={...bus,gpio:{}};
  return {
    send(command:string) {enqueue(encoder.encode(command));},
    writeBytes:enqueue,
    tick(ms:number,next:Layout,buttons:ReadonlySet<string>) {
      now=ms;tx.length=0;
      if(layout!==next || pressed!==buttons) reading=undefined;
      layout=next;pressed=buttons;
      const board=circuit();
      if(!board.enabled) {
        for(const n in gpio) delete gpio[n];
        reading=undefined;
        Object.assign(bus,defaults);
        for(const state of [pwm,servoPulseUs,tones]) for(const n of Object.keys(state)) delete state[Number(n)];
        for(const name of servos.keys()) servos.set(name,-1);
        range=255;
        variables.clear();baud=0;rx.length=0;decoder.decode();starting=true;loader=false;
        waitUntil=0;pc=0;code=setup;
      } else {
        if(starting) {
          if(board.strapFault) fail('Boot straps require D4 HIGH and D8 LOW. Check the wiring and restart.');
          loader=board.bootLow;starting=false;
        }
        let budget=256;
        const beganAtEnd=pc===code.length;
        if(beganAtEnd && code===loop) pc=0;
        while(!loader && now>=waitUntil && budget-->0) {
          if(pc>=code.length) {
            pc=0;
            if(code===loop) break;
            code=loop;
            if(!loop.length) break;
          }
          code[pc++]();
        }
      }
      const levels=circuit().contacts.filter(c=>c.logic==='HIGH'&&c.gpio!==undefined).map(c=>c.gpio!);
      // Preserve the drive object between edges to avoid rerunning the entire
      // bench solver and renderer on every clock sample during a delay.
      if(bus.sda!==drive.sda||bus.scl!==drive.scl||JSON.stringify(drive.gpio)!==JSON.stringify(gpio)) drive={...bus,gpio:{...gpio}};
      const bytes=Uint8Array.from(tx);
      const text=decoder.decode(bytes,{stream:true}).replaceAll('\r\n','\n');
      return {ms,text,bytes,baud,pwm:{...pwm},servoPulseUs:{...servoPulseUs},tones:{...tones},lcd:lcd.network.frames(),esp:drive,levels,loader,listening:baud>0,queued:rx.length,outputs:0,driven:0};
    }
  };
}
