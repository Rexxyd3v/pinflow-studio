// Red StepStick carrier. All dimensions in mm, Y up. Pin tips are below Y=0.
import * as T from 'three';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {a4988Rows} from '../src/electronics/a4988.ts';

export async function exportCarrier(){
  const model=new T.Group(), batches=new Map();
  model.name='StepStick';
  const mat=(name,color,metalness=0,roughness=.55,map=null)=>{
    const m=new T.MeshStandardMaterial({color,metalness,roughness,map});
    m.name=name;
    return m;
  };
  const nickel=mat('Brushed nickel',0xe5e2dc,.72,.26),tin=mat('Tin fillet',0xe6e7ec,.66,.29);
  const edge=mat('FR4',0xe2bf99,.02,.72),resin=mat('Black moulding',0x1c1b20,.07,.61);
  const dark=mat('Trim recess',0x353035,.4,.47),ceramic=mat('Ceramic',0xbe875b,.12,.37);
  const copper=mat('Copper foil',0xbb6e48,.55,.38),red=mat('Red lacquer',0xc01112,.07,.37);
  function add(m,g,x,y,z){
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(g.index?g.toNonIndexed().translate(x,y,z):g.translate(x,y,z));
  }
  function box(m,x,y,z,w,h,d,r=0){
    add(m,r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),x,y,z);
  }
  function disk(m,x,y,z,r,h,n=24){
    add(m,new T.CylinderGeometry(r,r,h,n),x,y,z);
  }
  function ring(m,x,y,z,r,t){
    add(m,new T.TorusGeometry(r,t,6,28).rotateX(Math.PI/2),x,y,z);
  }
  function canvas(w,d,res,paint){
    const c=document.createElement('canvas');
    c.width=Math.round(w*res);c.height=Math.round(d*res);
    const ctx=c.getContext('2d');
    ctx.translate(c.width/2,c.height/2);
    ctx.scale(res,res);
    const line=(color,width,...pts)=>{
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
      for(const [x,z] of pts)ctx.lineTo(x,z);
      ctx.stroke();
    };
    const label=(s,x,z,size,angle=0,color='#fff4df')=>{
      ctx.save();ctx.translate(x,z);ctx.rotate(angle);
      ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='middle';
      
      // Large font before scaling keeps submillimetre lettering sharp in Chromium.
      ctx.scale(.01,.01);ctx.font='bold '+size*100+'px Consolas, monospace';
      ctx.fillText(s,0,0);ctx.restore();
    };
    const dot=(x,z,r,color)=>{
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();
    };
    paint(ctx,line,label,dot);
    let seed=4988;
    const pixels=ctx.getImageData(0,0,c.width,c.height);
    for(let i=0;i<pixels.data.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      if((seed>>>20)>56)continue;
      const tone=(seed>>>31)?3:-3;
      for(let j=0;j<3;j++)pixels.data[i+j]+=tone;
    }
    ctx.putImageData(pixels,0,0);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    return tex;
  }
  function plane(name,x,y,z,w,d,texture,back=false){
    const m=mat(name,0xffffff,.06,.44,texture);
    add(m,new T.PlaneGeometry(w,d).rotateX(back?Math.PI/2:-Math.PI/2),x,y,z);
  }
  const pitch=2.54,W=15.24,D=20.32;
  const parts=[
    // x, z, length along x, depth, case height, legend, offset, ink
    [-3.28,-8.55,3.55,1.77,1.65,'C1',1.31],
    [-.22,-7.73,1.44,.8,.65,'C2',-.87],
    [-.22,-5.86,1.44,.8,.65,'C3',.86],
    [-4.23,-5.55,1,1.86,.59,'R1',1.41,'104'],
    [-3.95,-2.97,1.53,.87,.7,'C6',1.04],
    [-3.92,-.27,1.53,.87,.7,'C5',1.04],
    [-3.97,2.52,1.49,.81,.64,'R2',.95,'103'],
    [3.68,-4.85,1.24,2.34,.66,'R4',-1.56,'R100'],
    [3.68,-1.17,1.24,2.34,.66,'R5',1.56,'R100'],
    [3.98,2.24,.74,1.55,.69,'C4',1.19],
    [4.15,6.28,1,1.94,.57,'R3',1.34,'104'],
    [-2.76,5.21,1,1.94,.6,'R6',1.37,'203']
  ];
  const surface=back=>canvas(W,D,back?38:64,(c,line,label,dot)=>{
    c.fillStyle=back?'#b10c13':'#cc060b';c.fillRect(-8,-11,16,22);
    c.lineJoin='round';
    const silk='#fff4e0';
    if(back)c.scale(1,-1);
    for(const [i,row] of a4988Rows.entries()){
      const sign=i?1:-1,x=sign*6.35;
      row.forEach((s,j)=>{
        const z=pitch*(j-3.5),target=(j-3.5)*.51;
        const route=[[x,z],[sign*(4.9-j*.08),z],[sign*2.62,target],[sign*1.72,target]];
        const width=i&&j<6?.54:.18;
        line('#ad0c11',width+.14,...route);line('#dc1916',width,...route);
        dot(x,z,.93,'#ab1915');dot(x,z,.82,'#dcc0a6');
        if(back){
          c.save();c.scale(1,-1);label(s,sign*3.76,-z,.68);c.restore();
        }
      });
    }
    if(back){
      c.fillStyle='#e3bdb0';c.fillRect(-1.73,-1.79,3.46,3.58);
      c.save();c.scale(1,-1);label('A4988',0,6.2,1.13);label('StepStick',0,-6.22,.74);c.restore();
    }else{
      for(const [x,z,w,d,,ref,offset] of parts){
        c.strokeStyle=silk;c.lineWidth=.105;
        c.strokeRect(x-w/2-.21,z-d/2-.17,w+.42,d+.34);
        if(ref==='C1')label('C1',x-1.26,z+1.39,.57);
        else if(ref==='R4'||ref==='R5')label(ref,x-1.03,z,.57,-Math.PI/2);
        else label(ref,x,z+offset,.59);
      }
      c.strokeStyle=silk;c.lineWidth=.12;c.strokeRect(-1.59,4.2,3.98,4.1);
      label('A4988',-4.28,7.93,.82,Math.PI/2);
      label('StepStick',.25,3.48,.76);
      label('R1X',3.64,8.95,.68);
      dot(-2.45,2.37,.19,silk);
      for(const [x,z] of [[2.2,-7.8],[1.43,-4.4],[-1.85,-4.48],[-2.51,-2.23],[2.48,2.44],[-2.01,8.97],[2.92,5.21]]){
        dot(x,z,.22,'#ffc0a3');dot(x,z,.123,'#600c10');
      }
    }
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      dot(i*.98,j*.98,.27,'#ead1bd');dot(i*.98,j*.98,.15,'#5a3334');
    }
  });
  box(edge,0,3.34,0,W,1.5,D,.10);
  for(const y of [2.66,3.86,3.99])box(copper,0,y,0,W+.008,.044,D+.008);
  for(const y of [2.56,4.12])box(red,0,y,0,W,.067,D);
  plane('Silkscreen',0,4.16,0,W,D,surface(false));
  plane('Pin map',0,2.52,0,W,D,surface(true),true);
  for(const x of [-6.35,6.35])for(let i=0;i<8;i++){
    const z=pitch*(i-3.5);
    box(resin,x,1.26,z,2.45,2.52,2.54,.24);
    box(nickel,x,-3.02,z,.64,6.13,.64,.046);
    add(nickel,new T.CylinderGeometry(.451,.265,.2,4).rotateY(Math.PI/4),x,-6.14,z);
    disk(tin,x,4.18,z,.795,.055);
    const profile=[[.805,0],[.744,.081],[.64,.162],[.514,.339],[.446,.55],[.399,.7],[.32,.806],[.226,.885],[.06,.927],[0,.93]];
    add(tin,new T.LatheGeometry(profile.map(([u,v])=>new T.Vector2(u,v)),16),x,4.19,z);
    box(nickel,x,4.85,z,.56,.48,.56,.064);
  }
  const pad=(x,z,w,d)=>{
    box(tin,x,4.223,z,w,.12,d,.045);
    box(nickel,x,4.354,z,w*.78,.24,d*.84,.088);
  };
  const legend=canvas(5,5,95,(c,line,label,dot)=>{
    c.fillStyle='#25232a';c.fillRect(-2.6,-2.6,5.2,5.2);
    dot(-1.92,1.88,.229,'#161418');dot(-1.89,1.87,.16,'#39353b');
    label('4988ET',0,-.77,.78,0,'#ada49c');
    label('A162A',0,.04,.635,0,'#9a9693');
    label('810L',0,.83,.64,0,'#9a9693');
  });
  box(resin,0,4.62,0,5,.866,5,.09);
  plane('Laser etch',0,5.058,0,4.86,4.86,legend);
  for(let i=-3;i<=3;i++)for(const s of [-1,1]){
    pad(s*2.59,i*.55,.57,.295);pad(i*.55,s*2.59,.295,.57);
  }
  for(const [x,z,w,d,h,,offset,ink] of parts){
    const u=w>d;
    const y=4.275+h/2;
    box(ink?resin:ceramic,x,y,z,w,h,d,.073);
    for(const s of [-1,1]){
      const xx=x+(u?s*w*.405:0),zz=z+(u?0:s*d*.405);
      pad(xx,zz,u?w*.33:w+.1,u?d+.1:d*.33);
      box(tin,xx,y,zz,u?w*.207:w+.04,h+.06,u?d+.04:d*.207,.063);
    }
    if(ink)plane('Resistor '+x+' '+z,x,y+h/2+.008,z,w*.92,d*.92,canvas(w,d,120,(c,line,label)=>{
      c.fillStyle='#20212a';c.fillRect(-w,-d,2*w,2*d);
      label(ink,0,0,.47,u?0:-Math.PI/2,'#f4f0df');
    }));
  }
  // Exposed VREF screwdriver adjustment, with a cut-out cross over a dark well.
  const cx=.36,cz=6.21;
  for(const [x,z] of [[-1.18,-1.42],[1.18,-1.42],[0,1.7]])pad(cx+x,cz+z,1.31,.96);
  box(dark,cx,4.62,cz,3.42,.67,3.53,.21);
  box(nickel,cx,4.99,cz,3.48,.174,3.54,.17);
  disk(resin,cx,5.185,cz,1.62,.28,40);
  ring(nickel,cx,5.39,cz,1.529,.126);
  disk(dark,cx,5.363,cz,1.39,.079);
  const diskShape=new T.Shape();diskShape.absarc(0,0,1.352,0,Math.PI*2,false);
  const cross=new T.Path();
  for(const [i,[x,z]] of [[-.23,-1.02],[-.23,-.23],[-1.02,-.23],[-1.02,.23],[-.23,.23],[-.23,1.02],[.23,1.02],[.23,.23],[1.02,.23],[1.02,-.23],[.23,-.23],[.23,-1.02]].entries()){
    if(i)cross.lineTo(x,z);else cross.moveTo(x,z);
  }
  cross.closePath();diskShape.holes.push(cross);
  const screw=new T.Mesh(new T.ExtrudeGeometry(diskShape,{depth:.23,bevelSegments:2,bevelThickness:.033,bevelSize:.034,curveSegments:24}).rotateX(-Math.PI/2),nickel);
  screw.name='VrefScrew';screw.position.set(cx,5.41,cz);model.add(screw);
  for(const [material,parts] of batches){
    const mesh=new T.Mesh(mergeVertices(mergeGeometries(parts)),material);
    mesh.name=material.name;model.add(mesh);
  }
  model.scale.setScalar(.001);
  return new GLTFExporter().parseAsync(model,{binary:true});
}
