import * as T from 'three';
import {daylight,type Lighting} from '../room.ts';
import {matSizes,type MatSize} from '../mat.ts';
import type {TrackDesign} from '../../robotics/trackDesign.ts';
import {lineTrack} from '../../robotics/lineTrack.ts';

// Keep the course fixed in world coordinates when the full mat repeats.
function lane(size:MatSize,design?:TrackDesign){
  const {path,line,verge,start,closed}=lineTrack(size,design);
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
  if(design&&path!==lineTrack(size).path){
    // Paint all shoulders before the tape, including at crossings. Each
    // stroke is a union of the same round-ended segments the optics sample.
    function stroke(radius:number,color:T.Color,height:number){
      function vertex(p:Sample,x=0,z=0){
        positions.push(p.x+x,height,p.z+z);
        colors.push(color.r,color.g,color.b);
        return positions.length/3-1;
      }
      function fan(p:Sample,angle:number,sweep:number){
        if(Math.abs(sweep)<.0001)return;
        const count=Math.ceil(Math.abs(sweep)*8);
        const center=vertex(p);
        for(let k=0;k<=count;k++){
          const a=angle+k*sweep/count;
          const j=vertex(p,radius*Math.cos(a),radius*Math.sin(a));
          if(k)indices.push(center,j-1,j);
        }
      }
      const heading=(a:Sample,b:Sample)=>Math.atan2(b.z-a.z,b.x-a.x);
      for(let i=0;i<path.length;i++){
        const a=path[i],b=path[(i+1)%path.length];
        if(!closed&&i===path.length-1){fan(a,heading(path[i-1],a)-Math.PI/2,Math.PI);break}
        const angle=heading(a,b),normal=angle+Math.PI/2;
        const x=radius*Math.cos(normal),z=radius*Math.sin(normal);
        const j=vertex(a,x,z);
        vertex(a,-x,-z);vertex(b,x,z);vertex(b,-x,-z);
        indices.push(j,j+1,j+2,j+2,j+1,j+3);
        if(!closed&&!i)fan(a,normal,Math.PI);
        else{
          const delta=heading(path.at(i-1)!,a)-angle;
          const turn=Math.atan2(Math.sin(delta),Math.cos(delta));
          fan(a,turn>0?normal:normal+Math.PI,turn);
        }
      }
    }
    stroke(verge+1.6,edge,-.044);
    stroke(verge,white,-.03);
    stroke(line,black,-.016);
  }else{
    for(let i=1;i<path.length;i++)section(path[i-1],path[i],i);
    const a=path[path.length-1],b=path[0];
    const step=(verge-curbWidth-line-12)/4;
    const flagX=Math.max(b.x+4*step,start.x-162);
    const row=(i:number)=>({...a,x:flagX-i*step});
    section(a,row(0),0);
    for(let i=0;i<3;i++)section(row(i),row(i+1),0,i);
    section(row(3),b,0);
  }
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
  // Falloff on the printed work surface only. Leave parts, labels and lamp
  // emissions untouched and avoid a second render pass on low-power devices.
  // Project a soft window onto the real work plane in millimetres. The light
  // stays on the mat when the camera moves. The shadow pass darkens it under parts.
  const falloff={value:0},axis={value:new T.Vector2()},sun={value:new T.Vector3()};
  const stretch={value:1};
  surface.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{falloff,windowAxis:axis,windowSun:sun,windowStretch:stretch});
    shader.vertexShader='varying vec2 matScreen, deskXZ;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\nmatScreen=gl_Position.xy/gl_Position.w; deskXZ=(modelMatrix*vec4(transformed,1.)).xz;');
    shader.fragmentShader='uniform float falloff, windowStretch; uniform vec2 windowAxis; uniform vec3 windowSun; varying vec2 matScreen, deskXZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float distanceToDesk=length((matScreen-vec2(-0.04,-0.09))*vec2(1.04,.88));
      float pool=1.-smoothstep(.16,1.35,distanceToDesk);
      diffuseColor.rgb=mix(diffuseColor.rgb, diffuseColor.rgb*(.15+.8*pool)+vec3(.001,.005,.008),falloff);
      if(windowSun.x>0.0){
        vec2 p=vec2(dot(deskXZ,windowAxis),dot(deskXZ,vec2(-windowAxis.y,windowAxis.x)));
        // Only the printed grid tiles. One window casts a continuous patch,
        // with a longer projection at sunset and soft spill across the desk.
        p.x/=windowStretch;
        p.y+=.13*p.x;
        float footprint=length(fwidth(p));
        float towardsSun=smoothstep(-320.,300.,p.x);
        float penumbra=mix(23.,9.,towardsSun)+.55*footprint;
        vec2 edges=vec2(266.,193.)-abs(p-vec2(12.,6.));
        vec2 frame=smoothstep(vec2(-penumbra),vec2(penumbra),edges);
        float bars=min(abs(p.y-74.),abs(p.y+62.));
        float seam=min(bars,abs(p.x+108.));
        float detail=1.-smoothstep(4.,24.,footprint);
        float shade=detail*(1.-smoothstep(0.,penumbra+6.,seam));
        float pane=frame.x*frame.y*(1.-.76*shade);
        float spill=1./(1.+dot(p,p*vec2(.000003,.000005)));
        float flux=.04+.17*spill+.79*pane*(.72+.28*towardsSun);
        diffuseColor.rgb+=windowSun*flux*(.048+diffuseColor.rgb*1.74);
      }
    `);
  };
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
  let renderedDesign:TrackDesign|undefined;
  let course:ReturnType<typeof lane>|undefined;
  return (size:MatSize,center:T.Vector3,span:number,showLane=false,tint?:T.Color,settings:Lighting=daylight,offset?:T.Vector3,design?:TrackDesign)=>{
    if(tint){
      surface.material.color.copy(tint);
      edge.material.color.set(0x07342f).multiply(tint);
      falloff.value=T.MathUtils.clamp((1-tint.g)*1.2,0,1);
      const direct=settings.direct*settings.intensity/10000;
      if(settings.window&&offset){
        axis.value.set(offset.x,offset.z).normalize();
        const warm=settings.window==='sunset';
        stretch.value=warm?1.55:1;
        sun.value.set(warm?2.25:1.13,warm ? .72 : .98,warm ? .26 : .75).multiplyScalar(direct);
        surface.material.color.multiplyScalar(warm ? .78 : .61);
      }else sun.value.setScalar(0);
      shadow.material.opacity=(settings.window ? .58 : .32+.19*falloff.value)*Math.min(1,direct*1.9);
    }
    const mat=matSizes[size];
    if(course&&(active!==size||design!==renderedDesign)){
      course.removeFromParent();
      for(const node of course.children)if(node instanceof T.Mesh){
        node.geometry.dispose();node.material.dispose();
      }
      course=undefined;
    }
    if(showLane&&!course){
      course=lane(size,design);
      renderedDesign=design;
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
