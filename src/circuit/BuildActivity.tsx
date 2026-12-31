import {useState} from 'react';
import {X} from 'lucide-react';
import './buildActivity.css';

export type BuildStatus={label:string;target:string};

// Keep the editor live during long builds. Dismissing the readout never
// cancels the compiler or any other board that is already running.
export function BuildActivity({label,target}:BuildStatus){
  const [hidden,hide]=useState(false);
  if(hidden)return null;
  return <div className="build-activity">
    <svg aria-hidden="true" width="82" height="48" viewBox="0 0 82 48" fill="none"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {['M4 8H12L21 17H27','M8 24H27','M4 40H12L21 31H27',
        'M55 17H61L70 8H78','M55 24H74','M55 31H61L70 40H78'].map((d,i)=>
        <g key={d}>
          <path d={d} opacity=".32"/>
          <path className="build-signal" d={d} pathLength="100" style={{animationDelay:(i%3)*.15+(i>=3?.62:0)+'s'}}/>
          <circle cx={[4,8,4,78,74,78][i]} cy={[8,24,40][i%3]} r="2" fill="var(--panel)"/>
        </g>)}
      <path d="M34 6v4m7-4v4m7-4v4M34 38v4m7-4v4m7-4v4"/>
      <image href="/pinflow.svg" x="26" y="9" width="30" height="30"/>
    </svg>
    <div role="status" aria-atomic="true"><strong>{label}</strong><span>{target}</span></div>
    <button type="button" className="quiet" aria-label="Hide build status" title="Hide status and keep working" onClick={()=>hide(true)}><X/></button>
  </div>;
}
