import * as T from 'three';
import type {assembly} from './semiconductors.ts';
import {paint,silk} from './sensorHardware.ts';

const tau=Math.PI*2;
const turn=(profile:number[][])=>new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),112);

// A 2 × 2 weave repeats only after each wire has passed over and under its
// neighbours. Store round wire cross sections, contact shade and the dark
// backing in one tile. Mipmaps preserve the average brightness at board scale.
function steelCloth(){
  const n=96,bytes=new Uint8Array(n*n*4);
  const strand=(distance:number,over:number)=>{
    const d=distance/.263;
    if(Math.abs(d)>1)return 0;
    return (64+174*Math.sqrt(1-d*d))*(.71+.29*over);
  };
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const u=2*(i+.5)/n,v=2*(j+.5)/n;
    const cross=Math.cos(Math.PI*u)*Math.cos(Math.PI*v);
    const a=strand(u-Math.round(u),cross),b=strand(v-Math.round(v),-cross);
    const brightness=(cross>0?a||b:b||a)||19;
    bytes.set([brightness,brightness,brightness*.938,255],(j*n+i)*4);
  }
  const tile=new T.DataTexture(bytes,n,n);
  tile.colorSpace=T.SRGBColorSpace;
  tile.wrapS=tile.wrapT=T.RepeatWrapping;
  tile.magFilter=T.LinearFilter;tile.minFilter=T.LinearMipmapLinearFilter;
  tile.anisotropy=8;tile.generateMipmaps=true;tile.needsUpdate=true;
  return new T.MeshStandardMaterial({name:'MQ woven steel',map:tile,bumpMap:tile,bumpScale:.034,
    roughness:.42,metalness:.47,vertexColors:true});
}

// The stamping sits a fraction of a millimetre above a dark blue PCB. A
// compact local reflection probe captures that lower hemisphere and the
// tall highlights that the bench's distant room lighting misses.
let probe:T.DataTexture|undefined;
function canReflections(){
  if(probe)return probe;
  const w=256,h=128,data=new Uint16Array(w*h*4);
  const half=T.DataUtils.toHalfFloat;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const azimuth=(i/w-.5)*tau,up=Math.sin((j/h-.5)*Math.PI);
    const panel=(center:number,width:number)=>T.MathUtils.smoothstep(Math.cos(azimuth-center),Math.cos(width),Math.cos(width*.72));
    const sky=T.MathUtils.smoothstep(up,-.14,.42);
    const stripe=panel(.27,.72)+panel(2.54,.53)+panel(-3.08,.37)+panel(-.96,.16);
    const glint=panel(-2.4,.083)+panel(.96,.065)+panel(1.86,.15);
    const value=.009+(.21+.52*Math.cos(6*azimuth)**2)*sky+
      (stripe*2.15+glint*3.8)*T.MathUtils.smoothstep(up,-.98,-.75)+
      1.4*T.MathUtils.smoothstep(up,.76,.98);
    const blue=(1-sky)*(.28+.72*Math.cos(azimuth*3)**2);
    data.set([half(value+.004*blue),half(value+.033*blue),half(.96*value+.097*blue),half(1)],4*(j*w+i));
  }
  probe=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  probe.mapping=T.EquirectangularReflectionMapping;
  probe.needsUpdate=true;
  return probe;
}

function meshCap(){
  // One continuous pressing. Use the unfolded arc length from the crown for
  // the UVs so that the mesh flows around the shoulder without a cap seam.
  const profile=[[7.73,7.32],[7.72,7.78],[7.66,8.26],[7.47,10.24],[7.23,12.73],
    [7.02,14.66],[6.87,15.84],[6.75,16.46],[6.62,16.89],[6.46,17.21],
    [6.24,17.48],[5.94,17.68],[5.54,17.82],[5.12,17.9],[4.45,17.98],
    [3.34,18.05],[2.3,18.09],[1.1,18.12],[0,18.13]];
  const lengths=new Array<number>(profile.length).fill(0);
  for(let j=profile.length-2;j>=0;j--){
    lengths[j]=lengths[j+1]+Math.hypot(profile[j+1][0]-profile[j][0],profile[j+1][1]-profile[j][1]);
  }
  const g=turn(profile),{position,uv,normal}=g.attributes;
  const tint=new Float32Array(position.count*3);
  for(let i=0;i<position.count;i++){
    const j=i%profile.length,[r,y]=profile[j],theta=uv.getX(i)*tau;
    const a=theta+.47,falloff=Math.min(1,r/4);
    const radius=lengths[j]/.423+Math.sin(theta*11+y*.83)*falloff*.032;
    uv.setXY(i,radius*Math.cos(a),radius*Math.sin(a));
    const ripple=falloff*(.023*Math.sin(8*theta+.43*y)+.007*Math.cos(19*theta-.18*y));
    position.setXYZ(i,(r+ripple)*Math.sin(theta),y,(r+ripple)*Math.cos(theta));
    const shade=.32+.68*T.MathUtils.smoothstep(y,7.5,9.9)+ripple;
    tint.set([shade,shade,shade],3*i);
    if(r===0)normal.setXYZ(i,0,1,0);
  }
  g.setAttribute('color',new T.BufferAttribute(tint,3));
  return g;
}

export function addMqCan(p:ReturnType<typeof assembly>,z:number,model:'MQ-2'|'MQ-135'){
  const nickel=paint(0xf1f1db,.97,.163),edge=paint(0xf4f2df,.91,.205);
  nickel.envMap=edge.envMap=canReflections();
  nickel.envMapIntensity=.81;
  edge.envMapIntensity=.51;
  const seal=paint(0x232526,.25,.51);
  p.disk(seal,0,3.04,z,8.94,1.02);
  for(let i=0;i<6;i++){
    const a=i*tau/6;
    p.disk(edge,Math.sin(a)*9.08,2.66,z+Math.cos(a)*9.08,.66,.24);
    p.disk(nickel,Math.sin(a)*9.08,3.05,z+Math.cos(a)*9.08,.37,.79);
  }
  p.add(turn([[8.55,3.24],[9.09,3.24],[9.26,3.29],[9.35,3.43],[9.38,3.64],
    [9.4,4.14],[9.4,5.51],[9.38,6.18],[9.38,6.34],[9.43,6.48],[9.58,6.55],[9.68,6.66],[9.7,6.76],
    [9.67,6.86],[9.54,6.95],[9.22,6.98],[8.94,6.99],[8.62,7.03]]),nickel,0,0,z);
  p.add(turn([[9.48,6.96],[9.56,7.02],[9.6,7.12],[9.57,7.24],[9.45,7.39],
    [9.23,7.53],[8.78,7.68],[8.5,7.75],[8.35,7.83],[8.24,8.01],
    [8.16,8.09],[8.03,8.12],[7.89,8.06],[7.8,7.9],[7.79,7.57]]),edge,0,0,z);
  p.add(new T.TorusGeometry(7.76,.127,10,96).rotateX(Math.PI/2),seal,0,7.69,z);
  p.add(meshCap(),steelCloth(),0,0,z);
  const marking=silk(model,'#45443f');
  for(const a of [0,Math.PI])p.add(new T.CylinderGeometry(9.412,9.412,2.25,40,1,true,a-.415,.83),marking,0,4.87,z);
}
