import * as T from 'three';
import {kindOf,lift,saucerCapacity,worldPoint,type Layout} from '../bench.ts';
import {waterSpot} from '../water.ts';
import {pumpOutlet} from '../irrigation.ts';

// A shallow, uneven film. Keep the mat visible beneath it. Reflections use
// the room environment and light direction rather than a fixed blue tint.
function wetPatch(){
  const time={value:0},impact={value:0},seed={value:0};
  const material=new T.MeshStandardMaterial({color:0x0d2323,roughness:.18,
    transparent:true,depthWrite:false,envMapIntensity:1.15});
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{waterTime:time,impact,seed});
    s.vertexShader='varying vec2 spot;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nspot=position.xy;');
    s.fragmentShader=`varying vec2 spot;
      uniform float waterTime,impact,seed;
      float blob(vec2 p,vec2 centre,vec2 r){
        return (length((p-centre)/r)-1.)*min(r.x,r.y);
      }
      float joinWater(float a,float b,float k){
        float h=max(k-abs(a-b),0.)/k;
        return min(a,b)-h*h*k*.25;
      }
      `+s.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 p=spot;
        vec2 q=spot*8.+seed;
        p+=.025*vec2(sin(q.y+sin(q.x)),cos(q.x+sin(q.y*.66)));
        float d=blob(p,vec2(-.095,.035),vec2(.58,.68));
        d=joinWater(d,blob(p,vec2(.41,-.21),vec2(.38,.44)),.18);
        d=joinWater(d,blob(p,vec2(-.55,-.24),vec2(.29,.31)),.14);
        d=joinWater(d,blob(p,vec2(.33,.43),vec2(.27,.15)),.095);
        d+=.007*sin(q.x*2.7)*cos(q.y*3.8);
        d=min(d,length(spot-vec2(.58,.35))-.035);
        d=min(d,length(spot-vec2(-.7,.32))-.056);
        d=min(d,length(spot-vec2(-.62,.44))-.024);
        d=min(d,length(spot-vec2(.3,-.76))-.043);
        float aa=max(.004,fwidth(d));
        float rim=1.-smoothstep(.002,aa+.018,abs(d+.01));
        float mask=1.-smoothstep(-aa,aa,d);
        float dist=length(p*vec2(1.,.79));
        // Broken, overlapping capillary waves at the landing point.
        float first=sin(dist*47.-waterTime*13.+sin(q.x*.94));
        float secondary=cos(length(p+vec2(.08,-.06))*58.-waterTime*17.);
        float waves=(first*.57+secondary*.43)*exp(-dist*4.6)*impact;
        float slope=.04*sin(q.y*.53+q.x*.71)+.18*waves;
        vec2 tilt=vec2(dFdx(d),dFdy(d))/aa;
        normal=normalize(normal+vec3(.45*rim*tilt+vec2(slope,slope*.36),0.));
        diffuseColor.a*=mask*(.49+.29*rim);
      `).replace('#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
          float glint=pow(max(0.,dot(tilt,vec2(.55,.835))),3.)*rim;
          float light=pow(max(0.,1.-abs(p.x*.47+p.y*.8+slope-.28)),12.);
          outgoingLight+=directionalLights[0].color*(.36*glint+.038*light+.10*max(0.,waves));
        #endif
        #include <opaque_fragment>`);
  };
  const pool=new T.Mesh(new T.PlaneGeometry(2,2),material);
  pool.rotation.x=-Math.PI/2;
  pool.raycast=()=>{};
  return {pool,time,impact,seed};
}

// The water clings to the lip, then breaks into short falling beads. The
// reservoir lip and the much lower saucer lip have different local profiles.
function lipFlow(){
  const group=new T.Group();
  const water=new T.MeshPhysicalMaterial({color:0x83b3ba,roughness:.12,ior:1.333,
    clearcoat:.75,transparent:true,depthWrite:false,opacity:.53});
  const arc=new T.CatmullRomCurve3([
    new T.Vector3(-.5,-.16,-6.6),new T.Vector3(0,.51,-4.5),
    new T.Vector3(.17,.08,-3.3),new T.Vector3(.05,-1.02,-2.76),
    new T.Vector3(-.36,-3.34,-2.35)
  ]);
  const lip=new T.Mesh(new T.TubeGeometry(arc,16,.85,12),water);
  const drops=new T.InstancedMesh(new T.SphereGeometry(1,10,8),water,22);
  drops.frustumCulled=false;
  drops.raycast=lip.raycast=()=>{};
  group.add(lip,drops);
  const dot=new T.Object3D();
  function animate(t:number,shrink:number){
    const height=lip.position.y;
    lip.scale.x=shrink*(1.75+.25*Math.sin(t*17));
    for(let i=0;i<drops.count;i++){
      const splash=i>=16;
      const k=(i*.618+t*(splash?4.5:3.6))%1;
      const wobble=Math.sin(3*i+11*t);
      const radius=shrink*(splash?.26:.66+.14*wobble);
      if(splash){
        dot.position.set(5*k*Math.sin(i*4),.2+k*(1-k)*9,k*4*Math.cos(i*4));
      }else{
        const u=.11+.89*k;
        dot.position.set(-.46+.53*u+wobble*u*.57,(height-2.6)*(1-u*u),-2.55+2.55*u);
      }
      dot.scale.set(radius,splash?radius:radius*(1.1+2*k),radius);
      dot.updateMatrix();drops.setMatrixAt(i,dot.matrix);
    }
    drops.instanceMatrix.needsUpdate=true;
  }
  return {group,lip,animate};
}

