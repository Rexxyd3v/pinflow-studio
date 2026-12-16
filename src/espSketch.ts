import {EspLcd,lcdHelper,type EspI2c} from './lcd.ts';
import {solveDC} from './dc.ts';
import type {Layout} from './bench.ts';
import type {GpioMode} from './espPins.ts';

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
  const gpio:EspDrive['gpio']={};
  const constants=new Map<string,number>([['HIGH',1],['LOW',0],['true',1],['false',0],['LED_BUILTIN',2],['SDA',21],['SCL',22]]);
  const glyphs=new Map<string,Expr[]>();
  const variables=new Map<string,number>();
  function fail(detail:string):never {throw new Error('ESP32 GPIO preview · '+detail);}
  if(source.length>50000) fail('Sketch too large for preview.');
  source=source.replaceAll('\r\n','\n');
  const lcd=new EspLcd();
  const bus:EspI2c={key,sda:21,scl:22};
  let device='',address:Expr=()=>0x27;
  const generated=source.includes(lcdHelper.trim());
  if(generated) source=source.replace(lcdHelper.trim(),'');
  const tokens=(source.match(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])'|0[xX][0-9a-fA-F]+|0[bB][01]+|[a-zA-Z_]\w*(?:\.\w+)?|\d+|==|!=|>=|<=|[^\s]/g)??[]).filter(t=>{
    if(t.startsWith('//')||t.startsWith('/*')||/^#\s*include\s*[<"](?:Arduino|Wire|LiquidCrystal_I2C)\.h[>"]\s*(?:\/\/.*)?$/.test(t)) return false;
    const define=/^#\s*define\s+(\w+)\s+(0x[\da-fA-F]+|\d+)\s*(?:\/\/.*)?$/.exec(t);
    if(define) {constants.set(define[1],Number(define[2]));return false;}
    return true;
  });
  const setup:Instruction[]=[],loop:Instruction[]=[];
  let code=setup,i=0,pc=0,waitUntil=0,now=0,serial=false,rx='',text='';
  let layout:Layout,pressed:ReadonlySet<string>;
  let reading:ReturnType<typeof solveDC>['esp'][number]|undefined;
  function circuit() {
    if(!reading) {
      const result=solveDC(withDrive(layout,{...bus,gpio}),0,0,undefined,{},pressed,{}, {},undefined,bus);
      lcd.network.update(result.bus);
      reading=result.esp.find(r=>r.key===key);
    }
    if(!reading) fail('Place the ESP32 in Circuit first.');
    return reading;
  }
  function contact(n:number) {
    const c=circuit().contacts.find(c=>c.gpio===n);
    if(!c) fail('GPIO'+n+' is unavailable or reserved for flash on this board.');
    return c;
  }
  function read(n:number,analog:boolean) {
    const c=contact(n);
    if(analog && !c.adc) fail('GPIO'+n+' has no ADC.');
    if(c.issue) fail(c.issue);
    if(c.v===undefined) fail('GPIO'+n+' is floating. Check the wiring and common ground.');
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
    if(/^'.'$/.test(t)) return ()=>t.charCodeAt(1);
    if(constants.has(t)) return ()=>constants.get(t)!;
    if(t==='digitalRead'||t==='analogRead') {
      expect('(');const pin=atom();expect(')');
      return ()=>read(pin(),t==='analogRead');
    }
    if(t==='Serial.available'||t==='Serial.read'||t==='millis') {
      expect('(');expect(')');
      return ()=>{
        if(t==='millis') return now;
        if(t==='Serial.available') return rx.length;
        const n=rx.charCodeAt(0);rx=rx.slice(1);return Number.isNaN(n)?-1:n;
      };
    }
    if(!/^[A-Za-z_]\w*$/.test(t??'')) fail('Unsupported expression near '+t);
    return ()=>variables.get(t)??fail('Unknown variable '+t);
  }
  function expression():Expr {
    const left=atom();
    if(!Object.hasOwn(comparison,tokens[i])) return left;
    const op=comparison[tokens[i++]],right=atom();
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
    if(declaration) i++;
    const name=tokens[i++];
    if(!name) fail('Unexpected end of sketch.');
    if(name==='Wire.begin'||name==='LiquidCrystal_I2C'||(device && name.startsWith(device+'.'))||
      (generated && ['pfLcdBegin','pfLcdPrint','pfSend','pfLight'].includes(name))) {
      lcdStatement(name);return;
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
    } else if(['digitalWrite','pinMode','delay','Serial.begin','Serial.print','Serial.println'].includes(name)) {
      expect('(');
      if(name==='Serial.print'||name==='Serial.println') {
        const literal=tokens[i]?.startsWith('"')?String(JSON.parse(tokens[i++])):tokens[i]===')'?'':undefined;
        const value=literal===undefined?expression():undefined;
        code.push(()=>{if(serial) text+=(literal??String(value!()))+(name==='Serial.println'?'\n':'');});
      } else {
        const n=expression();
        if(name==='delay') code.push(()=>{waitUntil=now+Math.max(0,n());});
        else if(name==='Serial.begin') code.push(()=>{serial=n()>0;});
        else {
          expect(',');
          const mode=name==='pinMode'?tokens[i++]:undefined;
          const value=mode?undefined:expression();
          if(mode && !['OUTPUT','INPUT','INPUT_PULLUP','INPUT_PULLDOWN'].includes(mode)) fail('Unsupported mode '+mode);
          code.push(()=>{
            const pin=n(),c=contact(pin);
            if(c.inputOnly && mode!=='INPUT') fail('GPIO'+pin+' is input only and has no internal pull.');
            if(mode==='INPUT') delete gpio[pin];
            else if(mode) gpio[pin]=mode==='INPUT_PULLUP'?'up':mode==='INPUT_PULLDOWN'?'down':'low';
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
    send(command:string) {if(serial) rx=(rx+command).slice(0,4096);},
    tick(ms:number,next:Layout,buttons:ReadonlySet<string>) {
      now=ms;text='';
      if(layout!==next || pressed!==buttons) reading=undefined;
      layout=next;pressed=buttons;
      const board=circuit();
      if(!board.enabled) {
        for(const n in gpio) delete gpio[n];
        reading=undefined;
        bus.sda=21;bus.scl=22;
        variables.clear();serial=false;rx='';starting=true;loader=false;
        waitUntil=0;pc=0;code=setup;
      } else {
        if(starting) {loader=board.bootLow;starting=false;}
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
      return {ms,text,lcd:lcd.network.frames(),esp:drive,levels,loader,listening:serial,queued:rx.length,outputs:0,driven:0};
    }
  };
}
