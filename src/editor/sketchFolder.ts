import {sketchSymbols} from './cppSymbols.ts';

export type SourceFiles=Record<string,string>;
export type SketchFolder={name:string; main:string; files:SourceFiles};
export const headerFile=/\.(?:h|hpp|hh|hxx|inc|tpp|inl)$/i;
const sourceFile=/\.(?:ino|cpp|c|cc|cxx|S)$/i;
const maxFiles=256;
const maxBytes=2*1024*1024;
const skipped=/^(?:\.|node_modules$|build$|dist$|out$|cmake-build-|__MACOSX$)/i;
function checkPath(path:string){
  if(path.length>200 || path.toLowerCase()==='build_opt.h' || !headerFile.test(path)&&!sourceFile.test(path) ||
    path.split('/').some(p=>!p || p.startsWith('.') || /[. ]$|[<>:"\\|?*\x00-\x1f]|\s$/.test(p) ||
      /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(p))){
    throw Error('Unsupported source path: '+path);
  }
}

export function validateFolder(value:unknown):asserts value is SketchFolder {
  const folder=value as SketchFolder;
  if(!folder || typeof folder.name!=='string' || !folder.name || folder.name.length>255 ||
      typeof folder.main!=='string' || !sourceFile.test(folder.main) ||
      !folder.files || typeof folder.files!=='object'||Array.isArray(folder.files) ||
      Object.keys(folder.files).length>=maxFiles) throw Error('Invalid sketch folder.');
  const seen=new Set<string>();
  for(const path of [folder.main,...Object.keys(folder.files)]){
    checkPath(path);
    if(seen.has(path.toLowerCase()) || (path!==folder.main && typeof folder.files[path]!=='string'))
      throw Error('Invalid or duplicate source file: '+path);
    seen.add(path.toLowerCase());
  }
  for(const path of seen){
    let slash=path.indexOf('/');
    while(slash>=0){
      if(seen.has(path.slice(0,slash)))throw Error('A file cannot also be a directory: '+path);
      slash=path.indexOf('/',slash+1);
    }
  }
}

// Import a snapshot. The source folder on disk is never written to.
export async function readSketchFolder(input:readonly Pick<File,'webkitRelativePath'|'size'|'text'>[]){
  let name=input[0]?.webkitRelativePath.split('/')[0];
  if(!name) throw Error('Choose a folder containing Arduino or C++ files.');
  let files:SourceFiles={};
  let entryHint:string|undefined;
  let total=0, count=0;
  const decoderError='Choose a folder with UTF-8 source files.';
  for(const file of input){
    const [root,...parts]=file.webkitRelativePath.split('/');
    const path=parts.join('/');
    if(path==='.pinflow-entry.json'&&root===name&&file.size<=2048){
      const hint=JSON.parse(await file.text());
      if(typeof hint?.main!=='string')throw Error('Invalid PinFlow entry file.');
      checkPath(hint.main);
      entryHint=hint.main;
      continue;
    }
    if(parts.some(p=>skipped.test(p)) || !(sourceFile.test(path)||headerFile.test(path))) continue;
    if(root!==name || Object.hasOwn(files,path)) throw Error('Invalid folder selection.');
    checkPath(path);
    total+=file.size;
    if(++count>maxFiles || total>maxBytes) throw Error('Choose a smaller sketch folder (up to 256 files and 2 MB).');
    const text=await file.text();
    if(text.includes('\0') || text.includes('\uFFFD')) throw Error(path+' · '+decoderError);
    files[path]=text.replace(/\r\n?/g,'\n');
  }
  if(!count) throw Error('No Arduino, C/C++ or header files found in this folder.');
  let paths=Object.keys(files).sort();
  // A zip often adds a wrapper directory. Rebase a single nested sketch
  // so its own src/ and relative #include paths are still compiled by Arduino.
  const nested=paths.find(p=>/\.ino$/i.test(p));
  if(!entryHint&&nested?.includes('/') && !paths.includes('src/main.cpp')){
    const prefix=nested.slice(0,nested.lastIndexOf('/')+1);
    if(paths.every(p=>p.startsWith(prefix))){
      name=prefix.split('/').at(-2)!;
      files=Object.fromEntries(paths.map(path=>[path.slice(prefix.length),files[path]]));
      paths=Object.keys(files).sort();
    }
  }
  const sketches=paths.filter(p=>/\.ino$/i.test(p));
  if(entryHint&&(!Object.hasOwn(files,entryHint)||!sourceFile.test(entryHint)))
    throw Error('The saved main sketch is missing. Check '+entryHint+'.');
  const main=entryHint??sketches.find(p=>p.toLowerCase()===name.toLowerCase()+'.ino')??
    sketches.find(p=>!p.includes('/'))??
    paths.find(p=>/^(?:src\/)?main\.cpp$/i.test(p))??
    sketches.find(p=>/^src\/[^/]+\.ino$/i.test(p))??
    paths.find(p=>/\.(?:cpp|cc|cxx)$/i.test(p)&&/\bvoid\s+(?:setup|loop)\s*\(/.test(files[p]));
  // Arduino ignores .ino files outside the sketch root. Never silently
  // build an empty program in place of an actual nested sketch.
  if(!main && sketches.length)
    throw Error('Open the folder containing '+sketches[0]+' directly so Arduino can build it as the main sketch.');
  const entry=main??'Sketch.ino';
  const code=files[entry]??'#include <Arduino.h>\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n';
  delete files[entry];
  const folder={name,main:entry,files};
  validateFolder(folder);
  return {folder,code};
}

export function folderPaths(folder:SketchFolder){
  return [folder.main,...Object.keys(folder.files).sort()];
}

export type FileAction='new'|'rename'|'delete';

// All changes happen in the project snapshot, never in the imported directory.
export function changeFile(folder:SketchFolder,code:string,active:string,action:FileAction,name:string){
  const next={...folder,files:{...folder.files}};
  const main=active===folder.main;
  if(!main&&!Object.hasOwn(folder.files,active))throw Error('Select a project file first.');
  if(action==='delete'){
    if(main)throw Error('Keep the main sketch.');
    delete next.files[active];
    return {folder:next,code,path:next.main};
  }
  const path=name.trim().replaceAll('\\','/');
  checkPath(path);
  const paths=pathIndex(folder);
  const existing=paths.get(path.toLowerCase());
  if(existing && (action==='new'||existing!==active))throw Error('That file already exists.');
  if(action==='new'){
    if(/\/[^/]+\.ino$/i.test(path))throw Error('Create additional .ino tabs at the project root.');
    next.files[path]=headerFile.test(path)?'#pragma once\n':'';
  }else{
    if(main){
      if(!sourceFile.test(path)||/\.ino$/i.test(active)!==/\.ino$/i.test(path))
        throw Error('Keep the main sketch type.');
      next.main=path;
    }else{
      if(/\.ino$/i.test(path)&&path.includes('/'))throw Error('Create additional .ino tabs at the project root.');
      delete next.files[active];
      next.files[path]=folder.files[active];
    }
    // Moving a file can change both includes in that file and references to it.
    for(const old of folderPaths(folder)){
      const file=old===active?path:old;
      const src=old===folder.main?code:folder.files[old];
      const rewritten=rewriteHeaders(src,header=>{
        const target=resolveHeader(paths,old,header);
        if(!target || (target!==active&&old!==active))return header;
        const newTarget=target===active?path:target;
        const dir=file.slice(0,file.lastIndexOf('/')+1);
        return newTarget.startsWith(dir)?newTarget.slice(dir.length):newTarget;
      });
      if(file===next.main)code=rewritten;
      else next.files[file]=rewritten;
    }
  }
  validateFolder(next);
  return {folder:next,code,path};
}

export function localHeaders(folder:SketchFolder,path:string){
  const base=path.slice(0,path.lastIndexOf('/')+1);
  return folderPaths(folder).filter(p=>p!==path && headerFile.test(p)).map(p=>
    base&&p.startsWith(base)?p.slice(base.length):p.startsWith('include/')?p.slice(8):p);
}

// Resolve relative to the original file, before Arduino relocates the main
// sketch. Avoid modifying comments, strings and non-project includes.
function resolveHeader(paths:Map<string,string>,file:string,header:string){
  const parts=file.split('/').slice(0,-1);
  for(const entry of header.split('/')){
    if(entry==='..'){if(!parts.length)return;parts.pop();}
    else if(entry!=='.')parts.push(entry);
  }
  return paths.get(parts.join('/').toLowerCase())??paths.get(header.toLowerCase())??paths.get('include/'+header.toLowerCase());
}
function rewriteHeaders(source:string,replace:(header:string)=>string){
  let out='',last=0;
  for(const tok of sketchSymbols(source).tokens){
    if(tok.kind!=='keyword'||source[tok.start]!=='#')continue;
    const match=source.slice(tok.start).match(/^(#[ \t]*include[ \t]*[<"])([^">\r\n]+)[">]/);
    if(!match)continue;
    const start=tok.start+match[1].length;
    out+=source.slice(last,start)+replace(match[2]);
    last=start+match[2].length;
  }
  return out+source.slice(last);
}
const pathIndex=(folder:SketchFolder)=>new Map(folderPaths(folder).map(p=>[p.toLowerCase(),p]));

// Index only the other files. Typing in the active file should never re-scan
// the rest of a large folder or suggest installing project-local headers.
export function folderIndex(folder:SketchFolder,main:string,active:string){
  const files=folderPaths(folder);
  const paths=pathIndex(folder);
  const helpers=new Set<string>();
  const external=new Set<string>();
  function local(path:string,header:string){
    return !!resolveHeader(paths,path,header);
  }
  for(const path of files){
    if(path===active) continue;
    // Bundled examples are separate programs, not dependencies of the sketch.
    if(/^(examples|tests?)\//i.test(path) && path!==folder.main) continue;
    const symbols=sketchSymbols(path===folder.main?main:folder.files[path]);
    for(const header of symbols.headers) if(!local(path,header))external.add(header);
    for(const fn of symbols.functions){
      if(fn.name==='setup'||fn.name==='loop')continue;
      if(/\.(?:cpp|cc|cxx|c)$/i.test(path) && /\bstatic\b/.test(symbols.masked.slice(fn.start,fn.open)))continue;
      helpers.add(fn.name);
    }
  }
  return {
    helpers:[...helpers],
    libraries:(headers:string[])=>[...external,...headers.filter(h=>!local(active,h))],
  };
}

// Arduino CLI expects a root .ino, even for a src/main.cpp sketch. Keep
// C++ translation units separate so static globals and #pragma once still work.
export function buildSources(code:string,folder?:SketchFolder){
  if(!folder) return {source:code,files:undefined};
  if(/\.ino$/i.test(folder.main)){
    const paths=pathIndex(folder);
    const source=folder.main.includes('/')?rewriteHeaders(code,h=>resolveHeader(paths,folder.main,h)??h):code;
    return {source,files:Object.keys(folder.files).length?folder.files:undefined};
  }
  return {source:'#include <Arduino.h>\n',files:{...folder.files,[folder.main]:code}};
}
