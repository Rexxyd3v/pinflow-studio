import {useLayoutEffect,useRef,useState} from 'react';
import {ArrowRight,CheckCircle2,Search,X} from 'lucide-react';

export type Command={label:string;run:()=>void;shortcut?:string;disabled?:boolean};
export type Problem={source:string;message:string;action:Command;warning?:boolean;hint?:string};
export function guidance(message:string){
  if(/fuse|overload|overcurrent|too much current|brownout/i.test(message))return 'Check the supply voltage and current. Disconnect high-current loads to isolate the cause.';
  if(/short|power|vcc|ground|polarity/i.test(message))return 'Inspect the power rails, shared ground and polarity at both ends.';
  if(/wire|plug|chassis|obstacle|blocked/i.test(message))return 'Check the cable route and clear space around the moving parts.';
  if(/port|upload|boot mode/i.test(message))return 'Check the selected board and port. Close any other serial monitor before uploading.';
  if(/not found|no such file|library/i.test(message))return 'Check the include name and install the matching library for the selected board.';
  if(/too big|exceeds available space/i.test(message))return 'Check the board profile and move large assets to external storage.';
  if(/place |needs a board/i.test(message))return 'Match the selected sketch tab to a board on the mat.';
  return 'Open the relevant panel and check the first reported issue before retrying.';
}

export function StudioDialog({mode,commands,problems,close}:{
  mode:'commands'|'diagnostics';commands:Command[];problems:Problem[];close:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,search]=useState('');
  const [index,setIndex]=useState(0);
  const results=commands.filter(c=>!c.disabled&&query.toLowerCase().trim().split(/\s+/).every(q=>c.label.toLowerCase().includes(q)));
  const selected=Math.max(0,Math.min(index,results.length-1));
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    el.querySelector('input')?.focus();
    return ()=>el.close();
  },[]);
  useLayoutEffect(()=>{
    dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  },[selected,query]);
  function choose(command:Command){
    dialog.current?.close();close();
    command.run();
  }
  const palette=mode==='commands';
  return <dialog ref={dialog} className="studio-dialog" aria-labelledby="dialog-title" onCancel={close}
    onPointerDown={e=>{if(e.target===e.currentTarget)close();}}>
    <section>
      <h2 id="dialog-title">{palette?'Commands':'Diagnostics'}<button aria-label="Close" onClick={close}><X/></button></h2>
      {palette?<><label><Search/><input type="search" role="combobox" aria-controls="command-list" aria-expanded="true"
        aria-activedescendant={results.length?'cmd-'+selected:undefined} aria-label="Search commands"
        placeholder="Search commands" value={query} onChange={e=>{search(e.target.value);setIndex(0);}}
        onKeyDown={e=>{
          if(e.key==='Escape'){e.preventDefault();close();return;}
          if(!results.length||e.nativeEvent.isComposing)return;
          if(e.key==='Enter'){e.preventDefault();choose(results[selected]);}
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){
            e.preventDefault();setIndex((selected+(e.key==='ArrowDown'?1:-1)+results.length)%results.length);
          }
        }}/></label>
        <div role="listbox" id="command-list" aria-label="Commands">
          {results.map((cmd,i)=><button key={cmd.label} id={'cmd-'+i} role="option" tabIndex={-1}
            aria-selected={selected===i} onClick={()=>choose(cmd)}>{cmd.label}{cmd.shortcut&&<kbd>{cmd.shortcut}</kbd>}</button>)}
          {!results.length&&<p>No matching commands</p>}
        </div>
      </>:<div className="issue-list">
        {!problems.length&&<p><CheckCircle2/> No issues reported</p>}
        {problems.map(({source,message,action,warning,hint},i)=><article key={i}>
          <small data-warning={!!warning}>{source}</small>
          <strong>{message}</strong><p>{hint??guidance(message)}</p>
          <button className="quiet" onClick={()=>choose(action)}>{action.label}<ArrowRight/></button>
        </article>)}
      </div>}
    </section>
  </dialog>;
}
