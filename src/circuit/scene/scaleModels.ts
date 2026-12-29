import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {assembly} from './semiconductors.ts';
import {artwork,finishes,lettering,shade} from './moduleFinish.ts';
import {cellAxis,cellLead,hxHeader,scaleRatings,sensors} from '../../electronics/sensors.ts';
import {scaleKit,type ScalePlate} from '../scaleKit.ts';

const pi=Math.PI;
function rectangle(w:number,h:number){
  const shape=new T.Shape();
  shape.moveTo(-w/2,-h/2);shape.lineTo(w/2,-h/2);shape.lineTo(w/2,h/2);shape.lineTo(-w/2,h/2);shape.closePath();
  return shape;
}
function drill(shape:T.Shape,x:number,z:number,r:number){
  const hole=new T.Path();hole.absarc(x,-z,r,0,2*pi,false);shape.holes.push(hole);
}
function metalFinish(group:T.Group,top:number){
  for(const mesh of group.children)if(mesh instanceof T.Mesh&&mesh.material.vertexColors){
    const {normal,color}=shade(mesh.geometry,top).attributes;
    if(mesh.material.metalness<.5)continue;
    // Small grazing highlights on formed contacts, screw threads and machined edges.
    for(let i=0;i<normal.count;i++){
      const theta=Math.atan2(normal.getX(i),normal.getZ(i));
      const gain=1.48+.38*Math.sin(theta*5+.8)*(1-Math.abs(normal.getY(i)));
      const v=color.getX(i)*gain;
      color.setXYZ(i,v,v,1.02*v);
    }
  }
  return group;
}
function decal(map:T.Texture,w:number,d:number){
  return new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
}

