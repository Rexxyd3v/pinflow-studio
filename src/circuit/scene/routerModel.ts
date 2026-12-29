import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {RouterButton,RouterSettings} from '../../preview/radio/router.ts';

type Pair=[number,number];
const ledNames=['Power','2.4 GHz','5 GHz','Internet','Ethernet','WPS'];
const abs=(color:number,roughness=.53,metalness=.05)=>new T.MeshStandardMaterial({color,roughness,metalness});
const at=(geometry:T.BufferGeometry,x:number,y:number,z:number)=>geometry.translate(x,y,z);
function rounded(w:number,h:number,d:number,r:number){
  return new RoundedBoxGeometry(w,h,d,1,r);
}
// Polygon sections are given looking down from above, front edge at +Z.
function loft(outline:Pair[],sections:[number,number,number][],lid=true){
  const geo=new T.BufferGeometry(),verts:number[]=[];
  const rings=sections.map(([y,sx,sz])=>outline.map(([x,z])=>[x*sx,y,z*sz]));
  for(let j=1;j<rings.length;j++){
    const lo=rings[j-1],hi=rings[j];
    for(let i=0;i<lo.length;i++){
      const k=(i+1)%lo.length;
      verts.push(...lo[i],...hi[i],...hi[k],...lo[i],...hi[k],...lo[k]);
    }
  }
  const top=rings.at(-1)!;
  for(const [a,b,c] of T.ShapeUtils.triangulateShape(outline.map(p=>new T.Vector2(...p)),[])){
    verts.push(...rings[0][a],...rings[0][b],...rings[0][c]);
    if(lid)verts.push(...top[c],...top[b],...top[a]);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geo.computeVertexNormals();
  return geo;
}
function decal(group:T.Group,w:number,h:number,paint:(ctx:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(w*12);canvas.height=Math.ceil(h*12);
  const ctx=canvas.getContext('2d')!;
  ctx.scale(12,12);ctx.translate(w/2,h/2);ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.fillStyle=ctx.strokeStyle='#e5e6e9';
  paint(ctx);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const print=new T.Mesh(new T.PlaneGeometry(w,h,2,1),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  print.name='Router print';
  group.add(print);
  return print;
}

export function routerModel(){
  const group=new T.Group();
  const shell=abs(0x1b1b20,.52),base=abs(0x121217,.68),gap=abs(0x050509,.77);
  const edge=abs(0x28282e,.32),rubber=abs(0x111115,.9),silver=abs(0xaeb2b5,.29,.74);
  const glass=new T.MeshPhysicalMaterial({color:0x06060b,roughness:.16,clearcoat:.87,clearcoatRoughness:.07,envMapIntensity:.62});
  // The room map alone is nearly uniform on shallow glossy faces in an
  // orthographic view. Reflect two finite studio light panels across the X.
  glass.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 trimPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\ntrimPosition=position;');
    shader.fragmentShader='varying vec3 trimPosition;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float slide = ray.x * 94.0 + ray.y * 20.0;
      float strip = trimPosition.x + slide + 0.28 * trimPosition.z;
      float wide = smoothstep(33., 38., strip) * (1. - smoothstep(93., 97., strip));
      float thin = 1. - smoothstep(4., 7., abs(strip + 71.));
      float gradient = 0.5 + 0.5 * cos(strip * 0.039 + 0.3);
      outgoingLight = outgoingLight * (0.45 + gradient * 0.50)
        + (vec3(0.055,0.050,0.048) * wide + vec3(.030,.033,.039) * thin) * smoothstep(.02,.4,ray.y);
      #include <opaque_fragment>`);
  };
  const batches=new Map<T.Material,T.BufferGeometry[]>();
  function add(material:T.Material,g:T.BufferGeometry){
    if(!batches.has(material))batches.set(material,[]);
    const geo=g.index?g.toNonIndexed():g;
    geo.deleteAttribute('uv');
    batches.get(material)!.push(geo);
  }
  function box(mat:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,r=0){
    add(mat,at(r?rounded(w,h,d,r):new T.BoxGeometry(w,h,d),x,y,z));
  }
  function barrel(mat:T.Material,x:number,y:number,z:number,r:number,d:number){
    add(mat,at(new T.CylinderGeometry(r,r,d,24).rotateX(Math.PI/2),x,y,z));
  }
  // Shallow bowed nose, bevelled return and recessed parting line around the case.
  const rim:Pair[]=[[-124,-67.5],[124,-67.5],[129.5,53],[130.1,60],[89,64],[0,67.5],[-89,64],[-130.1,60],[-129.5,53]];
  for(const s of [-1,1])for(const t of [-1,1])box(rubber,100*s,1.65,45*t,15,3.3,10,1.45);
  add(base,loft(rim,[[3.1,.89,.83],[4,.911,.86],[20,.991,.99],[21,.994,.99]]));
  add(gap,loft(rim,[[20,.99,.99],[22,.99,.99]]));
  add(shell,loft(rim,[[21.6,1,1],[22.8,1,1],[32,.978,.973],[32.5,.973,.97]]));
  // A wide satin centre field under the four polished diagonal facets.
  const panel:Pair[]=[[-123,-65],[123,-65],[127,58],[88,62],[0,65.4],[-88,62],[-127,58]];
  add(shell,loft(panel,[[32.4,1,1],[33.25,.994,.994]]));
  for(const sign of [-1,1]){
    const mirror=(p:Pair[]):Pair[]=>sign===1?p:p.map(([x,z]):Pair=>[-x,z]).reverse();
    // Each arm of the X rises slightly at the outer end, catching the room reflection.
    function facet(outline:Pair[],angle:number){
      const section=loft(mirror(outline),[[29,1,1],[34.15,1,1],[34.52,.996,.994]]);
      section.rotateZ(angle*sign);add(glass,section);
    }
    facet([[5,-11],[85,-64.5],[121.7,-64.5],[124.6,-30],[6,1]],.029);
    facet([[6,3],[125,-11],[127,57.5],[99,60],[5,12]],.025);
    for(let i=0;i<9;i++){
      const z=-62+i*5.32;
      const x=14+(-z-15)*1.53;
      const rib:Pair[]=[[-x,z],[x,z],[x-4.6,z+3],[-x+4.6,z+3]];
      if(sign===1)add(edge,loft(rib,[[33.23,1,1],[34.55,1,1],[34.8,.994,.998]]));
    }
    // Side louvers step down into a dark, open slot at the waist of the X.
    for(let i=0;i<8;i++){
      const length=12+Math.min(i,7-i)*7.5;
      box(gap,sign*(125-length/2),33.53,-29+i*2.32,length,.6,1.39);
    }
    for(let i=0;i<26;i++){
      const z=-52+i*4.05;
      const x=sign*(122.1+.042*z);
      add(gap,at(new T.BoxGeometry(2,9.5,2.13).rotateZ(-sign*.49),x,14.4,z));
    }
    for(let i=0;i<25;i++)box(gap,sign*(37+3.08*i),3.07,0,1.45,.28,57);
  }
  box(shell,0,33.93,0,11.8,1.7,26,.55);
  const logo=decal(group,32,7,c=>{
    c.font='bold 5.5px Arial';c.fillText('tp-link',3.1,.5);
    c.lineWidth=1.15;c.beginPath();c.arc(-8.2,-.4,1.95,Math.PI,Math.PI*2.48);c.stroke();
    c.fillRect(-9.8,-.6,1.15,3.15);c.fillRect(-11.9,-.6,2.4,1.15);
  });
  logo.rotation.x=-Math.PI/2;logo.position.set(0,33.32,25);
  // Six individual light guides. Ethernet stays dark without a wired client.
  for(const [i,label] of ledNames.entries()){
    const x=(i-2.5)*11.65,z=64.65-Math.abs(x)*.04;
    box(gap,x,32.8,z-1.65,2.02,.96,5.2,.42);
    const lens=new T.Mesh(rounded(1.53,1.24,4.65,.38),abs(0x20262a,.23));
    lens.name='Router LED '+label;lens.position.set(x,33.04,z-1.6);group.add(lens);
  }
  const symbols=decal(group,72,6,c=>{
    c.lineWidth=.3;
    for(let i=0;i<6;i++){
      c.save();c.translate((i-2.5)*11.65,0);
      c.beginPath();
      if(i===0){c.arc(0,.25,1.65,-1,4.14);c.moveTo(0,-2);c.lineTo(0,.15);}
      if(i===1||i===2){
        for(const r of [1,1.8,2.6]){c.moveTo(-.7*r,1-.714*r);c.arc(0,1,r,-2.35,-.79);}
        c.font='2.2px Arial';c.fillText(i===1?'2.4':'5',2.8,1);
      }
      if(i===3){c.arc(0,0,1.7,0,Math.PI*2);c.ellipse(0,0,.74,1.7,0,0,Math.PI*2);c.moveTo(-1.7,0);c.lineTo(1.7,0);}
      if(i===4){c.rect(-1.8,-1.55,3.6,2.5);c.moveTo(0,1);c.lineTo(0,1.8);c.moveTo(-1.3,1.8);c.lineTo(1.3,1.8);}
      if(i===5){c.arc(0,0,1.7,.3,5.9);c.lineTo(1,-1.65);}
      c.stroke();c.restore();
    }
  });
  // Follow the front bevel so printed symbols sit flush along the curved nose.
  const points=symbols.geometry.attributes.position;
  for(let i=0;i<points.count;i++)points.setZ(i,-Math.abs(points.getX(i))*.039-points.getY(i)*.19);
  symbols.position.set(0,27.1,66.95);
  // Flattened antenna blades, tapered hinges, circular pivot caps and mould seams.
  for(const side of [-1,1])for(const outer of [true,false]){
    const x=side*(outer?103:46),z=-59,angle=-side*(outer?.25:.037);
    barrel(base,x,34,z,7.35,13);
    barrel(edge,x,34,z-6.7,5.6,.7);
    barrel(gap,x,34,z-7.15,4.5,.45);
    const blade:Pair[]=[[-6.8,-4.8],[6.8,-4.8],[8,-3.5],[8,3.5],[6.8,4.8],[-6.8,4.8],[-8,3.5],[-8,-3.5]];
    const rod=loft(blade,[[0,.66,.72],[19,.73,.84],[21,.74,.84],[157,1,1],[158,.95,.93]]);
    add(base,at(rod.rotateZ(angle),x,34,z));
    const seam=loft([[-.35,-.35],[.35,-.35],[.35,.35],[-.35,.35]],[[21,1,1],[156,1,1]]);
    for(const sign of [-1,1])add(edge,at(seam.clone().translate(0,0,4.3*sign).rotateZ(angle),x,34,z));
    const cap=loft(blade,[[19,.77,.89],[20,.77,.89]]);
    add(gap,at(cap.rotateZ(angle),x,34,z));
    add(shell,at(new T.BoxGeometry(10,.9,7).rotateZ(angle),x-Math.sin(angle)*157.8,34+Math.cos(angle)*157.8,z));
  }
  // Viewed from behind, WAN precedes LAN 1–4. Sockets have open throats,
  // inset dark wells, latch cutouts and eight spring contacts each.
  const yellow=abs(0xf0ad24),blue=abs(0x207acb),contact=abs(0xe7c178,.31,.74);
  box(base,0,20,-65,189,25,6,1.4);
  for(let i=0;i<5;i++){
    const x=34-16.8*i,plastic=i?yellow:blue;
    box(gap,x,19,-68.05,16,13.2,.35);
    for(const side of [-1,1]){
      box(plastic,x+side*7.36,18.6,-70,1.31,13.7,4.4,.24);
      box(plastic,x+side*4.72,13.9,-70,4.3,3,4.3,.17);
    }
    box(plastic,x,24.72,-70,15,1.6,4.4,.18);
    box(plastic,x,12.34,-70,15,1.2,4.4,.18);
    for(let j=0;j<8;j++)add(contact,at(new T.BoxGeometry(.49,.42,3.6).rotateX(.42),x+(j-3.5)*1.04,22.4,-69.55));
  }
  barrel(gap,-79,18,-68.6,5.9,2);
  barrel(silver,-79,18,-69.65,4.3,.4);
  barrel(gap,-79,18,-70,3.74,.6);
  barrel(silver,-79,18,-70.6,.89,1.4);
  function control(name:RouterButton,x:number,y:number,r:number,depth:number){
    barrel(gap,x,y,-68.42,r+1.45,.9);
    const mesh=new T.Mesh(new T.CylinderGeometry(r,r,depth,24).rotateX(Math.PI/2),abs(name==='Reset'?0x303136:0x3c3b40,.34));
    mesh.name='Router '+name;mesh.userData.routerButton=name;
    mesh.position.set(x,y,-68.84-depth/2);group.add(mesh);
  }
  control('Power',-62,18,4.2,2.9);
  control('WPS',65,22.4,3.45,2.4);
  control('Reset',65,12.2,1.45,.14);
  const legends=decal(group,186,23,c=>{
    c.font='bold 2.35px Arial';
    for(let i=0;i<5;i++)c.fillText(i?'LAN '+i:'WAN',-34+16.8*i,-8.55);
    c.fillText('WPS / Wi-Fi',-80,-2.35);c.fillText('RESET',-78,7.93);
    c.fillText('ON/OFF',62,-5.4);c.fillText('POWER',79,-5.4);
  });
  legends.rotation.y=Math.PI;legends.position.set(0,20,-68.13);
  // One draw call per static finish. Only switches and lamp lenses stay separate.
  for(const [material,geometry] of batches){
    const mesh=new T.Mesh(mergeGeometries(geometry),material);
    mesh.name=material===glass?'Polished X trim':'Router enclosure';
    mesh.receiveShadow=true;group.add(mesh);
    for(const g of geometry)g.dispose();
  }
  return group;
}

export function showRouter(group:T.Group,r:RouterSettings,uplink:boolean,wps:boolean){
  const radio=r.power&&r.wifi;
  const lights=[r.power,radio,radio,r.power,false,radio&&wps];
  for(const [i,label] of ledNames.entries()){
    const mesh=group.getObjectByName('Router LED '+label) as T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>;
    const mat=mesh.material;
    mat.emissive.setHex(i===3&&!uplink?0xff6506:0x33ff01);
    mat.emissiveIntensity=lights[i]?1.24:0;
    mat.color.setHex(lights[i]?0x233c13:0x202429);
  }
  group.getObjectByName('Router Power')!.position.z=r.power?-69.6:-70.9;
}
