import * as T from 'three';
import {assembly} from './semiconductors.ts';

const pi=Math.PI;
export const paint=(color:number,metalness=0,roughness=.54)=>new T.MeshStandardMaterial({color,metalness,roughness});
type Pieces=ReturnType<typeof assembly>;

function outline(w:number,h:number,r:number){
  const shape=new T.Shape(),x=w/2,y=h/2;
  shape.moveTo(-x+r,-y);shape.lineTo(x-r,-y);shape.quadraticCurveTo(x,-y,x,-y+r);
  shape.lineTo(x,y-r);shape.quadraticCurveTo(x,y,x-r,y);shape.lineTo(-x+r,y);
  shape.quadraticCurveTo(-x,y,-x,y-r);shape.lineTo(-x,-y+r);shape.quadraticCurveTo(-x,-y,-x+r,-y);
  return shape;
}

export function cutPlate(w:number,h:number,holes:number[][],thickness:number){
  const shape=outline(w,h,.58);
  for(const [u,v,r] of holes){
    const hole=new T.Path();hole.absarc(u,-v,r,0,pi*2,true);shape.holes.push(hole);
  }
  return new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false,curveSegments:14});
}

// Alternating woven highlights with filtered mip levels at normal bench zoom.
export function screenMetal(nx:number,ny:number,cloth=false){
  const n=64,pixels=new Uint8Array(n*n*4);
  const rib=(t:number)=>Math.max(0,t+.12);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=rib(Math.cos(i*pi/16)),y=rib(Math.cos(j*pi/16));
    const over=(Math.floor((i+8)/16)+Math.floor((j+8)/16))%2;
    const c=Math.min(243,43+(over?x*1.15+y*.66:y*1.15+x*.66)*117);
    pixels.set([c,c,c,255],(j*n+i)*4);
  }
  const map=new T.DataTexture(pixels,n,n);
  map.needsUpdate=true;map.generateMipmaps=true;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(nx/2,ny/2);
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.anisotropy=4;
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshStandardMaterial({map,metalness:cloth?.08:.38,roughness:cloth?.76:.39,bumpMap:map,bumpScale:.048,color:cloth?0x434348:0xffffff});
}

// Slots pass through a moulded face. A rounded entry catches light at grazing angles.
export function grille(w:number,h:number,slots:number[][],depth:number){
  const face=outline(w,h,.36);
  for(const [x,y,a,b] of slots){
    const cut=new T.Path();
    cut.moveTo(x-a/2,y-b/2);cut.lineTo(x-a/2,y+b/2);
    cut.lineTo(x+a/2,y+b/2);cut.lineTo(x+a/2,y-b/2);cut.closePath();
    face.holes.push(cut);
  }
  return new T.ExtrudeGeometry(face,{depth,curveSegments:5,bevelEnabled:true,bevelSegments:2,bevelSize:.058,bevelThickness:.077});
}

function stamp(ctx:CanvasRenderingContext2D,txt:string,x:number,z:number,w:number,h:number,color:string){
  ctx.save();ctx.translate(x,z);
  ctx.font='bold 80px Arial';ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='alphabetic';
  const metric=ctx.measureText(txt);
  ctx.scale(w/metric.width,h/58);
  ctx.fillText(txt,0,28);
  ctx.restore();
}
export function silk(txt:string,color='#f4f3ea'){
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(96,txt.length*46);canvas.height=80;
  stamp(canvas.getContext('2d')!,txt,canvas.width/2,40,canvas.width-5,55,color);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.63});
}

