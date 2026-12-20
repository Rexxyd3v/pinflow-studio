import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Download,File,FileAudio,FileImage,FileSpreadsheet,FileText,HardDrive,Trash2,Upload} from 'lucide-react';
import type {Layout} from '../circuit/bench';
import {cardUsed,formattedCapacity,cardDirectory,csvRows,readCardFile,recoverCardFile,type CardChange,type CardFile} from './cardStorage';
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

type Sheet={sheet:string;data:unknown[][]};
function column(i:number):string{
  return (i>=26?column(Math.floor(i/26)-1):'')+String.fromCharCode(65+i%26);
}
function Workbook({sheets}:{sheets:Sheet[]}){
  const [index,choose]=useState(0);
  const [page,go]=useState(0);
  const rows=sheets[index]?.data??[];
  const shown=rows.slice(page*100,(page+1)*100);
  const width=Math.max(0,...shown.map(r=>r.length));
  return <>
    <div className="card-toolbar">
      <select aria-label="Worksheet" value={index} onChange={e=>{choose(+e.target.value);go(0)}}>
        {sheets.map((s,i)=><option key={i} value={i}>{s.sheet}</option>)}
      </select>
      <span>{rows.length} rows</span>
      {rows.length>100&&<>
        <button disabled={!page} onClick={()=>go(page-1)}>Prev</button>
        <button disabled={(page+1)*100>=rows.length} onClick={()=>go(page+1)}>Next</button>
      </>}
    </div>
    {rows.length?<div key={index+'-'+page} className="card-grid">
      <table><thead><tr><th/>{Array.from({length:width},(_,i)=><th key={i}>{column(i)}</th>)}</tr></thead>
        <tbody>{shown.map((r,i)=><tr key={i}><th>{i+1+page*100}</th>
          {Array.from({length:width},(_,j)=>{
            const v=r[j];
            return <td key={j}>{v instanceof Date?v.toISOString().slice(0,10):String(v??'')}</td>;
          })}</tr>)}</tbody></table>
    </div>:<p>Empty worksheet</p>}
  </>;
}

function Viewer({file,close}:{file:CardFile;close:()=>void}){
  const [url,setUrl]=useState('');
  const [content,setContent]=useState<string>();
  const [sheets,setSheets]=useState<Sheet[]>();
  const [issue,report]=useState('');
  const {ext,mime,text,sheet}=format(file.name);
  useEffect(()=>{
    let stale=false,link='';
    async function open(){
      const data=await readCardFile(file);
      if(stale)return;
      // Never navigate to uploaded documents or use the OS-supplied MIME type.
      link=URL.createObjectURL(data.slice(0,data.size,mime??'application/octet-stream'));
      setUrl(link);
      if(text){
        const value=await data.slice(0,2_000_000).text();
        if(!stale)setContent(value+(data.size>2_000_000?'\n… Preview limited to 2 MB':''));
      }else if(sheet){
        if(data.size>12_000_000)throw Error('Spreadsheet preview is limited to 12 MB. Download to open it.');
        const tables=ext==='xlsx'?await (await import('read-excel-file/browser')).default(data):
          [{sheet:file.name,data:csvRows(await data.text(),ext==='csv'?',':'\t')}];
        if(!stale)setSheets(tables);
      }else if(!mime)report('Preview unavailable for this file type. Download to open it.');
    }
    open().catch(e=>{if(!stale)report(e instanceof Error?e.message:'Unable to preview file.');});
    return ()=>{stale=true;if(link)URL.revokeObjectURL(link)};
  },[file,ext,mime,text,sheet]);
  return <section className="card-files">
    <div className="card-toolbar">
      <button title="All files" onClick={close}><ArrowLeft/>Files</button>
      <strong title={file.name}>{file.name}</strong>
      {url&&<a href={url} download={file.name} title="Download file" aria-label="Download file"><Download/></a>}
    </div>
    {issue?<p role="status">{issue}
      {issue.startsWith('Corrupt microSD')&&<button onClick={async()=>{
        report('Checking recovery copy…');
        try{await recoverCardFile(file);close();}
        catch{report('No valid recovery copy or file changed. Reopen or restore from backup.');}
      }}>Recover file</button>}</p>:sheets?<Workbook sheets={sheets}/>:content!==undefined?<pre>{content}</pre>:
      url&&mime?<div className="card-player">
        {mime.startsWith('image')?<img src={url} alt={file.name} onError={()=>report('Image unavailable.')}/>:
          mime.startsWith('video')?<video controls src={url} onError={()=>report('Video unavailable.')}/>:
          <><FileAudio/><audio controls src={url} onError={()=>report('Audio unavailable.')}/></>}
      </div>:url?<p>Binary file · {size(file.size)}. Download to open it.</p>:<p>Opening…</p>}
  </section>;
}

