import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {boxHeight,boxWidth,boxLength} from '../../robotics/armCargo.ts';

// One atlas for the six faces. Seeded paper fibres stay fixed as the light moves.
export function parcelModel(){
  const canvas=document.createElement('canvas');
  const size=512;
  canvas.width=size*3;canvas.height=size*2;
  const ctx=canvas.getContext('2d')!;
  let seed=91;
  function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
  const paper=ctx.createImageData(canvas.width,canvas.height);
  for(let i=0;i<paper.data.length;i+=4){
    const tone=(rand()+rand()-1)*22+Math.sin(i*.125)*1.7;
    paper.data.set([196+tone,143+tone,88+tone,255],i);
  }
  ctx.putImageData(paper,0,0);
  const geometry=new RoundedBoxGeometry(boxLength,boxHeight,boxWidth,3,.8);
  const uv=geometry.attributes.uv;
  for(const [face,group] of geometry.groups.entries()){
    const col=face%3,row=Math.floor(face/3);
    for(let i=group.start;i<group.start+group.count;i++)
      uv.setXY(i,(col+.004+.992*uv.getX(i))/3,(1-row+.004+.992*uv.getY(i))/2);
    ctx.save();ctx.translate(col*size,row*size);
    const top=face===2||face===3;
    const edge=ctx.createLinearGradient(0,0,512,0);
    edge.addColorStop(0,'#532e1844');edge.addColorStop(.045,'#ffffff10');
    edge.addColorStop(.96,'#ffffff00');edge.addColorStop(1,'#532e1840');
    ctx.fillStyle=edge;ctx.fillRect(0,0,512,512);
    ctx.fillStyle='#73421eaa';
    for(const y of [5,504])ctx.fillRect(0,y,512,3);
    if(top){ctx.translate(512,0);ctx.rotate(Math.PI/2);}
    if(top||face<2){
      const h=top?512:92;
      ctx.fillStyle='#754124';ctx.fillRect(253,0,6,h);
      ctx.fillStyle='#fad99fa0';ctx.fillRect(181,0,150,h);
      ctx.fillStyle='#fffae378';ctx.fillRect(185,0,5,h);
      ctx.fillStyle='#8a5c38';ctx.fillRect(329,0,2,h);
      if(!top){
        ctx.fillStyle='#edd1a097';ctx.fillRect(181,457,150,55);
        ctx.fillStyle='#372619';
        for(const x of [182,322]){
          ctx.fillRect(x,195,14,76);
          ctx.beginPath();ctx.moveTo(x-22,196);ctx.lineTo(x+7,164);ctx.lineTo(x+36,196);ctx.fill();
        }
        ctx.fillRect(143,280,229,8);
      }
    }else{
      // Shipping label, printing register and a corrugated fold at the base.
      ctx.fillStyle='#f5f1df';ctx.fillRect(70,69,369,170);
      ctx.fillStyle='#292722';ctx.font='bold 29px monospace';ctx.fillText('PINFLOW',94,106);
      ctx.font='bold 22px monospace';ctx.fillText('P-04',347,106);
      for(let x=95;x<411;){const w=2+Math.floor(rand()*7);ctx.fillRect(x,125,w,68);x+=w+2+Math.floor(rand()*5)}
      ctx.font='16px monospace';ctx.fillText('PF   04  816   290  17',98,220);
      ctx.fillStyle='#4e311c';ctx.font='bold 26px monospace';ctx.fillText('FRAGILE',65,437);
      ctx.strokeStyle='#51321a';ctx.lineWidth=4;ctx.strokeRect(50,405,145,44);
      ctx.fillRect(0,486,512,2);
    }
    ctx.restore();
  }
  geometry.clearGroups();
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({map,roughness:.88}));
  mesh.position.y=boxHeight/2;mesh.name='Kraft carton';
  mesh.receiveShadow=mesh.castShadow=true;
  const group=new T.Group();group.add(mesh);
  return group;
}
