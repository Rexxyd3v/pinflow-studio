import type * as Blockly from 'blockly';

type BlockState=Blockly.serialization.blocks.State;
const root='pf_cpp_sketch';
const raw='pf_cpp_raw';

function maskedCpp(source:string) {
  // Keep offsets stable while ignoring delimiters inside comments, directives and strings.
  const token=/^[ \t]*#(?:[^\r\n\\]|\\(?:\r?\n|.))*|\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\r\n]*|(?:u8|[uUL])?"(?:[^"\\\r\n]|\\[\s\S])*"|(?:[uUL])?'(?:[^'\\\r\n]|\\[\s\S])*'/gm;
  return source.replace(token, match=>match.replace(/[^\r\n]/g,' '));
}

function nextChain(blocks:BlockState[]) {
  for(let index=blocks.length-2;index>=0;index--) {
    blocks[index].next={block:blocks[index+1]};
  }
  return blocks.length?{DO:{block:blocks[0]}}:undefined;
}

function rawBlock(code:string):BlockState {return {type:raw,fields:{CODE:code}};}

function statement(source:string):BlockState {
  const masked=maskedCpp(source);
  const opening=masked.indexOf('(');
  if(opening<0) return rawBlock(source);
  const before=source.slice(0,opening);
  const symbol=before.match(/([A-Za-z_]\w*(?:(?:\.|->|::)[A-Za-z_]\w*)*)[ \t]*$/);
  if(!symbol) return rawBlock(source);
  const prefix=before.slice(0,symbol.index);
  const name=symbol[1];
  // Calls must stand alone, or be on the right-hand side of a plain assignment.
  if(prefix.trim() && !/^\s*(?:(?:[\w:]+\s+)+)?[A-Za-z_]\w*\s*=\s*$/.test(prefix)) return rawBlock(source);
  if(/^(?:if|while|for|switch|return|catch|sizeof|static_assert|do)$/.test(name)) return rawBlock(source);
  let depth=1,index=opening+1;
  for(;index<masked.length;index++) {
    if(masked[index]==='(') depth++;
    if(masked[index]===')' && --depth===0) break;
  }
  if(depth!==0 || !/^\)\s*;\s*$/.test(masked.slice(index))) return rawBlock(source);
  const type=name==='map'?'pf_cpp_map':/^(?:lcd\w*|display\w*)(?:\.|->)print(?:ln)?$/i.test(name)?'pf_cpp_lcd':'pf_cpp_call';
  return {type,fields:{BEFORE:prefix,NAME:name,SPACE:before.slice(symbol.index!+name.length),ARGS:source.slice(opening+1,index),AFTER:source.slice(index+1)}};
}

function statements(source:string,masked:string):BlockState[] {
  const parts:BlockState[]=[];
  let start=0,paren=0,brace=0,bracket=0;
  for(let i=0;i<masked.length;i++) {
    switch(masked[i]) {
      case '(': paren++;break;
      case ')': paren--;break;
      case '{': brace++;break;
      case '}': brace--;break;
      case '[': bracket++;break;
      case ']': bracket--;break;
      case ';':
        if(!paren&&!brace&&!bracket) {
          parts.push(statement(source.slice(start,i+1)));
          start=i+1;
        }
    }
    if(parts.length>=80) return [rawBlock(source)];
  }
  if(start<source.length) {
    const tail=source.slice(start);
    if(!tail.trim() && parts.length) {
      const last=parts.at(-1)!.fields!;
      const key=parts.at(-1)!.type===raw?'CODE':'AFTER';
      last[key]+=tail;
    } else parts.push(rawBlock(tail));
  }
  return parts;
}

export function cppWorkspace(source:string):ReturnType<typeof Blockly.serialization.workspaces.save> {
  const make=(blocks:BlockState[])=>({blocks:{languageVersion:0,blocks:[{
    type:root,x:30,y:25,inputs:nextChain(blocks)
  }]}});
  if(!source) return make([]);
  // Preprocessor branches and raw string literals can change lexical boundaries.
  if(/^[ \t]*#\s*(?:if|ifdef|ifndef|elif|else|endif)\b/m.test(source) || /\b(?:u8|[uUL])?R"/.test(source)) return make([rawBlock(source)]);
  const code=maskedCpp(source);
  const parts:BlockState[]=[];
  const signatures=new Map<number,{start:number;name:string}>();
  for(const match of code.matchAll(/\bvoid\s+(setup|loop)\s*\(\s*(?:void\s*)?\)\s*\{/g)) {
    signatures.set(match.index!+match[0].length-1,{start:match.index!,name:match[1]});
  }
  let cursor=0,level=0,found:{position:number;start:number;name:string}|undefined;
  for(let i=0;i<code.length;i++) {
    if(code[i]==='{') {
      const signature=level===0?signatures.get(i):undefined;
      if(signature) {
        found={position:i,...signature};
      }
      level++;
    }
    if(code[i]==='}' && --level===0 && found) {
      if(found.start>cursor) parts.push(rawBlock(source.slice(cursor,found.start)));
      parts.push({type:'pf_cpp_function',fields:{NAME:found.name,HEAD:source.slice(found.start,found.position+1)},
        inputs:nextChain(statements(source.slice(found.position+1,i),code.slice(found.position+1,i)))});
      cursor=i+1;found=undefined;
    }
    if(level<0) return make([rawBlock(source)]);
  }
  if(level!==0 || !parts.length || parts.length>20) return make([rawBlock(source)]);
  if(cursor<source.length) parts.push(rawBlock(source.slice(cursor)));
  return make(parts);
}

export const importedBlockTypes=[
  'pf_cpp_sketch','pf_cpp_function','pf_cpp_raw','pf_cpp_call','pf_cpp_map','pf_cpp_lcd',
] as const;

export function cppLibraries(source:string):string[] {
  const include=/^\s*#\s*include\s*[<"]([A-Za-z_][\w.+-]*\.h)[>"]/gm;
  return [...new Set(Array.from(source.matchAll(include),match=>match[1].slice(0,-2)))].filter(name=>name!=='Arduino');
}
