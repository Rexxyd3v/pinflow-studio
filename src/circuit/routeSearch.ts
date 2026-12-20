type XY={x:number;z:number};
type Node={x:number;z:number;g:number;f:number;prev?:Node};
export function routeSearch(start:XY,end:XY,cost:(p:XY)=>number):XY[]|undefined {
  const step=4,to=(p:XY)=>({x:Math.round(p.x/step),z:Math.round(p.z/step)});
  const a=to(start),b=to(end),heap:Node[]=[],best=new Map<string,number>();
  const key=(p:XY)=>p.x+','+p.z;
  const push=(node:Node)=>{
    heap.push(node);let i=heap.length-1;
    while(i){const j=(i-1)>>1;if(heap[j].f<=node.f)break;heap[i]=heap[j];i=j;}
    heap[i]=node;
  };
  const pop=()=>{
    const first=heap[0],last=heap.pop()!;
    if(heap.length){let i=0;
      while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].f<heap[j].f)j++;if(heap[j].f>=last.f)break;heap[i]=heap[j];i=j;}
      heap[i]=last;
    }return first;
  };
  const h=(p:XY)=>(Math.abs(p.x-b.x)+Math.abs(p.z-b.z))*step;
  push({...a,g:0,f:h(a)});best.set(key(a),0);
  for(let count=0;heap.length&&count<4500;count++){
    const n=pop();
    if(n.g!==best.get(key(n)))continue;
    if(n.x===b.x&&n.z===b.z){
      const path:XY[]=[];let p:Node|undefined=n;
      while(p){path.push({x:p.x*step,z:p.z*step});p=p.prev;}
      path.reverse();
      const result=[start];
      for(let i=1;i<path.length-1;i++){
        const u=path[i-1],v=path[i],w=path[i+1];
        if((v.x-u.x)*(w.z-v.z)!==(v.z-u.z)*(w.x-v.x))result.push(v);
      }
      result.push(end);return result;
    }
    for(const [x,z] of [[n.x+1,n.z],[n.x-1,n.z],[n.x,n.z+1],[n.x,n.z-1]]){
      // Limit detours relative to the wire, wherever the circuit is placed.
      if(x<Math.min(a.x,b.x)-40||x>Math.max(a.x,b.x)+40||
         z<Math.min(a.z,b.z)-40||z>Math.max(a.z,b.z)+40)continue;
      const point={x:x*step,z:z*step};
      const bend=n.prev&&((n.x-n.prev.x)!==(x-n.x)||(n.z-n.prev.z)!==(z-n.z))?2:0;
      const g=n.g+step+cost(point)+bend,id=x+','+z;
      if(g>=(best.get(id)??Infinity))continue;
      best.set(id,g);push({x,z,g,f:g+h({x,z}),prev:n});
    }
  }
}

