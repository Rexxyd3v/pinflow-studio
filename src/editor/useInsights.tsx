import {useMemo,useState,useLayoutEffect,type RefObject,type MouseEvent} from 'react';
import {ChevronDown,ChevronRight} from 'lucide-react';
import {describe,fileIssues,foldRanges,indexDefinitions,wordAt,type Definition} from './insights.ts';
import type {SketchSymbols} from './cppSymbols.ts';
import type {SketchFolder} from './sketchFolder.ts';

export function useInsights(code:string,filename:string,mainCode:string,folder:SketchFolder|undefined,
  symbols:SketchSymbols,log:string,lines:string[],editor:RefObject<HTMLTextAreaElement|null>,
  jump:(path:string,line:number,column:number)=>void,showHelp:boolean){
  const issues=useMemo(()=>fileIssues(log,filename,folder),[log,filename,folder]);
  const defs=useMemo(()=>indexDefinitions(code,filename,symbols),[symbols,code,filename]);
  // Build the other translation units only when navigating to an external symbol.
  const others=useMemo(()=>{
    let cache:Map<string,Definition>|undefined;
    return (word:string)=>{
      if(!folder)return;
      if(!cache){
        cache=new Map();
        for(const [path,text] of Object.entries({...folder.files,[folder.main]:mainCode})){
          if(path===filename)continue;
          for(const [name,def] of indexDefinitions(text,path))
            if(!cache.has(name)||/\.(cpp|ino|c|cc|cxx)$/i.test(path))cache.set(name,def);
        }
      }
      return cache.get(word);
    };
  },[folder,mainCode,filename]);
  const definition=(word:string)=>{
    const own=defs.get(word);
    return own&&!own.signature.endsWith(';')?own:others(word)??own;
  };
  const ranges=useMemo(()=>foldRanges(code,symbols),[code,symbols]);
  const [folds,fold]=useState<Set<number>>(new Set());
  const [info,setInfo]=useState('');
  const clear=()=>{if(folds.size)fold(new Set());};
  useLayoutEffect(()=>{
    const t=editor.current!;
    const open=()=>fold(new Set());
    t.addEventListener('focus',open);
    return ()=>t.removeEventListener('focus',open);
  },[editor]);
  useLayoutEffect(()=>{clear();setInfo('');},[code,log]);
  const toggle=(i:number)=>{
    const next=new Set(folds);
    if(next.has(i))next.delete(i);else next.add(i);
    fold(next);
  };
  const go=(word:string)=>{
    const target=definition(word);
    if(target)jump(target.path,target.line,target.column);
    else setInfo(describe(word) || 'No project definition found for '+word);
  };
  const locate=(e:MouseEvent<HTMLTextAreaElement>)=>{
    const t=e.currentTarget,r=t.getBoundingClientRect(),style=getComputedStyle(t);
    const y=Math.floor((e.clientY-r.top+t.scrollTop-16)/24);
    const x=Math.floor((e.clientX-r.left+t.scrollLeft-18)/(parseFloat(style.fontSize)*.6));
    const line=lines[y]?.replace(/\t/g,'  ')??'';
    return {word:x>=0&&x<line.length&&/\w/.test(line[x])?wordAt(line,x):'',y};
  };
  const input={
    onMouseMove:(e:MouseEvent<HTMLTextAreaElement>)=>{
      if(!showHelp||e.buttons)return;
      const {word,y}=locate(e);
      const detail=issues.get(y+1)?.text??(word?describe(word,defs.get(word)??(!describe(word)?others(word):undefined)):'');
      if(e.currentTarget.title!==detail)e.currentTarget.title=detail;
    },
    onClick:(e:MouseEvent<HTMLTextAreaElement>)=>{
      setInfo('');
      if(e.ctrlKey||e.metaKey){const {word}=locate(e);if(word)go(word);}
    },
  };
  const goAtCaret=()=>{
    const word=wordAt(code,editor.current?.selectionStart??0);
    if(word)go(word);
  };
  const gutter=(i:number)=><div key={i} className="source-row" title={issues.get(i+1)?.text} data-issue={issues.has(i+1)}>
    {ranges.has(i)&&<button aria-label={'Fold line '+(i+1)} onClick={()=>toggle(i)}><ChevronDown/></button>}<span aria-hidden="true">{i+1}</span>
  </div>;
  const underlines=[...issues].map(([n,issue])=>{
    const line=lines[n-1];
    if(line===undefined)return null;
    const col=Math.min(line.length,issue.column-1);
    const start=line.slice(0,col).replaceAll('\t','  ').length;
    const length=line.slice(col).match(/^\w+/)?.[0].length??1;
    return <i key={n} className="source-issue" data-warning={issue.warning}
      style={{top:(n-1)*24+20,left:start+'ch',width:length+'ch'}}/>;
  });
  const rows=[];
  if(folds.size)for(let i=0;i<lines.length;i++){
    const row=i,end=folds.has(row)?ranges.get(row):undefined;
    rows.push(<div key={i}>
      <span>{ranges.has(row)&&<button aria-label={(end?'Expand':'Fold')+' line '+(i+1)} onClick={()=>toggle(row)}>{end?<ChevronRight/>:<ChevronDown/>}</button>}{i+1}</span>
      <button onClick={()=>end?toggle(row):jump(filename,row+1,1)}>{lines[i]||' '}{end&&<b> … {end-row} lines</b>}</button>
    </div>);
    if(end)i=end;
  }
  return {gutter,input,underlines,goAtCaret,clear,info,overview:folds.size>0&&
    <div className="source-folds" onKeyDown={e=>{if(e.key==='Escape')editor.current?.focus();}}>{rows}</div>};
}
