export function column(i:number):string{
  return (i>=26?column(Math.floor(i/26)-1):'')+String.fromCharCode(65+i%26);
}
export function cellText(v:unknown){
  return v instanceof Date?v.toISOString().replace('T',' ').replace(/(?:\.000)?Z$/,''):String(v??'');
}
export function encodeRows(rows:string[][],sep=','){
  return rows.map(row=>row.map(v=>v.includes(sep)||/["\r\n]/.test(v)||v===''&&row.length===1?
    '"'+v.replaceAll('"','""')+'"':v).join(sep)).join('\r\n');
}
function address(token:string){
  const match=/^([A-Z]+)([1-9]\d*)$/.exec(token);
  if(!match)throw Error('#REF!');
  const x=[...match[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
  const y=Number(match[2])-1;
  if(x>=16384||y>=1048576)throw Error('#REF!');
  return {x,y};
}
// Deliberately small grammar. Uploaded expressions never run as JavaScript.
export function calculator(rows:string[][]){
  const cache=new Map<string,number>();
  const stack=new Set<string>();
  function compute(x:number,y:number):number{
    const value=rows[y]?.[x]??'';
    if(!value.startsWith('='))return Number(value);
    const key=x+','+y;
    const memo=cache.get(key);
    if(memo!==undefined)return memo;
    if(stack.has(key))throw Error('#CYCLE!');
    if(value.length>512||stack.size>=50)throw Error('#LIMIT!');
    stack.add(key);
    try{
      const tokens=value.slice(1).toUpperCase().match(/[A-Z]+[0-9]*|\d+(?:\.\d*)?|\.\d+|[^\s]/g)??[];
      let i=0;
      function expect(c:string){if(tokens[i++]!==c)throw Error('#VALUE!');}
      function primary():number{
        const t=tokens[i++];
        if(!t)throw Error('#VALUE!');
        if(t==='('){const n=expr();expect(')');return n;}
        if(t==='-'||t==='+')return (t==='-'?-1:1)*primary();
        if(/^[.\d]/.test(t))return Number(t);
        if(/^(SUM|AVERAGE|AVG|MIN|MAX|COUNT)$/.test(t)){
          expect('(');
          const a=address(tokens[i++]);
          let b=a;
          if(tokens[i]===':'){i++;b=address(tokens[i++]);}
          expect(')');
          if(b.x<a.x||b.y<a.y||(b.x-a.x+1)*(b.y-a.y+1)>100000)throw Error('#RANGE!');
          let count=0,sum=0,min=Infinity,max=-Infinity;
          for(let r=a.y;r<=b.y;r++)for(let c=a.x;c<=b.x;c++){
            if(!rows[r]?.[c]?.trim())continue;
            const n=compute(c,r);
            if(!Number.isFinite(n))continue;
            sum+=n;count++;min=Math.min(n,min);max=Math.max(n,max);
          }
          if(!count&&(t==='AVG'||t==='AVERAGE'))throw Error('#DIV/0!');
          if(!count)return 0;
          return t==='COUNT'?count:t==='SUM'?sum:t==='MIN'?min:t==='MAX'?max:sum/count;
        }
        const ref=address(t);
        return compute(ref.x,ref.y);
      }
      function term(){
        let n=primary();
        while(tokens[i]==='*'||tokens[i]==='/'){
          const op=tokens[i++],b=primary();
          if(op==='/'&&b===0)throw Error('#DIV/0!');
          n=op==='*'?n*b:n/b;
        }
        return n;
      }
      function expr(){
        let n=term();
        while(tokens[i]==='+'||tokens[i]==='-')n+=tokens[i++]==='+'?term():-term();
        return n;
      }
      const n=expr();
      if(i!==tokens.length||!Number.isFinite(n))throw Error('#VALUE!');
      cache.set(key,n);
      return n;
    }finally{stack.delete(key);}
  }
  return (x:number,y:number)=>{
    const v=rows[y]?.[x]??'';
    if(!v.startsWith('='))return v;
    try{return String(compute(x,y));}catch(error){return error instanceof Error?error.message:'#VALUE!';}
  };
}
