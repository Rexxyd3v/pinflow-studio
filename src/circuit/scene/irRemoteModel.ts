import * as T from 'three';
import {laminate} from './keypadModel.ts';
import {remoteKeys} from '../../electronics/irRemote.ts';

function artwork(keys:boolean){
  const canvas=document.createElement('canvas');
  canvas.width=keys?768:800;
  canvas.height=keys?1792:1700;
  const c=canvas.getContext('2d')!;
  c.textAlign='center';
  c.textBaseline='middle';
  c.fillStyle=keys?'#171823':'#f7f6f3';
  c.fillRect(0,0,canvas.width,canvas.height);
  if(keys){
    remoteKeys.forEach(([name],i)=>{
      c.save();
      c.translate(128+i%3*256,128+Math.floor(i/3)*256);
      c.fillStyle=i<3?'#c41323':i<5?'#005484':i===5?'#008044':i<8?'#1227b5':i===8?'#4a2181':'#151624';
      c.fillRect(-128,-128,256,256);
      c.fillStyle='#fffefd';
      if(i>=3&&i<=5){
        const sign=i===3?-1:1;
        c.scale(sign,1);
        for(const x of i===5?[-60]:[-61,-5]){
          c.beginPath();c.moveTo(x,-45);c.lineTo(x+55,0);c.lineTo(x,45);c.fill();
        }
        c.fillRect(i===5?7:49,-45,13,90);
        if(i===5)c.fillRect(33,-45,13,90);
      }else if(i===6||i===7){
        c.fillRect(-66,-8,132,16);
        if(i===7)c.fillRect(-8,-66,16,132);
      }else{
        const size=i<3?64:i===8?74:name.length>1?58:114;
        c.font='500 '+size+'px Arial';
        c.fillText(name,0,4,171);
      }
      c.restore();
    });
  }else{
    c.fillStyle='#47454b';
    c.strokeStyle='#47454b';
    c.lineWidth=4;
    c.font='bold 29px Arial';
    c.fillText('CHANNEL',400,59);
    for(const x of [164,636]){
      c.beginPath();c.moveTo(x,88);c.lineTo(x,59);c.lineTo(x<400?307:493,59);c.stroke();
    }
    ['PREV','NEXT','PLAY/PAUSE','VOL−','VOL+','EQ'].forEach((name,i)=>{
      c.font='bold 23px Arial';
      c.fillText(name,161+i%3*239,296+Math.floor(i/3)*210,185);
    });
    c.translate(400,1607);
    c.fillStyle='#cb1c35';
    c.font='italic bold 56px Arial';
    c.fillText('Car',-47,-6);
    c.fillStyle='#21222a';c.font='italic bold 49px Arial';c.fillText('MP3',48,-4);
    c.strokeStyle='#c12235';c.lineWidth=5;c.beginPath();
    c.moveTo(-87,22);c.quadraticCurveTo(-15,12,98,23);c.stroke();
  }
  const pixels=c.getImageData(0,0,canvas.width,canvas.height);
  let seed=12;
  for(let i=0;i<pixels.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const grain=((seed>>>28)-7)*.55;
    for(let j=0;j<3;j++)pixels.data[i+j]+=grain;
  }
  c.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  return new T.MeshStandardMaterial({map,roughness:keys?.34:.54});
}

// A circular embossed membrane with a soft shoulder and a flat printed centre.
function dome(i:number){
  const shape=[[0,7.23],[2.85,7.18],[3.72,7.06],[4.28,6.88],[4.62,6.61],[4.77,6.30],[4.80,5.62],[0,5.62]];
  const geo=new T.LatheGeometry(shape.map(([x,y])=>new T.Vector2(x,y)),48);
  const {position,uv}=geo.attributes;
  for(let n=0;n<position.count;n++){
    uv.setXY(n,(i%3+.5+position.getX(n)/9.8)/3,1-(Math.floor(i/3)+.5+position.getZ(n)/9.8)/7);
  }
  // Profile is drawn from the crown down toward the rim.
  const index=geo.index!;
  for(let j=0;j<index.count;j+=3){
    const a=index.getX(j);
    index.setX(j,index.getX(j+2));index.setX(j+2,a);
  }
  geo.computeVertexNormals();
  return geo;
}

export function irRemoteModel(){
  const group=new T.Group();
  const matte=new T.MeshStandardMaterial({color:0x191a20,roughness:.54});
  const dark=new T.MeshStandardMaterial({color:0x07080e,roughness:.65});
  const gloss=new T.MeshStandardMaterial({color:0x171821,roughness:.31});
  function part(name:string,g:T.BufferGeometry,m:T.MeshStandardMaterial){
    const mesh=new T.Mesh(g,m);
    mesh.name=name;group.add(mesh);return mesh;
  }
  part('Lower shell',laminate(40,85,6.5,[[1.8,.06],[1,.2],[.5,.64],[.21,1.2],[.1,3.4],[.23,3.55]]),matte);
  part('Case seam',laminate(39.46,84.46,6.2,[[0,3.49],[0,3.78]]),dark);
  part('Raised bezel',laminate(40,85,6.5,[[.2,3.68],[0,3.88],[0,5.17],[.11,5.6],[.39,5.92],[.76,6.04],[1,6.05]]),gloss);
  part('Printed face',laminate(37.9,82.9,5.55,[[0,6.04],[0,6.14],[.08,6.2]]),artwork(false));
  part('IR lens',new T.SphereGeometry(1,24,14).scale(2.6,1.78,1.7).translate(0,3.07,-41.3),
    new T.MeshStandardMaterial({color:0x300c22,roughness:.17,metalness:.14}));
  part('Coin cell tray',laminate(25.6,26,2,[[.22,0],[0,.08],[0,.37]]).translate(0,0,28),dark);
  part('Battery cover',laminate(25,25.4,1.8,[[.12,-.02],[0,.12],[0,.36]]).translate(0,0,28),matte);
  for(let i=0;i<4;i++)part('Grip rib',new T.BoxGeometry(8,.15,.42).translate(0,.015,34+i*1.18),gloss);
  const ink=artwork(true);
  remoteKeys.forEach(([name],i)=>{
    const x=(i%3-1)*11.32,z=-32.45+Math.floor(i/3)*10.22;
    const key=part('NEC '+name,dome(i).scale(.91,1,.91).translate(x,0,z),ink);
    key.userData={keycap:name,travel:.52};
  });
  return group;
}
