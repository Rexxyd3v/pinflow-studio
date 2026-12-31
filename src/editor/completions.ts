import {boards, type BoardId} from '../boards/boards.ts';
import {constants, keywords} from './cppHighlight.ts';
import {sketchSymbols} from './cppSymbols.ts';

export type Suggestion = {
  label:string;
  detail:string;
  text:string;
  // Position relative to the inserted text. Defaults to the end.
  caret?:number;
  openHeaders?:boolean;
};
export type CompletionList = {start:number; end:number; items:Suggestion[]};

const directives='include define if ifdef ifndef elif else endif undef pragma error warning line'.split(' ');
const functions=(
  'pinMode digitalRead digitalWrite analogRead analogWrite analogReference delay delayMicroseconds millis micros '+
  'tone noTone pulseIn pulseInLong shiftIn shiftOut attachInterrupt detachInterrupt digitalPinToInterrupt interrupts noInterrupts '+
  'map constrain min max abs round pow sq sqrt sin cos tan random randomSeed bit bitRead bitWrite bitSet bitClear highByte lowByte '+
  'isAlpha isAlphaNumeric isAscii isControl isDigit isGraph isHexadecimalDigit isLowerCase isPrintable isPunct isSpace isUpperCase isWhitespace'
).split(' ');
const serialMethods='begin end print println write available availableForWrite peek read readBytes readBytesUntil readString readStringUntil parseInt parseFloat flush find findUntil setTimeout';
const busMethods:Record<string,string>={
  Wire:'begin end setClock beginTransmission endTransmission requestFrom write available read peek onReceive onRequest',
  SPI:'begin end beginTransaction endTransaction transfer transfer16 usingInterrupt',
};

function ranked(items:Suggestion[],prefix:string) {
  const lower=prefix.toLowerCase();
  const seen=new Set<string>();
  const exact:Suggestion[]=[], other:Suggestion[]=[];
  for(const item of items){
    if(!item.label.toLowerCase().startsWith(lower) || seen.has(item.label)) continue;
    seen.add(item.label);
    (item.label.startsWith(prefix)?exact:other).push(item);
  }
  return exact.concat(other);
}

