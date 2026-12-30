import {useState,useRef,useEffect} from 'react';
import {LayoutGrid,List,Router,Cpu,Cable,Component,Radio,Gauge,Zap,Volume2,HardDrive,CircuitBoard,Box,CarFront,ChevronRight,ChevronDown,Star,PanelLeftClose,ArrowUpDown,Check} from 'lucide-react';
import {allParts,categories,catalogItems,partName,thumbnail,isDiodePreset,type Item} from './componentCatalog';
import {LibrarySearch} from '../editor/Library';

import {sockets} from './bench';
const pinHints=new Map<Item,string>();
for(const item of allParts){
  const ids=sockets.filter(s=>s.part===(isDiodePreset(item)?'diode':item)).map(s=>s.id);
  if(!ids.length)continue;
  const count=ids.length;
  const label=['breadboard','halfboard','fullboard'].includes(item)?'holes':item==='maleHeader'||item==='femaleHeader'?'pins max':'contacts';
  pinHints.set(item,count+' '+label+(count<=8?' · '+ids.join(' / '):''));
}

const icons={Router,Cpu,Cable,Component,Radio,Gauge,Zap,Volume2,HardDrive,CircuitBoard,Box,CarFront};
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
  const {query,search,sort,sortBy,filter,filterBy,favorites,category,expand}=catalog;
  const [menu,setMenu]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const list=useRef<HTMLDivElement>(null);
  const [grid,setGrid]=useState(()=>{try{return localStorage.getItem('pinflow.libraryView')==='grid'}catch{return false}});
  const term=query.trim();
  const items=catalogItems(catalog);
  const grouped=!term&&filter==='All'&&sort==='Category';
  useEffect(()=>{list.current?.scrollTo(0,0)},[query,sort,filter]);
  function navigateCategories(e:React.KeyboardEvent<HTMLButtonElement>,name:string){
    if(e.altKey||e.metaKey||e.ctrlKey||!list.current)return;
    const buttons=Array.from(list.current.querySelectorAll<HTMLButtonElement>('.part-category'));
    const i=buttons.indexOf(e.currentTarget);
    switch(e.key){
      case 'ArrowUp':buttons[Math.max(0,i-1)].focus();break;
      case 'ArrowDown':buttons[Math.min(buttons.length-1,i+1)].focus();break;
      case 'Home':buttons[0].focus();break;
      case 'End':buttons.at(-1)?.focus();break;
      case 'ArrowLeft':case 'Escape':if(category===name)expand('');break;
      case 'ArrowRight':
        if(category!==name)e.currentTarget.click();
        else e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.part-pick:enabled')?.focus();
        break;
      default:return;
    }
    e.preventDefault();
  }
  function entry(item:Item){
    const name=partName(item);
    return <div className="part-row" key={item}>
      <button className="part-pick" disabled={disabled} aria-label={name} title={item==='lineTrack'?'Open the line tracer track editor':name+(pinHints.has(item)?'\n'+pinHints.get(item):'')+'\nDrag or click to place'} aria-pressed={adding===item}
          onPointerDown={e=>{
            if(e.button!==0||item==='lineTrack')return;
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
          onClick={e=>{if(item==='lineTrack'||!e.detail)startAdding(item)}}>
        {item==='wire'?<Cable/>:<img src={thumbnail(item)} draggable={false} alt=""/>}
        <span>{name}{pinHints.has(item)&&<small>{pinHints.get(item)!.split(' · ')[0]}</small>}</span>
      </button>
      <button className="part-star" aria-label={'Favorite '+name} title={favorites.includes(item)?'Remove from favorites':'Add to favorites'}
        aria-pressed={favorites.includes(item)} onClick={()=>catalog.favorite(item)}><Star/></button>
    </div>
  }
  return <aside className="library components" data-grid={grid} aria-label="Components">
    <h2>Components<button className="library-layout" title={grid?'List view':'Grid view'} aria-label={grid?'List view':'Grid view'} onClick={()=>{
      setGrid(!grid);
      try{localStorage.setItem('pinflow.libraryView',grid?'list':'grid')}catch{/* session only */}
    }}>{grid?<List/>:<LayoutGrid/>}</button><button onClick={close} aria-label="Hide components" title="Hide components"><PanelLeftClose/></button></h2>
    <LibrarySearch label="Search components" placeholder={filter==='All'?'Find a component':'Search '+filter.toLowerCase()} value={query} change={search}
      submit={()=>{if(!disabled&&items[0])startAdding(items[0])}}/>
    <div className="part-filters">
      {filters.map(f=><button key={f} aria-pressed={filter===f}
        onClick={()=>filterBy(f)}>{f}</button>)}
      <div className="part-sort" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setMenu(false)}}
        onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setMenu(false);trigger.current?.focus()}}}>
        <button ref={trigger} aria-label="Sort components" title={filter==='Recent'?'Sorted by most recent':'Sort components'} disabled={filter==='Recent'} aria-expanded={menu} onClick={()=>setMenu(!menu)}><ArrowUpDown/></button>
        {menu&&<div className="studio-pop"><strong>Sort components</strong>
          {(['Category','Name · A to Z'] as const).map(s=><button key={s} aria-pressed={s===sort}
            onClick={()=>{sortBy(s);setMenu(false);trigger.current?.focus()}}>
            {s}<Check/></button>)}
        </div>}
      </div>
    </div>
    <div className="part-scroll" ref={list}>
      {grouped?categories.map(({name,icon,items})=>{
        const Icon=icons[icon],open=category===name;
        return <section key={name}>
          <button className="part-category" aria-expanded={open} onKeyDown={e=>navigateCategories(e,name)} onClick={e=>{
            const section=e.currentTarget.parentElement!;expand(open?'':name);
            if(!open)requestAnimationFrame(()=>{
              if(list.current)section.scrollIntoView({block:section.offsetHeight>list.current.clientHeight?'start':'nearest'});
            })
          }}><Icon/>{name}<small>{items.length}</small>{open?<ChevronDown/>:<ChevronRight/>}</button>
          {open&&<div className="model-grid">{items.map(entry)}</div>}
        </section>
      }):<>
        <p role="status">{items.length
          ? items.length+(items.length===1?' component':' components')
          : term?'No matches. Try another name or category.'
          : filter==='Favorites'?'Select the star beside a component to save it here.':'Parts you place will appear here.'}</p>
        {!items.length&&term&&filter!=='All'&&<button onClick={()=>filterBy('All')}>Search all components</button>}
        <div className="model-grid">{items.map(entry)}</div>
      </>}
    </div>
  </aside>
}