// Two independent cast acrylic parts. The screw shanks pass through the
// drilled discs and spacers into opposite ends of the strain beam.
export function scalePlateModel(kind:ScalePlate){
  const upper=kind==='scalePan';
  const {radius,acrylic,baseHeight,feet,footRadius,amplifier,screws,panSeat}=scaleKit;
  const bottom=upper?panSeat:feet,top=bottom+acrylic;
  const p=assembly(),{box,add,disk}=p;
  const {tin,steel,ink,satin}=finishes();
  const nylon=new T.MeshStandardMaterial({color:0xf4f5ee,roughness:.4,map:satin});
  const pad=new T.MeshStandardMaterial({color:0xdadeda,roughness:.64,map:satin});
  function glass(edge=false){
    const mat=new T.MeshPhysicalMaterial({color:edge?0xd7e4e7:0xddebef,roughness:edge?.28:.11,
      metalness:.07,clearcoat:.4,transparent:true,opacity:edge?.52:.045,depthWrite:false,side:T.DoubleSide});
    mat.name=edge?'Polished acrylic edge · scale':'Cast acrylic · scale';
    mat.forceSinglePass=true;
    return mat;
  }
  const clear=glass(),rim=glass(true);
  function contour(points:number[][],mat:T.Material,x:number,z:number){
    add(new T.LatheGeometry(points.map(([r,h])=>new T.Vector2(r,h)),48),mat,x,0,z);
  }
  function ring(x:number,z:number,y:number,r:number,t:number,mat:T.Material){
    add(new T.TorusGeometry(r,t,7,r>30?156:32).rotateX(pi/2),mat,x,y,z);
  }
  const plate=new T.Shape();
  plate.absarc(0,0,radius,0,2*pi,false);
  const direction=upper?1:-1;
  const block=rectangle(24,12.7);
  const center=-(screws[0]+screws[1])/2*direction;
  for(const offset of screws){
    const x=-direction*offset,shaft=upper?1.53:1.96;
    drill(plate,x,0,shaft+.31);
    drill(block,x-center,0,shaft+.29);
    for(const y of [bottom,top])ring(x,0,y,shaft+.34,.092,rim);
    const bearing=upper?top:bottom;
    const end=upper?-6.4:baseHeight+6.4;
    disk(steel,x,(bearing+end)/2,0,shaft,Math.abs(end-bearing));
    // Formed washer, domed screw head, recessed cross and its bevel.
    const face=(h:number)=>bearing+h*direction;
    const turned=(points:number[][])=>contour((upper?points:points.reverse()).map(([r,h])=>[r,face(h)]),tin,x,0);
    turned([[shaft,.015],[4.14,.015],[4.27,.13],[4.27,.39],[4.1,.52],[shaft,.52]]);
    turned([[0,.53],[3.19,.53],[3.31,.66],[3.26,1.18],[2.96,1.57],[2.32,1.76],[0,1.76]]);
    ring(x,0,face(.56),3.23,.07,steel);
    for(let k=0;k<2;k++){
      const a=pi*k/2+offset*.67;
      add(new RoundedBoxGeometry(3.9,.08,1.02,2,.04).rotateY(a),steel,x,face(1.77),0);
      add(new RoundedBoxGeometry(3.55,.075,.75,2,.03).rotateY(a),ink,x,face(1.81),0);
    }
  }
  const blockStart=upper?-.55:top,blockEnd=upper?bottom:baseHeight+.05;
  add(new T.ExtrudeGeometry(block,{depth:blockEnd-blockStart-.3,bevelThickness:.15,bevelSize:.15,
    bevelSegments:2,curveSegments:18}).rotateX(-pi/2),rim,center,blockStart+.15,0);
  if(!upper){
    for(let i=0;i<4;i++){
      const a=i*pi/2+pi*.08,x=Math.cos(a)*footRadius,z=Math.sin(a)*footRadius;
      drill(plate,x,z,2.08);
      // Soft non-slip pad, snap flange, tapered split retaining barb.
      contour([[0,0],[4,0],[4.53,.36],[4.54,.88],[4.36,1.14],[0,1.14]],pad,x,z);
      contour([[0,1.13],[4.4,1.13],[4.25,1.68],[3.14,2.22],[3.1,3.27],[3.8,3.5],
        [1.91,3.52],[1.91,top],[3.62,top],[3.54,top+.85],[2.2,top+1.4],[1.66,top+2.37],[0,top+2.37]],nylon,x,z);
      ring(x,z,top+.36,3.53,.12,pad);
      for(const side of [-1,1]){
        box(nylon,x+side*.75,top+3.24,z,1.12,3.1,2.2,.29);
        add(new T.CylinderGeometry(.44,.95,2.95,12),nylon,x+side*.78,top+5.19,z);
      }
    }
    // Spring clips capture the PCB edges, leaving the solder tails clear.
    for(const side of [-1,1]){
      const z=amplifier.z+side*8.62;
      for(const dx of [-7.8,7.8]){
        const x=amplifier.x+dx;
        drill(plate,x,z,1.38);
        disk(nylon,x,bottom-.4,z,2.38,.8);
        disk(nylon,x,bottom+1.5,z,1.33,3);
        disk(nylon,x,(top+baseHeight+1.29)/2,z,1.94,baseHeight+1.29-top);
        box(nylon,x,baseHeight+2,z,2.69,2.44,.99,.16);
        box(nylon,x,baseHeight+3.12,z-side*.45,2.59,.55,1.63,.22);
      }
    }
  }
  // Actual cut-outs in the laminate and a milled, light catching edge.
  add(new T.ExtrudeGeometry(plate,{depth:acrylic,curveSegments:84,bevelEnabled:false}).rotateX(-pi/2),clear,0,bottom,0);
  add(new T.CylinderGeometry(radius+.01,radius+.01,acrylic-.26,168,1,true),rim,0,bottom+acrylic/2,0);
  for(const y of [bottom+.1,top-.1])ring(0,0,y,radius-.04,.14,rim);
  const group=metalFinish(p.finishModel(upper?'Acrylic weighing pan':'Scale base and HX711 cradle'),-1);
  for(const mesh of group.children)if(mesh instanceof T.Mesh){
    if(mesh.material===clear||mesh.material===rim)mesh.renderOrder=mesh.material===rim?3:2;
    mesh.name=mesh.material.name|| (mesh.material===pad?'Feet pads':mesh.material===nylon?'Nylon mounts':'Mounting screws');
  }
  return group;
}

