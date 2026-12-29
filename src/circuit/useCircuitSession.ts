import {useState} from 'react';
import type {Layout} from './bench.ts';

// Belong to the open project even while the 3D canvas is unmounted.
export function useCircuitSession(){
  const history=useState<Layout[]>([]);
  const future=useState<Layout[]>([]);
  const failed=useState(()=>new Set<string>());
  function reset(){
    history[1]([]);
    future[1]([]);
    failed[1](new Set());
  }
  return {history,future,failed,reset};
}
