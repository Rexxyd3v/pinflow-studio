import {useEffect,useRef,useState} from 'react';
import {Download, RefreshCw, X} from 'lucide-react';
import {message,native,type ArduinoLibrary} from '../app/desktop.ts';
import './libraries.css';

export function LibraryManager({close,required,architecture,onInstalled,initialQuery=''}:{
  initialQuery?:string;
  close:()=>void;
  required:string[];
  architecture:string;
  onInstalled:()=>void;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState(initialQuery);
  const [results,setResults]=useState<ArduinoLibrary[]>([]);
  const [versions,setVersions]=useState<Record<string,string>>({});
  const [status,setStatus]=useState('Loading installed libraries…');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  const [submitted,setSubmitted]=useState('');
  const [initialized,setInitialized]=useState(false);

  async function load(value:string,operation?:()=>Promise<void>,progress?:string) {
    setBusy(true);
    setStatus(progress || (value?'Searching Arduino’s library index…':'Loading installed libraries…'));
    setError('');
    let installed=false;
    try {
      if(operation) {
        await operation();
        installed=!!progress?.startsWith('Installing');
        if(installed) onInstalled();
      }
      setSubmitted(value);
      setResults(await native.libraries(value));
      setStatus(installed?'Library installed.':value?'':'Installed libraries');
    } catch(failure) {setError(message(failure));setStatus('');}
    finally {setBusy(false);setInitialized(true);}
  }

  useEffect(()=>{
    const element=dialog.current!;
    element.showModal();
    void load(initialQuery);
    return ()=>element.close();
  },[]);

  function search(value:string) {
    if(busy) return;
    setQuery(value);
    void load(value.trim());
  }

  return <dialog className="library-manager" ref={dialog} aria-labelledby="library-title" onCancel={event=>{
    event.preventDefault();if(!busy) close();
  }}>
    <header>
      <div><h2 id="library-title">Arduino libraries</h2><p>Install packages for compiling and uploading sketches.</p></div>
      <button type="button" aria-label="Close library manager" disabled={busy} onClick={close}><X/></button>
    </header>
    <form onSubmit={event=>{event.preventDefault();search(query);}}>
      <input type="search" autoFocus maxLength={160} aria-label="Find Arduino libraries"
        placeholder="Search by library or header, e.g. Servo.h" value={query} onChange={event=>setQuery(event.target.value)}/>
      <button disabled={busy} type="submit">Search</button>
      <button disabled={busy} type="button" title="Refresh Arduino library index" onClick={()=>{
        void load(query.trim(),native.refreshLibraries,'Refreshing Arduino’s library index…');
      }}><RefreshCw/>Refresh index</button>
    </form>
    <div className="library-suggestions">
      {required.length>0 && <span>Used by this sketch</span>}
      {required.filter(name=>name!=='Wire').map(name=><button disabled={busy} key={name} onClick={()=>search(name)}>{name}</button>)}
      {required.includes('Wire') && <strong>Wire · Board core</strong>}
      <button disabled={busy} onClick={()=>search('')}>Installed</button>
    </div>
    {status && <p className="manager-status" role="status">{status}</p>}
    {error && <p className="manager-error" role="alert">{error}</p>}
    <div className="library-results" aria-busy={busy}>
      {!results.length && !busy && initialized && !error && <p>{submitted?'No libraries matched your search.':'No user libraries installed.'}</p>}
      {results.map(library=>{
        const version=versions[library.name] || library.versions[0];
        const installed=library.installed.includes(version);
        const compatible=!library.architectures.length || library.architectures.includes('*') || library.architectures.includes(architecture);
        return <article key={library.name}>
          <div>
            <h3>{library.name}</h3>
            {library.author && <small>{library.author}</small>}
            <p>{library.description}</p>
            {library.installed.length>0 && <small>Installed {library.installed.join(', ')}</small>}
            {!!library.missing?.length&&<small className="manager-warning">Incomplete installation · missing {library.missing.join(', ')}. Restore these headers or reinstall the library.</small>}
            {!compatible && <small className="manager-warning">Listed architectures for latest release · {library.architectures.join(', ')}</small>}
          </div>
          {version && <div className="library-install">
            <select value={version} aria-label={library.name+' version'} disabled={busy} onChange={event=>{
              setVersions({...versions,[library.name]:event.target.value});
            }}>{library.versions.map(value=><option key={value}>{value}</option>)}</select>
            <button disabled={busy || installed} onClick={()=>{
              void load(submitted,()=>native.installLibrary(library.name,version),'Installing '+library.name+' '+version+'…');
            }}><Download/>{installed?'Installed':'Install'}</button>
          </div>}
        </article>;
      })}
    </div>
  </dialog>;
}
