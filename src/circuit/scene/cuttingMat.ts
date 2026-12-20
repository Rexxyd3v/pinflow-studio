import * as T from 'three';
import {matSizes,type MatSize} from '../mat.ts';

const repeat=200;
function matPrint(size:MatSize){
  const {width,depth}=matSizes[size]??{width:repeat,depth:repeat};
  const canvas=document.createElement('canvas');
  const scale=size==='full'?8:Math.min(4,4096/width);
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(depth*scale);
  const ctx=canvas.getContext('2d')!;
  ctx.scale(canvas.width/width,canvas.height/depth);
  ctx.fillStyle='#105c54';
  ctx.fillRect(0,0,width,depth);
  const ink='#d9c877';

  const inset=size==='full'?0:10;
  // Single metric scale around the perimeter. The print and the component
  // coordinates share the same origin and never move relative to each other.
  function grid(length:number,across:number){
    for(let mm=inset;mm<=length-inset;mm+=5){
      ctx.fillStyle=mm%50===0?'#95ac71':mm%10===0?'#729967':'#35786a';
      const weight=mm%50===0?.48:mm%10===0?.27:.15;
      ctx.fillRect(mm-weight/2,inset,weight,across-2*inset);
    }
  }
  function ruler(length:number){
    ctx.fillStyle=ink;
    ctx.font='600 3.8px Arial, sans-serif';
    ctx.textAlign='center';
    for(let mm=10;mm<=length-10;mm++){
      const major=mm%10===0;
      const h=major?4:mm%5===0?2.7:1.45;
      const w=major?.45:.25;
      ctx.fillRect(mm-w/2,inset?10-h:0,w,h);
      if(major)ctx.fillText(String(mm/10),mm,inset?5.2:7.8);
    }
  }
  grid(width,depth);
  ctx.save();
  ctx.translate(width,0);ctx.rotate(Math.PI/2);
  grid(depth,width);
  ctx.restore();
  for(let i=0;i<(inset?4:2);i++){
    const length=i%2?depth:width;
    ruler(length);
    ctx.translate(length,0);ctx.rotate(Math.PI/2);
  }
  ctx.strokeStyle=ink;
  ctx.lineWidth=.65;
  if(inset)ctx.strokeRect(10,10,width-20,depth-20);
  ctx.fillStyle=ink;
  for(let x=50;x<width;x+=50)for(let z=50;z<depth;z+=50){
    ctx.fillRect(x-2,z-.31,4,.62);
    ctx.fillRect(x-.31,z-2,.62,4);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  if(!inset)map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=4;
  return map;
}

export function cuttingMat(scene:T.Scene){
  const edge=new T.Mesh(new T.BoxGeometry(1,2.5,1),
    new T.MeshBasicMaterial({color:0x07342f,toneMapped:false}));
  edge.position.y=-1.4;
  const surface=new T.Mesh(new T.PlaneGeometry(1,1),
    new T.MeshBasicMaterial({toneMapped:false}));
  surface.rotation.x=-Math.PI/2;
  surface.position.y=-.06;
  const shadow=new T.Mesh(surface.geometry,new T.ShadowMaterial({
    opacity:.32,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-1
  }));
  shadow.receiveShadow=true;
  shadow.renderOrder=-1;
  surface.add(shadow);
  scene.add(edge,surface);

  let active:MatSize|undefined;
  return (size:MatSize,center:T.Vector3,span:number)=>{
    const mat=matSizes[size];
    if(active!==size){
      active=size;
      surface.material.map?.dispose();
      surface.material.map=matPrint(size);
      surface.material.needsUpdate=true;
      edge.visible=!!mat;
      if(mat){
        edge.scale.set(mat.width,1,mat.depth);
        surface.position.set(0,-.06,0);
        surface.scale.set(mat.width,mat.depth,1);
      }
    }
    if(mat)return;
    // Full uses whole repeats so that panning never shifts the printed grid.
    const count=2*Math.ceil(span/repeat)+1;
    surface.position.x=Math.round(center.x/repeat)*repeat;
    surface.position.z=Math.round(center.z/repeat)*repeat;
    surface.scale.set(count*repeat,count*repeat,1);
    surface.material.map!.repeat.set(count,count);
  };
}