export function hxModel(){
  const {tin,steel,solder,black,ink,core,ochre,wrap,satin}=finishes();
  const p=assembly(),{add,box}=p;
  const {width:w,length:d,pins}=sensors.hxAmp;
  const top=2.82,base=1.3;
  const board=rectangle(w,d);
  pins.forEach((_,i)=>{
    const {x,z}=hxHeader(i);
    drill(board,x,z,.52);
    for(const side of [-1,1])add(new T.RingGeometry(.5,1.01,28).rotateX(-side*pi/2),tin,x,side>0?top+.02:base-.02,z);
    // Separate scalloped breakaway spacers and square posts with tapered tips.
    box(ink,x,top+1.25,z,2.5,2.5,2.53,.32);
    box(black,x,top+2.43,z,1.72,.22,1.72,.14);
    box(tin,x,5.71,z,.64,10.76,.64,.047);
    add(new T.CylinderGeometry(.205,.45,.34,4).rotateY(pi/4),tin,x,11.26,z);
    add(new T.CylinderGeometry(.45,.24,.3,4).rotateY(pi/4),tin,x,.18,z);
    const fillet=[[0,.36],[.46,.4],[.5,.73],[.68,1.04],[.96,1.26],[1.02,1.3]];
    add(new T.LatheGeometry(fillet.map(([r,y])=>new T.Vector2(r,y)),24),solder,x,0,z);
  });
  add(new T.ExtrudeGeometry(board,{depth:top-base-.04,curveSegments:14,bevelEnabled:false}).rotateX(-pi/2),core,0,base+.02,0);
  for(const back of [true,false]){
    const map=artwork(w,d,c=>{
      const green=c.createLinearGradient(-w/2,-d/2,w/2,d/2);
      green.addColorStop(0,'#08633d');green.addColorStop(.45,'#07804d');green.addColorStop(1,'#075935');
      c.fillStyle=green;c.fillRect(-w/2,-d/2,w,d);
      c.lineJoin='round';c.lineCap='round';
      const trace=(path:number[],width=.2)=>{
        for(const i of [1,0]){
          c.strokeStyle=i?'#004d35':'#3a9b66';c.lineWidth=width+i*.15;
          c.beginPath();c.moveTo(path[0],path[1]);
          for(let j=2;j<path.length;j+=2)c.lineTo(path[j],path[j+1]);
          c.stroke();
        }
      };
      for(let i=0;i<6;i++){
        const {x,z}=hxHeader(i),end=(i-3.5)*1.27;
        trace([x,z,-7.6,z,-6.77,z+.34,-5,z+.34,-4,end,-1.6,end],i<2?.44:.19);
      }
      for(let i=0;i<4;i++){
        const {x,z}=hxHeader(i+6);
        trace([x,z,7.31,z,6.52,z-.68,5.22,(i-1.5)*1.27,2.42,(i-1.5)*1.27],i%3?.23:.49);
      }
      trace([-10.16,-3.81,-8.8,-5.17,-8.8,-7.78,7.2,-7.78,8.2,-6.78,8.2,-4.98,10.16,-3.81],.29);
      for(const [x,z] of [[-6.2,4.8],[-1.2,6.32],[-4.36,-1.75],[5.84,-4.4],[5.03,2.43],[6.42,5.36]]){
        c.fillStyle='#083a28';c.beginPath();c.arc(x,z,.17,0,2*pi);c.fill();
      }
      if(back)return;
      c.strokeStyle='#e3f5d7';c.lineWidth=.117;
      c.strokeRect(-11.95,-7.84,23.9,15.68);
      for(let i=0;i<pins.length;i++){
        const {x,z}=hxHeader(i);
        c.strokeRect(x-1.38,z-1.27,2.76,2.54);
        lettering(c,pins[i],i<6?-7.85:7.45,z,1.2,i<6?1.73:2.38);
      }
      for(const [x,z,a,b] of [[.4,-.45,7.54,10.9],[-4.92,-5.34,3.21,3.23],[-5.4,-2.13,2.5,1.58],
        [-5.4,.05,2.5,1.58],[-5.4,2.15,2.5,1.58],[-5.4,4.28,2.5,1.58],[-5.4,6.44,2.5,1.58],
        [5.28,-6.21,1.48,2.43],[5.28,4.04,1.46,2.25],[.42,-6.97,2.65,1.39]])c.strokeRect(x-a/2,z-b/2,a,b);
      lettering(c,'XFW – HX711',2.51,6.62,1.59,11.66);
      lettering(c,'C1',2.77,-6.94,.81);lettering(c,'R1',-2.44,-6.94,.8);
      lettering(c,'Q1',-7.87,-7.44,.62);
      c.fillStyle='#00150c61';c.fillRect(-1.96,-5.34,5.27,10.23);
    },50);
    const face=new T.ShapeGeometry(board,14).rotateX(-pi/2);
    const {position,uv}=face.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,position.getX(i)/w+.5,.5-position.getZ(i)/d);
    add(face,new T.MeshStandardMaterial({map,side:back?T.BackSide:T.FrontSide,roughness:.38,
      metalness:.14,bumpMap:satin,bumpScale:.11}),0,back?base:top,0);
  }

  const leg=new T.Shape();
  leg.moveTo(-.08,1.05);leg.lineTo(.33,1.05);leg.quadraticCurveTo(.62,1.05,.68,.59);
  leg.quadraticCurveTo(.72,.29,.89,.29);leg.lineTo(1.36,.29);leg.lineTo(1.36,.09);leg.lineTo(.85,.09);
  leg.quadraticCurveTo(.57,.09,.49,.48);leg.quadraticCurveTo(.47,.84,.32,.84);leg.lineTo(-.08,.84);leg.closePath();
  const lead=new T.ExtrudeGeometry(leg,{depth:.38,bevelSize:.025,bevelThickness:.03,bevelSegments:2,curveSegments:5});
  function contact(x:number,z:number,sign:number){
    box(solder,x+sign*.99,top+.096,z,1.13,.19,.67,.08);
    add(lead.clone().rotateY(sign<0?pi:0),tin,x,top,z-sign*.19);
  }
  box(black,.4,top+.94,-.45,4.23,1.69,10.22,.2);
  p.disk(ink,-1.06,top+1.79,3.86,.31,.031);
  for(let i=0;i<8;i++)for(const side of [-1,1])contact(.4+side*2.08,(i-3.5)*1.27-.45,side);
  box(wrap,-4.96,top+.72,-5.36,1.5,1.32,2.86,.13);
  for(const s of [-1,1]){
    add(lead.clone().scale(.53,.8,1).rotateY(pi),tin,-5.65,top,-5.36+s*.96+.19);
  }
  add(lead.clone().scale(.53,.8,1),tin,-4.28,top,-5.55);
  function smd(x:number,z:number,code='',turn=false){
    const orient=turn?pi/2:0;
    for(const side of [-1,1]){
      const dx=side*Math.cos(orient),dz=side*Math.sin(orient);
      box(solder,x+dx*.83,top+.12,z+dz*.83,turn?1.19:.64,.22,turn?.64:1.19,.09);
      box(tin,x+dx*.805,top+.35,z+dz*.805,turn?1.04:.39,.56,turn?.39:1.04,.064);
    }
    box(code?black:ochre,x,top+.35,z,turn?1:1.29,.55,turn?1.29:1,.055);
    if(code)add(new T.PlaneGeometry(1.23,.92).rotateX(-pi/2).rotateY(orient),
      new T.MeshBasicMaterial({map:artwork(1.23,.92,c=>lettering(c,code,0,0,.65,1.13),82),transparent:true}),x,top+.644,z);
  }
  smd(-5.4,-2.13,'203');smd(-5.4,.05,'822');smd(-5.4,2.15);smd(-5.4,4.28,'101');smd(-5.4,6.44,'101');
  smd(5.28,-6.21,'103',true);smd(5.28,4.04,'',true);smd(.42,-6.97);
  const group=metalFinish(p.finishModel('XFW-HX711'),top);
  const marking=decal(artwork(4,9,c=>{
    lettering(c,'AVIA',.64,0,.81,3.81,'#a49c91',pi/2);
    lettering(c,'HX711',-.56,0,1.02,5.09,'#b7ada2',pi/2);
  },55),4,9);
  marking.rotation.x=-pi/2;marking.position.set(.4,top+1.81,-.45);
  marking.name='Header legend';group.add(marking);
  return group;
}

