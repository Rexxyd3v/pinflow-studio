import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Folder,FolderPlus,Ellipsis,File,FileAudio,FileImage,FileSpreadsheet,FileText,HardDrive,Trash2,Upload} from 'lucide-react';
import type {Layout} from '../circuit/bench';
import {cardUsed,formattedCapacity,cardDirectory,validatePath,sameRevision,clusterBytes,type CardChange,type CardFile} from './cardStorage';
import {CardViewer} from './CardViewer';
import './card-files.css';

function size(bytes:number){
  const i=bytes>=1e9?3:bytes>=1e6?2:bytes>=1000?1:0;
  return Number((bytes/1000**i).toFixed(i?2:0))+' '+['B','KB','MB','GB'][i];
}
const media:Record<string,string>={
  mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',flac:'audio/flac',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',bmp:'image/bmp',
  webm:'video/webm',mp4:'video/mp4'
};
function format(name:string){
  const ext=name.split('.').pop()!.toLowerCase();
  const mime=Object.hasOwn(media,ext)?media[ext]:undefined;
  const text=/^(txt|md|json|log|xml|html?|css|js|ino|c|cpp|py|h|ts|yaml|yml|ini|gcode)$/.test(ext);
  const sheet=/^(xlsx|csv|tsv)$/.test(ext);
  const icon=sheet?FileSpreadsheet:text?FileText:mime?.startsWith('audio')?FileAudio:mime?.startsWith('image')?FileImage:File;
  return {ext,mime,text,sheet,icon};
}

type Mode='Files'|'Notepad'|'Sheets';
type Action='New folder'|'New note'|'New sheet'|'Rename'|'Move'|'Copy'|'Delete';
const join=(dir:string,name:string)=>dir?dir+'/'+name:name;
function listing(rows:CardFile[],path:string,mode:Mode){
  const prefix=path?path+'/':'';
  const folders=new Map<string,CardFile[]>(),files:CardFile[]=[];
  for(const row of rows){
    if(!row.name.toLowerCase().startsWith(prefix.toLowerCase()))continue;
    const rel=row.name.slice(prefix.length);
    if(row.directory||rel.includes('/')){
      const id=rel.split('/')[0].toLowerCase();
      if(!folders.has(id))folders.set(id,[]);
      folders.get(id)!.push(row);
    }else if(mode==='Files'||(mode==='Notepad'?format(row.name).text:format(row.name).sheet))files.push(row);
  }
  const dirs=Array.from(folders.values(),items=>{
    const first=items[0],name=join(path,first.name.slice(prefix.length).split('/')[0]);
    return {...first,name,directory:true,size:cardUsed(items.map(r=>({...r,name:r.name.slice(prefix.length).toLowerCase()})))-clusterBytes};
  });
  return [...dirs,...files];
}

