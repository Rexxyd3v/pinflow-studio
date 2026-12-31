import type {SketchFolder} from './sketchFolder.ts';
import {folderPaths,validateFolder} from './sketchFolder.ts';
import {strToU8,zipSync} from 'fflate';

export function projectZip(folder:SketchFolder,code:string){
  validateFolder(folder);
  const files:Record<string,string>={...folder.files,[folder.main]:code};
  if(!/^[^/]+\.ino$/i.test(folder.main)||Object.keys(folder.files).some(p=>/\.ino$/i.test(p)))
    files['.pinflow-entry.json']=JSON.stringify({main:folder.main});
  return zipSync(Object.fromEntries(Object.entries(files).map(([path,value])=>[path,strToU8(value)])),{level:1});
}

export function compilerLocation(line:string,main:string,folder?:SketchFolder){
  const clean=line.replace(/^\s*(?:In file included from|from)\s+/i,'').replace(/\x1b\[[0-9;]*m/g,'').replaceAll('\\','/');
  const parts=clean.match(/^(.+?\.(?:ino|cpp|cc|cxx|c|s|h|hh|hpp|hxx|inl|inc|tpp)):(\d+)(?::(\d+))?(?=[:,\s]|$)/i);
  if(!parts||!Number(parts[2]))return;
  const origin=parts[1].trim().toLowerCase().replace(/^\.\//,'');
  const files=folder?folderPaths(folder):[main];
  const external=/(?:^|\/)(?:libraries|packages|cores|variants)\//.test(origin);
  const staged=origin.match(/(?:^|\/)(?:pinflowsketch|simulation|sketch)\/(.+)$/)?.[1]?.replace(/^\.\//,'');
  if(external&&!staged&&!files.some(f=>origin===f.toLowerCase()))return;
  // Absolute paths from vendor include trees can share a header basename.
  const fromFolder=folder&&origin.split('/').at(-2)===folder.name.toLowerCase();
  const absolute=/^(?:[a-z]:)?\//.test(origin);
  const path=files.filter(f=>origin===f.toLowerCase()||(staged?staged===f.toLowerCase():origin.endsWith('/'+f.toLowerCase())&&(!absolute||!!fromFolder||f.includes('/')||f===main)))
    .sort((a,b)=>b.length-a.length)[0]??
    (/(?:^|\/)(?:pinflowsketch|simulation)\.ino$/.test(origin)?main:undefined);
  if(path)return {path,line:Number(parts[2]),column:Math.max(1,Number(parts[3]??1))};
}

export function matchPair(masked:string,caret:number){
  const chars='()[]{}';
  const at=masked[caret]&&chars.includes(masked[caret])?caret:caret-1;
  if(at<0||at>=masked.length)return;
  const type=chars.indexOf(masked[at]);
  if(type<0)return;
  const dir=type%2?-1:1;
  const stack=[type];
  for(let i=at+dir;i>=0&&i<masked.length;i+=dir){
    const next=chars.indexOf(masked[i]);
    if(next<0)continue;
    if(type%2===next%2){stack.push(next);continue;}
    if(stack.pop()!==next-dir)return [at];
    if(!stack.length)return [Math.min(i,at),Math.max(i,at)];
  }
  return [at];
}

export function findText(code:string,query:string,exact:boolean){
  if(!query)return [];
  const escaped=query.replace(/[.*+?^$()|[\]\\{}]/g,'\\$&');
  return Array.from(code.matchAll(new RegExp(escaped,exact?'g':'gi')),m=>m.index!);
}

export function replaceText(code:string,positions:number[],length:number,replacement:string){
  let out='',start=0;
  for(const at of positions){
    out+=code.slice(start,at)+replacement;
    start=at+length;
  }
  return out+code.slice(start);
}

export const cppStyle='{BasedOnStyle: LLVM, IndentWidth: 2, ColumnLimit: 100, SortIncludes: Never, IncludeBlocks: Preserve, ReflowComments: Never, AllowShortFunctionsOnASingleLine: Empty, InsertNewlineAtEOF: true}';
