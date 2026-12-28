import * as T from 'three';
import type {LogicKind} from '../../electronics/logicIC.ts';

// Base GLB is shared. Only the laser marking varies by ordering code.
export function markedLogicPackage(template:T.Group,kind:LogicKind){
  const group=new T.Group();
  group.add(template.clone(true));
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=220;
  const ctx=canvas.getContext('2d')!;
  // A white manufacturer's stamp and a distinct order code on every chip.
  ctx.fillStyle='#f8f7f0';
  ctx.font='bold 46px Georgia,serif';
  ctx.fillText('TEXAS',158,55);
  ctx.fillText('INSTRUMENTS',158,100,410);
  ctx.font='bold 85px "Consolas",monospace';
  ctx.fillText(kind.toUpperCase(),45,192,574);
  ctx.save();
  ctx.translate(18,-2);
  ctx.scale(1.4,1.15);
  const emblem=new Path2D('M12 49 L40 49 L40 19 L63 19 L64 32 L79 35 L84 45 L94 49 L90 64 Q69 68 70 93 L55 87 L43 72 L36 73 Z');
  ctx.fill(emblem);
  ctx.globalCompositeOperation='destination-out';
  ctx.font='italic bold 49px Georgia,serif';
  ctx.fillText('ti',46,69);
  ctx.restore();
  // Fine breaks in the ink at the scale of the epoxy grain.
  const pixels=ctx.getImageData(0,0,768,220);
  let seed=17;
  for(let i=3;i<pixels.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    pixels.data[i]*=.85+(seed>>>24)/1750;
  }
  ctx.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const print=new T.Mesh(new T.PlaneGeometry(14.4,4.125),
    new T.MeshStandardMaterial({map,transparent:true,depthWrite:false,roughness:.8,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  print.name='IC marking';
  print.rotation.x=-Math.PI/2;
  print.position.set(.02,3.654,0);
  print.castShadow=false;
  group.add(print);
  return group;
}

export function formLogicLeads(group:T.Group,breadboard:boolean){
  const legs=group.getObjectByName('TinLeads') as T.Mesh;
  if(legs.morphTargetInfluences)legs.morphTargetInfluences[0]=breadboard?1:0;
}
