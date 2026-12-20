import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles/style.css';
import './styles/studio.css';
import { Startup } from './app/Startup.tsx';

document.documentElement.dataset.theme = localStorage.getItem('pinflow.theme') === 'dark' ? 'dark' : 'light';
createRoot(document.getElementById('root')!).render(<><App /><Startup /></>);
