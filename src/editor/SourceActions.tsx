import {useEffect,useLayoutEffect,useMemo,useRef,useState,type RefObject} from 'react';
import {ArrowDown,ArrowUp,CaseSensitive,Check,Download,Ellipsis,FilePlus2,Pencil,Replace,Search,Trash2,FolderOpen,Grid2X2,RefreshCw,WandSparkles,X} from 'lucide-react';
import {cppStyle,findText,projectZip,replaceText} from './sourceTools.ts';
import type {SketchFolder,FileAction} from './sketchFolder.ts';
import type {SketchEdit} from './codeEditing.ts';

type Panel='menu'|'find'|'replace'|FileAction;
export function downloadSource(content:BlobPart,name:string,zip=false){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([content],{type:zip?'application/zip':'text/plain'}));
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export type ManageFiles={
  mainCode:string;
  manage:(action:FileAction,name:string)=>void;
};

type Props=ManageFiles&{
  code:string;filename:string;folder?:SketchFolder;locked:boolean;
  openPicker:()=>void;blocks:()=>void;pending:boolean;reset?:()=>void;
  editor:RefObject<HTMLTextAreaElement|null>;
  apply:(el:HTMLTextAreaElement,change:SketchEdit)=>void;
};

export function useSourceActions({editor,apply,code,filename,folder,mainCode,manage,locked,openPicker,blocks,pending,reset}:Props){
  const [panel,setPanel]=useState<Panel>();
  const [name,setName]=useState('');
  const [error,report]=useState('');
  const [formatting,setFormatting]=useState(false);
  const [query,setQuery]=useState(''),[replacement,setReplacement]=useState('');
  const [exact,setExact]=useState(false);
  const [index,setIndex]=useState(0);
  const find=useRef<HTMLInputElement>(null);
  const menu=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const searching=panel==='find'||panel==='replace';
  const matches=useMemo(()=>searching?findText(code,query,exact):[],[code,query,exact,searching]);
  const active=Math.min(index,Math.max(0,matches.length-1));
  const match=matches[active];
  function close(){
    report('');setPanel(undefined);(panel==='menu'?trigger:editor).current?.focus();
  }
  function search(replace:boolean){
    const t=editor.current;
    const selected=t?.value.slice(t.selectionStart,t.selectionEnd);
    if(selected&&!selected.includes('\n'))setQuery(selected);
    report('');setPanel(replace?'replace':'find');
    if(searching){find.current?.focus();find.current?.select();}
  }
  useLayoutEffect(()=>{
    if(searching){find.current?.focus();find.current?.select();}
  },[searching]);
  useLayoutEffect(()=>{
    const t=editor.current;
    if(!t||match===undefined)return;
    t.setSelectionRange(match,match+query.length);
    const row=code.slice(0,match).split('\n').length-1;
    t.scrollTop=Math.max(0,row*parseFloat(getComputedStyle(t).lineHeight)-t.clientHeight/3);
    const column=match-code.lastIndexOf('\n',match-1)-1;
    t.scrollLeft=Math.max(0,column*8.4-t.clientWidth/3);
  },[match,query,code,panel]);
  function step(dir:number){
    if(matches.length)setIndex((active+dir+matches.length)%matches.length);
  }
  function change(all:boolean){
    const t=editor.current;
    if(!t||match===undefined||t.value!==code)return;
    const focus=document.activeElement as HTMLElement;
    const text=all?replaceText(code,matches,query.length,replacement):replacement;
    const start=all?0:match;
    const pos=all?matches[0]+replacement.length:start+text.length;
    t.focus();
    apply(t,{from:start,to:all?code.length:start+query.length,text,start:pos,end:pos});
    if(all)setIndex(0);
    else{
      const after=code.slice(0,start)+text+code.slice(start+query.length);
      const i=findText(after,query,exact).findIndex(at=>at>=pos);
      setIndex(i===-1?0:i);
    }
    focus?.focus();
  }
  async function format(){
    const t=editor.current;
    if(!t||formatting||!code||locked)return;
    close();setFormatting(true);
    try{
      const clang=await import('@wasm-fmt/clang-format/vite');
      await clang.default();
      if(!t.isConnected||t.value!==code)return;
      const formatted=clang.format(code,filename.endsWith('.c')?'main.c':'main.cpp',cppStyle);
      if(!formatted.trim()&&code.trim())throw Error('Code could not be formatted.');
      if(formatted===code)return;
      const line=code.slice(0,t.selectionStart).split('\n').length-1;
      const pos=formatted.split('\n').slice(0,line).reduce((n,s)=>n+s.length+1,0);
      t.focus();
      apply(t,{from:0,to:code.length,text:formatted,start:pos,end:pos});
    }catch(e){report(e instanceof Error?e.message:'Could not format this file.');}
    finally{setFormatting(false);}
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.defaultPrevented||e.isComposing||document.querySelector('dialog[open]'))return;
      const k=e.key.toLowerCase();
      if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&(k==='f'||k==='h')){
        e.preventDefault();search(k==='h');return;
      }
      if((e.altKey&&e.shiftKey&&k==='f')||((e.ctrlKey||e.metaKey)&&!e.shiftKey&&k==='t')){
        e.preventDefault();void format();return;
      }
      if(e.key==='Escape'&&(panel||error)){e.preventDefault();close();}
    }
    function outside(e:PointerEvent){
      if(panel==='menu'&&!menu.current?.contains(e.target as Node))setPanel(undefined);
    }
    document.addEventListener('keydown',key);document.addEventListener('pointerdown',outside);
    return ()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',outside);};
  });
  const main=folder?.main??filename;
  const archive=()=>{
    const project=folder??{name:filename.replace(/\.ino$/i,''),main,files:{}};
    try{
      downloadSource(new Uint8Array(projectZip(project,mainCode)),project.name.replace(/[<>:"/\\|?*]/g,'_')+'.zip',true);
      close();
    }catch(e){report(String(e));}
  };
  const toolbar=<div className="source-actions" ref={menu}
    onBlur={e=>{if(panel==='menu'&&e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget))setPanel(undefined);}}
    onKeyDown={e=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
      if(panel!=='menu'){
        if(e.target===trigger.current&&e.key==='ArrowDown'){e.preventDefault();setPanel('menu');}
        return;
      }
      const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.source-tools-pop button:enabled'));
      if(!items.length)return;
      e.preventDefault();
      const index=items.indexOf(e.target as HTMLButtonElement);
      const next=e.key==='Home'?0:e.key==='End'?items.length-1:e.key==='ArrowDown'?index+1:index<=0?items.length-1:index-1;
      items[next%items.length].focus();
    }}>
    <button title="Find (Ctrl+F)" aria-label="Find in file" onClick={()=>search(false)}><Search/></button>
    <button ref={trigger} title="Code tools" aria-label="Code tools" aria-expanded={panel==='menu'} onClick={()=>{
      report('');setPanel(panel==='menu'?undefined:'menu');
    }}><Ellipsis/></button>
    {panel==='menu'&&<div className="source-tools-pop" role="group" aria-label="Code tools">
      <button autoFocus onClick={()=>search(true)}><Replace/>Find and replace<kbd>Ctrl H</kbd></button>
      <button disabled={formatting||locked||!code} onClick={format}><WandSparkles/>Auto format<kbd>Ctrl T</kbd></button>
      <button className="code-blocks" onClick={()=>{close();blocks();}}><Grid2X2/>
        {folder&&filename!==folder.main?'Main blocks':pending?'Apply to blocks':'View blocks'}
      </button>
      {reset&&<button onClick={()=>{close();reset();}}><RefreshCw/>Reset board</button>}
      <hr/>
      <button disabled={locked} onClick={()=>{close();openPicker();}}><FolderOpen/>Open code folder</button>
      <button disabled={locked} onClick={()=>{setName('');setPanel('new');}}><FilePlus2/>New file</button>
      <button disabled={locked} onClick={()=>{setName(filename);setPanel('rename');}}><Pencil/>Rename file</button>
      <button disabled={locked||filename===main} title={filename===main?'Keep the main sketch':undefined}
        onClick={()=>setPanel('delete')}><Trash2/>Delete file…</button>
      <hr/>
      <button aria-label="Download sketch" title={'Download '+filename} disabled={!code}
        onClick={()=>{downloadSource(code,filename.split('/').pop()!);close();}}><Download/>Download sketch</button>
      <button onClick={archive}><Download/>Export code folder (.zip)</button>
    </div>}
  </div>;
  const dismiss=<button type="button" aria-label="Close code tools" onClick={close}><X/></button>;
  const bar=<>
    {searching&&<div className="source-find" role="search" aria-label="Find in active file">
      <div>
        <button aria-label="Toggle replace" aria-pressed={panel==='replace'} onClick={()=>setPanel(panel==='find'?'replace':'find')}><Replace/></button>
        <input ref={find} aria-label="Find text" placeholder="Find in file" value={query} onChange={e=>{setIndex(0);setQuery(e.target.value);}}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();step(e.shiftKey?-1:1);}}}/>
        <button aria-pressed={exact} aria-label="Match case" title="Match case" onClick={()=>{setExact(!exact);setIndex(0);}}><CaseSensitive/></button>
        <small role="status">{query?(matches.length?(active+1)+' / '+matches.length:'No matches'):''}</small>
        <button disabled={!matches.length} aria-label="Previous match" onClick={()=>step(-1)}><ArrowUp/></button>
        <button disabled={!matches.length} aria-label="Next match" onClick={()=>step(1)}><ArrowDown/></button>
        {dismiss}
      </div>
      {panel==='replace'&&<div>
        <input aria-label="Replace with" placeholder="Replace with" value={replacement} onChange={e=>setReplacement(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();change(false);}}}/>
        <button disabled={!matches.length} onClick={()=>change(false)}>Replace</button>
        <button disabled={!matches.length} onClick={()=>change(true)}>Replace all</button>
      </div>}
    </div>}
    {(panel==='new'||panel==='rename'||panel==='delete')&&<form className="source-file-action"
      onSubmit={e=>{
        e.preventDefault();
        if(locked)return;
        try{manage(panel,name);close();}catch(err){report(err instanceof Error?err.message:String(err));}
      }}>
      {panel==='delete'?<span>Delete {filename} from this project?</span>:<input autoFocus aria-label="Project file path"
        placeholder="src/sensors/Pins.h" required value={name} onChange={e=>{report('');setName(e.target.value);}}/>}
      <button disabled={locked} type="submit"><Check/>{panel==='new'?'Create file':panel==='rename'?'Rename':'Delete file'}</button>
      {dismiss}
    </form>}
    {formatting&&<div className="source-file-action" role="status">Formatting…</div>}
    {error&&<div className="source-file-action" role="alert">{error}{dismiss}</div>}
  </>;
  return {toolbar,bar,match:match===undefined?undefined:{from:match,to:match+query.length}};
}