export function loadCellModel(){
  const {tin,steel,brush,white}=finishes();
  const p=assembly(),{add,box}=p;
  const alloy=steel.clone();alloy.color.set(0xd4d5d2);alloy.roughness=.39;alloy.metalness=.68;
  const cut=alloy.clone();cut.color.set(0xb9bcbd);cut.roughness=.46;
  const thread=steel.clone();thread.color.set(0x96989b);
  const z=cellAxis,center=6.4,half=6.35,bevel=.18;
  // Four tapped mounting holes. Top and bottom are open down to each threaded bore.
  const face=rectangle(80,2*(half-bevel));
  for(const x of [-34,-21,21,34]){
    const r=x<0?1.72:2.17,lip=r+.42;
    drill(face,x,0,lip);
    const contour=[[lip,12.75],[r+.05,12.34],[r+.05,.46],[lip,.05]];
    add(new T.LatheGeometry(contour.map(([r,y])=>new T.Vector2(r,y)),40),cut,x,0,z);
    // One continuous recessed helix, with a narrow flattened crest.
    const vertices:number[]=[],uv:number[]=[],indices:number[]=[];
    const turns=x<0?16:14;
    for(let j=0;j<=turns*25;j++){
      const theta=j*2*pi/25,y=11.94-11.08*j/(turns*25);
      for(const [k,[radius,offset]] of [[r+.08,.31],[r-.16,.03],[r-.16,-.05],[r+.08,-.31]].entries()){
        vertices.push(radius*Math.cos(theta),y+offset,radius*Math.sin(theta));uv.push(j/25,k/3);
        if(j&&k){
          const n=j*4+k;
          indices.push(n-5,n-4,n,n-5,n,n-1);
        }
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);g.computeVertexNormals();add(g,thread,x,0,z);
  }
  // The side cutout is the union of two overlapping drilled cylinders.
  const side=rectangle(80,2*(half-bevel));
  const opening=new T.Path(),radius=5.16,sep=4.53,angle=Math.acos(sep/radius);
  opening.absarc(sep,0,radius,pi+angle,3*pi-angle,false);
  opening.absarc(-sep,0,radius,angle,2*pi-angle,false);
  side.holes.push(opening);
  for(const sign of [-1,1]){
    add(new T.ShapeGeometry(face,20).rotateX(-sign*pi/2),alloy,0,center+sign*half,z);
    add(new T.ShapeGeometry(side,28).rotateY(sign<0?pi:0),alloy,0,center,z+sign*half);
    add(new T.PlaneGeometry(12.7,12.7).rotateY(sign*pi/2),cut,40*sign,center,z);
    for(const across of [-1,1]){
      add(new T.PlaneGeometry(80,bevel*Math.SQRT2+.012).rotateX(-across*pi/4).rotateY(sign<0?pi:0),
        tin,0,center+across*(half-bevel/2),z+sign*(half-bevel/2));
    }
  }
  const wall=new T.BufferGeometry(),positions:number[]=[],tex:number[]=[];
  const points=opening.getPoints(28);
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    for(const [point,sign] of [[a,-1],[a,1],[b,1],[a,-1],[b,1],[b,-1]] as const){
      positions.push(point.x,point.y,sign*half);tex.push(point.x,sign);
    }
  }
  wall.setAttribute('position',new T.Float32BufferAttribute(positions,3));wall.setAttribute('uv',new T.Float32BufferAttribute(tex,2));
  wall.computeVertexNormals();add(wall,cut,0,center,z);
  // Epoxy over the strain gauges, and a flexible strain relief at the cable exit.
  const epoxy=white.clone();epoxy.color.set(0xfffcf5);epoxy.roughness=.42;epoxy.bumpMap=brush;
  box(epoxy,0,12.93,z,16.8,.44,12.53,.22);
  for(const s of [-1,1])box(epoxy,0,12.38,z+6.24*s,16.6,.84,.35,.15);
  box(epoxy,12.78,7.56,z+6.44,5.45,8.62,1.03,.5);
  for(let i=0;i<6;i++)add(new RoundedBoxGeometry(5.34,1.37,.94,2,.44).rotateZ(-.24),epoxy,12.78,4.32+i*1.22,z+6.77);
  // A flexible four-conductor loom, fanned out to separately selectable tinned ends.
  const trunk=new T.CatmullRomCurve3([
    [12.85,6.9,z+6.9],[14.48,5.9,-5],[19.2,3.6,1.1],[18.1,2.2,7.9],[11.5,1.8,11.4],[3.4,2,12.6],[0,2.25,15.9]
  ].map(a=>new T.Vector3(...a)));
  const frames=trunk.computeFrenetFrames(94,false);
  [0xc72822,0x19191e,0xf5f4ee,0x008669].forEach((color,i)=>{
    const jacket=new T.MeshStandardMaterial({color,roughness:.32});
    const path:T.Vector3[]=[];
    for(let n=0;n<=94;n++){
      const u=n/94,theta=i*pi/2+u*pi*3.3;
      path.push(trunk.getPointAt(u).addScaledVector(frames.normals[n],.74*Math.cos(theta))
        .addScaledVector(frames.binormals[n],.74*Math.sin(theta)));
    }
    const tip=cellLead(i);
    path.push(new T.Vector3(tip.x*.63,tip.y+(i-1.5)*.22,18.3),new T.Vector3(tip.x,tip.y,20.8),new T.Vector3(tip.x,tip.y,22.5));
    add(new T.TubeGeometry(new T.CatmullRomCurve3(path),115,.49,10),jacket);
    add(new T.CylinderGeometry(.24,.24,3.06,12).rotateX(pi/2),tin,tip.x,tip.y,tip.z-1.53);
    add(new T.CircleGeometry(.49,14),jacket,tip.x,tip.y,22.5);
    add(new T.SphereGeometry(.23,10,6),tin,tip.x,tip.y,tip.z-.14);
  });
  const group=metalFinish(p.finishModel('Single point load cell'),-2);
  for(const kg of scaleRatings){
    const label=decal(artwork(10.3,7.9,c=>{
      c.fillStyle='#e9ee18';c.fillRect(-5.15,-3.95,10.3,7.9);
      lettering(c,String(kg),-2.54,0,5.67,4.85,'#007792');
      lettering(c,'kg',1.38,.55,3.32,3.9,'#151713');
      c.fillStyle='#171819';c.fillRect(3.83,-2.25,.4,3.67);
      c.beginPath();c.moveTo(3.18,1.13);c.lineTo(4.78,1.13);c.lineTo(4.01,2.67);c.fill();
    },32),10.3,7.9);
    label.rotation.y=-pi/2;label.position.set(-40.03,center,z);
    label.name='Rating '+kg;label.visible=kg===5;label.castShadow=false;group.add(label);
  }
  return group;
}
