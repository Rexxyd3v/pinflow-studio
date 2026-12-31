import {useEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {placedBounds,type Layout} from './bench';
import type {createBench} from './scene/benchScene';

type Engine=ReturnType<typeof createBench>;
export function CircuitMap({scene,layout,selected,close}:{
  scene:{current:Engine|null};layout:Layout;selected:string[];close:()=>void;
}){
  const ref=useRef<SVGSVGElement>(null);
  useEffect(()=>{
    const svg=ref.current!;
    const parts=Object.entries(layout.parts).filter(([,p])=>!p.hidden&&!p.deck)
      .map(([id,p])=>({id,p,size:placedBounds(id,p)}));
    const ns='http://www.w3.org/2000/svg';
    const nodes=parts.map(({id,size:[x,z]})=>{
      const rect=document.createElementNS(ns,'rect');
      rect.setAttribute('width',String(2*x));rect.setAttribute('height',String(2*z));
      rect.setAttribute('rx','2');
      rect.setAttribute('fill',selected.includes(id)?'var(--mint)':'var(--muted)');
      svg.append(rect);
      return rect;
    });
    const frame=document.createElementNS(ns,'polygon');
    svg.append(frame);
    let left=0,top=0,scale=1;
    const render=()=>{
      const engine=scene.current;
      if(!engine)return;
      const {vehicles}=engine.motionState();
      let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
      parts.forEach(({id,p,size:[w,h]},i)=>{
        const car=vehicles.get(id);
        const live=id.startsWith('parcel')?engine.partPosition(id):undefined;
        const x=car?.pose.x??live?.x??p.x,z=car?.pose.z??live?.z??p.z;
        nodes[i].setAttribute('transform',`translate(${x} ${z}) rotate(${car?-car.root.rotation.y*180/Math.PI:0}) translate(${-w} ${-h})`);
        l=Math.min(l,x-w);r=Math.max(r,x+w);t=Math.min(t,z-h);b=Math.max(b,z+h);
      });
      if(!parts.length){l=t=-100;r=b=100;}
      scale=Math.max((r-l)/146,(b-t)/78,1);
      left=(r+l)/2-82*scale;top=(t+b)/2-48*scale;
      svg.setAttribute('viewBox',[left,top,164*scale,96*scale].join(' '));
      frame.setAttribute('points',engine.viewCorners().map(({x,z})=>x+','+z).join(' '));
    };
    const jump=(e:MouseEvent)=>{
      const r=svg.getBoundingClientRect();
      scene.current?.panTo(left+(e.clientX-r.left)*164*scale/r.width,top+(e.clientY-r.top)*96*scale/r.height);
    };
    const start=(e:PointerEvent)=>{
      if(e.button!==0)return;
      svg.setPointerCapture(e.pointerId);jump(e);
    };
    const pan=(e:PointerEvent)=>{if(svg.hasPointerCapture(e.pointerId))jump(e);};
    svg.addEventListener('pointerdown',start);
    svg.addEventListener('pointermove',pan);
    render();
    const timer=window.setInterval(render,140);
    return ()=>{clearInterval(timer);svg.removeEventListener('pointerdown',start);svg.removeEventListener('pointermove',pan);svg.replaceChildren();};
  },[scene,layout.parts,selected]);
  return <div className="circuit-map">
    <svg ref={ref} role="button" tabIndex={0} aria-label="Pan circuit using minimap" aria-description="Drag or use arrows to pan or press Enter to fit the circuit"
      style={{touchAction:'none'}} onKeyDown={e=>{
        const engine=scene.current;
        if(!engine)return;
        if(e.key==='Enter'||e.key===' '){e.stopPropagation();e.preventDefault();engine.fit();return;}
        if(!e.key.startsWith('Arrow'))return;
        e.preventDefault();e.stopPropagation();
        const corners=engine.viewCorners();
        const center=corners.reduce((sum,p)=>sum.add(p)).multiplyScalar(.25);
        const step=(e.shiftKey?.4:.12)*corners[1].distanceTo(corners[2]);
        engine.panTo(center.x+step*(Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')),
          center.z+step*(Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')));
      }}/>
    <button title="Hide minimap" aria-label="Hide minimap" onClick={close}><X/></button>
  </div>;
}
