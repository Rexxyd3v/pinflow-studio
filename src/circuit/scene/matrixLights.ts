import * as T from 'three';

// LED centres in the UNO R4 WiFi CAD, in millimetres in the lens mesh.
const x0=34.4622,z0=-26.5305,pitch=2.1;
const cols=12,rows=8;
export function matrixLights(lens:T.Mesh<T.BufferGeometry,T.Material>){
  const opticalName='Matrix light spill';
  // A duplicated board receives its own frame and a fresh glow buffer.
  lens.getObjectByName(opticalName)?.removeFromParent();
  const pos=lens.geometry.getAttribute('position');
  const cells=new Uint8Array(pos.count);
  const local=new Float32Array(pos.count*2);
  const active=new T.BufferAttribute(new Float32Array(pos.count),1);
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i)-x0,z=pos.getZ(i)-z0;
    const col=Math.round(x/pitch),row=Math.round(z/pitch);
    cells[i]=row*cols+col;
    // Packages are mounted at 45 degrees to the grid.
    local[2*i]=(x-col*pitch-z+row*pitch)*Math.SQRT1_2;
    local[2*i+1]=(x-col*pitch+z-row*pitch)*Math.SQRT1_2;
  }
  lens.geometry.setAttribute('dieXY',new T.BufferAttribute(local,2));
  lens.geometry.setAttribute('lit',active);
  const resin=new T.MeshStandardMaterial({name:'Matrix optics',color:0xe4dcca,roughness:.26,metalness:.03});
  lens.material=resin;
  resin.onBeforeCompile=shader=>{
    const varying='varying vec2 vDie; varying float vOn;\n';
    shader.vertexShader='attribute vec2 dieXY; attribute float lit;\n'+varying+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\nvDie=dieXY; vOn=lit;');
    shader.fragmentShader=varying+shader.fragmentShader.replace('#include <tonemapping_fragment>',`
      #include <tonemapping_fragment>
      // The small emitting die sits below a warm, clear moulded window.
      vec2 uv=vDie/vec2(.445,.355);
      float d=dot(uv,uv);
      float die=exp(-5.2*d);
      vec3 off=gl_FragColor.rgb*(1.-.13*die-.14*smoothstep(.64,1.35,d));
      vec3 glow=vec3(1.,.008,.002)+vec3(0.,.105,.025)*exp(-1.8*d)
                +vec3(0.,.71,.47)*die;
      gl_FragColor.rgb=mix(off,glow,vOn);
    `);
  };

  // One transparent pass for the entire board. Only draw active cells.
  // Project a soft optical halo towards the viewer and a narrower red
  // reflection onto the package. Keep depth testing for wires and shields.
  const buffer=new T.BufferGeometry();
  const centres=new T.BufferAttribute(new Float32Array(cols*rows*12),3);
  const corners=new Float32Array(cols*rows*8),indices=[];
  for(let i=0;i<cols*rows;i++){
    corners.set([-1,-1,1,-1,1,1,-1,1],8*i);
    const n=i*4;
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  buffer.setIndex(indices);
  buffer.setAttribute('position',centres);
  buffer.setAttribute('uv',new T.BufferAttribute(corners,2));
  const glow=new T.Mesh(buffer,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,
    vertexShader:`
      varying vec2 vOffset;
      varying float vFacing;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        vFacing=smoothstep(.0,.55,normalize(modelViewMatrix[1].xyz).z);
        vOffset=uv;
        p.xy+=uv*2.55*length(modelViewMatrix[0].xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 vOffset;
      varying float vFacing;
      void main(){
        float d=dot(vOffset,vOffset);
        float spill=.6*exp(-18.*d)+.22*exp(-4.6*d);
        gl_FragColor=vec4(1.,.045,.012,spill*vFacing*(1.-smoothstep(.72,1.,d)));
      }`
  }));
  glow.name=opticalName;
  glow.frustumCulled=false;
  glow.raycast=()=>{};
  glow.renderOrder=4;
  glow.visible=false;
  lens.add(glow);
  const bits=new Uint8Array(cols*rows);
  let previous:string|undefined;
  return (frame:string)=>{
    if(frame===previous)return false;
    previous=frame;
    let count=0;
    for(let i=0;i<bits.length;i++){
      bits[i]=(parseInt(frame[i>>2]??'0',16)>>(3-(i%4)))&1;
      if(!bits[i])continue;
      const x=x0+(i%cols)*pitch,z=z0+Math.floor(i/cols)*pitch;
      for(let k=0;k<4;k++)centres.setXYZ(count*4+k,x,.83,z);
      count++;
    }
    for(let i=0;i<cells.length;i++)active.setX(i,bits[cells[i]]);
    active.needsUpdate=true;
    centres.needsUpdate=true;
    buffer.setDrawRange(0,count*6);
    glow.visible=count>0;
    return true;
  };
}
