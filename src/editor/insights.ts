import {sketchSymbols,type SketchSymbols} from './cppSymbols.ts';
import {compilerLocation} from './sourceTools.ts';
import type {SketchFolder} from './sketchFolder.ts';

export type Definition={path:string;line:number;column:number;signature:string};
export function indexDefinitions(code:string,path:string,symbols=sketchSymbols(code)){
  const defs=new Map<string,Definition>();
  const lines=code.split('\n');
  const put=(name:string,line:number)=>{
    const text=lines[line-1]??'';
    const column=text.search(new RegExp('\\b'+name+'\\b'))+1;
    const signature=text.split('{')[0].trim().slice(0,180);
    defs.set(name,{path,line,column:column||1,signature});
  };
  const masked=symbols.masked.split('\n');
  for(let i=0;i<masked.length;i++){
    const match=masked[i].match(/^\s*(?:(?:static|extern|inline|constexpr|volatile|const|unsigned|signed)\s+)*(?:[\w:]+(?:\s*[*&])?)\s+([A-Za-z_]\w*)\s*(?:[=;[(]|$)/);
    if(match&&!/^\s*(return|else|goto|throw|case)\b/.test(masked[i]))put(match[1],i+1);
  }
  let offset=0,line=1;
  for(const t of symbols.tokens){
    if(t.kind!=='keyword'||code[t.start]!=='#')continue;
    const macro=code.slice(t.start,t.start+200).match(/^#[ \t]*define[ \t]+(\w+)/);
    if(!macro)continue;
    while(offset<t.start){if(code[offset]==='\n')line++;offset++;}
    put(macro[1],line);
  }
  for(const fn of symbols.functions)put(fn.name,fn.line);
  return defs;
}

const help:Record<string,string>={
  pinMode:'pinMode(pin, mode) · Set INPUT, INPUT_PULLUP or OUTPUT.',
  digitalRead:'digitalRead(pin) · Read HIGH or LOW.',
  digitalWrite:'digitalWrite(pin, value) · Set HIGH or LOW.',
  analogRead:'analogRead(pin) · Read an analog input using the board ADC.',
  analogWrite:'analogWrite(pin, value) · Set output duty on a supported PWM pin.',
  delay:'delay(ms) · Pause the sketch for milliseconds.',
  delayMicroseconds:'delayMicroseconds(us) · Pause for microseconds.',
  millis:'millis() · Elapsed time in milliseconds as an unsigned long.',
  micros:'micros() · Elapsed time in microseconds.',
  setup:'void setup() · Runs once after startup or reset.',
  loop:'void loop() · Repeats after setup finishes.',
  Serial:'Serial · Serial communication. Use Serial.begin(baud) in setup().',
  println:'println(value) · Print a value followed by a line ending.',
  attachInterrupt:'attachInterrupt(digitalPinToInterrupt(pin), handler, mode) · Register an interrupt handler.',
  map:'map(value, fromLow, fromHigh, toLow, toHigh) · Integer range conversion.',
  HIGH:'HIGH · Logic high.',LOW:'LOW · Logic low.',
};
export function wordAt(code:string,at:number){
  const left=code.slice(Math.max(0,at-150),at).match(/\w+$/)?.[0]??'';
  return left+(code.slice(at,at+150).match(/^\w+/)?.[0]??'');
}
export function describe(word:string,def?:Definition){
  return def?[def.signature,def.path+' · line '+def.line+' · F12'].join('\n'):
    Object.hasOwn(help,word)?help[word]:'';
}

export function fileIssues(log:string,path:string,folder?:SketchFolder){
  const rows=new Map<number,{column:number;text:string;warning:boolean}>();
  for(const entry of log.split('\n')){
    const m=entry.match(/:\s*(fatal error|error|warning):\s*(.+)/i);
    if(!m)continue;
    const at=compilerLocation(entry,folder?.main??path,folder);
    if(at?.path!==path||rows.get(at.line)?.warning===false)continue;
    rows.set(at.line,{column:at.column,text:m[1]+' · '+m[2],warning:m[1].toLowerCase()==='warning'});
  }
  return rows;
}

export function foldRanges(code:string,symbols:SketchSymbols){
  const ranges=new Map<number,number>();
  let line=0,pos=0;
  for(const fn of symbols.functions){
    if(fn.end<0)continue;
    for(;pos<fn.end;pos++)if(code[pos]==='\n')line++;
    if(line>fn.line)ranges.set(fn.line-1,line);
  }
  return ranges;
}
