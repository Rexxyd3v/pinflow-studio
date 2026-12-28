import { createRoot } from 'react-dom/client';
import { lazy,Suspense } from 'react';
import './styles/style.css';
import './styles/studio.css';
import { Startup } from './app/Startup.tsx';

document.documentElement.dataset.theme = localStorage.getItem('pinflow.theme') === 'dark' ? 'dark' : 'light';
const App=lazy(async()=>({default:(await import('./App.tsx')).App}));
createRoot(document.getElementById('root')!).render(<><Suspense fallback={<div role="status">Opening workspace…</div>}><App /></Suspense><Startup /></>);
