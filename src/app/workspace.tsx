import {useLayoutEffect} from 'react';
import {createRoot} from 'react-dom/client';
import '../styles/style.css';
import '../styles/studio.css';
import {App} from '../App.tsx';
import {prepareSession} from './session.ts';

function Workspace({onReady}: {onReady: () => void}) {
  useLayoutEffect(onReady, [onReady]);
  return <App />;
}

export async function mountWorkspace(root: HTMLElement, onReady: () => void) {
  await prepareSession();
  createRoot(root).render(<Workspace onReady={onReady} />);
}
