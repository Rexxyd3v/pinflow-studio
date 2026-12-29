import * as T from 'three';
import {matSizes,type MatSize} from '../mat.ts';
import {lineTrack} from '../../robotics/lineTrack.ts';

// Keep the course fixed in world coordinates when the full mat repeats.
function lane(size:MatSize){
  const {path,line,verge,start}=lineTrack(size);
  type Sample=typeof path[number];
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const white=new T.Color(0xf4f4ec),black=new T.Color(0x14171a);
  const edge=new T.Color(0xadb6b5),kerb=new T.Color(0xd5392d);
  const curbWidth=verge*.15;
  // One mesh of adjoining strips keeps the black stripe crisp at low zoom.
  function strip(a:Sample,b:Sample,l:number,r:number,color:T.Color){
    const i=positions.length/3;
    for(const p of [a,b])for(const k of [l,r]){
      positions.push(p.x+p.nx*k,-.03,p.z+p.nz*k);
      colors.push(color.r,color.g,color.b);
    }
    indices.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  function section(a:Sample,b:Sample,i:number,grid=-1){
    strip(a,b,-line,line,black);
    for(const side of [-1,1]){
      const shoulder=verge-curbWidth;
      const apex=a.bend===side&&b.bend===side&&Math.hypot(a.x-b.x,a.z-b.z)<7;
      strip(a,b,side*verge,side*(verge+1.6),edge);
      strip(a,b,side*shoulder,side*verge,apex&&i%8<4?kerb:white);
      if(grid<0)strip(a,b,side*line,side*shoulder,white);
      else{
        // Leave a clear margin around the tape for the two IR sensors.
        const margin=line+12,cell=(shoulder-margin)/4;
        strip(a,b,side*line,side*margin,white);
        for(let n=0;n<4;n++)strip(a,b,side*(margin+n*cell),side*(margin+(n+1)*cell),(n+grid)%2?white:black);
      }
    }
  }
  for(let i=1;i<path.length;i++)section(path[i-1],path[i],i);
  const a=path[path.length-1],b=path[0];
  const step=(verge-curbWidth-line-12)/4;
  const flagX=Math.max(b.x+4*step,start.x-162);
  const row=(i:number)=>({...a,x:flagX-i*step});
  section(a,row(0),0);
  for(let i=0;i<3;i++)section(row(i),row(i+1),0,i);
  section(row(3),b,0);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  const group=new T.Group();
  group.add(new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false})));
  return group;
}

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
  shadow.position.z=.055;
  shadow.renderOrder=-1;
  surface.add(shadow);
  scene.add(edge,surface);

  let active:MatSize|undefined;
  let course:ReturnType<typeof lane>|undefined;
  return (size:MatSize,center:T.Vector3,span:number,showLane=false)=>{
    const mat=matSizes[size];
    if(course&&active!==size){
      course.removeFromParent();
      for(const node of course.children)if(node instanceof T.Mesh){
        node.geometry.dispose();node.material.dispose();
      }
      course=undefined;
    }
    if(showLane&&!course){
      course=lane(size);
      scene.add(course);
    }
    if(course)course.visible=showLane;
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