function Directory({card,drives,choose,mode}:{card:string;drives:{id:string;label:string}[];choose:(id:string)=>void;mode:Mode}){
  const input=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null);
  const [rows,setRows]=useState<CardFile[]>([]);
  const [busy,setBusy]=useState(true);
  const [selected,select]=useState<CardFile>();
  const [path,browse]=useState('');
  const [target,more]=useState('');
  const [action,ask]=useState<Action>();
  const [value,type]=useState('');
  const [issue,report]=useState('');
  const request=useRef(0);
  function update(next:CardFile[]){
    setRows(next);
    select(old=>{
      const fresh=old&&next.find(f=>f.name===old.name);
      return fresh&&old&&sameRevision(old,fresh)?old:fresh;
    });
  }
  async function change(operation?:CardChange){
    const id=++request.current;
    setBusy(true);report('');
    try{
      const next=await cardDirectory(card,operation);
      if(id===request.current)update(next);
      more('');ask(undefined);
      return next;
    }catch(e){report(e instanceof Error?e.message:'Check local storage space and try again.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    void change();
    let timer=0;
    function onWrite(e:Event){
      if((e as CustomEvent<string>).detail!==card||timer)return;
      timer=window.setTimeout(()=>{
        timer=0;
        const id=++request.current;
        void cardDirectory(card).then(next=>{if(id===request.current)update(next);}).catch(e=>report(String(e)));
      },250);
    }
    window.addEventListener('pinflow-card-write',onWrite);
    return ()=>{window.clearTimeout(timer);window.removeEventListener('pinflow-card-write',onWrite);};
  },[card]);
  async function create(name:string,blob:Blob,directory=false){
    const full=join(path,name);
    validatePath(full);
    if(rows.some(r=>r.name.toLowerCase()===full.toLowerCase()))throw Error('Name already in use. Choose another name.');
    const next=await cardDirectory(card,{save:{card,name:full,blob,modified:Date.now(),directory}});
    update(next);ask(undefined);more('');report('');
    if(!directory)select(next.find(r=>r.name===full));
  }
  function begin(task:Action){
    ask(task);report('');
    type(task==='Rename'?target.split('/').at(-1)!:task==='Copy'||task==='Move'?target:
      task==='New note'?'Untitled.txt':task==='New sheet'?'Data.csv':'');
  }
  async function submit(){
    if(!action||busy)return;
    report('');setBusy(true);
    try{
      if(action==='Delete')await change({remove:target});
      else if(action==='Move'||action==='Copy'||action==='Rename'){
        await change({transfer:{from:target,to:action==='Rename'?join(path,value):value.replace(/^\//,''),copy:action==='Copy'}});
      }else{
        const ext=action==='New note'?'.txt':action==='New sheet'?'.csv':'';
        if(!value.trim())throw Error('Enter a name.');
        await create(value+(value.toLowerCase().endsWith(ext)?'':ext),new Blob(),!ext);
      }
    }catch(e){report(String(e));}
    finally{setBusy(false);}
  }
  const upload=(el:HTMLInputElement)=>{
    const add=Array.from(el.files??[]);el.value='';
    if(add.length)void change({add,folder:path});
  };
  if(selected)return <CardViewer key={selected.name} file={selected} format={format(selected.name)} close={()=>select(undefined)} create={create}/>;
  const used=cardUsed(rows),visible=listing(rows,path,mode);
  function visit(dir:string){browse(dir);ask(undefined);more('');report('');}
  return <section className="card-files" aria-label="Card files">
    <div className="card-toolbar">
      <HardDrive/>
      <select aria-label="Storage card" value={card} disabled={busy} onChange={e=>choose(e.target.value)}>
        {drives.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
      </select>
      <button disabled={busy} onClick={()=>{folder.current?.setAttribute('webkitdirectory','');folder.current?.click();}}>Upload folder</button>
      <input type="file" multiple hidden ref={folder} onChange={e=>upload(e.target)}/>
      <input type="file" multiple hidden ref={input} onChange={e=>upload(e.target)}/>
      <button className="card-upload" disabled={busy} onClick={()=>input.current?.click()}><Upload/>Upload</button>
    </div>
    <div className="card-toolbar sheet-tools">
      {path&&<button title="Up one folder" onClick={()=>visit(path.split('/').slice(0,-1).join('/'))}><ArrowLeft/></button>}
      <strong title={'/'+path}>{path?'/'+path:mode}</strong>
      <button title="New folder" onClick={()=>begin('New folder')}><FolderPlus/></button>
      {mode!=='Sheets'&&<button onClick={()=>begin('New note')}><FileText/>New note</button>}
      {mode!=='Notepad'&&<button onClick={()=>begin('New sheet')}><FileSpreadsheet/>New sheet</button>}
    </div>
    {issue&&<p role="alert">{issue}</p>}
    {action&&<form className="card-toolbar" onSubmit={e=>{e.preventDefault();void submit()}}>
      <label>{action==='Delete'?'Delete '+target+'?':action==='Copy'||action==='Move'?'Full destination path, including name':action}</label>
      {action!=='Delete'&&<input aria-label="Name or destination" autoFocus required value={value} onFocus={e=>e.target.select()} onChange={e=>type(e.target.value)}/>}
      <button type="button" onClick={()=>{ask(undefined);report('')}}>Cancel</button>
      <button className="card-upload" disabled={busy}>{action==='Delete'?'Delete':'Apply'}</button>
    </form>}
    <div className="card-list">
      {visible.map(f=>{
        const Icon=f.directory?Folder:format(f.name).icon;
        return <div key={f.name}>
          <button title={f.name} onClick={()=>f.directory?visit(f.name):select(f)} disabled={busy}>
            <Icon/><span>{f.name.split('/').at(-1)}</span><small>{size(f.size)}</small></button>
          <button title={'Actions for '+f.name} disabled={busy} onClick={()=>{more(target===f.name?'':f.name);ask(undefined);}}><Ellipsis/></button>
          <button title={'Delete '+f.name} disabled={busy} onClick={()=>{more(f.name);begin('Delete')}}><Trash2/></button>
          {target===f.name&&!action&&<div className="card-actions">
            {(['Rename','Copy','Move'] as const).map(a=><button key={a} onClick={()=>begin(a)}>{a}</button>)}
          </div>}
        </div>;
      })}
      {busy?<p role="status">Reading card…</p>:!visible.length&&<p>{mode==='Files'?'Empty folder':'No matching documents here'}</p>}
    </div>
    <footer>
      <progress value={used} max={formattedCapacity}/>
      {used>=formattedCapacity?'Card full':size(formattedCapacity-used)+' free'} of 4 GB · {visible.length} items
      <div>Files stay on this device. Export with SD to include them.</div>
    </footer>
  </section>;
}

export function CardFiles({layout,mode='Files'}:{layout:Layout;mode?:Mode}){
  const [active,choose]=useState('');
  const drives=Object.entries(layout.parts).flatMap(([key,p])=>p.usbDrive&&p.usbInserted&&!p.hidden?
    [{id:p.usbDrive,label:'DFPlayer USB '+(key.slice(8)||'1')}]:p.cardId&&!p.hidden?
    [{id:p.cardId,label:'Piflow microSD '+(key.slice(7)||'1')+(p.reader?' · Inserted':'')}]:[]);
  const card=drives.find(d=>d.id===active)??drives[0];
  return card?<Directory key={card.id} card={card.id} drives={drives} choose={choose} mode={mode}/>:
    <section className="card-files"><div className="card-player"><HardDrive/><strong>No card found</strong>
      <p>Drag a Piflow microSD from Components onto the circuit, then return to {mode}.</p></div></section>;
}
