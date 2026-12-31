import {Fragment,useLayoutEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {tabLabel} from './sketchTabs.ts';
import type {EditorSessions} from './documentHistory.ts';
import {ChevronRight,RefreshCw,Square,Play,Check,Copy,FileCode2,AlertCircle} from 'lucide-react';
import type {BoardId} from '../boards/boards.ts';
import type {SketchSymbols} from './cppSymbols.ts';
import {folderPaths,type SketchFolder} from './sketchFolder.ts';
import {useCompletions} from './useCompletions.tsx';
import { LibraryIcon } from './Library.tsx';
import {useSourceActions,type ManageFiles} from './SourceActions.tsx';
import {compilerLocation,matchPair} from './sourceTools.ts';
import {useInsights} from './useInsights.tsx';

export function revealLine(line:number,column?:number) {
  const editor=document.querySelector<HTMLTextAreaElement>('[data-arduino-source]');
  if(!editor) return;
  const lines=editor.value.split('\n');
  const row=lines[line-1]??'';
  const start=lines.slice(0,line-1).reduce((offset,text)=>offset+text.length+1,0)+Math.min(row.length,(column??1)-1);
  editor.focus();
  editor.setSelectionRange(start,start+(column?1:row.length));
  const lineHeight=Number.parseFloat(getComputedStyle(editor).lineHeight)||24;
  editor.scrollTop=Math.max(0,(line-1)*lineHeight-editor.clientHeight/3);
  editor.scrollLeft=Math.max(0,((column??1)-1)*8.4-editor.clientWidth/3);
}

export function BuildLog({log,main,folder,jump}:{log:string;main:string;folder?:SketchFolder;
  jump:(path:string,line:number,column:number)=>void}){
  return <>{log.split(/(?<=\n)/).map((entry,i)=>{
    const target=compilerLocation(entry,main,folder);
    if(!target)return entry;
    return <Fragment key={i}><button className="compiler-link"
      title={'Open '+target.path+' at line '+target.line}
      onClick={()=>jump(target.path,target.line,target.column)}>{entry.replace(/\r?\n$/,'')}</button>{entry.endsWith('\n')?'\n':''}</Fragment>;
  })}</>;
}

function Files({paths,path,choose,prefix=''}:{paths:string[];path:string;choose:(p:string)=>void;prefix?:string}){
  const files=paths.filter(p=>p.startsWith(prefix));
  const folders=new Set(files.map(p=>p.slice(prefix.length)).filter(p=>p.includes('/')).map(p=>p.split('/')[0]));
  return <>
    {files.filter(p=>!p.slice(prefix.length).includes('/')).map(p=>
      <button key={p} className="side-item" title={p} aria-pressed={p===path} onClick={()=>choose(p)}>
        <LibraryIcon name="file"/><span className="truncate">{p.slice(prefix.length)}</span></button>)}
    {[...folders].map(dir=><details key={dir} open className="sketch-tree">
      <summary>{dir}</summary><Files paths={files} path={path} choose={choose} prefix={prefix+dir+'/'}/>
    </details>)}
  </>;
}

export function CodeLibrary({ symbols, filename, folder, choose }: {
  symbols:SketchSymbols; filename:string; folder?:SketchFolder; choose:(path:string)=>void;
}) {
  const {functions:outline,headers:libraries}=symbols;
  return <>
    {folder&&<h2 className="code-heading"><span className="truncate" title={folder.name}>{folder.name}</span></h2>}
    {folder && <>
      <Files paths={folderPaths(folder)} path={filename} choose={choose}/>
    </>}
    <details className="code-section" open><summary>Outline<ChevronRight/></summary>
    {outline.map(({name,line,start})=><button className="side-item" key={start} onClick={()=>revealLine(line)}><LibraryIcon name="function" /><span className="truncate" title={name+'()'}>{name}()</span><small>{line}</small></button>)}
    {!outline.length && <p className="aside-note">No functions yet</p>}
    </details>
    {libraries.length>0 && <details className="code-section" open><summary>Libraries<ChevronRight/></summary>
    {libraries.map(l=><div className="side-item" key={l}><LibraryIcon name="library" /><span className="truncate" title={l}>{l}</span>{l==='Arduino.h' && <small>Core</small>}</div>)}
    </details>}
  </>;
}

export function Source({sessions,output,code,filename,blocks,edit,pending,sketchKeys,current,select,run,reset,disabled,locked,running,
  board,installed,unavailable,symbols,folder,choose,openFolder,helpers,manage,mainCode,log,jump,showHelp=true}: ManageFiles & {
  log:string;jump:(path:string,line:number,column:number)=>void;showHelp?:boolean;
  sessions:EditorSessions;helpers?:string[];output?:ReactNode;
  board:BoardId;installed:string[];unavailable:boolean;symbols:SketchSymbols;
  folder?:SketchFolder;choose:(path:string)=>void;openFolder:(files:File[])=>void;
  sketchKeys:string[];current:string;select:(key:string)=>void;run:()=>void;reset:()=>void;disabled:boolean;locked:boolean;running:string[];
  code:string;filename:string;blocks:()=>void;edit:(source:string)=>void;pending:boolean;
}) {
  const multiple=sketchKeys.length>1;
  const live=running.includes(current);
  const compact=sketchKeys.length>3||!!folder;
  const gutter=useRef<HTMLDivElement>(null);
  const backdrop=useRef<HTMLPreElement>(null);
  const picker=useRef<HTMLInputElement>(null);
  const [history]=useState(()=>sessions.open(current,folder&&filename!==folder.main?filename:'',code));
  const {editor,inputProps,menu,position,apply}=useCompletions(code,edit,symbols,board,installed,folder,filename,history,helpers);
  const {toolbar,bar,match}=useSourceActions({
    editor,apply,mainCode,code,manage,filename,folder,locked,
    openPicker:()=>picker.current?.click(),blocks,pending,
    reset:!multiple&&live&&!disabled?reset:undefined,
  });
  const [caret,setCaret]=useState(-1);
  const searching=!!match;
  const pair=useMemo(()=>caret<0||searching?undefined:matchPair(symbols.masked,caret),[symbols,caret,searching]);
  const first=pair?.[0],second=pair?.[1],found=match?.from,until=match?.to;
  function syncScroll() {
    if(!editor.current) return;
    const {scrollTop,scrollLeft}=editor.current;
    if(gutter.current) gutter.current.style.transform=`translateY(${-scrollTop}px)`;
    if(backdrop.current) backdrop.current.style.transform=`translate(${-scrollLeft}px,${-scrollTop}px)`;
  }
  useLayoutEffect(syncScroll,[code]);
  const highlighted=useMemo(()=>{
    const marks=found!==undefined&&until!==undefined?[[found,until]]:
      [first,second].flatMap(n=>n===undefined?[]:[[n,n+1]]);
    function paint(a:number,b:number){
      if(!marks.some(([start,stop])=>start<b&&stop>a))return code.slice(a,b);
      const chunks=[];
      for(const [start,stop] of marks){
        if(start>=b||stop<=a)continue;
        chunks.push(code.slice(a,Math.max(a,start)),<mark key={start} data-unmatched={found===undefined&&second===undefined}>{code.slice(Math.max(a,start),Math.min(b,stop))}</mark>);
        a=Math.min(stop,b);
      }
      return <>{chunks}{code.slice(a,b)}</>;
    }
    let end=0;
    const spans=symbols.tokens.map(token=>{
      const plain=paint(end,token.start);
      end=token.end;
      return <Fragment key={token.start}>{plain}<span className={'syntax-'+token.kind}>
        {paint(token.start,token.end)}</span></Fragment>;
    });
    return <>{spans}{paint(end,code.length)}</>;
  },[code,symbols,first,second,found,until]);
  const lines=useMemo(()=>code.split('\n'),[code]);
  const insight=useInsights(code,filename,mainCode,folder,symbols,log,lines,editor,jump,showHelp);
  const guides=useMemo(()=>lines.map((line,i)=>{
    const columns=line.match(/^[ \t]*/)![0].replaceAll('\t','  ').length;
    return columns<2?null:<i key={i} style={{top:i*24,width:Math.floor(columns/2)*2+'ch'}}/>;
  }),[lines]);
  const [copyState, setCopyState] = useState('Copy code');
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState('Copied');
    } catch {
      setCopyState('Copy failed');
    }
    setTimeout(()=>setCopyState('Copy code'),1800);
  }
  return <div className="source" onKeyDownCapture={e=>{
    if(e.key==='F12'){e.preventDefault();insight.goAtCaret();}
    if((e.ctrlKey||e.metaKey)&&['f','h','t'].includes(e.key.toLowerCase()))insight.clear();
  }} onClickCapture={e=>{if((e.target as HTMLElement).closest('.source-bar'))insight.clear();}}>
    <div className="source-bar">
      <input type="file" multiple hidden ref={node=>{picker.current=node;node?.setAttribute('webkitdirectory','');}}
        onChange={event=>{
          const files=Array.from(event.currentTarget.files??[]);
          event.currentTarget.value='';
          if(files.length) openFolder(files);
        }}/>
      {!multiple&&!folder&&<div className="source-name">
        <FileCode2/><span className="truncate" title={filename}>{filename}</span>
      </div>}
      {multiple&&<>
        {!compact&&<div className="sketch-tabs" role="tablist" aria-label="Board sketches">
          {sketchKeys.map(key=><button key={key} role="tab" title={tabLabel(key)}
            aria-selected={key===current} disabled={locked} onClick={()=>select(key)}>
            {tabLabel(key)}{running.includes(key)&&<i className="dot lit" aria-label="Running"/>}
          </button>)}
        </div>}
        <select className="sketch-switch" aria-label="Board sketch" title={tabLabel(current)}
          value={current} disabled={locked} onChange={e=>select(e.target.value)}>
          {sketchKeys.map(key=><option key={key} value={key}>{tabLabel(key)}{running.includes(key)?' · Running':''}</option>)}
        </select>
      </>}
      {folder&&<select className="file-switch" aria-label="Sketch file" title={filename} value={filename} onChange={e=>choose(e.target.value)}>
        {folderPaths(folder).map(p=><option key={p} value={p}>{p}{p===folder.main?' (main)':''}</option>)}
      </select>}
      <div className="source-shortcuts">
        {multiple&&<>
          {live&&<button className="run-tab" title={'Reset '+tabLabel(current)} disabled={disabled} onClick={reset}><RefreshCw/></button>}
          <button className={live?'stop-tab':'run-tab'} aria-label={live?'Stop tab':'Run tab'}
            title={(live?'Stop ':'Run ')+tabLabel(current)} disabled={disabled} onClick={run}>{live?<Square/>:<Play/>}</button>
        </>}
        <button onClick={copy} title={copyState} aria-label={copyState} disabled={!code}>
          {copyState==='Copied'?<Check/>:copyState==='Copy failed'?<AlertCircle/>:<Copy/>}
        </button>
      </div>
      {toolbar}
    </div>
    {bar}
    <div className="sketch-editor">
      <div className="sketch-gutter"><div ref={gutter}>
        {lines.map((_,index)=>insight.gutter(index))}
      </div></div>
      <div className="sketch-input">
        <div className="sketch-backdrop" aria-hidden="true">
          <pre ref={backdrop}><span className="code-guides">{guides}{insight.underlines}</span>{highlighted}{'\n'}</pre>
        </div>
        <textarea {...inputProps} {...insight.input} data-arduino-source aria-label="Arduino sketch" value={code} wrap="off" spellCheck={false} autoCapitalize="off"
          onSelect={e=>{inputProps.onSelect();const t=e.currentTarget;setCaret(t.selectionStart===t.selectionEnd?t.selectionStart:-1);}}
          placeholder="Type or paste an Arduino sketch" aria-description="Tab indents. Shift+Tab outdents. Press Escape then Tab to leave the editor."
          onScroll={()=>{syncScroll();position();}}/>
        {menu}
      </div>
      {insight.overview}
    </div>
    <div className="source-foot">
      {output}
      <span className="truncate" role="status">{copyState!=='Copy code'?copyState:insight.info||
        (unavailable?'Library list unavailable':menu?'Enter or Tab to insert · Esc to close':insight.overview?'Select a line to edit or expand a fold':'')}</span>
      <span className="source-language" title="Ctrl+Space for suggestions · F12 for definition · Esc then Tab to leave editor">Arduino C++</span>
    </div>
  </div>;
}
