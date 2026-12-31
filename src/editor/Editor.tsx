import * as Blockly from 'blockly';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Blocks, CodeXml, Maximize, Minus, Plus, Redo2, Undo2 } from 'lucide-react';
import { LibraryIcon, LibrarySearch } from './Library.tsx';
import { categories, setPinTarget, toolbox } from './blocks.ts';
import type {BoardId} from '../boards/boards.ts';

const theme = Blockly.Theme.defineTheme('pinflow', {
  name: 'pinflow', base: Blockly.Themes.Classic,
  fontStyle: { family: '"IBM Plex Sans", sans-serif', weight: '600', size: 11 },
  componentStyles: {
    workspaceBackgroundColour: 'transparent', toolboxBackgroundColour: '#1a1d22',
    toolboxForegroundColour: '#f3f6f7', flyoutBackgroundColour: '#272c33',
    flyoutForegroundColour: '#f3f6f7', flyoutOpacity: 1, scrollbarColour: '#74818e',
    scrollbarOpacity: 0.55, selectedGlowColour: '#68ebaa', insertionMarkerColour: '#68ebaa',
  },
});

export function fitBlocks(ws: Blockly.WorkspaceSvg) {
  if (!ws.isVisible() || !ws.getTopBlocks(false).length) return;
  ws.getToolbox()?.clearSelection();
  const { viewWidth, viewHeight } = ws.getMetrics();
  const bounds = ws.getBlocksBoundingBox();
  const scale = Math.min(1.2, (viewWidth-56)/Math.max(1,bounds.right-bounds.left),
    (viewHeight-60)/Math.max(1,bounds.bottom-bounds.top));
  const fit = Math.floor(scale * 20) / 20;
  ws.setScale(Math.max(0.35,fit));
  ws.scrollCenter();
}

