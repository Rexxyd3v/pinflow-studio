import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type KeyboardEvent,type ChangeEvent} from 'react';
import type {BoardId} from '../boards/boards.ts';
import {desktop,native} from '../app/desktop.ts';
import {completions,selectCompletion} from './completions.ts';
import {sketchEdit,type SketchEdit} from './codeEditing.ts';
import {editorView,type DocumentHistory,type EditorView} from './documentHistory.ts';
import type {SketchSymbols} from './cppSymbols.ts';
import {localHeaders,type SketchFolder} from './sketchFolder.ts';

export function useLibraryHeaders(board:BoardId,revision:number,core:string|null|undefined,enabled:boolean){
  const [installed,setInstalled]=useState<string[]>([]);
  const [unavailable,setUnavailable]=useState(false);
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    setReady(false);
    if(!desktop||!enabled) return;
    let active=true;
    setUnavailable(false);
    setInstalled([]);
    native.libraryHeaders(board).then(headers=>{if(active){setInstalled(headers);setReady(true);}},
      ()=>{if(active)setUnavailable(true);});
    return ()=>{active=false;};
  },[board,revision,core,enabled]);
  return {installed,unavailable,ready};
}

export function useCompletions(code:string,edit:(value:string)=>void,symbols:SketchSymbols,board:BoardId,
  installed:string[],folder:SketchFolder|undefined,path:string,history:DocumentHistory,helpers?:string[]) {
  const id=useId();
  const editor=useRef<HTMLTextAreaElement>(null);
  const releaseTab=useRef(false);
  const popup=useRef<HTMLDivElement>(null);
  const headers=useMemo(()=>folder?[...localHeaders(folder,path),...installed]:installed,[folder,path,installed]);
  const [request,open]=useState<{value:string;caret:number;explicit:boolean}>();
  const [index,highlight]=useState(0);
  const list=useMemo(()=>request?.value===code?
    completions(code,request.caret,board,headers,request.explicit,symbols,helpers):undefined,[request,code,board,headers,symbols,helpers]);
  const active=list?Math.min(index,list.items.length-1):0;

  function show(input:HTMLTextAreaElement,explicit=false){
    highlight(0);
    open(input.selectionStart===input.selectionEnd?{value:input.value,caret:input.selectionStart,explicit}:undefined);
  }
  function close(){open(undefined);}
  const before=useRef<EditorView|undefined>(undefined);
  const restoring=useRef(true);
  function undo(redo:boolean){
    const t=editor.current;
    if(!t||t.value!==history.text)return;
    const snapshot=history.travel(redo,editorView(t));
    if(!snapshot)return;
    before.current=undefined;
    restoring.current=true;
    close();
    edit(snapshot.text);
  }
  useLayoutEffect(()=>{
    const t=editor.current!;
    if(!restoring.current||history.text!==code)return;
    restoring.current=false;
    const v=history.view;
    t.setSelectionRange(v.start,v.end,v.direction);
    t.scrollTop=v.top;
    t.scrollLeft=v.left;
  },[code,history]);
  useLayoutEffect(()=>{
    const t=editor.current!;
    const capture=(e:InputEvent)=>{
      if(e.inputType==='historyUndo'||e.inputType==='historyRedo'){
        e.preventDefault();
        undo(e.inputType==='historyRedo');
      }else before.current=editorView(t);
    };
    t.addEventListener('beforeinput',capture);
    return ()=>t.removeEventListener('beforeinput',capture);
  });
  useLayoutEffect(()=>{
    const t=editor.current!;
    return ()=>{history.view=editorView(t);history.pause();};
  },[history]);
  function record(input:HTMLTextAreaElement,kind:string){
    const after=editorView(input);
    history.record(input.value,before.current??history.view,after,kind,performance.now());
    before.current=undefined;
    edit(input.value);
  }
  function apply(input:HTMLTextAreaElement,change:SketchEdit){
    const {from,to,text,start,end}=change;
    if(from!==to || text){
      history.pause();
      before.current=editorView(input);
      const direction=input.selectionDirection;
      input.setSelectionRange(from,to);
      // Keep the browser input event and the completion in a single edit.
      if(!document.execCommand?.(text?'insertText':'delete',false,text)){
        input.setRangeText(text,from,to,'end');
        record(input,'replacement');
      }
      input.setSelectionRange(start,end,direction);
    }else input.setSelectionRange(start,end);
    history.view=editorView(input);
    history.pause();
  }
  function accept(i:number){
    const input=editor.current;
    if(!input||!list||input.value!==code||input.selectionStart!==request?.caret||input.selectionEnd!==request.caret) return;
    const item=list.items[i];
    const result=selectCompletion(code,list,i);
    apply(input,{from:list.start,to:list.end,text:item.text,start:result.caret,end:result.caret});
    if(item.openHeaders) show(input);
    else close();
  }

  function position(){
    const input=editor.current, menu=popup.current;
    if(!input||!menu||!request) return;
    const style=getComputedStyle(input);
    const lineHeight=parseFloat(style.lineHeight);
    const before=input.value.slice(0,request.caret);
    const line=before.slice(before.lastIndexOf('\n')+1);
    // Measure in the same monospace font with the editor's tab stops.
    const measure=document.createElement('span');
    Object.assign(measure.style,{position:'absolute',whiteSpace:'pre',tabSize:style.tabSize,font:style.font,visibility:'hidden'});
    measure.textContent=line;
    input.parentElement!.append(measure);
    const x=measure.getBoundingClientRect().width+parseFloat(style.paddingLeft)-input.scrollLeft;
    measure.remove();
    const y=(before.split('\n').length-1)*lineHeight+parseFloat(style.paddingTop)-input.scrollTop;
    const below=input.clientHeight-y-lineHeight-6;
    const above=below<Math.min(200,menu.scrollHeight)&&y>below;
    menu.style.visibility=y+lineHeight<0||y>=input.clientHeight||x<0||x>input.clientWidth?'hidden':'visible';
    menu.style.maxHeight=Math.min(240,Math.max(0,above?y-6:below))+'px';
    menu.style.left=Math.max(0,Math.min(x,input.clientWidth-menu.offsetWidth-4))+'px';
    menu.style.top=(above?y-menu.offsetHeight-3:y+lineHeight+3)+'px';
  }
  useLayoutEffect(()=>{
    if(!list||!editor.current) return;
    position();
    const observer=new ResizeObserver(position);
    observer.observe(editor.current);
    return ()=>observer.disconnect();
  },[list]);
  useLayoutEffect(()=>{
    const menu=popup.current;
    const child=menu?.children[active] as HTMLElement|undefined;
    if(!menu||!child) return;
    if(child.offsetTop<menu.scrollTop) menu.scrollTop=child.offsetTop;
    if(child.offsetTop+child.offsetHeight>menu.scrollTop+menu.clientHeight)
      menu.scrollTop=child.offsetTop+child.offsetHeight-menu.clientHeight;
  },[list,active]);

  function keyDown(event:KeyboardEvent<HTMLTextAreaElement>){
    if(event.nativeEvent.isComposing || event.defaultPrevented) return;
    const input=event.currentTarget;
    if((event.ctrlKey||event.metaKey)&&!event.altKey&&['z','y'].includes(event.key.toLowerCase())){
      event.preventDefault();event.stopPropagation();
      undo(event.key.toLowerCase()==='y'||event.shiftKey);
      return;
    }
    // Esc then Tab lets keyboard users leave the editor in either direction.
    if(event.key==='Shift') return;
    const leave=releaseTab.current && event.key==='Tab';
    releaseTab.current=event.key==='Escape';
    if(leave) return;
    if((event.ctrlKey||event.metaKey) && event.code==='Space'){
      event.preventDefault();
      show(event.currentTarget,true);
      return;
    }
    if(event.metaKey || ((event.ctrlKey||event.altKey) && !event.getModifierState('AltGraph'))) return;
    if(list && !event.shiftKey && popup.current?.style.visibility!=='hidden' &&
       ['ArrowDown','ArrowUp','Escape','Tab','Enter'].includes(event.key)){
      if(event.key==='ArrowDown') highlight((active+1)%list.items.length);
      else if(event.key==='ArrowUp') highlight((active+list.items.length-1)%list.items.length);
      else if(event.key==='Escape') close();
      else accept(active);
    } else {
      if(input.value!==code || !['Tab','Enter','Backspace','(',')','{','}','[',']'].includes(event.key)) return;
      const change=sketchEdit(code,input.selectionStart,input.selectionEnd,event.key,event.shiftKey,symbols);
      if(!change) return;
      apply(input,change);
      close();
    }
    event.preventDefault();
    event.stopPropagation();
  }

  const inputProps={
    ref:editor,'aria-autocomplete':'list' as const,'aria-controls':list?id:undefined,
    'aria-activedescendant':list?id+'-'+active:undefined,'aria-keyshortcuts':'Control+Space',
    onBlur:close,onPointerDown:close,onCompositionStart:close,onKeyDown:keyDown,
    onSelect:()=>{
      const input=editor.current;
      if(input&&request&&(input.selectionStart!==request.caret||input.selectionEnd!==request.caret)) close();
    },
    onChange:(event:ChangeEvent<HTMLTextAreaElement>)=>{
      const input=event.nativeEvent as InputEvent;
      record(event.currentTarget,input.isComposing?'composition':input.inputType);
      if(!input.isComposing && (input.inputType==='insertText'||input.inputType==='deleteContentBackward')) show(event.currentTarget);
      else close();
    },
  };
  const menu=list&&<div ref={popup} className="sketch-completions" id={id} role="listbox" aria-label="Code suggestions"
      onMouseDown={event=>event.preventDefault()}>
    {list.items.map((item,i)=><div key={item.label} role="option" id={id+'-'+i} aria-selected={active===i}
      onClick={()=>accept(i)} title={item.label+' · '+item.detail}>
      <span>{item.label}</span><small>{item.detail}</small>
    </div>)}
  </div>;
  return {editor,inputProps,menu,position,apply};
}