function Directory({card,drives,choose}:{card:string;drives:{id:string;label:string}[];choose:(id:string)=>void}){
  const input=useRef<HTMLInputElement>(null);
  const folder=useRef<HTMLInputElement>(null);

  const [rows,setRows]=useState<CardFile[]>([]);
  const [busy,setBusy]=useState(true);
  const [selected,select]=useState<CardFile>();
  const [removing,confirm]=useState<CardFile>();
  const [issue,report]=useState('');
  async function change(action?:CardChange){
    setBusy(true);report('');confirm(undefined);
    try{setRows(await cardDirectory(card,action));}
    catch(e){report(e instanceof Error?e.message:'Check local storage space and try again.');}
    finally{setBusy(false);}
  }
  useEffect(()=>{
    void change();
    const onWrite=(e:Event)=>{
      if((e as CustomEvent<string>).detail!==card)return;
      void cardDirectory(card).then(next=>{
        setRows(next);
        select(old=>old&&next.find(f=>f.name===old.name));
      }).catch(e=>report(String(e)));
    };
    window.addEventListener('pinflow-card-write',onWrite);
    return ()=>window.removeEventListener('pinflow-card-write',onWrite);
  },[card]);
  const used=cardUsed(rows);
  if(selected)return <Viewer file={selected} close={()=>select(undefined)}/>;
  return <section className="card-files" aria-label="Card files">
    <div className="card-toolbar">
      <HardDrive/>
      <select aria-label="Storage card" value={card} disabled={busy} onChange={e=>choose(e.target.value)}>
        {drives.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
      </select>
      <button className="card-upload" disabled={busy} onClick={()=>{folder.current?.setAttribute('webkitdirectory','');folder.current?.click();}}>Upload folder</button>
        <input type="file" multiple hidden disabled={busy} ref={folder}
          onChange={e=>{
            const add=Array.from(e.target.files??[]);
            e.target.value='';
            if(add.length)void change({add});
          }}/>
      <input type="file" multiple hidden ref={input} onChange={e=>{
        const add=Array.from(e.target.files??[]);
        e.target.value='';
        if(add.length)void change({add});
      }}/>
      <button className="card-upload" disabled={busy} onClick={()=>input.current?.click()}><Upload/>Upload</button>
    </div>
    {issue&&<p role="alert">{issue}</p>}
    {removing&&<div className="card-toolbar" role="alert">
      <strong>Delete {removing.name}?</strong>
      <button onClick={()=>confirm(undefined)}>Cancel</button>
      <button onClick={()=>change({remove:removing.name})}>Delete</button>
    </div>}
    <div className="card-list">
      {rows.map(f=>{
        const Icon=format(f.name).icon;
        return <div key={f.name}>
          <button title={f.name} onClick={()=>select(f)} disabled={busy||f.directory}><Icon/><span>{f.name}</span><small>{f.directory?'Folder':size(f.size)}</small></button>
          <button title={'Delete '+f.name} disabled={busy} onClick={()=>confirm(f)}><Trash2/></button>
        </div>;
      })}
      {busy?<p role="status">Reading card…</p>:!rows.length&&<p>No files yet. Upload files from your computer.</p>}
    </div>
    <footer>
      <progress value={used} max={formattedCapacity}/>
      {used>=formattedCapacity?'Card full':size(formattedCapacity-used)+' free'} of 4 GB · {rows.length} {rows.length===1?'file':'files'}
      <div>Files stay on this device. Projects save the card ID.</div>
    </footer>
  </section>;
}

export function CardFiles({layout}:{layout:Layout}){
  const [active,choose]=useState('');
  const drives=Object.entries(layout.parts).flatMap(([key,p])=>p.usbDrive&&p.usbInserted&&!p.hidden?
    [{id:p.usbDrive,label:'DFPlayer USB '+(key.slice(8)||'1')}]:p.cardId&&!p.hidden?
    [{id:p.cardId,label:'Piflow microSD '+(key.slice(7)||'1')+(p.reader?' · Inserted':'')}]:[]);
  const card=drives.find(d=>d.id===active)??drives[0];
  return card?<Directory key={card.id} card={card.id} drives={drives} choose={choose}/>:
    <section className="card-files"><div className="card-player"><HardDrive/><strong>No card found</strong>
      <p>Drag a Piflow microSD from Components onto the circuit, then return to Files.</p></div></section>;
}
