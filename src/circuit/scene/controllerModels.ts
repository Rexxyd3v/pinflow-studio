import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {moduleSizes,moduleContacts,channelX,type ControllerModule} from '../controllerModules.ts';
import {artwork,finishes,lettering,maskArt,shade} from './moduleFinish.ts';
import type {LcdFrame} from '../../electronics/lcd.ts';

export function controllerModel(kind:ControllerModule){
  const group=new T.Group(),[w,d]=moduleSizes[kind];
  const tb=kind==='tbBridge',tft=kind==='tft',pca=kind==='pcaPwm',boost=kind==='boost';
  const top=tb||tft?3.8:1.6,bottom=tb||tft?2.54:.04;
  const {tin,steel,solder,black,ink,white,enamel,terminal,green,gold,ochre,yellow,red,core,wrap,satin}=finishes();
  const batches=new Map<T.Material,T.BufferGeometry[]>();
  function add(m:T.Material,g:T.BufferGeometry,brightness=1){
    if(!batches.has(m))batches.set(m,[]);
    const mesh=shade(g,top,brightness);
    // A fine alternating polish on turned aluminium and the meniscus of
    // solder joints keeps reflections legible at the small bench scale.
    if(m===solder||m===tin||m===steel){
      const {normal,color}=mesh.attributes;
      for(let i=0;i<color.count;i++){
        const a=Math.atan2(normal.getX(i),normal.getZ(i));
        const side=1-Math.abs(normal.getY(i));
        const band=Math.max(0,Math.cos(a*4+.5));
        const gain=1+side*(.29*Math.sin(3*a+.45)+.72*band**6-.17);
        const value=color.getX(i)*gain;
        color.setXYZ(i,value*.99,value,value*1.028);
      }
    }
    batches.get(m)!.push(mesh.index?mesh.toNonIndexed():mesh);
  }
  function box(m:T.Material,x:number,y:number,z:number,a:number,b:number,c:number,r=0,brightness=1){
    add(m,(r?new RoundedBoxGeometry(a,b,c,1,r):new T.BoxGeometry(a,b,c)).translate(x,y,z),brightness);
  }
  function round(m:T.Material,x:number,y:number,z:number,r:number,h:number){
    add(m,new T.CylinderGeometry(r,r,h,28).translate(x,y,z));
  }
  function ring(x:number,y:number,z:number,r:number,outer:number,m=tin){
    add(m,new T.RingGeometry(r,outer,32).rotateX(y>bottom?-Math.PI/2:Math.PI/2).translate(x,y,z),1.38);
  }
  function turned(profile:number[][],n=36,start=0,length=2*Math.PI){
    return new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n,start,length);
  }
  function print(x:number,y:number,z:number,a:number,b:number,draw:(c:CanvasRenderingContext2D)=>void){
    const map=artwork(a,b,draw,46);
    const mesh=new T.Mesh(new T.PlaneGeometry(a,b),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
    mesh.rotation.x=-Math.PI/2;mesh.position.set(x,y,z);mesh.name='Header legend';group.add(mesh);return mesh;
  }

  // Exposed glass fibre edge, plated bores and separate solder mask faces.
  const shape=new T.Shape(),r=tb?.33:tft?1.6:pca?2.62:.55;
  shape.moveTo(-w+r,-d);shape.lineTo(w-r,-d);shape.quadraticCurveTo(w,-d,w,-d+r);
  shape.lineTo(w,d-r);shape.quadraticCurveTo(w,d,w-r,d);shape.lineTo(-w+r,d);
  shape.quadraticCurveTo(-w,d,-w,d-r);shape.lineTo(-w,-d+r);shape.quadraticCurveTo(-w,-d,-w+r,-d);
  function eyelet(x:number,z:number,radius:number,width:number){
    const hole=new T.Path();hole.absarc(x,-z,radius,0,2*Math.PI,false);shape.holes.push(hole);
    ring(x,top+.016,z,radius,radius+width);
    ring(x,bottom-.016,z,radius,radius+width);
    const inner=boost?radius-.016:radius;
    add(steel,turned([[inner,top],[inner,bottom]],boost?16:28).translate(x,0,z),.8);
    add(tin,new T.TorusGeometry(radius+.045,.06,6,28).rotateX(-Math.PI/2).translate(x,top+.02,z));
  }
  if(boost){
    for(const side of [-1,1])eyelet(-side*7.49,side*14.82,1.57,.74);
    for(const {part,x,z} of moduleContacts)if(part===kind){
      eyelet(x,z,.69,.25);
      const tab=new T.Shape();
      tab.moveTo(-1.64,-1.64);tab.lineTo(1.64,-1.64);tab.lineTo(1.64,1.64);tab.lineTo(-1.64,1.64);tab.closePath();
      const bore=new T.Path();bore.absarc(0,0,.7,0,2*Math.PI,false);tab.holes.push(bore);
      for(const side of [-1,1]){
        const pad=new T.ExtrudeGeometry(tab,{depth:.032,bevelEnabled:false,curveSegments:16});
        add(tin,pad.rotateX(-side*Math.PI/2).translate(x,side>0?top+.005:bottom-.005,z),2.46);
      }
    }
  }
  if(!tb&&!boost)for(const a of [-1,1])for(const b of [-1,1])
    eyelet(a*(w-(tft?2.18:3)),b*(d-(tft?2.3:3)),tft?1.22:1.55,.55);
  if(pca)for(let i=0;i<6;i++)eyelet(29.4,(i-2.5)*2.54,.52,.44);
  const layer=new T.ExtrudeGeometry(shape,{depth:top-bottom-.2,bevelEnabled:false,curveSegments:8}).rotateX(-Math.PI/2);
  add(core,layer.translate(0,bottom+.1,0),1.28);
  const rim=new T.MeshStandardMaterial({color:tft||pca||boost?0x085396:0xb30805,vertexColors:true});
  for(const back of [false,true]){
    const edge=new T.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:false,curveSegments:8}).rotateX(-Math.PI/2);
    add(rim,edge.translate(0,back?bottom+.01:top-.09,0));
    const g=new T.ShapeGeometry(shape,8).rotateX(-Math.PI/2);
    const {position,uv}=g.attributes;
    for(let i=0;i<position.count;i++)
      uv.setXY(i,position.getX(i)/(2*w)+.5,.5-position.getZ(i)/(2*d));
    const map=maskArt(kind,back);
    const texture=satin.clone();texture.repeat.set(w/5,d/5);texture.needsUpdate=true;
    const m=new T.MeshStandardMaterial({map,side:back?T.BackSide:T.FrontSide,
      metalness:.18,roughness:.41,bumpMap:texture,bumpScale:.16,roughnessMap:texture});
    m.name='Solder mask';
    const face=new T.Mesh(g,m);face.position.y=back?bottom:top;face.receiveShadow=true;
    group.add(face);
  }

  function joint(x:number,y:number,z:number,reverse=false){
    const profile=[[.98,0],[.92,.055],[.8,.13],[.68,.19],[.54,.32],[.47,.43],[.4,.52],[.22,.6],[0,.62]];
    const fillet=turned(profile,18);
    const pos=fillet.attributes.position;
    for(let i=0;i<pos.count;i++){
      const a=pos.getX(i),b=pos.getZ(i);
      const distortion=.067*Math.sin(5*a+z)*Math.sin(6*b+x);
      pos.setXYZ(i,a*(1+distortion),pos.getY(i)+distortion,b*(1-distortion));
    }
    fillet.computeVertexNormals();
    if(reverse)fillet.rotateX(Math.PI);
    add(solder,fillet.translate(x,y,z),1.46);
  }
  function pinTail(x:number,z:number){
    joint(x,top,z);
    box(black,x,1.27,z,2.53,2.54,2.53,.25);
    box(tin,x,-1.09,z,.64,9.7,.64,.045);
    box(steel,x,top+.57,z,.58,.24,.58,.045);
    add(tin,new T.CylinderGeometry(.448,.198,.32,4).rotateY(Math.PI/4).translate(x,-6.08,z));
  }
  function post(x:number,z:number,m:T.Material){
    box(m,x,2.87,z,2.529,2.54,2.529,.27);
    box(tin,x,6.98,z,.63,5.75,.63,.048);
    add(tin,new T.CylinderGeometry(.22,.443,.36,4).rotateY(Math.PI/4).translate(x,10.02,z));
    joint(x,bottom,z,true);
  }
  function lamp(x:number,z:number){
    box(tin,x,top+.21,z,2.6,.42,1.36,.11);
    box(white,x,top+.36,z,1.75,.32,1.24,.08);
    const led=new T.MeshStandardMaterial({color:0xb72715,roughness:.21,vertexColors:true});
    led.name='Driver LED';box(led,x,top+.66,z,1.36,.4,.99,.17);
  }
  function smd(x:number,z:number,m:T.Material=black,a=2.2,b=1.16,code=''){
    const across=a>=b;
    for(const s of [-1,1]){
      const px=x+(across?s*a*.39:0),pz=z+(across?0:s*b*.39);
      box(solder,px,top+.12,pz,across?a*.32:a+.16,.23,across?b+.16:b*.32,.09,1.42);
      box(tin,px,top+.38,pz,across?a*.17:a,.5,across?b:b*.17,.11,1.48);
    }
    box(m,x,top+.38,z,across?a*.65:a,.56,across?b:b*.65,.09);
    if(code)print(x,top+.675,z,a,b,c=>lettering(c,code,0,0,.75,Math.max(a,b)*.52,'#ccc6b4',across?0:Math.PI/2));
  }
  function chip(x:number,z:number,count:number,name:string,width=4.5){
    const length=count*.65+.25;
    box(black,x,top+.74,z,width,1.34,length,.24);
    round(ink,x-width*.34,top+1.42,z-length*.37,.21,.035);
    const lead=new T.Shape();
    lead.moveTo(-.06,.74);lead.lineTo(.24,.74);lead.quadraticCurveTo(.48,.74,.52,.45);
    lead.quadraticCurveTo(.55,.26,.7,.26);lead.lineTo(1.04,.26);lead.lineTo(1.04,.09);
    lead.lineTo(.64,.09);lead.quadraticCurveTo(.39,.09,.35,.36);lead.quadraticCurveTo(.33,.57,.17,.57);lead.lineTo(-.06,.57);
    const leg=new T.ExtrudeGeometry(lead,{depth:.23,bevelThickness:.033,bevelSize:.027,bevelSegments:1,curveSegments:3});
    for(let i=0;i<count;i++)for(const side of [-1,1]){
      const dz=z+(i-(count-1)/2)*.65;
      box(steel,x+side*(width/2+.8),top+.07,dz,.92,.14,.44,0,1.61);
      add(tin,leg.clone().rotateY(side<0?Math.PI:0).translate(x+side*width/2,top,dz-side*.115),1.6);
    }
    print(x,top+1.43,z,width,length,c=>{
      lettering(c,name,.51,0,.92,length-.8,'#888579',Math.PI/2);
      lettering(c,'24K  7B',-.65,0,.69,4,'#83827c',Math.PI/2);
    });
  }

  function cap(x:number,z:number,r:number,h:number,marks=['220','35V','RVT']){
    const can=[[r-.41,.29],[r-.1,.36],[r,.53],[r,1.06],[r-.19,1.22],[r-.24,1.52],[r,1.72],
      [r,h-.51],[r-.065,h-.29],[r-.17,h-.14],[r-.36,h-.025],[r-.54,h],[r-.54,h-.12]];
    if(!pca)box(black,x,top+.29,z,r*2+.23,.57,r*2+.23,.5);
    add(pca?wrap:tin,turned(can,48).translate(x,top,z),boost?1.25:1);
    if(pca)add(steel,turned([[r+.01,1.77],[r+.01,h-.55]],9,-1.95,.74).translate(x,top,z));
    add(tin,new T.CylinderGeometry(r-.43,r-.43,.13,boost?48:28).translate(x,top+h-.13,z),boost?1.91:1);
    for(const dy of [h-.39,h-.21,h-.09]){
      add(tin,new T.TorusGeometry(r-(dy<h-.25?.06:dy<h-.11?.13:.27),.046,5,48).rotateX(-Math.PI/2).translate(x,top+dy,z));
    }
    const y=top+h-.053;
    if(pca){
      for(let i=0;i<3;i++)add(steel,new T.BoxGeometry(.106,.038,r-.84).translate(0,0,(r-.84)/2).rotateY(i*2*Math.PI/3).translate(x,y,z));
    }else print(x,y,z,r*2,r*2,c=>{
      c.fillStyle='#323138';c.beginPath();c.arc(0,0,r-.53,boost?2.23:2.39,boost?4.05:3.89);c.fill();
      for(const [i,str] of marks.entries())lettering(c,str,.27,(i-1)*1.45,1.42,3.83,'#24242c');
    });
  }
  function block(cx:number,cz:number,n:number,side:number){
    const ang=side*Math.PI/2,plastic=pca?green:terminal;
    function place(m:T.Material,g:T.BufferGeometry,x:number,y:number,z:number,brightness=1){
      add(m,g.translate(x,y,z).rotateY(ang).translate(cx,0,cz),brightness);
    }
    const rim=new T.Shape();
    rim.moveTo(-2.36,-3.79);rim.lineTo(2.36,-3.79);rim.lineTo(2.36,2.88);rim.lineTo(2.05,3.79);
    rim.lineTo(-2.05,3.79);rim.lineTo(-2.36,2.88);rim.closePath();
    const bore=new T.Path();bore.absarc(0,.06,2.01,0,2*Math.PI,false);rim.holes.push(bore);
    const crown=new T.ExtrudeGeometry(rim,{depth:2.38,bevelSize:.15,bevelThickness:.16,bevelSegments:3,curveSegments:10}).rotateX(-Math.PI/2);
    const screw=turned([[1.65,0],[1.7,.22],[1.6,.44],[1.41,.54],[0,.58]]);
    for(let i=0;i<n;i++){
      const x=(i-(n-1)/2)*5.08;
      function slab(m:T.Material,dx:number,y:number,z:number,a:number,b:number,c:number,shade=1){
        place(m,new RoundedBoxGeometry(a,b,c,1,.12),x+dx,y,z,shade);
      }
      // Recessed ferrule, clamping tongue, wire mouth and moulded dovetails.
      slab(plastic,0,5.14,-1.62,5.055,7.1,4.7);
      slab(plastic,0,2.21,2.35,5.07,1.22,3.28);
      slab(ink,0,5.06,.81,3.82,4.46,.14);
      for(const dir of [-1,1]){
        slab(plastic,dir*2.19,5.22,2.35,.69,4.96,3.28);
        slab(steel,dir*1.73,5.13,2.32,.21,4.12,2.76,.72);
        slab(plastic,dir*1.29,4.13,3.7,.93,1.25,.61);
      }
      slab(tin,0,3.09,2.38,3.53,.45,3.08);
      slab(steel,0,6.47,2.33,3.51,1.12,3.06,.6);
      slab(tin,0,6.49,3.88,3.39,.98,.16,1.46);
      slab(tin,0,5.87,2.22,3.17,.29,2.73);
      slab(plastic,0,7.83,2.35,5.07,1.61,3.28);
      place(plastic,crown.clone(),x,8.47,0);
      place(steel,turned([[1.79,10.38],[1.79,8.89]],28),x,0,-.06,.33);
      place(ink,new T.CylinderGeometry(1.87,1.86,.12,32),x,8.73,-.06);
      place(tin,screw.clone(),x,8.82,-.06,.95);
      for(const turn of [0,1.571]){
        const a=i*1.67+.54+turn;
        place(ink,new T.BoxGeometry(turn?1.86:3.08,.055,.34).rotateY(a),x,9.4,-.06);
        place(tin,new T.BoxGeometry(turn?1.7:2.91,.054,.055).translate(0,0,.2).rotateY(a),x,9.39,-.06);
      }
      // Solder on the underside is aligned with the screw barrels.
      joint(cx+x*Math.cos(ang),bottom,cz-x*Math.sin(ang),true);
    }
  }

  if(tb){
    for(const s of moduleContacts)if(s.part===kind)pinTail(s.x,s.z);
    chip(0,.48,12,'TB6612FNG',5);
    smd(-2.04,-6.65,yellow,4.35,2.42);
    box(ochre,-2.04,top+.91,-6.65,2.95,.58,2.36,.16);
    box(red,-3.16,top+1.23,-6.65,.42,.05,2.1);
    print(-2.04,top+1.24,-6.65,2.48,2,c=>lettering(c,'106',.22,0,.83,1.87,'#65472b'));
    smd(2.12,-6.65,ochre,2.49,1.18);smd(1.86,-4.68,ochre);
  }else if(tft){
    for(const s of moduleContacts)if(s.part===kind)pinTail(s.x,s.z);
    box(white,0,4.62,0,33.69,1.64,47.08,.29);
    box(ink,0,5.53,0,32.55,.32,46.58,.14);
    box(black,0,5.78,-1.68,30.21,.35,37.58,.18);
    box(ink,0,5.97,-1.72,28.7,.14,35.62,.06);
    const glass=new T.MeshPhysicalMaterial({color:0x060812,roughness:.24,metalness:.22,specularIntensity:.59,
      clearcoat:.25,clearcoatRoughness:.21,envMapIntensity:.53});
    // The polarizer is slightly blue at glancing angles. Keep the active
    // LCD plane above it so no bright reflection washes out sketch pixels.
    glass.color.setHex(0x080e1e);glass.roughness=.155;
    glass.clearcoat=.55;glass.clearcoatRoughness=.13;
    const panel=new T.Mesh(new RoundedBoxGeometry(28.03,.085,35.04,2,.04),glass);
    panel.position.set(0,6.036,-1.72);group.add(panel);
    for(const dx of [-1,1]){
      box(steel,dx*15.01,5.967,-1.72,.096,.076,36.85);
      box(ink,dx*15.97,5.74,-1.72,.51,.13,39,.055);
    }
    const polyimide=new T.MeshStandardMaterial({color:0xb36713,metalness:.28,roughness:.29,vertexColors:true});
    box(polyimide,0,5.78,21.72,15.8,.15,2.74);
    for(const side of [-1,1]){
      box(steel,side*16.47,5.44,0,.25,.14,46.73,.05);
      box(ochre,side*7.99,5.82,21.48,.48,.19,3.72,.075);
    }
    for(let i=0;i<48;i++)box(gold,(i-23.5)*.32,5.88,21.76,.12,.048,2.49);
    box(ink,0,5.97,19.46,24,.2,2.57,.09);
    box(black,0,1.94,-15,3.6,1.2,6.4,.14);
    for(let i=0;i<3;i++)box(tin,-2.4,2.24,-17+i*2,1.4,.52,.8);
    box(tin,2.49,2.25,-15,1.6,.5,3.6);
    for(let i=0;i<4;i++){
      box(tin,5,2.27,-18+i*2,2.5,.5,1.1);
      box(ochre,5,2.11,-18+i*2,1.52,.78,1.1,.1);
    }
  }else if(pca){
    block(0,-8.7,2,2);chip(0,1,14,'PCA9685',5.3);
    cap(-20,-7.3,4.02,12.4);lamp(-11,-8);smd(-11,-10.5,black,2.8,1.18,'102');
    for(let i=0;i<6;i++){
      const z=(i-2.5)*2.54;
      box(black,-29.45,3,z,2.54,2.54,2.5,.2);
      box(tin,-33.08,3,z,7.65,.64,.64,.04);
      add(tin,new T.CylinderGeometry(.215,.44,.32,4).rotateY(Math.PI/4).rotateZ(Math.PI/2).translate(-37.04,3,z));
      joint(-29.45,bottom,z,true);
      for(const dz of [-.63,.63])box(tin,8.5+i*2.7,1.75,-9.35+dz,1.93,.26,1,.11,1.68);
      const bridge=new T.Mesh(new T.SphereGeometry(1,14,8),solder.clone());
      bridge.material.vertexColors=false;
      bridge.scale.set(.77,.42,1.02);
      bridge.position.set(8.5+i*2.7,1.87,-9.35);
      bridge.name='Address A'+i;bridge.visible=false;group.add(bridge);
      smd(8.5+i*2.7,-6.12,black,1.58,2.54);
    }
    for(let n=0;n<16;n++){
      const x=channelX(n);
      for(const [i,m] of [yellow,red,black].entries())post(x,5.8+i*2.54,m);
      smd(x+Math.sign(x)*1.35,.5,black,1.45,3.03);
    }
    // Print the resistor codes as two shared rows, keeping draw calls low.
    print(0,top+.675,0,54,16,c=>{
      for(let i=0;i<6;i++)lettering(c,'103',8.5+i*2.7,-6.12,.67,1.43,'#cec8b7',Math.PI/2);
      for(let n=0;n<16;n++){
        const x=channelX(n);
        lettering(c,'221',x+Math.sign(x)*1.35,.5,.7,1.63,'#cec8b7',Math.PI/2);
      }
    });
  }else if(boost){
    cap(0,-16.39,4,8.65,['220','35V','SYK']);
    cap(0,16.39,4,8.65,['100','50V','SYK']);
    for(const s of [-1,1])for(const end of [-1,1]){
      box(solder,s*4.24,top+.13,end*16.39,1.16,.26,1.92,.11,1.55);
      box(tin,s*4.12,top+.24,end*16.39,.85,.18,1.35,.07);
    }

    // Shielded 33 µH inductor. The central ferrite slug sits in a shiny
    // moulded collar, with four pockets of dark potting compound.
    const ferrite=black.clone();ferrite.color.set(0x54535a);ferrite.roughness=.87;ferrite.bumpScale=.48;
    const resin=ink.clone();resin.color.set(0x161419);resin.roughness=.27;
    const ix=-3.4,iz=-5.58;
    for(const side of [-1,1]){
      box(solder,ix,top+.18,iz+side*5.45,7.26,.35,1.77,.14,1.61);
      box(steel,ix,top+.48,iz+side*5.92,5.07,.87,.59,.13);
    }
    const casing=new T.Shape();
    casing.moveTo(-4.78,-6.02);casing.lineTo(4.78,-6.02);
    casing.quadraticCurveTo(6.02,-6.02,6.02,-4.78);casing.lineTo(6.02,4.78);
    casing.quadraticCurveTo(6.02,6.02,4.78,6.02);casing.lineTo(-4.78,6.02);
    casing.quadraticCurveTo(-6.02,6.02,-6.02,4.78);casing.lineTo(-6.02,-4.78);
    casing.quadraticCurveTo(-6.02,-6.02,-4.78,-6.02);
    const well=new T.Path();well.absarc(0,0,5.6,0,2*Math.PI,false);casing.holes.push(well);
    const collar=new T.ExtrudeGeometry(casing,{depth:6.4,bevelSize:.16,bevelThickness:.18,bevelSegments:3,curveSegments:24});
    add(black,collar.rotateX(-Math.PI/2).translate(ix,top+.46,iz));
    round(resin,ix,top+3.48,iz,5.57,6.78);
    for(const a of [-1,1])for(const b of [-1,1]){
      add(resin,new T.SphereGeometry(.97,20,10).scale(1,.21,1).translate(ix+4.61*a,top+7.01,iz+4.61*b));
    }
    add(ferrite,turned([[5.03,6.69],[5.08,6.98],[5.02,7.12],[4.87,7.19],[0,7.19]],52).translate(ix,top,iz));
    print(ix,top+7.21,iz,9,6,c=>lettering(c,'330',0,0,2.56,5.31,'#211e23',Math.PI));

    // TO-263-5 package with an exposed drain tab and formed gull-wing leads.
    const cx=-3.8,cz=6.68;
    box(solder,-5.28,top+.12,cz,9.14,.24,10.29,.12,1.55);
    box(tin,-5.1,top+.5,cz,9.05,.78,9.85,.13);
    box(black,cx,top+2.37,cz,8.76,4.36,10.03,.27);
    round(ink,cx+3.31,top+4.56,cz-3.97,.39,.025);
    print(cx,top+4.57,cz,8.48,9.88,c=>{
      for(const [i,s] of ['XLSEMI','XL6009E1','2417R'].entries())
        lettering(c,s,(1-i)*1.59,0,1.32,6.6,'#aaa59c',Math.PI/2);
    });
    const lead=new T.Shape();
    lead.moveTo(0,2.77);lead.lineTo(.76,2.77);lead.quadraticCurveTo(1.45,2.77,1.69,2.13);
    lead.lineTo(2.13,.92);lead.quadraticCurveTo(2.21,.63,2.59,.63);lead.lineTo(3.95,.63);
    lead.lineTo(3.95,.19);lead.lineTo(2.57,.19);lead.quadraticCurveTo(1.96,.19,1.73,.75);
    lead.lineTo(1.26,2);lead.quadraticCurveTo(1.14,2.33,.73,2.33);lead.lineTo(0,2.33);lead.closePath();
    const leg=new T.ExtrudeGeometry(lead,{depth:.74,bevelThickness:.047,bevelSize:.04,bevelSegments:2,curveSegments:5});
    for(let i=-2;i<=2;i++){
      const z=cz+i*1.7;
      box(solder,3.34,top+.16,z,2.54,.32,1.14,.14,1.51);
      add(tin,leg.clone().translate(.45,top,z-.37),1.66);
    }

    // Blue 3296W trimmer. The slotted adjuster has its own pivot for picking.
    const tx=6.54,tz=-4.62;
    const blue=terminal.clone();blue.color.set(0x166ccb);blue.roughness=.48;
    for(let i=-1;i<=1;i++)box(tin,tx+i%2*1.26,top+.4,tz+i*2.54,.52,.86,.52,.05);
    box(blue,tx,top+5.21,tz,4.84,9.86,9.61,.29);
    box(blue,tx,top+1.02,tz,5.01,.9,9.72,.14,.85);
    for(const s of [-1,1])for(const dz of [-4.36,4.36])
      box(blue,tx+s*2.38,top+5.47,tz+dz,.27,8.94,.43,.09);
    print(tx,top+10.158,tz+1.13,4.62,6.35,c=>{
      lettering(c,'W 103',.73,0,1.3,4.94,'#102c55',Math.PI/2);
      lettering(c,'6009',-.66,0,1.22,4.66,'#102c55',Math.PI/2);
    });
    const sz=tz-3.28;
    round(ink,tx,top+10.15,sz,1.19,.055);
    round(gold,tx,top+10.68,sz,.87,1.05);
    const screw=new T.Group();screw.position.set(tx,top+11.31,sz);screw.name='VrefScrew';
    const half=new T.Shape();
    const gap=.174,angle=Math.asin(gap/1.01);
    half.absarc(0,0,1.01,angle,Math.PI-angle,false);half.closePath();
    const head=new T.ExtrudeGeometry(half,{depth:.48,bevelThickness:.047,bevelSize:.042,bevelSegments:2,curveSegments:16});
    for(const side of [-1,1]){
      const cut=head.clone().rotateX(-Math.PI/2).rotateY(side<0?Math.PI:0).translate(0,-.24,0);
      screw.add(new T.Mesh(shade(cut,-2,1.73),gold));
    }
    group.add(screw);

    smd(5.39,1.88,black,1.12,2.11,'102');
    smd(7.75,1.88,ochre,1.15,2.11);
    smd(6.51,12.96,ochre,2.25,1.09);
    smd(7.86,8.44,black,2.61,5.25);
    box(black,7.86,top+1.16,8.44,2.75,2.02,4.32,.26);
    box(steel,7.86,top+2.18,9.75,2.32,.045,.53,.02);
    print(7.86,top+2.2,8.16,2.4,2.57,c=>lettering(c,'SS34',0,0,.71,2.14,'#8c8983',Math.PI/2));
  }else{
    block(-10,17.5,3,0);block(-17.5,4,2,-1);block(17.5,4,2,1);
    cap(-8.91,7,3.73,10);cap(8.91,7,3.73,10);lamp(16,13);
    for(const side of [-1,1])for(let i=0;i<4;i++){
      const x=16.75*side,z=-13.92+i*2.91;
      smd(x,z,black,5.35,2.09);
      box(black,x,top+.88,z,3.73,.99,2.07,.18);
      box(steel,x+(i%2?.99:-.99),top+1.393,z,.39,.044,1.83);
    }
    // Extruded black-anodized fins, metal tab and pan-head mounting screw.
    box(enamel,0,15.1,-8,22,27,2,.19);
    for(let i=0;i<4;i++){
      const x=(i-1.5)*4.3;
      box(enamel,x,15.1,-13.81,1.1,27,9.93,.12);
      box(black,x,28.606,-13.81,.91,.024,9.57);
    }
    box(steel,0,16.15,-6.36,19.5,19.8,1.28,.34,1.51);
    for(const side of [-1,1]){
      box(enamel,side*10.88,15.1,-12.55,.56,27,9.95,.09);
      box(steel,side*10.89,28.58,-12.55,.13,.07,9.85);
    }
    box(black,0,12.33,-4.18,20.38,11.05,3.26,.42);
    for(const s of [-1,1])add(ink,new T.CylinderGeometry(.81,.78,.04,28).rotateX(Math.PI/2).translate(s*8.11,12.56,-2.544));
    const face=print(0,12.3,-2.51,19,9,c=>{
      lettering(c,'ST    L298N',0,-2.1,1.63,12,'#aaa493');lettering(c,'CZ01508',0,0,1.21,10,'#9a9381');lettering(c,'VW CZ  MAR',0,1.95,1.17,12,'#988f81');
    });
    face.rotation.x=0;
    add(steel,turned([[2.8,0],[2.84,.22],[2.65,.39],[0,.39]]).rotateX(Math.PI/2).translate(0,22.1,-5.75));
    add(tin,turned([[2.26,0],[2.42,.21],[2.37,.67],[2.2,.95],[1.93,1.16],[1.47,1.33],[.89,1.36],[.75,1.11],[.46,.65],[0,.61]]).rotateX(Math.PI/2).translate(0,22.1,-5.36));
    for(const a of [.4,1.97]){
      add(ink,new T.BoxGeometry(3.04,.64,.18).rotateZ(a).translate(0,22.1,-4.087));
      add(steel,new T.BoxGeometry(2.94,.18,.08).translate(0,.29,0).rotateZ(a).translate(0,22.1,-3.977));
    }
    for(let i=0;i<15;i++){
      const x=(i-7)*1.27,z=i%2?1.72:-1.24;
      const path=new T.Shape();
      path.moveTo(-4.24,7.02);path.lineTo(-4.24,5.06);path.quadraticCurveTo(-4.24,4.04,-3.25,4.04);
      path.lineTo(z-.86,4.04);path.quadraticCurveTo(z-.22,4.04,z-.22,3.39);
      path.lineTo(z-.22,1.72);path.lineTo(z+.22,1.72);path.lineTo(z+.22,3.39);
      path.quadraticCurveTo(z+.22,4.48,z-.86,4.48);path.lineTo(-3.25,4.48);
      path.quadraticCurveTo(-3.8,4.48,-3.8,5.06);path.lineTo(-3.8,7.02);
      add(tin,new T.ExtrudeGeometry(path,{depth:.6,bevelSize:.045,bevelThickness:.06,bevelSegments:1,curveSegments:5}).rotateY(-Math.PI/2).translate(x+.3,0,0));
      joint(x,top,z);
    }
    box(black,0,2.64,8.6,5.9,2.04,6.2,.22);
    box(tin,0,2.05,5.13,4.43,.88,2,.13);
    for(let i=0;i<3;i++)box(tin,(i-1)*2,2,12.51,.9,.65,2.27,.09);
    print(0,3.67,8.6,5,5,c=>lettering(c,'78M05',0,0,1.05,4.3,'#938e80'));
    smd(4.67,12.87,ochre);smd(8.25,13,black,2.88,1.29,'102');
    for(let i=0;i<6;i++)post(3+i*2.54,18.7,black);
    for(const [name,x,z] of [['enableA',3,18.7],['enableB',15.7,18.7],['regulator',-12.08,-7.1]] as const){
      if(name==='regulator')post(x,z,black);
      post(x,z-2.54,black);
      const jumper=new T.Group();jumper.name=name;jumper.position.set(x,7.35,z-1.27);
      const shell=black.clone(),clip=tin.clone();shell.vertexColors=clip.vertexColors=false;
      for(const dir of [-1,1]){
        const wall=new T.Mesh(new RoundedBoxGeometry(.42,6.4,5,1,.083),shell);
        wall.position.x=dir*.99;jumper.add(wall);
        const end=new T.Mesh(new RoundedBoxGeometry(1.74,6.4,.51,1,.09),shell);
        end.position.z=dir*2.21;jumper.add(end);
      }
      const spring=new T.Mesh(new RoundedBoxGeometry(1.48,5.73,3.8,1,.23),clip);
      spring.position.y=-.25;jumper.add(spring);
      const bar=new T.Mesh(new T.BoxGeometry(1.87,1,.68),shell);bar.position.y=2.66;jumper.add(bar);
      group.add(jumper);
    }
  }
  for(const [material,geometries] of batches){
    const mesh=new T.Mesh(mergeGeometries(geometries),material);
    mesh.receiveShadow=true;group.add(mesh);
  }
  return group;
}

