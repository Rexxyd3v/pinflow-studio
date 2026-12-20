import { useEffect, useRef, useState } from 'react';
import { ChevronDown, FilePlus, FolderOpen, Link2, Lightbulb, Save, SaveAll } from 'lucide-react';
import { desktop } from './desktop.ts';
import { recoveryBench } from '../circuit/bench.ts';

interface Props {
  recover?: () => void;
  name: string; rename: (value: string) => void; dirty: boolean; locked: boolean;
  create: () => void; open: () => void; example: () => void; hybridExample: () => void; wireExample: () => void; spiExample: () => void; wirelessExample: () => void; save: (as: boolean) => void;
}

export function ProjectMenu({ name, rename, dirty, locked, create, open, recover, example, hybridExample, wireExample, spiExample, wirelessExample, save }: Props) {
  const [shown, toggle] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) toggle(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && shown) {
        toggle(false);
        trigger.current?.focus();
      }
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('keydown', key);
    };
  }, [shown]);
  const items = [
    { name: 'New project', icon: FilePlus, action: create },
    { name: 'Open project', icon: FolderOpen, action: open },
    ...(shown && recover && recoveryBench() ? [{name:'Recover last circuit only',icon:FolderOpen,action:recover}] : []),
    { name: desktop ? 'Save' : 'Export project', icon: Save, action: () => save(false) },
    ...(desktop ? [{ name: 'Save as…', icon: SaveAll, action: () => save(true) }] : []),
    { name: 'Blink example', icon: Lightbulb, action: example },
    { name: 'Hybrid UART example', icon: Link2, action: hybridExample },
    { name: 'Hybrid I²C example', icon: Link2, action: wireExample },
    { name: 'Hybrid SPI example', icon: Link2, action: spiExample },
    { name: 'Wireless servo example', icon: Link2, action: wirelessExample },
  ];
  return <div className="project" ref={menu} onBlur={e=>{if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) toggle(false);}}>
    <button className="quiet file-name" ref={trigger} aria-label="Project menu" title={name+' · Project menu'} aria-expanded={shown} onClick={()=>toggle(!shown)}>
      <span className="truncate">{name || 'Untitled'}</span>{dirty && <i className="dot dirty" title="Unsaved changes" />}<ChevronDown />
    </button>
    {shown && <div className="file-menu">
      <label>Project name<input aria-label="Project name" value={name} maxLength={120} onChange={e=>rename(e.target.value)} disabled={locked} /></label>
      {items.map(({name,icon:Icon,action})=><button key={name} className="quiet" disabled={locked} onClick={()=>{toggle(false);action();}}><Icon />{name}</button>)}
    </div>}
    <button className="quiet save-file" disabled={locked} title="Save project (Ctrl+S)" aria-label="Save project" onClick={()=>save(false)}><Save /></button>
  </div>;
}
