// One edit session per board/file. Keep history out of the saved project.
// Strings shared with the active source are immutable. Limit retained older
// versions by both size and count so pasting a large header stays bounded.
export type EditorView={
  start:number;end:number;direction:'forward'|'backward'|'none';top:number;left:number;
};
type Snapshot={text:string;view:EditorView};
export function editorView(t:HTMLTextAreaElement):EditorView{
  return {start:t.selectionStart,end:t.selectionEnd,direction:t.selectionDirection,top:t.scrollTop,left:t.scrollLeft};
}
const blank:EditorView={start:0,end:0,direction:'none',top:0,left:0};

export class DocumentHistory{
  private back:Snapshot[]=[];
  private ahead:Snapshot[]=[];
  private group='';
  private last=0;
  text:string;
  view=blank;
  constructor(text:string){this.text=text;}
  get weight(){
    return this.text.length+this.back.reduce((n,x)=>n+x.text.length,0)+this.ahead.reduce((n,x)=>n+x.text.length,0);
  }
  pause(){this.group='';}
  record(text:string,before:EditorView,after:EditorView,kind:string,now:number){
    if(text===this.text)return;
    const group=kind==='insertText'&&text.length===this.text.length+1&&text[after.start-1]!=='\n'?'typing':
      kind==='deleteContentBackward'&&text.length===this.text.length-1?'backspace':'';
    if(!group||group!==this.group||now-this.last>750||before.start!==before.end||before.start!==this.view.end){
      this.back.push({text:this.text,view:before});
    }
    this.group=group;
    this.last=now;
    this.ahead=[];
    this.text=text;
    this.view=after;
    while(this.back.length>1&&(this.back.length>150||this.weight>2*1024*1024))this.back.shift();
  }
  travel(redo:boolean,view:EditorView){
    const next=(redo?this.ahead:this.back).pop();
    if(!next)return;
    this.pause();
    (redo?this.back:this.ahead).push({text:this.text,view});
    this.text=next.text;
    this.view=next.view;
    return next;
  }
}

export class EditorSessions {
  private docs=new Map<string,DocumentHistory>();
  open(board:string,file:string,text:string){
    const id=board+'\0'+file;
    const saved=this.docs.get(id);
    const doc=saved?.text===text?saved:new DocumentHistory(text);
    this.docs.delete(id);
    this.docs.set(id,doc);
    // Evict least recently used histories, never the current document.
    let size=0,count=0;
    for(const [key,item] of [...this.docs].reverse()){
      size+=item.weight;
      if(key!==id&&(size>8*1024*1024||++count>47))this.docs.delete(key);
    }
    return doc;
  }
  forget(board:string,file?:string){
    for(const id of this.docs.keys()){
      if(file===undefined?id.startsWith(board+'\0'):id===board+'\0'+file)this.docs.delete(id);
    }
  }
}
