import {cppHighlight, type CodeToken} from './cppHighlight.ts';

export type SketchFunction = {name:string; start:number; open:number; end:number; line:number};

// Keep source offsets intact for the outline, completions and lossless Blocks import.
export function sketchSymbols(source:string, tokens:CodeToken[]=cppHighlight(source)) {
  const headers=new Set<string>();
  let masked='', cursor=0;
  for(const token of tokens) {
    if(token.kind==='keyword' && source[token.start]==='#') {
      const header=source.slice(token.start).match(/^#[ \t]*include[ \t]*(?:<([^>\r\n]+)>|"([^"\r\n]+)")/);
      if(header) headers.add(header[1]??header[2]);
    }
    if(token.kind!=='string' && token.kind!=='comment') continue;
    masked+=source.slice(cursor,token.start)+source.slice(token.start,token.end).replace(/[^\r\n]/g,' ');
    cursor=token.end;
  }
  masked+=source.slice(cursor);
  masked=masked.replace(/^[ \t]*#(?:[^\r\n\\]|\\(?:\r?\n|.))*/gm, text=>text.replace(/[^\r\n]/g,' '));

  const functions:SketchFunction[]=[];
  let level=0, boundary=0, line=1, last=0;
  let current:SketchFunction|undefined;
  for(let i=0;i<masked.length;i++){
    const c=masked[i];
    if(c===';' && !level) boundary=i+1;
    if(c==='{' && level++===0){
      // A top-level definition with a return type. Leave classes, lambdas,
      // prototypes and complex declarators as editable raw C++.
      const head=masked.slice(boundary,i).trimStart();
      const signature=head.match(/^((?:[\w:]+[\s*&]+)+)([A-Za-z_]\w*)\s*\([^;{}]*\)\s*(?:noexcept\s*)?$/);
      if(!signature) continue;
      const start=i-head.length;
      line+=masked.slice(last,start).split('\n').length-1;
      last=start;
      current={name:signature[2],start,open:i,end:-1,line};
      functions.push(current);
    }
    if(c==='}'){
      if(--level<0) break;
      if(level===0){
        if(current) current.end=i;
        current=undefined;
        boundary=i+1;
      }
    }
  }
  return {functions,headers:[...headers],masked,balanced:level===0,tokens};
}

export type SketchSymbols = ReturnType<typeof sketchSymbols>;