export function completions(source:string,caret:number,board:BoardId,installed:readonly string[],
  explicit=false,symbols=sketchSymbols(source),helpers:readonly string[]=[]):CompletionList|undefined {
  const lineStart=source.lastIndexOf('\n',caret-1)+1;
  const line=source.slice(lineStart,caret), tail=source.slice(caret);
  const literal=symbols.tokens.find(t=>(t.kind==='comment'||t.kind==='string') && t.start<caret && t.end>=caret);
  const include=line.match(/^[ \t]*#[ \t]*include(?:[ \t]+|(?=[<"]))([<"]?)([\w+./ -]*)$/);
  // A quoted header is the only string context that accepts completions.
  if(literal && (!include || literal.start!==caret-include[2].length-1)) return;
  const headers=()=>[...new Set(['Arduino.h',...symbols.headers.filter(h=>/\.(?:h|hpp|hh|hxx|inc|inl|tpp)$/i.test(h)),...installed])].sort();
  if(include) {
    const [,opener,prefix]=include;
    const start=caret-prefix.length;
    const close=opener==='"'?'"':'>';
    const existing=(opener?tail.match(/^(?:[\w+. -]|\/(?![/*]))*[>"]/):null)?.[0] ??
      tail.match(/^(?:[\w+.-]|\/(?![/*]))*[>"]?/)![0];
    const items=ranked(headers().map(label=>({
      label,detail:'Header',text:(opener?'':'<')+label+close,
    })),prefix);
    return items.length?{start,end:caret+existing.length,items}:undefined;
  }

  const end=caret+tail.match(/^\w*/)![0].length;
  const directive=line.match(/^[ \t]*#[ \t]*(\w*)$/);
  if(directive){
    const prefix=directive[1];
    const items=ranked(directives.map(label=>{
      if(label==='include' && !/^\s*[<"]/.test(source.slice(end).split('\n',1)[0])){
        return {label,detail:'Directive',text:'include <>',caret:9,openHeaders:true};
      }
      const space=!['else','endif'].includes(label) && !/^[ \t]/.test(source.slice(end));
      return {label,detail:'Directive',text:label+(space?' ':'')};
    }),prefix);
    return items.length?{start:caret-prefix.length,end,items}:undefined;
  }

  const prefix=line.match(/\w*$/)![0];
  if(/^\d/.test(prefix)) return;
  const start=caret-prefix.length;
  const before=line.slice(0,line.length-prefix.length);
  const member=before.match(/([A-Za-z_]\w*)\s*(?:\.|->)\s*$/);
  if(!prefix && !explicit && !member) return;
  const items:Suggestion[]=[];
  function add(label:string,detail:string,call=false){
    const parentheses=call && !/^[ \t]*\(/.test(source.slice(end));
    items.push({label,detail,text:label+(parentheses?'()':''),caret:parentheses?label.length+1:undefined});
  }
  if(member){
    const name=member[1];
    const methods=/^Serial[0-3]?$/.test(name)?serialMethods:
      Object.hasOwn(busMethods,name)&&symbols.headers.includes(name+'.h')?busMethods[name]:'';
    if(methods) for(const method of methods.split(' ')) add(method,name+' method',true);
    // Reuse calls already present in this sketch, even for third-party APIs.
    for(const match of symbols.masked.matchAll(/\b(\w+)\s*(?:\.|->)\s*(\w+)\s*\(/g)){
      if(match[1]===name) add(match[2],name+' method',true);
    }
  } else {
    if(/(?:\.|->|::)\s*$/.test(before)) return;
    const mode=/\bpinMode\s*\([^,;]*,\s*$/.test(before);
    const write=/\bdigitalWrite\s*\([^,;]*,\s*$/.test(before);
    if(mode||write) for(const c of mode?['OUTPUT','INPUT','INPUT_PULLUP']:['HIGH','LOW']) add(c,'Constant');
    if(/\bvoid\s+$/.test(before)) for(const name of ['setup','loop']) add(name,'Arduino entry',true);
    for(const fn of symbols.functions) add(fn.name,'Sketch function',true);
    for(const name of helpers) add(name,'Project function',true);
    for(const match of symbols.masked.matchAll(/\b(?:auto|bool|boolean|byte|char|double|float|int|long|short|unsigned|word|size_t|u?int\d+_t|String|[A-Z]\w*)[\s*&]+([A-Za-z_]\w*)\b/g)){
      if(!keywords.has(match[1]) && match.index!+match[0].length!==caret) add(match[1],'Sketch');
    }
    add('Serial','Arduino');
    for(const fn of functions) add(fn,'Arduino function',true);
    if(boards[board].core==='esp32:esp32'){
      for(const fn of ['ledcAttach','ledcWrite','ledcDetach','analogReadMilliVolts']) add(fn,'ESP32',true);
      add('INPUT_PULLDOWN','Constant');
    }
    for(const keyword of keywords) add(keyword,'Keyword');
    for(const header of headers()){
      const name=header.split('/').pop()!.replace(/\.[^.]+$/,'');
      if(header!=='Arduino.h' && /^[A-Za-z_]\w*$/.test(name)) add(name,header);
    }
    for(const c of constants) add(c,'Constant');
    for(const pin of boards[board].analog) if(pin.startsWith('A')) add(pin,'Analog pin');
  }
  const filtered=ranked(items,prefix);
  // Do not turn Enter into an unrelated longer match after a complete token.
  if(!explicit && end===caret && filtered.some(item=>item.text===prefix)) return;
  return filtered.length?{start,end,items:filtered}:undefined;
}

export function selectCompletion(source:string,list:CompletionList,index:number){
  const item=list.items[index];
  return {
    code:source.slice(0,list.start)+item.text+source.slice(list.end),
    caret:list.start+(item.caret??item.text.length),
  };
}