export const Editor = memo(function Editor({ onReady, active,project,board,target,viewCode }: {
  project:string;board:string;target:BoardId;viewCode:()=>void;
  onReady: (workspace: Blockly.WorkspaceSvg) => void; active: boolean; revision: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<Blockly.WorkspaceSvg | null>(null);
  const [zoom,setZoom] = useState(100);
  const fitted=useRef(false);
  useLayoutEffect(() => {
    const element = host.current!;
    const ws = Blockly.inject(element, {
      theme, toolbox, renderer: 'zelos', media: '/blockly/',
      move: { scrollbars: true, drag: true, wheel: false },
      zoom: { controls: false, wheel: true, startScale: 1, maxScale: 2.1, minScale: 0.35, scaleSpeed: 1.16 },
      trashcan: true, sounds: false,
    });
    // Replace only Blockly’s trash artwork. Blockly still handles the lid, hit area and history.
    element.querySelectorAll('.blocklyTrash image').forEach(image => {
      image.setAttributeNS('http://www.w3.org/1999/xlink', 'href', '/blockly/bin.svg');
    });
    setPinTarget(ws,target);
    canvas.current = ws;
    onReady(ws);
    ws.addChangeListener(e => {
      if (e.type === Blockly.Events.VIEWPORT_CHANGE) setZoom(Math.round(ws.scale * 100));
    });
    const observer = new ResizeObserver(() => {
      if (element.clientWidth && element.clientHeight) Blockly.svgResize(ws);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      ws.dispose();
      canvas.current = null;
    };
  }, [onReady]);
  useLayoutEffect(()=>{
    const ws=canvas.current!;
    setPinTarget(ws,target);
    ws.getToolbox()?.clearSelection();
  },[target]);

  useLayoutEffect(() => {
    const ws = canvas.current!;
    ws.setVisible(active);
    if (active) {
      Blockly.svgResize(ws);
      if(!fitted.current){
        const frame=requestAnimationFrame(()=>{fitBlocks(ws);fitted.current=true});
        return ()=>cancelAnimationFrame(frame);
      }
    }
    else ws.getToolbox()?.clearSelection();
  }, [active]);

  const ws = canvas.current;
  const count = ws?.getAllBlocks(false).filter(b => !b.isShadow()).length ?? 0;
  return <div className="block-editor" hidden={!active}>
    <div className="editor-bar" role="group" aria-label="Block tools">
      <Blocks/><strong className="truncate">{project}</strong><span className="editor-target">{board}</span>
      <div className="history">
        <button title="Undo" aria-label="Undo" disabled={!ws?.getUndoStack().length} onClick={()=>ws?.undo(false)}><Undo2 /></button>
        <button title="Redo" aria-label="Redo" disabled={!ws?.getRedoStack().length} onClick={()=>ws?.undo(true)}><Redo2 /></button>
      </div>
      <span className="count">{count} {count === 1 ? 'block' : 'blocks'}</span>
      <button className="view-code" onClick={viewCode}><CodeXml/>View code</button>
      <div className="zoom">
        <button aria-label="Zoom out" onClick={()=>ws?.zoomCenter(-1)}><Minus /></button>
        <button title="Reset to 100%" onClick={()=>{ws?.setScale(1);ws?.scrollCenter();}}>{zoom}%</button>
        <button aria-label="Zoom in" onClick={()=>ws?.zoomCenter(1)}><Plus /></button>
        <button aria-label="Fit blocks" title="Fit blocks" onClick={()=>ws && fitBlocks(ws)}><Maximize /></button>
      </div>
    </div>
    <div className="blockly-host" ref={host} aria-label="Blockly workspace" />
  </div>;
});

const categoryIcons = ['events', 'control', 'digital', 'analog', 'logic', 'variable', 'serial','lcd','file'] as const;
const keywords = ['setup program start', 'loop forever if else repeat wait delay ms millis micros elapsed delayMicroseconds', 'mode output input read write high low pin pinMode digitalRead digitalWrite tone noTone',
  'read pwm servo distance ultrasonic map range scaling analogRead analogWrite', 'number boolean true false compare and or not negate math arithmetic add subtract multiply divide power', 'set get change variable', 'print println text start begin available read','lcd i2c display 1602 text row print clear backlight','cpp arduino library raw code call function'];

export function BlockLibrary({ ws, focus }: {
  ws: Blockly.WorkspaceSvg | null; focus: (id: string) => void;
}) {
  const [query, search] = useState('');
  const [active, select] = useState('');
  useEffect(() => {
    if (!ws) return;
    function update(event: Blockly.Events.Abstract) {
      if (event.type !== Blockly.Events.TOOLBOX_ITEM_SELECT) return;
      const current = ws?.getToolbox()?.getSelectedItem();
      select(current instanceof Blockly.ToolboxCategory ? current.getName() : '');
    }
    ws.addChangeListener(update);
    return () => ws.removeChangeListener(update);
  }, [ws]);

  function choose(i: number) {
    const menu = ws?.getToolbox();
    if (!menu) return;
    if (active === categories[i].name) menu.clearSelection();
    else menu.selectItemByPosition(i);
  }

  const matches = categories.map((category,i)=>({ ...category, i }))
    .filter(({ name,i })=>(name+' '+keywords[i]).toLowerCase().includes(query.trim().toLowerCase().replace(/^serial\./,'')));
  const program=ws?.getAllBlocks(true).filter(block=>['pf_setup','pf_loop','pf_cpp_function','pf_cpp_sketch'].includes(block.type))??[];
  const variables = ws?.getVariableMap().getAllVariables() ?? [];
  return <>
    <h2>Block library</h2>
    <LibrarySearch label="Search blocks" value={query} change={search}
      submit={()=>{ if (matches.length) choose(matches[0].i); }} />
    <section className="category-list" aria-label="Block categories">
      {matches.map(({name,i})=>
        <button className="side-item" key={name} aria-pressed={active===name} onClick={()=>choose(i)}>
          <LibraryIcon name={categoryIcons[i]} />{name}<LibraryIcon name="next" />
        </button>)}
      {!matches.length && <p className="aside-note">No matching categories</p>}
    </section>
    <h3>Program</h3>
    {program.map(block=>{
      const setup=block.type==='pf_setup'||block.getFieldValue('NAME')==='setup';
      const loop=block.type==='pf_loop'||block.getFieldValue('NAME')==='loop';
      const label=block.type==='pf_cpp_sketch'?'Arduino C++ sketch':setup?'Setup':loop?'Loop':block.getFieldValue('NAME')+'()';
      const symbol=block.type==='pf_cpp_sketch'?'file':setup?'setup':loop?'loop':'function';
      return <button className="side-item" key={block.id} onClick={()=>focus(block.id)}>
        <LibraryIcon name={symbol} /><span className="truncate">{label}</span>
        <small>{block.getInputTargetBlock('DO')?.getDescendants(false).filter(b=>!b.isShadow()).length??0}</small>
      </button>;
    })}
    {!program.length && <p className="aside-note">Start with Events or Control.</p>}
    <h3>Variables</h3>
    {variables.map(v=><button key={v.getId()} className="side-item" onClick={()=>choose(5)}><LibraryIcon name="variable" /><span className="truncate" title={v.getName()}>{v.getName()}</span></button>)}
    <button className="side-item" onClick={()=>ws && Blockly.Variables.createVariableButtonHandler(ws)}><LibraryIcon name="add" />Create variable</button>
  </>;
}
