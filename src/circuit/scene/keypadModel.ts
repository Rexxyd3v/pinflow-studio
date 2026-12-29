import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {keypadContacts, keypadGeometry as spec} from '../../electronics/keypad.ts';

const plastic=(color:number,roughness=.55,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});

// Rounded membrane profiles in mm. The printed artwork stays registered as the
// sides of the polyester sheet curl away from the face.
export function laminate(w:number,d:number,r:number,profiles:number[][],tile?:number){
  const points:number[]=[],uv:number[]=[],indices:number[]=[];
  const n=32;
  profiles.forEach(([inset,y],j)=>{
    const radius=Math.max(.08,r-inset);
    for(let i=0;i<n;i++){
      const corner=i>>3;
      const angle=(corner+(i%8)/7)*Math.PI/2;
      const x=(corner===1||corner===2?-1:1)*(w/2-inset-radius)+Math.cos(angle)*radius;
      const z=(corner>=2?-1:1)*(d/2-inset-radius)+Math.sin(angle)*radius;
      points.push(x,y,z);
      const u=.5+x/w,v=.5+z/d;
      if(tile===undefined)uv.push(u,1-v);
      else uv.push(((tile%4)+u)/4,1-(Math.floor(tile/4)+v)/4);
      if(j){
        const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
        indices.push(a,a+n,b,b,a+n,b+n);
      }
    }
  });
  const last=(profiles.length-1)*n;
  for(let i=1;i<n-1;i++)indices.push(0,i,i+1,last,last+i+1,last+i);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function printed(keys:boolean){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#24252a';
  c.fillRect(0,0,1024,1024);
  c.strokeStyle='#e8e9e5';
  if(keys){
    c.textAlign='center';
    c.textBaseline='middle';
    c.font='400 153px "Segoe UI",sans-serif';
    keypadContacts.forEach(({glyph,red},i)=>{
      const x=(i%4)*256,z=(i>>2)*256;
      c.fillStyle=red?'#ad222b':'#0572af';
      c.beginPath();
      c.roundRect(x+12,z+12,232,232,25);
      c.lineWidth=8;
      c.fill();
      c.stroke();
      c.fillStyle='#fffefa';
      c.fillText(glyph==='*'?'∗':glyph,x+128,z+(glyph==='*'?115:121));
    });
  }else{
    c.beginPath();
    c.roundRect(44,40,936,944,31);
    c.lineWidth=7;
    c.stroke();
  }
  const pixels=c.getImageData(0,0,1024,1024);
  let seed=225;
  for(let i=0;i<pixels.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const grain=(seed>>>28)-7;
    for(let j=0;j<3;j++)pixels.data[i+j]+=grain;
  }
  c.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return new T.MeshStandardMaterial({map,roughness:keys?.48:.59});
}

function tail(width:number,offset:number,height:number){
  const geometry=new T.PlaneGeometry(width,73,1,36).rotateX(-Math.PI/2).translate(offset,0,31.5);
  const pos=geometry.getAttribute('position');
  for(let i=0;i<pos.count;i++){
    const t=(pos.getZ(i)+5)/73;
    const y=.3+1.35*t*t+1.22*Math.sin(t*Math.PI)**2;
    pos.setY(i,y+height);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function keypadModel(){
  const group=new T.Group();
  function add(name:string,geometry:T.BufferGeometry,material:T.MeshStandardMaterial){
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;
    group.add(mesh);
    return mesh;
  }
  const z=spec.face/2-spec.halfLength;
  add('Adhesive liner',laminate(spec.width,spec.face,3.2,[[.2,.04],[0,.12],[0,.38],[.1,.41]]).translate(0,0,z),plastic(0xa8a39b));
  add('Polyester overlay',laminate(spec.width,spec.face,3.2,[[.1,.38],[0,.46],[0,.78],[.14,.89],[.32,.90]]).translate(0,0,z),printed(false));
  const ink=printed(true);
  keypadContacts.forEach(({glyph},i)=>{
    const surface=laminate(13.65,14.95,1.65,[[0,.88],[.12,1.02],[.46,1.18],[.84,1.25],[1.4,1.28],[3.5,1.31]],i);
    surface.translate((i%4-1.5)*14.8,0,z+((i>>2)-1.5)*16.35);
    add('Key '+glyph,surface,ink).userData.keycap=glyph;
  });

  const film=plastic(0x9c968d,.38);
  film.side=T.DoubleSide;
  film.transparent=true;
  film.opacity=.84;
  film.forceSinglePass=true;
  film.depthWrite=false;
  add('Flexible PET tail',tail(20.25,0,0),film);
  const tracks=plastic(0xf3eee3,.41,.25);
  tracks.side=T.DoubleSide;
  const conductor:T.BufferGeometry[]=[],housing:T.BufferGeometry[]=[],contacts:T.BufferGeometry[]=[];
  const box=(w:number,h:number,d:number,x:number,y:number,z:number)=>new T.BoxGeometry(w,h,d).translate(x,y,z);
  const y=spec.socketY;
  // The sockets are open on the end face. Short folded contacts sit behind
  // the plastic partitions, aligned to the same pitch used for hit testing.
  housing.push(box(20.32,3.2,9.8,0,y,72.9));
  for(const sign of [-1,1])housing.push(box(20.32,.63,3.2,0,y+sign*1.285,79.4));
  for(let i=0;i<=8;i++){
    const edge=i===0||i===8;
    housing.push(box(edge?.45:.9,1.94,3.2,(i-4)*spec.pitch+(i===0?.225:i===8?-.225:0),y,79.4));
    if(i===8)continue;
    const x=(i-3.5)*spec.pitch;
    conductor.push(tail(1.22,x,.025));
    for(const sign of [-1,1]){
      contacts.push(box(1.25,.16,2.56,x,y+sign*.57,79));
      housing.push(box(2.37,.09,11.8,x,y+sign*1.6,74.2));
    }
    contacts.push(box(.78,.08,1.36,x,y+1.66,78.7));
  }
  add('Silver printed traces',mergeGeometries(conductor),tracks);
  add('8-way receptacle',mergeGeometries(housing),plastic(0x23242c,.47));
  add('Spring contacts',mergeGeometries(contacts),plastic(0xbfc1c6,.31,.72));
  return group;
}