// A bounded history of wet footprints stays on the mat when a part moves.
export function spillLayer(scene:T.Scene){
  const patches:ReturnType<typeof create>[]=[];
  function create(){
    const patch=wetPatch(),flow=lipFlow();
    scene.add(patch.pool,flow.group);
    return {...patch,flow,ml:0,size:0,start:0,last:0,id:'',x:0,z:0,turn:0};
  }
  function add(l:Layout,id:string,ml:number,delay=0){
    const p=l.parts[id];
    if(!p||p.hidden||ml<=0)return;
    const kind=kindOf(id);
    const offset=kind==='waterBottle'?{x:46,z:0}:kind==='basil'?{x:0,z:50.25}:
      kind==='waterTank'?{x:-36,z:44.75}:waterSpot(id,p)??{x:0,z:0};
    const at=worldPoint(p,offset);
    const now=performance.now()+delay;
    let patch=patches.find(q=>q.id===id&&Math.hypot(q.pool.position.x-at.x,q.pool.position.z-at.z)<4);
    if(!patch){
      patch=patches.find(q=>!q.id);
      if(!patch&&patches.length<12){patch=create();patches.push(patch);}
      patch??=patches.reduce((a,b)=>a.last<b.last?a:b);
      patch.ml=patch.size=0;patch.id=id;patch.start=now;
      patch.seed.value=(at.x*.31+at.z*.19)%12;
      patch.pool.position.set(at.x,.085,at.z);
      patch.pool.rotation.z=patch.seed.value;
      patch.pool.visible=false;
    }
    patch.last=now;
    patch.ml=Math.min(400,patch.ml+ml);
    patch.x=p.x;patch.z=p.z;patch.turn=p.turn??0;
    const {group,lip}=patch.flow;
    group.visible=false;
    lip.position.y=kind==='basil'?lift(id,p)+13:kind==='waterTank'?lift(id,p)+55.6:0;
    group.rotation.y=-patch.turn*Math.PI/2;
    group.position.set(at.x,0,at.z);
  }
  function frame(now:number,reduced:boolean,l:Layout){
    let active=false;
    for(const q of patches){
      if(!q.id)continue;
      const age=now-q.last,p=l.parts[q.id],{group,lip}=q.flow;
      if(age>8600||!p||p.hidden){
        q.pool.visible=group.visible=false;q.id='';continue;
      }
      active=true;
      if(now<q.start)continue;
      const fade=1-T.MathUtils.smoothstep(age,3000,8600);
      const wet=1-T.MathUtils.smoothstep(age,200,610);
      const size=6+Math.sqrt(q.ml)*2.75;
      q.size=reduced?size:T.MathUtils.lerp(q.size,size,.31);
      q.pool.scale.set(q.size,q.size*.81,1);
      q.pool.visible=true;
      q.pool.material.opacity=fade;
      q.time.value=reduced?0:now/1000;
      q.impact.value=wet;
      group.visible=lip.position.y>0&&wet>0&&p.x===q.x&&p.z===q.z&&(p.turn??0)===q.turn&&
        (kindOf(q.id)!=='basil'||(p.saucerMl??0)>=saucerCapacity);
      if(group.visible)q.flow.animate(q.time.value,wet);
    }
    return active;
  }
  return {add,frame};
}

// With no hose the pump discharges back into its own reservoir.
export function openPumpJet(){
  const path=new T.QuadraticBezierCurve3(new T.Vector3(pumpOutlet.x,21,0),
    new T.Vector3(pumpOutlet.x,124,0),new T.Vector3(-41,0,8));
  const jet=new T.Mesh(new T.TubeGeometry(path,40,1.45,10),
    new T.MeshPhysicalMaterial({color:0x99c3cc,transparent:true,opacity:.58,depthWrite:false,roughness:.12,clearcoat:.88}));
  jet.visible=false;jet.renderOrder=9;jet.raycast=()=>{};
  const drops=new T.InstancedMesh(new T.SphereGeometry(.78,8,6),new T.MeshBasicMaterial({color:0xcde8f1,transparent:true,opacity:.49,depthWrite:false}),10);
  drops.frustumCulled=false;drops.raycast=()=>{};drops.renderOrder=10;
  jet.add(drops);
  const v=new T.Vector3(),mat=new T.Matrix4();
  return {jet,animate(t:number,on:boolean){
    jet.visible=on;
    if(!on)return;
    for(let i=0;i<drops.count;i++){
      path.getPointAt((i*.117+t*.93)%1,v);
      drops.setMatrixAt(i,mat.makeTranslation(v.x+Math.sin(i)*1.1,v.y,v.z+.65));
    }
    drops.instanceMatrix.needsUpdate=true;
  }};
}
