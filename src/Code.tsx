import {Fragment,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {tabLabel} from './sketchTabs.ts';
import { RefreshCw, Square, Play, Check, ChevronRight, Copy, Download, FileCode2, Grid2X2 } from 'lucide-react';
import {cppHighlight} from './cppHighlight.ts';
import { LibraryIcon } from './Library.tsx';

function revealLine(line:number) {
  const editor=document.querySelector<HTMLTextAreaElement>('[data-arduino-source]');
  if(!editor) return;
  const lines=editor.value.split('\n');
  const start=lines.slice(0,line-1).reduce((offset,text)=>offset+text.length+1,0);
  editor.focus();
  editor.setSelectionRange(start,start+(lines[line-1]?.length??0));
  const lineHeight=Number.parseFloat(getComputedStyle(editor).lineHeight)||24;
  editor.scrollTop=Math.max(0,(line-1)*lineHeight-editor.clientHeight/3);
}

export function CodeLibrary({ code, filename }: {
  code: string; filename: string;
}) {
  const lines = code.split('\n');
  const outline = lines.flatMap((line,i)=>{
    const name = line.match(/^(?:static )?(?:void|double|float|bool|long|int)\s+(\w+)\(/)?.[1];
    return name ? [{name,line:i+1}] : [];
  });
  const libraries=[...new Set(lines.flatMap(line=>line.match(/^\s*#\s*include\s*[<"]([^>"]+)[>"]/)?.slice(1)??[]))];
  return <>
    <h2>Project</h2>
    <button className="side-item" aria-pressed="true" onClick={()=>revealLine(1)}>
      <LibraryIcon name="file" /><span className="truncate" title={filename}>{filename}</span></button>
    <h3>Outline</h3>
    {outline.map(({name,line})=><button className="side-item" key={line} onClick={()=>revealLine(line)}><LibraryIcon name="function" />{name}()<small>{line}</small></button>)}
    {!outline.length && <p className="aside-note">No functions yet</p>}
    <h3>Libraries</h3>
    {libraries.map(l=><div className="side-item" key={l}><LibraryIcon name="library" /><span className="truncate" title={l}>{l}</span>{l==='Arduino.h' && <small>Core</small>}</div>)}
    {!libraries.length && <p className="aside-note">No libraries in use</p>}
  </>;
}

export function Source({code,filename,blocks,edit,pending,sketchKeys,current,select,run,reset,disabled,locked,running}: {
  sketchKeys:string[];current:string;select:(key:string)=>void;run:()=>void;reset:()=>void;disabled:boolean;locked:boolean;running:string[];
  code:string;filename:string;blocks:()=>void;edit:(source:string)=>void;pending:boolean;
}) {
  const activeTab=useRef<HTMLButtonElement>(null);
  useLayoutEffect(()=>{
    activeTab.current?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[current]);
  const gutter=useRef<HTMLDivElement>(null);
  const backdrop=useRef<HTMLPreElement>(null);
  const editor=useRef<HTMLTextAreaElement>(null);
  function syncScroll() {
    if(!editor.current) return;
    const {scrollTop,scrollLeft}=editor.current;
    if(gutter.current) gutter.current.style.transform=`translateY(${-scrollTop}px)`;
    if(backdrop.current) backdrop.current.style.transform=`translate(${-scrollLeft}px,${-scrollTop}px)`;
  }
  useLayoutEffect(syncScroll,[code]);
  const highlighted=useMemo(()=>{
    let end=0;
    const spans=cppHighlight(code).map(token=>{
      const plain=code.slice(end,token.start);
      end=token.end;
      return <Fragment key={token.start}>{plain}<span className={'syntax-'+token.kind}>
        {code.slice(token.start,token.end)}</span></Fragment>;
    });
    return <>{spans}{code.slice(end)}</>;
  },[code]);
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
  function download() {
    const anchor = document.createElement('a');
    anchor.href = URL.createObjectURL(new Blob([code],{type:'text/plain'}));
    anchor.download = filename;
    anchor.click();
    setTimeout(()=>URL.revokeObjectURL(anchor.href),2000);
  }
  return <div className="source">
    <div className="source-bar">
      <div className="sketch-tabs" role="tablist" aria-label="Board sketches">
        {sketchKeys.map(key=><button className="quiet" key={key} role="tab"
          aria-selected={key===current} disabled={locked} onClick={()=>select(key)}
          ref={key===current?activeTab:undefined}
          title={tabLabel(key)}><FileCode2/>{sketchKeys.length===1?filename:tabLabel(key)+'.ino'}
          {running.includes(key)&&<i className="dot lit" aria-label="Running"/>}</button>)}
      </div>
      {running.includes(current)?<>
        <button className="run-tab" title={'Reset '+tabLabel(current)} disabled={disabled} onClick={reset}><RefreshCw/>Reset</button>
        <button disabled={disabled} onClick={run}><Square/>Stop tab</button>
      </>:<button className="run-tab" title={'Run '+tabLabel(current)} disabled={disabled} onClick={run}><Play/>Run tab</button>}
      <button onClick={copy} disabled={!code}>{copyState==='Copied'?<Check />:<Copy />}{copyState}</button>
      <button aria-label="Download sketch" title="Download .ino" onClick={download} disabled={!code}><Download /></button>
    </div>
    <div className="sketch-editor">
      <div className="sketch-gutter" aria-hidden="true"><div ref={gutter}>
        {code.split('\n').map((_,index)=><div key={index}>{index+1}</div>)}
      </div></div>
      <div className="sketch-input">
        <div className="sketch-backdrop" aria-hidden="true">
          <pre ref={backdrop}>{highlighted}{'\n'}</pre>
        </div>
        <textarea ref={editor} data-arduino-source aria-label="Arduino sketch" value={code} wrap="off" spellCheck={false} autoCapitalize="off"
          placeholder="Type or paste an Arduino sketch"
          onScroll={syncScroll}
          onChange={event=>edit(event.currentTarget.value)}/>
      </div>
    </div>
    <div className="source-foot"><button className={pending?'quiet accent':'quiet'} onClick={blocks}>
      <Grid2X2/>{pending?'Apply to Blocks':'Open Blocks'}<ChevronRight/></button>
      <small>{pending?'Unsupported syntax stays in editable C++ blocks.':''}</small>
    </div>
  </div>;
}