// The two printed layers share the same physical drill pattern. Coordinates of
// the bottom artwork are through-board coordinates, including the header pads.
export function laminate(p:Pieces,w:number,d:number,holes:number[][],color:number,x:number,top:number,z:number){
  const tin=paint(0xbec3c5,.48,.34);
  const board=cutPlate(w,d,holes,1.45).rotateX(-pi/2);
  p.add(board,paint(0xbab089,.07,.72),x,top-1.45,z);
  const layer=(back:boolean)=>{
    const canvas=document.createElement('canvas');
    const density=Math.min(29,1024/Math.max(w,d));
    canvas.width=Math.ceil(w*density);canvas.height=Math.ceil(d*density);
    const ctx=canvas.getContext('2d')!;
    const mask=new T.Color(color);
    ctx.fillStyle='#'+mask.getHexString();ctx.fillRect(0,0,canvas.width,canvas.height);
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    let seed=1789;
    for(let i=0;i<pixels.data.length;i+=4){
      seed=Math.imul(seed,1664525)+1013904223|0;
      const grain=(seed>>>28)*.43-3.2;
      for(let j=0;j<3;j++)pixels.data[i+j]+=grain;
    }
    ctx.putImageData(pixels,0,0);
    ctx.scale(canvas.width/w,canvas.height/d);ctx.translate(w/2-x,d/2-z);
    ctx.lineJoin='round';ctx.lineCap='round';
    const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
    const g=cutPlate(w,d,holes,.055).rotateX(-pi/2);
    const pos=g.attributes.position,uv=g.attributes.uv;
    for(let i=0;i<pos.count;i++)uv.setXY(i,.5+pos.getX(i)/w,.5-pos.getZ(i)/d);
    p.add(g,new T.MeshStandardMaterial({map,roughness:.43,metalness:.09}),x,top-(back?1.46:.045),z);
    const line=(points:number[][],width=.19,stroke='#e5e7df')=>{
      ctx.beginPath();ctx.lineWidth=width;ctx.strokeStyle=stroke;
      points.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.stroke();
    };
    const route=(points:number[][],width=.25)=>{
      line(points,width+.115,'#'+mask.clone().multiplyScalar(.5).getHexString());
      line(points,width,'#'+mask.clone().multiplyScalar(1.51).getHexString());
    };
    const rect=(a:number,b:number,u:number,v:number,weight=.14)=>{
      ctx.strokeStyle='#ebece0';ctx.lineWidth=weight;ctx.strokeRect(a-u/2,b-v/2,u,v);
    };
    const via=(a:number,b:number,r=.28)=>{
      for(const [scale,c] of [[1,'#aaaa9a'],[.69,'#101820']] as const){
        ctx.fillStyle=c;ctx.beginPath();ctx.arc(a,b,r*scale,0,pi*2);ctx.fill();
      }
    };
    const print=(txt:string,a:number,b:number,u:number,v:number,angle=0)=>{
      ctx.save();ctx.translate(a,b);if(back)ctx.scale(-1,1);
      if(angle)ctx.rotate(angle);
      stamp(ctx,txt,0,0,u,v,'#f1f1e6');ctx.restore();
    };
    // Bake tight contact shadows for the tiny SMD packages. Scene shadows
    // alone cannot resolve the clearances between their pins at normal zoom.
    const shade=(a:number,b:number,u:number,v:number)=>{
      ctx.save();ctx.translate(a,b);ctx.scale(u*.62,v*.62);
      const gradient=ctx.createRadialGradient(0,0,.48,0,0,1);
      gradient.addColorStop(0,'rgba(2,5,9,.58)');gradient.addColorStop(1,'rgba(2,5,9,0)');
      ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
    };
    return {line,route,rect,via,print,shade};
  };
  for(const [a,b,r] of holes){
    for(const sign of [-1,1])p.add(new T.RingGeometry(r,r+.42,40).rotateX(-sign*pi/2),tin,x+a,top+(sign>0?.023:-1.475),z+b);
  }
  return {face:layer(false),rear:layer(true)};
}

export function joint(p:Pieces,mat:T.Material,x:number,y:number,z:number,underside=false,r=.88){
  const fillet=new T.LatheGeometry([[.02,0],[r,0],[r*.89,.18],[r*.59,.35],[r*.46,.61],[.02,.72]].map(([a,b])=>new T.Vector2(a,b)),16);
  p.add(underside?fillet.rotateX(pi):fillet,mat,x,y,z);
}
