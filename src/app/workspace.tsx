import {useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import '../styles/style.css';
import '../styles/studio.css';
import {App} from '../App.tsx';

function Workspace({onReady}: {onReady: () => void}) {
  useLayoutEffect(onReady, [onReady]);
  return <App />;
}

export function mountWorkspace(root: HTMLElement, onReady: () => void) {
  createRoot(root).render(<Workspace onReady={onReady} />);
}
