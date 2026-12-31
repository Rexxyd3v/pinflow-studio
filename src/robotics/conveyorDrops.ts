import R from '@dimforge/rapier3d-compat';
import {belt,carton,type BeltDrive,type BeltLoad} from './conveyor.ts';

// Use decimetres inside the solver for small contact tolerances on a desktop scene.
// The scene uses millimetres and locates each carton at its bottom face.
const unit=100,dt=1/180;
const half=carton.height/2;
export type DropSurface={x:number;z:number;top:number;w:number;d:number};
let ready:Promise<void>|undefined;
export async function createDrops(){
  await (ready??=R.init());
  const world=new R.World({x:0,y:-9810/unit,z:0});
  world.timestep=dt;
  world.numSolverIterations=8;
  const falling=new Map<BeltLoad,R.RigidBody>();
  const fixed:R.Collider[]=[];
  let remainder=0;
  const mat=R.ColliderDesc.cuboid(1000,1,1000).setTranslation(0,-1,0);
  world.createCollider(mat.setFriction(.68).setRestitution(.08));

  function surface(shape:R.ColliderDesc,x:number,y:number,z:number,smooth=false){
    shape.setTranslation(x/unit,y/unit,z/unit);
    if(smooth)shape.setFriction(0).setFrictionCombineRule(R.CoefficientCombineRule.Min);
    fixed.push(world.createCollider(shape));
  }
  function configure(drives:Iterable<BeltDrive>,obstacles:DropSurface[]){
    for(const c of fixed)world.removeCollider(c,false);
    fixed.length=0;
    for(const d of drives){
      const angle=d.turn*Math.PI/2,c=Math.round(Math.cos(angle)),s=Math.round(Math.sin(angle));
      const cy=Math.cos(angle/2),sy=Math.sin(angle/2),h=Math.SQRT1_2;
      const place=(shape:R.ColliderDesc,x:number,y:number,z:number,smooth=false)=>
        surface(shape,d.x+c*x-s*z,y,d.z+s*x+c*z,smooth);
      const box=(w:number,height:number,depth:number)=>R.ColliderDesc.cuboid(w/unit,height/unit,depth/unit)
        .setRotation({x:0,y:-sy,z:0,w:cy});
      // Momentum carries the box across the rounded edge. Gravity and contact
      // forces determine when it tips and which face reaches the floor.
      place(box(belt.axis,belt.radius,belt.halfWidth),0,d.top-belt.radius,0,true);
      for(const sign of [-1,1]){
        const drum=R.ColliderDesc.cylinder(belt.halfWidth/unit,belt.radius/unit)
          .setRotation({x:cy*h,y:-sy*h,z:sy*h,w:cy*h});
        place(drum,sign*belt.axis,d.top-belt.radius,0,true);
        place(box(150,11.5,4.5),0,46.5,38*sign);
      }
      place(box(14,12,24),belt.axis,d.top-belt.radius,69);
    }
    for(const {x,z,top,w,d} of obstacles){
      if(top>0&&w>0&&d>0)surface(R.ColliderDesc.cuboid(w/unit,top/(2*unit),d/unit),x,top/2,z);
    }
  }
  // A small clearance keeps face contact from registering as penetration.
  const probe=new R.Cuboid((carton.length/2-.2)/unit,(half-.2)/unit,(carton.width/2-.2)/unit);
  function blocked(load:BeltLoad,dx:number,dz:number){
    if(!falling.size)return false;
    const at={x:(load.x+dx)/unit,y:(load.y+half)/unit,z:(load.z+dz)/unit};
    const q={x:0,y:Math.sin(load.yaw/2),z:0,w:Math.cos(load.yaw/2)};
    return world.intersectionWithShape(at,q,probe,R.QueryFilterFlags.ONLY_DYNAMIC)!=null;
  }
  function release(load:BeltLoad,vx:number,vz:number){
    const rotation={x:0,y:Math.sin(load.yaw/2),z:0,w:Math.cos(load.yaw/2)};
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(load.x/unit,(load.y+half)/unit,load.z/unit)
      .setRotation(rotation).setLinvel(vx/unit,0,vz/unit)
      .setAngularDamping(.55).setCcdEnabled(true));
    const shape=R.ColliderDesc.cuboid(carton.length/(2*unit),half/unit,carton.width/(2*unit));
    world.createCollider(shape.setMass((load.massGrams??25)/1000).setFriction(.56).setRestitution(.09),body);
    load.rotation=rotation;
    falling.set(load,body);
  }
  function remove(load:BeltLoad,body:R.RigidBody){
    world.removeRigidBody(body);
    falling.delete(load);
    delete load.rotation;
  }
  function reset(){
    for(const [load,body] of falling)remove(load,body);
    remainder=0;
  }
  function step(loads:BeltLoad[],seconds:number){
    if(!falling.size||seconds<=0)return false;
    let awake=false;
    for(const [q,body] of falling){
      if(!loads.includes(q))remove(q,body);
      else{
        const mass=(q.massGrams??25)/1000;
        if(Math.abs(body.mass()-mass)>1e-6){
          body.collider(0).setMass(mass);
          body.recomputeMassPropertiesFromColliders();
          body.wakeUp();
        }
        if(!body.isSleeping())awake=true;
      }
    }
    if(!awake)return false;
    remainder+=Math.min(seconds,.1);
    while(remainder>=dt){world.step();remainder-=dt}
    for(const [load,body] of falling){
      const pos=body.translation(),q=body.rotation();
      load.rotation=q;
      // Subtract the rotated local up vector times the half-height.
      load.x=pos.x*unit-half*2*(q.x*q.y-q.z*q.w);
      load.y=pos.y*unit-half*(1-2*(q.x*q.x+q.z*q.z));
      load.z=pos.z*unit-half*2*(q.y*q.z+q.x*q.w);
    }
    return true;
  }
  return {configure,blocked,release,step,reset,dispose(){reset();world.free()}};
}
export type ConveyorDrops=Awaited<ReturnType<typeof createDrops>>;
