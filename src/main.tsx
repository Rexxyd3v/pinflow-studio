import { createRoot } from 'react-dom/client';
import { lazy,Suspense } from 'react';
import './styles/style.css';
import './styles/studio.css';
import { Startup } from './app/Startup.tsx';

document.documentElement.dataset.theme = localStorage.getItem('pinflow.theme') === 'dark' ? 'dark' : 'light';
const App=lazy(async()=>({default:(await import('./App.tsx')).App}));
const root=createRoot(document.getElementById('root')!);
function openWorkspace(){
  root.render(<><Suspense fallback={<div role="status">Opening workspace…</div>}><App /></Suspense><Startup /></>);
}

// Share one editor per storage origin. Do not even read the autosave until
// the previous editor has flushed its last edits and released the lock.
if(navigator.locks){
  const waiting=window.setTimeout(()=>root.render(<main role="status" style={{padding:'2rem'}}>PinFlow Studio is already open. Close the other editor to continue here.</main>),400);
  void navigator.locks.request('pinflow.session.1',async()=>{
    clearTimeout(waiting);
    openWorkspace();
    // WebView2 releases this lock automatically on document destruction,
    // including crashes. A queued editor then reads the latest recovery slot.
    await new Promise<never>(()=>{});
  }).catch(()=>{
    clearTimeout(waiting);
    root.render(<main role="alert">Could not lock the autosave. Reopen PinFlow Studio to retry.</main>);
  });
}else openWorkspace();
