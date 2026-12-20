import {useRef,useState} from 'react';
import {ChevronDown,X} from 'lucide-react';
import {colors} from './bench.ts';
import {
  bandHex,formatResistance,ledProfile,ledProfiles,parseResistance,resistanceBands,type LedColor,
} from '../electronics/componentValues.ts';

const presets=Object.entries(colors);
const quick=['Red','Blue','Yellow','Green','Black'] as const;

export function WireColors({color,change,editing=false}:{color:string;change:(color:string)=>void;editing?:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [draft,setDraft]=useState(color);
  const hex='#'+draft.trim().replace(/^#/,'').toLowerCase();
  const valid=/^#[0-9a-f]{6}$/.test(hex);
  const name=presets.find(([,value])=>value===color)?.[0]??color;
  const more=editing?'Change wire color':'More wire colors';
  function choose(value:string) {
    dialog.current?.close();
    change(value);
  }
  return <div className={editing?'wire-edit':'swatches'}>
    {!editing && quick.map(key=><button key={key} title={key+' jumper'} aria-label={key+' jumper'}
      aria-pressed={colors[key]===color} onClick={()=>change(colors[key])}><i style={{background:colors[key]}}/></button>)}
    <button className="more-colors" aria-label={more} title={more+' · '+name} aria-haspopup="dialog" onClick={event=>{
      const rect=event.currentTarget.getBoundingClientRect();
      const el=dialog.current!;
      setDraft(color);
      el.showModal();
      el.style.left=Math.max(8,Math.min(rect.left-90,innerWidth-el.offsetWidth-8))+'px';
      el.style.top=Math.max(8,rect.bottom+el.offsetHeight+10<innerHeight?rect.bottom+5:rect.top-el.offsetHeight-5)+'px';
    }}>
      {editing || !quick.some(key=>colors[key]===color)?<i style={{background:color}}/>:<i className="spectrum"/>}
      {editing?'Color':null}<ChevronDown/>
    </button>
    <dialog className="wire-palette" ref={dialog} aria-label={more} onClick={event=>{
      if(event.target===event.currentTarget) dialog.current?.close();
    }}>
      <form onSubmit={event=>{event.preventDefault();if(valid)choose(hex)}}>
        <header><strong>{editing?'Selected wire':'New jumpers'}</strong>
          <button type="button" aria-label="Close colors" onClick={()=>dialog.current?.close()}><X/></button>
        </header>
        <div className="wire-presets">
          {presets.map(([label,value])=><button type="button" key={label} title={label} aria-label={label}
            aria-pressed={value===hex} onClick={()=>choose(value)}><i style={{background:value}}/></button>)}
        </div>
        <div className="custom-wire">
          <input type="color" aria-label="Custom wire color" value={valid?hex:color} onChange={e=>setDraft(e.target.value)}/>
          <input aria-label="Wire hex color" maxLength={7} placeholder="#RRGGBB" value={draft}
            aria-invalid={!valid} onChange={e=>setDraft(e.target.value)}/>
          <button type="submit" disabled={!valid}>Apply</button>
        </div>
      </form>
    </dialog>
  </div>;
}

export function LedColorField({color,change}:{color:LedColor;change:(color:LedColor)=>void}) {
  return <label className="component-setting">
    <span className="led-color-chip" aria-hidden="true" style={{background:'#'+ledProfile(color).tint.toString(16).padStart(6,'0')}}/>
    <span>LED color</span>
    <select value={color} onChange={event=>change(event.target.value as LedColor)}>
      {Object.entries(ledProfiles).map(([value,profile])=><option key={value} value={value}>{profile.label}</option>)}
    </select>
  </label>;
}

export function ResistorValueField({ohms,change}:{ohms:number;change:(value:number)=>void}) {
  const [text,setText]=useState(()=>formatResistance(ohms));
  const [error,setError]=useState(false);
  const selected=parseResistance(text);
  const bands=resistanceBands(ohms)!;
  return <form className="component-setting" onSubmit={event=>{
    event.preventDefault();
    if(selected===undefined) {setError(true);return;}
    setText(formatResistance(selected));
    change(selected);
  }}>
    <label>Resistance <input value={text} placeholder="e.g. 4.7k" maxLength={24} onChange={event=>{
      setText(event.target.value);setError(false);
    }} aria-invalid={error||undefined}/></label>
    <button type="submit" disabled={selected===ohms}>Apply</button>
    <span className="resistor-band-preview" role="img" aria-label={'Resistor bands: '+bands.join(', ')}
      title={bands.join(' · ')+' · ±5%'}>
      {bands.map((band,i)=><i key={i} style={{background:bandHex[band]}}/>)}
    </span>
    {error && <small role="alert">Enter 0.1 Ω to 99 MΩ with an available band code, such as 330 or 4.7k.</small>}
  </form>;
}
