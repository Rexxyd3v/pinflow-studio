import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Download,FileAudio,Save} from 'lucide-react';
import {cardDraft,checksum,csvRows,isAppend,parseLog,persistCard,readCardFile,recoverCardFile,sameRevision,type CardDraft,type CardFile,type LogData} from './cardStorage';
import {cellText,encodeRows} from './sheet';
import {CardSheet,type Sheet} from './CardSheet';

type Document={text:string}|{sheets:Sheet[]};
const message=(e:unknown)=>e instanceof Error?e.message:'File operation failed.';
export function CardViewer({file,close,format,create}:{
  file:CardFile;close:()=>void;format:{mime?:string;text:boolean;sheet:boolean;ext:string};
  create:(name:string,blob:Blob)=>Promise<void>;
}){
  const {mime,text,sheet,ext}=format;
  const sep=ext==='tsv'?'\t':',';
  const [url,setUrl]=useState('');
  const [doc,display]=useState<Document>();
  const [issue,report]=useState('');
  const [status,notify]=useState('');
  const [recovery,offer]=useState<CardDraft>();
  const [reload,refresh]=useState(0);
  const log=useRef<LogData|undefined>(undefined);
  const state=useRef<{base?:CardFile;dirty?:CardDraft;saving?:boolean;timer?:number;crlf?:boolean;bom?:boolean}>({}).current;
  const editable=text||sheet&&ext!=='xlsx';
  const [payload,setPayload]=useState<Blob>();
  useEffect(()=>{
    if(!payload)return;
    const link=URL.createObjectURL(payload.slice(0,payload.size,mime??'application/octet-stream'));
    setUrl(link);
    return ()=>URL.revokeObjectURL(link);
  },[payload,mime]);

  async function decode(blob:Blob):Promise<Document>{
    if(ext==='xlsx'){
      const tables=await (await import('read-excel-file/browser')).default(blob);
      return {sheets:tables.map(s=>({sheet:s.sheet,data:s.data.map(r=>r.map(cellText))}))};
    }
    const value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await blob.arrayBuffer());
    state.bom=value.startsWith('\ufeff');
    const contents=state.bom?value.slice(1):value;
    state.crlf=contents.includes('\r\n');
    return text?{text:contents}:{sheets:[{sheet:file.name,data:csvRows(contents,sep)}]};
  }
  useEffect(()=>{
    let stale=false;
    async function open(){
      if(state.dirty||state.saving||state.base&&sameRevision(state.base,file))return;
      report('');
      const prior=log.current&&state.base&&isAppend(state.base,file)?state.base:undefined;
      const data=await readCardFile(file,prior);
      if(stale||state.dirty)return;
      setPayload(data);
      if(text||sheet){
        let next:Document,parsed:LogData|undefined;
        if(sheet&&ext!=='xlsx'){
          const value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await data.slice(prior?.size??0).arrayBuffer());
          if(!prior)state.bom=value.startsWith('\ufeff');
          parsed=parseLog(!prior&&state.bom?value.slice(1):value,sep,prior?log.current:undefined);
          next={sheets:[{sheet:file.name,data:parsed.rows,columns:parsed.columns}]};
        }else next=await decode(data);
        const draft=editable?await cardDraft(file):undefined;
        if(stale||state.dirty)return;
        log.current=parsed;offer(draft);display(next);notify('');
      }else if(!mime)report('Preview unavailable. Download to open this file.');
      state.base=file;
    }
    open().catch(e=>{if(!stale&&!state.dirty)report(message(e));});
    return ()=>{stale=true;};
  },[file,reload]);
  useEffect(()=>()=>{window.clearTimeout(state.timer);},[]);
  async function save(){
    const draft=state.dirty;
    if(!draft||state.saving)return;
    const {base,blob}=draft;
    state.saving=true;notify('Saving…');
    try{
      const modified=Math.max(Date.now(),base.modified+1);
      const next={...base,size:blob.size,modified,crc32:await checksum(blob)};
      await persistCard({card:base.card,name:base.name,blob,modified,previous:base.modified});
      state.base=next;setPayload(blob);
      if(state.dirty===draft){
        state.dirty=undefined;
        notify('Saved');
      }else if(state.dirty){
        state.dirty.base=next;
        window.clearTimeout(state.timer);
        state.timer=window.setTimeout(save,500);
      }
      await cardDraft(base,draft.id);
    }catch(e){
      notify(message(e).includes('outside the sketch')?'File changed on the card. Save a copy to keep your edits.':message(e));offer(state.dirty);
    }finally{state.saving=false;}
  }
  function change(next:Document){
    if(!state.base)return;
    log.current=undefined;
    display(next);
    const value='text' in next?(state.crlf?next.text.replace(/\r?\n/g,'\r\n'):next.text):encodeRows(next.sheets[0].data,sep);
    const blob=new Blob([state.bom?'\ufeff':'',value]);
    const draft={base:state.base,blob,id:crypto.randomUUID()};
    state.dirty=draft;
    notify('Unsaved');
    void cardDraft(file,draft).catch(()=>notify('Draft unavailable. Save before closing.'));
    window.clearTimeout(state.timer);
    state.timer=window.setTimeout(save,650);
  }
  async function discard(){
    if(recovery)await cardDraft(file,recovery.id);
    offer(undefined);state.dirty=undefined;state.base=undefined;notify('');refresh(n=>n+1);
  }
  async function copy(name:string,blob:Blob){
    try{await create(name,blob);if(recovery)await cardDraft(file,recovery.id);}
    catch(e){notify(message(e));}
  }
  return <section className="card-files" aria-label="File viewer">
    <div className="card-toolbar">
      <button title="Back to folder" onClick={async()=>{if(state.dirty&&!recovery)await save();close();}}><ArrowLeft/>Files</button>
      <strong title={file.name}>{file.name.split('/').at(-1)}</strong>
      {editable&&doc&&!recovery&&<button title="Save now" disabled={!state.dirty} onClick={()=>void save()}><Save/>Save</button>}
      {url&&<a href={url} download={file.name.split('/').at(-1)} title="Download saved file" aria-label="Download file"><Download/></a>}
    </div>
    {status&&<small role="status" className="card-status">{status}</small>}
    {recovery&&<div className="card-toolbar">
      <span>Unsaved draft</span>
      {sameRevision(recovery.base,file)&&<button onClick={async()=>{
        try{const next=await decode(recovery.blob);offer(undefined);change(next);}
        catch(e){notify(message(e));}
      }}>Restore</button>}
      <button onClick={()=>void copy('Recovered '+file.name.split('/').at(-1),recovery.blob)}>Save copy</button>
      <button onClick={()=>void discard()}>Discard</button>
    </div>}
    {issue?<p role="status">{issue}
      {issue.startsWith('Corrupt microSD')&&<button onClick={async()=>{
        report('Checking recovery copy…');
        try{await recoverCardFile(file);close();}
        catch{report('No valid recovery copy or file changed. Reopen or restore from backup.');}
      }}>Recover file</button>}</p>:doc?'text' in doc?
      <textarea className="card-note" aria-label="Notepad" spellCheck={false} readOnly={!!recovery} value={doc.text}
        onChange={e=>change({text:e.target.value})} onKeyDown={e=>{
          if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save();}
        }}/>:
      <CardSheet sheets={doc.sheets} edit={editable&&!recovery?rows=>change({sheets:[{sheet:file.name,data:rows}]}):undefined}
        convert={ext==='xlsx'?s=>void copy(s.sheet+'.csv',new Blob([encodeRows(s.data)])):undefined}/>:
      url&&mime?<div className="card-player">
        {mime.startsWith('image')?<img src={url} alt={file.name} onError={()=>report('Image unavailable.')}/>:
          mime.startsWith('video')?<video controls src={url} onError={()=>report('Video unavailable.')}/>:
          <><FileAudio/><audio controls src={url} onError={()=>report('Audio unavailable.')}/></>}
      </div>:<p>Opening…</p>}
  </section>;
}
