import type * as Blockly from 'blockly';
import {sketchSymbols} from './cppSymbols.ts';

type BlockState=Blockly.serialization.blocks.State;
const root='pf_cpp_sketch';
const raw='pf_cpp_raw';

function nextChain(blocks:BlockState[]) {
  for(let index=blocks.length-2;index>=0;index--) {
    blocks[index].next={block:blocks[index+1]};
  }
  return blocks.length?{DO:{block:blocks[0]}}:undefined;
}

function rawBlock(code:string):BlockState {return {type:raw,fields:{CODE:code}};}

function statement(source:string,masked:string):BlockState {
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
          parts.push(statement(source.slice(start,i+1),masked.slice(start,i+1)));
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
  // A conditional directive may select different function boundaries.
  if(/^[ \t]*#\s*(?:if|ifdef|ifndef|elif|else|endif)\b/m.test(source)) return make([rawBlock(source)]);
  const {functions,masked,balanced}=sketchSymbols(source);
  if(!balanced || !functions.length || functions.length>64) return make([rawBlock(source)]);
  const parts:BlockState[]=[];
  let cursor=0,count=1;
  for(const {start,open,end,name} of functions) {
    if(start>cursor) parts.push(rawBlock(source.slice(cursor,start)));
    const body=statements(source.slice(open+1,end),masked.slice(open+1,end));
    count+=body.length;
    if(count+parts.length+2>2000) return make([rawBlock(source)]);
    parts.push({type:'pf_cpp_function',fields:{NAME:name,HEAD:source.slice(start,open+1)},inputs:nextChain(body)});
    cursor=end+1;
  }
  if(cursor<source.length) parts.push(rawBlock(source.slice(cursor)));
  return make(parts);
}

export const importedBlockTypes=[
  'pf_cpp_sketch','pf_cpp_function','pf_cpp_raw','pf_cpp_call','pf_cpp_map','pf_cpp_lcd',
] as const;

export function cppLibraries(source:string):string[] {
  return libraryNames(sketchSymbols(source).headers);
}

export function libraryNames(headers:string[]) {
  const names=headers.filter(h=>/^[A-Za-z_][\w.+-]*\.(?:h|hpp|hh|hxx)$/.test(h)).map(h=>h.slice(0,h.lastIndexOf('.')));
  return [...new Set(names)].filter(name=>name!=='Arduino');
}
