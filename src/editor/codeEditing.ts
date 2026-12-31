import type {SketchSymbols} from './cppSymbols.ts';

const pairs:Record<string,string>={'(':')','[':']','{':'}'};
const indent='  '; // Match the two-column tab stops in the editor and gutter.

export type SketchEdit={
  from:number; to:number; text:string;
  start:number; end:number;
};

function replace(from:number,to:number,text:string,start=from+text.length,end=start):SketchEdit {
  return {from,to,text,start,end};
}

function inLiteral(code:string,at:number,symbols:SketchSymbols){
  const token=symbols.tokens.find(t=>t.start<at && at<=t.end && (t.kind==='comment'||t.kind==='string'));
  if(!token) return false;
  if(at<token.end) return true;
  const value=code.slice(token.start,token.end);
  if(token.kind==='comment') return value.startsWith('//') || !value.endsWith('*/');
  const raw=value.match(/^(?:u8|u|U|L)?R"([^\s()\\]{0,16})\(/);
  if(raw) return !value.endsWith(')'+raw[1]+'"');
  const quote=value.search(/["']/);
  if(quote<0) return false;
  if(quote===value.length-1 || !value.endsWith(value[quote])) return true;
  let slash=0;
  for(let i=value.length-2;value[i]==='\\';i--) slash++;
  return slash%2===1;
}

function lineStart(code:string,at:number){
  return at ? code.lastIndexOf('\n',at-1)+1 : 0;
}

function indentLines(code:string,start:number,end:number,outdent:boolean){
  const from=lineStart(code,start);
  // A selection ending at column zero doesn't include the next line.
  const to=end>start && code[end-1]==='\n'?end-1:end;
  const last=code.indexOf('\n',to);
  const stop=last<0?code.length:last;
  let firstDelta=0;
  const text=code.slice(from,stop).split('\n').map((line,i)=>{
    const next=outdent?line.replace(/^(?:\t| {1,2})/,''):(line.startsWith('\t')?'\t':indent)+line;
    if(i===0) firstDelta=next.length-line.length;
    return next;
  }).join('\n');
  const delta=text.length-(stop-from);
  if(!delta) return;
  return replace(from,stop,text,Math.max(from,start+firstDelta),Math.max(from,end+delta));
}

// Only keyboard edits pass through here. Paste, IME composition and undo
// remain native textarea operations. A zero-length replacement moves the caret.
export function sketchEdit(code:string,start:number,end:number,key:string,shift:boolean,symbols:SketchSymbols):SketchEdit|undefined {
  const selected=start!==end;
  if(key==='Tab' && (selected||shift)) return indentLines(code,start,end,shift);
  const next=code[end], prev=code[start-1];
  const close=pairs[key];
  if(close && selected) return replace(start,end,key+code.slice(start,end)+close,start+1,end+1);
  if(key==='Enter' || key==='Tab' || key==='Backspace' || key==='}'){
    const from=lineStart(code,start);
    const before=code.slice(from,start);
    const prefix=before.match(/^[ \t]*/)![0];
    const unit=prefix.startsWith('\t')?'\t':indent;
    if(key==='Tab') return replace(start,end,unit==='\t'?unit:indent.slice(before.split('\t').at(-1)!.length%2));
    if(key==='Enter'){
      const last=symbols.masked.slice(from,start).trimEnd().at(-1);
      const closing=last && pairs[last];
      const inner='\n'+prefix+(closing?unit:'');
      if(closing){
        const spaces=code.slice(end).match(/^[ \t]*/)![0].length;
        if(code[end+spaces]===closing)
          return replace(start,end+spaces,inner+'\n'+prefix,start+inner.length);
      }
      return replace(start,end,inner);
    }
    if(selected) return;
    if(before===prefix && key==='Backspace' && prefix.endsWith(indent))
      return replace(start-indent.length,end,'');
    if(key==='}' && before===prefix && prefix && !inLiteral(code,start,symbols)){
      const dedented=prefix.replace(/(?:\t| {1,2})$/,'');
      // The user pressed Enter after a statement, then typed the closing brace.
      const following='\n'+dedented+'}';
      if(code.startsWith(following,end)) return replace(from,end+following.length,dedented+'}');
      if(next!=='}') return replace(from,end,dedented+'}');
    }
  }
  if(selected || inLiteral(code,start,symbols)) return;
  if(key==='Backspace' && prev && pairs[prev] && pairs[prev]===next) return replace(start-1,end+1,'');
  if(key===next && ')]}'.includes(key)) return replace(start,start,'',start+1);
  if(close && (!next || /[\s)\]},;:]/.test(next))) return replace(start,end,key+close,start+1);
}