export function tftSurface(group:T.Group){
  group.getObjectByName('TFT pixels')?.removeFromParent();
  const pixels=new Uint8Array(128*160*4);
  const texture=new T.DataTexture(pixels,128,160);
  texture.colorSpace=T.SRGBColorSpace;texture.flipY=true;
  const mesh=new T.Mesh(new T.PlaneGeometry(28.03,35.04),new T.MeshBasicMaterial({map:texture,toneMapped:false}));
  mesh.name='TFT pixels';mesh.rotation.x=-Math.PI/2;mesh.position.set(0,6.102,-1.72);group.add(mesh);
  mesh.visible=false;
  let previous=-1;
  return (power:boolean,frame?:LcdFrame)=>{
    const image=power&&frame?.tft;
    const stamp=image?frame!.writes:-2;
    mesh.visible=!!image;
    if(previous===stamp)return false;
    previous=stamp;
    for(let n=0;n<128*160;n++){
      const v=image?image.pixels[n]^(image.inverse?65535:0):0;
      pixels[4*n]=image?(v>>11)*255/31:5;
      pixels[4*n+1]=image?((v>>5)&63)*255/63:7;
      pixels[4*n+2]=image?(v&31)*255/31:12;
      pixels[4*n+3]=255;
    }
    texture.needsUpdate=true;
    return true;
  };
}
