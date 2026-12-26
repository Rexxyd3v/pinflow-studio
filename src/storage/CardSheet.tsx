import {useMemo,useState} from 'react';
import {ChartLine,ChevronLeft,ChevronRight} from 'lucide-react';
import {calculator,column} from './sheet';

export type Sheet={sheet:string;data:string[][];columns?:number};

function Plot({rows,cell,cols}:{rows:string[][];cell:ReturnType<typeof calculator>;cols:number}){
  const [selected,pick]=useState(-1);
  const series=(x:number)=>{
    const values:number[]=[];
    for(let y=rows.length-1;y>=Math.max(0,rows.length-500)&&values.length<120;y--){
      const v=cell(x,y);
      if(v.trim()&&Number.isFinite(+v))values.push(+v);
    }
    return values.reverse();
  };
  const options=Array.from({length:cols},(_,i)=>i);
  const index=selected<0||selected>=cols?(options.slice(0,32).find(x=>series(x).length>0)??0):selected;
  const values=series(index),lo=Math.min(...values),hi=Math.max(...values);
  const points=values.map((n,i)=>(5+390*i/(values.length-1))+','+(hi===lo?37:69-64*(n-lo)/(hi-lo))).join(' ');
  return <div className="card-plot">
    <div className="card-toolbar">
      <select aria-label="Sensor column" value={index} onChange={e=>pick(+e.target.value)}>
        {options.map(x=><option key={x} value={x}>{column(x)} {rows[0]?.[x]&&!Number.isFinite(+rows[0][x])?rows[0][x].slice(0,32):''}</option>)}
      </select>
      {values.length>0&&<span>Min {lo} · Max {hi} · Latest {values.at(-1)}</span>}
    </div>
    {values.length<2?<p>Waiting for two numeric values…</p>:
      <svg viewBox="0 0 400 74" role="img" aria-label={'Last '+values.length+' values in '+column(index)} preserveAspectRatio="none">
        <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      </svg>}
  </div>;
}

export function CardSheet({sheets,edit,convert}:{sheets:Sheet[];edit?:(rows:string[][])=>void;convert?:(sheet:Sheet)=>void}){
  const [sheet,choose]=useState(0);
  const [page,go]=useState(0);
  const [start,shift]=useState(0);
  const [chart,plot]=useState(false);
  const [follow,live]=useState(false);
  const [focus,focusAt]=useState('');
  const index=Math.min(sheet,Math.max(0,sheets.length-1));
  const rows=sheets[index]?.data??[];
  const count=Math.max(rows.length,edit?10:0);
  const width=sheets[index]?.columns;
  const cols=Math.max(edit?5:1,useMemo(()=>width??rows.reduce((n,row)=>Math.max(n,row.length),0),[rows,width]));
  const cell=useMemo(()=>calculator(rows),[rows]);
  const last=Math.max(0,Math.ceil(count/50)-1);
  const current=Math.min(page,last);
  const first=follow?Math.max(0,rows.length-10):current*50;
  const left=start>=cols?0:start;
  const columns=Array.from({length:Math.min(16,cols-left)},(_,i)=>left+i);
  const update=(x:number,y:number,value:string)=>{
    const next=rows.slice();
    while(next.length<=y)next.push([]);
    const row=next[y].slice();
    while(row.length<=x)row.push('');
    row[x]=value;next[y]=row;
    edit?.(next);
  };
  return <>
    <div className="card-toolbar sheet-tools">
      {convert&&<><select aria-label="Worksheet" value={index} onChange={e=>{choose(+e.target.value);go(0);shift(0)}}>
        {sheets.map((s,i)=><option key={i} value={i}>{s.sheet}</option>)}
      </select><button disabled={!sheets.length} onClick={()=>convert(sheets[index])}>Edit CSV copy</button></>}
      <span>{rows.length} rows</span>
      {!follow&&last>0&&<>
        <button title="Previous rows" disabled={!current} onClick={()=>go(current-1)}><ChevronLeft/></button>
        {current+1}/{last+1}
        <button title="Next rows" disabled={current>=last} onClick={()=>go(current+1)}><ChevronRight/></button>
      </>}
      {cols>16&&<>
        <button disabled={!left} onClick={()=>shift(left-16)}>← Col</button>
        <button disabled={left+16>=cols} onClick={()=>shift(left+16)}>Col →</button>
      </>}
      {edit&&<button aria-pressed={follow} title="Follow the latest 10 rows" onClick={()=>live(!follow)}>Live</button>}
      <button aria-pressed={chart} onClick={()=>plot(!chart)}><ChartLine/>Chart</button>
    </div>
    {chart&&<Plot rows={rows} cell={cell} cols={cols}/>}
    <div className="card-grid">
      <table><thead><tr><th/>{columns.map(x=><th key={x}>{column(x)}</th>)}</tr></thead>
        <tbody>{Array.from({length:Math.min(follow?10:50,count-first)},(_,i)=>{
          const y=first+i;
          return <tr key={y}><th>{y+1}</th>{columns.map(x=>{
            const id=column(x)+(y+1),raw=rows[y]?.[x]??'';
            return <td key={x}>{edit&&!follow?<input aria-label={id} title={raw.slice(0,256)||id} value={focus===id?raw:cell(x,y)}
              onFocus={()=>focusAt(id)} onBlur={()=>focusAt('')} onChange={e=>update(x,y,e.target.value)}
              onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>:cell(x,y)}</td>;
          })}</tr>;
        })}</tbody>
      </table>
    </div>
    {edit&&!follow&&<div className="card-toolbar sheet-tools">
      <button onClick={()=>{update(0,count,'');go(Math.floor(count/50))}}>+ Row</button>
      <button onClick={()=>{update(cols,0,'');shift(Math.floor(cols/16)*16)}}>+ Column</button>
      <small title="SUM, AVERAGE, COUNT, MIN, MAX and arithmetic">=SUM(A1:A5) · =B1*2</small>
    </div>}
  </>;
}
