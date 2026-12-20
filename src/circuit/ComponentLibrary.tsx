import {useState,useRef,useEffect} from 'react';
import {Cpu,Cable,Component,Radio,Gauge,Zap,Volume2,HardDrive,CarFront,ChevronRight,ChevronDown,Plus,Star,PanelLeftClose,ArrowUpDown,Check} from 'lucide-react';
import {allParts,categories,categoryOf,matches,partName,thumbnail,type Item} from './componentCatalog';
import {LibrarySearch} from '../editor/Library';

const icons={Cpu,Cable,Component,Radio,Gauge,Zap,Volume2,HardDrive,CarFront};
const filters=['All','Recent','Favorites'] as const;
function useSavedParts(key:string){
  const [values,set]=useState<Item[]>(()=>{
    try{return (JSON.parse(localStorage.getItem(key)??'[]') as Item[]).filter(item=>allParts.includes(item))}
    catch{return []}
  });
  useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(values))}catch{/* session only */}},[key,values]);
  return [values,set] as const;
}

export function useCatalog(){
  const [favorites,setFavorites]=useSavedParts('pinflow.favorites');
  const [recent,setRecent]=useSavedParts('pinflow.recent');
  const [filter,filterBy]=useState<typeof filters[number]>('All');
  const [category,expand]=useState<string>('Microcontrollers');
  const [sort,sortBy]=useState<'Category'|'Name · A to Z'>('Category');
  const [query,search]=useState('');
  return {favorites,recent,filter,filterBy,category,expand,sort,sortBy,query,search,
    favorite:(item:Item)=>setFavorites(list=>list.includes(item)?list.filter(p=>p!==item):[...list,item]),
    used:(item:Item)=>setRecent(list=>[item,...list.filter(p=>p!==item)].slice(0,16))};
}
type Catalog=ReturnType<typeof useCatalog>;
type Drag=(item:Item,event:React.PointerEvent<HTMLButtonElement>)=>void;
export function ComponentLibrary({catalog,close,adding,startAdding,drag,clearGhost,cancel,drop,bounds,disabled}:{
  catalog:Catalog;close:()=>void;adding?:Item;startAdding:(item:Item)=>void;drag:Drag;clearGhost:()=>void;cancel:()=>void;drop:Drag;bounds:()=>DOMRect;disabled:boolean;
}){
  const {query,search,sort,sortBy,filter,filterBy,recent,favorites,category,expand}=catalog;
  const [menu,setMenu]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const term=query.trim();
  const items=term?allParts.filter(key=>matches(key,term)):filter==='Favorites'?[...favorites]:filter==='Recent'?[...recent]:[...allParts];
  if(sort!=='Category'&&filter!=='Recent')items.sort((a,b)=>partName(a).localeCompare(partName(b),'en',{numeric:true}));
  const grouped=!term&&filter==='All'&&sort==='Category';
  useEffect(()=>{list.current?.scrollTo(0,0)},[query,sort,filter]);
  function entry(item:Item,grid=false){
    const name=partName(item);
    return <div className="part-row" key={item}>
      <button className="part-pick" disabled={disabled} title={'Drag or click to place '+name} aria-pressed={adding===item}
          onPointerDown={e=>{
            if(e.button!==0)return;
            e.currentTarget.setPointerCapture(e.pointerId);
            startAdding(item);
          }}
          onPointerMove={e=>{
            if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
            drag(item,e);
          }}
          onPointerCancel={cancel}
          onPointerUp={e=>{
            clearGhost();
            const r=bounds();
            if(adding && e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom)drop(item,e);
          }}
          onClick={e=>{if(!e.detail)startAdding(item)}}>
        {item==='wire'?<Cable/>:<img src={thumbnail(item)} draggable={false} alt=""/>}
        <span>{name}</span>{!grid&&<Plus/>}
      </button>
      <button className="part-star" aria-label={'Favorite '+name} title={favorites.includes(item)?'Remove from favorites':'Add to favorites'}
        aria-pressed={favorites.includes(item)} onClick={()=>catalog.favorite(item)}><Star/></button>
    </div>
  }
  return <aside className="library components" aria-label="Components">
    <h2>Components<button onClick={close} aria-label="Hide components" title="Hide components"><PanelLeftClose/></button></h2>
    <LibrarySearch label="Search components" placeholder="Find a component" value={query} change={search}
      submit={()=>{if(!disabled&&items[0])startAdding(items[0])}}/>
    <div className="part-filters">
      {filters.map(f=><button key={f} aria-pressed={term?f==='All':filter===f}
        onClick={()=>{search('');filterBy(f)}}>{f}</button>)}
      <div className="part-sort" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false)}}
        onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setMenu(false);trigger.current?.focus()}}}>
        <button ref={trigger} aria-label="Sort components" title="Sort components" aria-expanded={menu} onClick={()=>setMenu(!menu)}><ArrowUpDown/></button>
        {menu&&<div className="studio-pop"><strong>Sort components</strong>
          {(['Category','Name · A to Z','Recently used'] as const).map(s=><button key={s} aria-pressed={filter==='Recent'?s==='Recently used':s===sort}
            onClick={()=>{search('');filterBy(s==='Recently used'?'Recent':'All');if(s!=='Recently used')sortBy(s);setMenu(false);trigger.current?.focus()}}>
            {s}<Check/></button>)}
        </div>}
      </div>
    </div>
    <div className="part-scroll" ref={list}>
      {grouped?categories.map(({name,icon,items})=>{
        const Icon=icons[icon],open=category===name,grid=icon==='Cpu'||items.length>4;
        return <section key={name}>
          <button className="part-category" aria-expanded={open} onClick={e=>{
            const section=e.currentTarget.parentElement!;expand(open?'':name);
            if(!open)requestAnimationFrame(()=>section.scrollIntoView({block:'nearest'}))
          }}><Icon/>{name}<small>{items.length}</small>{open?<ChevronDown/>:<ChevronRight/>}</button>
          {open&&<div className={'model-grid '+(grid?items.length>4?'three':'two':'rows')}>{items.map(item=>entry(item,grid))}</div>}
        </section>
      }):<>
        <p role="status">{term?items.length===1?'1 result in '+categoryOf(items[0]).name:items.length+' results':filter==='Favorites'?'Saved components':filter==='Recent'?'Recently used':sort}</p>
        <div className="model-grid rows">{items.map(item=>entry(item))}</div>
        {!items.length&&<p>{term?'Try another name or category.':filter==='Favorites'?'Select the star beside a part to save it here.':'Parts you place will appear here.'}</p>}
        {term&&!!items.length&&<p>Click or drag a part onto the circuit.</p>}
      </>}
    </div>
  </aside>
}
