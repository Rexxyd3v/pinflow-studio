// Bounded sketch interpreter. Parse into closures, never evaluate sketch text as JS.
export type Value=number|string|Value[];
export type Task<T>=Generator<void,T,void>;
export type DeviceCall=(name:string,args:Value[])=>Task<Value>;
type Env=Map<string,Slot>[];
type Slot={type:string;value:Value};
type Expr=((env:Env)=>Task<Value>) & {size?:(env:Env)=>number;character?:boolean;variable?:string;ref?:(env:Env)=>Task<Slot>};
type Flow={action:'break'|'continue'|'return';value:Value}|undefined;
type Statement=(env:Env)=>Task<Flow>;
const types=new Set('auto void int short byte long char bool boolean uint8_t uint16_t uint32_t int8_t int16_t int32_t size_t double float String Servo LiquidCrystal_I2C'.split(' '));
const precedence=new Map(['= += -= *= /= %= |= &= ^=','||','&&','|','^','&','== !=','< > <= >=','<< >>','+ -','* / %'].flatMap((ops,i)=>ops.split(' ').map(op=>[op,i+1] as const)));
function error(msg:string):never{throw Error('ESP preview · '+msg);}
function limit(v:Value){
  if(typeof v==='string' && v.length>4096)error('String exceeds 4096 characters.');
  if(typeof v==='number'&&!Number.isFinite(v))error('Invalid numeric result.');
  return v;
}
// ESP targets use 32-bit int and pointer widths. sizeof never evaluates index expressions.
function byteWidth(t:string){
  if(['char','byte','bool','boolean','int8_t','uint8_t'].includes(t))return 1;
  if(['short','int16_t','uint16_t'].includes(t))return 2;
  if(t==='double')return 8;
  return 4;
}
function storage(s:Slot){
  let v=s.value,bytes=byteWidth(s.type);
  while(Array.isArray(v)){bytes*=v.length;v=v[0];}
  return bytes;
}
function cast(type:string,v:Value):Value{
  if(Array.isArray(v))return v;
  if(type==='String')return limit(String(v));
  if(type==='auto')return limit(v);
  const n=Number(limit(v));
  switch(type){
    case 'double':case 'float':return n;
    case 'byte':case 'char':case 'uint8_t':return n&255;
    case 'uint16_t':return n&65535;
    case 'unsigned':case 'size_t':case 'uint32_t':return n>>>0;
    case 'bool':case 'boolean':return +!!v;
    default:return n|0;
  }
}
function op(symbol:string,x:Value,y:Value):Value{
  const a=Number(x),b=Number(y);
  switch(symbol){
    case '+':return typeof x==='string'||typeof y==='string'?limit(String(x)+String(y)):a+b;
    case '-':return a-b;case '*':return a*b;case '/':return limit(a/b);case '%':return limit(a%b);
    case '|':return a|b;case '&':return a&b;case '^':return a^b;case '<<':return a<<b;case '>>':return a>>b;
    case '<':return +(x<y);case '>':return +(x>y);case '<=':return +(x<=y);case '>=':return +(x>=y);
    case '==':return +(x===y);case '!=':return +(x!==y);
    case '&&':case '||':return +!!y;
    default:return error('Unknown operator '+symbol);
  }
}

export function compileEsp(source:string,constants:Record<string,number>,call:DeviceCall){
  if(source.length>50000)error('Sketch too large.');
  const macros=new Map<string,string>();
  const tokens:string[]=[];
  const branches:{parent:boolean;matched:boolean;otherwise:boolean}[]=[];
  let active=true;
  function condition(expr:string):boolean{
    const check=/^(!?)\s*defined\s*(?:\(\s*(\w+)\s*\)|(\w+))$/.exec(expr.trim());
    if(!check)error('Expected a defined(...) board condition.');
    const id=check[2]??check[3];
    const defined=macros.has(id)||Object.hasOwn(constants,id);
    return check[1]?!defined:defined;
  }
  for(const [index,row] of source.replace(/\/\*[\s\S]*?\*\//g,' ').split(/\r?\n/).entries()){
    const directive=/^\s*#\s*(ifdef|ifndef|if|elif|else|endif)\b(.*)$/.exec(row);
    if(directive){
      const [,keyword,rest]=directive,arg=rest.split('//')[0].trim();
      if(keyword.startsWith('if')){
        const expr=keyword==='if'?arg:(keyword==='ifndef'?'!':'')+'defined('+arg+')';
        const matched:boolean=active&&condition(expr);
        branches.push({parent:active,matched,otherwise:false});
        active=matched;
      }else{
        const branch=branches.at(-1);
        if(!branch)error('Unexpected #'+keyword+' on line '+(index+1));
        if(keyword==='endif'){active=branch.parent;branches.pop();}
        else{
          if(branch.otherwise)error('Unexpected #'+keyword+' after #else.');
          branch.otherwise=keyword==='else';
          active=branch.parent&&!branch.matched&&(branch.otherwise||condition(arg));
          branch.matched ||= active;
        }
      }
      continue;
    }
    if(!active)continue;
    if(/^\s*#\s*include\s*[<"](?:Arduino|Servo|ESP32Servo|Wire|LiquidCrystal_I2C|math|string)\.h[>"]/.test(row))continue;
    const def=/^\s*#\s*define\s+(\w+)\s+(.+)$/.exec(row);
    if(def){macros.set(def[1],def[2].replace(/\/\/.*$/,'').trim());continue;}
    if(/^\s*#/.test(row))error('Unsupported directive on line '+(index+1)+': '+row.trim());
    const scan=(text:string,depth=0)=>{
      if(depth>10||tokens.length>30000)error('Macro or token limit exceeded.');
      for(const t of text.match(/\/\/.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])'|0[xX][\da-fA-F]+[uUlL]*|0[bB][01]+|\d+(?:\.\d*)?(?:[eE][+-]?\d+)?[fFuUlL]*|[a-zA-Z_]\w*|\+\+|--|&&|\|\||<<|>>|[+\-*/%&|^=!<>]=|\S/g)??[]){
        if(t.startsWith('//'))break;
        if(macros.has(t))scan(macros.get(t)!,depth+1);else tokens.push(t);
      }
    };
    scan(row);
  }
  if(branches.length)error('Missing #endif.');
  let pos=0,depth=0;
  const funcs=new Map<string,{params:string[];body:Statement;type:string}>();
  const globals=new Map<string,Slot>();
  const statics=new Map<number,Slot>();
  const init:Statement[]=[];
  const literal=(v:Value):Expr=>function*(){return v;};
  const peek=()=>tokens[pos];
  const take=(t:string)=>peek()===t?(pos++,true):false;
  function expect(t:string){if(!take(t))error('Expected '+t+' near '+tokens.slice(pos,pos+5).join(' '));}
  function name(){const n=tokens[pos++];if(!/^[A-Za-z_]\w*$/.test(n??''))error('Expected identifier near '+n);return n;}
  function type(){
    while(['volatile','const','static','inline','IRAM_ATTR','ICACHE_RAM_ATTR','constexpr'].includes(peek()))pos++;
    const unsigned=take('unsigned');
    const t=types.has(peek())||peek()==='auto'?tokens[pos++]:unsigned?'int':'';
    return unsigned && (t==='int'||t==='long')?'unsigned':t;
  }
  function slot(env:Env,n:string):Slot{
    for(const scope of env){const s=scope.get(n);if(s)return s;}
    return error('Unknown variable '+n);
  }
  function args(end=')'):Expr[]{
    const list:Expr[]=[];
    if(!take(end)){
      do {list.push(expr());}while(take(',')&&peek()!==end);
      expect(end);
    }
    return list;
  }
  function* values(env:Env,list:Expr[]):Task<Value[]>{
    const out:Value[]=[];
    for(const read of list)out.push(yield* read(env));
    return out;
  }
  function* invoke(n:string,a:Value[]):Task<Value>{
    yield;
    const f=funcs.get(n);
    if(!f)return yield* call(n,a);
    if(++depth>32)error('Call depth exceeded.');
    const locals=new Map<string,Slot>();
    f.params.forEach((p,i)=>locals.set(p,{type:'auto',value:a[i]??0}));
    const flow=yield* f.body([locals,globals]);
    depth--;
    return cast(f.type,flow?.value??0);
  }
  function change(lhs:Expr,operator:string,rhs:Expr,post=false):Expr{
    return function*(env){
      if(!lhs.ref)error('Expected writable variable.');
      const dst=yield* lhs.ref(env),old=dst.value;
      let v=yield* rhs(env);
      if(typeof old==='string'&&operator==='+='&&(rhs.character||rhs.variable&&slot(env,rhs.variable).type==='char'))v=String.fromCharCode(Number(v));
      if(Array.isArray(v))error('Array assignment is not supported.');
      dst.value=cast(dst.type,operator==='='?v:op(operator.slice(0,-1),old,v));
      return post?old:dst.value;
    };
  }
  function atom():Expr{
    const token=tokens[pos++];
    if(token==='sizeof'){
      const wrapped=take('(');
      if(wrapped && (types.has(peek())||['const','unsigned'].includes(peek()))){
        const t=type();expect(')');return literal(byteWidth(t));
      }
      const operand=wrapped?expr():atom();
      if(wrapped)expect(')');
      return function*(env){return operand.size?.(env)??4;};
    }
    if(token==='WiFi'&&peek()==='.')error('Unsupported WiFi networking in GPIO preview.');
    if(!token)error('Unexpected end of sketch.');
    if(token==='('){
      if(types.has(peek())||peek()==='unsigned'){
        const t=type();expect(')');const inner=atom();
        return function*(env){return cast(t,yield* inner(env));};
      }
      const v=expr();expect(')');return v;
    }
    if(token==='++'||token==='--')return change(atom(),token[0]+'=',literal(1));
    if(['-','+','!','~'].includes(token)){
      const v=atom();
      return function*(env){const x=yield* v(env);return token==='!'?+!x:token==='-'?-Number(x):token==='~'?~Number(x):Number(x);};
    }
    if(token.startsWith('"'))return Object.assign(literal(JSON.parse(token)),{size:()=>new TextEncoder().encode(JSON.parse(token)).length+1});
    if(token.startsWith("'"))return Object.assign(literal(token==="'\\0'"?0:JSON.parse('"'+token.slice(1,-1)+'"').charCodeAt(0)),{character:true});
    if(/^B[01]{1,8}$/.test(token))return literal(parseInt(token.slice(1),2));
    if(/^\d/.test(token))return literal(Number(token.replace(/^0x/i.test(token)?/[ul]+$/i:/[ulf]+$/i,'')));
    if(!/^[A-Za-z_]\w*$/.test(token))error('Unexpected token '+token);
    let result:Expr;
    let indexes=0;
    if(take('(')){
      const list=args();
      if(['bitSet','bitClear','bitWrite'].includes(token)){
        result=function*(env){
          if(!list[0]?.ref)error('Expected variable in '+token);
          const dst=yield* list[0].ref(env);
          const bit=1<<Number(yield* list[1](env));
          const on=token==='bitSet'||(token==='bitWrite'&&!!(yield* list[2](env)));
          return dst.value=cast(dst.type,on?Number(dst.value)|bit:Number(dst.value)&~bit);
        };
      }else result=function*(env){return yield* invoke(token,yield* values(env,list));};
    }else if(Object.hasOwn(constants,token))result=literal(constants[token]);
    else if(token==='Serial'||token==='Wire')result=literal(token);
    else {
      result=function*(env){return funcs.has(token)?token:slot(env,token).value;};
      result.variable=token;
      result.size=env=>storage(slot(env,token));
      result.ref=function*(env){return slot(env,token);};
    }
    while(true){
      const base=result;
      if(take('[')){
        const index=expr();expect(']');
        const ref=function*(env:Env):Task<Slot>{
          const array=yield* base(env),k=Number(yield* index(env));
          if(typeof array==='number'||!Number.isInteger(k)||k<0||k>=array.length)error('Index outside '+token);
          if(typeof array==='string')return {type:'char',value:array.charCodeAt(k)};
          return {type:slot(env,token).type,get value(){return array[k];},set value(v:Value){array[k]=limit(v);}};
        };
        result=function*(env){return (yield* ref(env)).value;};
        result.ref=ref;
        const depth=++indexes;
        result.size=env=>{
          const {type,value}=slot(env,token);
          let item=value;
          for(let i=0;i<depth&&Array.isArray(item);i++)item=item[0];
          return storage({type,value:item});
        };
      }else if(take('.')){
        const method=name();expect('(');const list=args();
        result=function*(env){
          const obj=String(yield* base(env)),a=yield* values(env,list);
          if(token==='Serial'||token==='Wire'||obj.startsWith('@')){
            const ch=list.length===1 && method.startsWith('print') && (list[0].character || list[0].variable && slot(env,list[0].variable).type==='char');
            if(ch)a[0]=String.fromCharCode(Number(a[0]));
            return yield* invoke(obj+'.'+method,a);
          }
          const x=Number(a[0]),s=String(a[0]??'');
          switch(method){
            case 'length':return obj.length;
            case 'c_str':return obj;
            case 'isEmpty':return +!obj.length;
            case 'lastIndexOf':return obj.lastIndexOf(typeof a[0]==='number'?String.fromCharCode(x):s);
            case 'toInt':return parseInt(obj,10)||0;
            case 'toFloat':case 'toDouble':return parseFloat(obj)||0;
            case 'startsWith':return +obj.startsWith(s);
            case 'endsWith':return +obj.endsWith(s);
            case 'equals':return +(obj===s);
            case 'equalsIgnoreCase':return +(obj.toLowerCase()===s.toLowerCase());
            case 'substring':return obj.substring(x,a.length>1?Number(a[1]):undefined);
            case 'indexOf':return obj.indexOf(typeof a[0]==='number'?String.fromCharCode(x):s,Number(a[1]??0));
            case 'charAt':return obj.charCodeAt(x)||0;
            case 'trim':case 'toLowerCase':case 'toUpperCase':case 'remove':case 'concat':case 'replace':{
              if(!base.ref)error('String method needs a variable.');
              const target=yield* base.ref(env);
              target.value=limit(method==='trim'?obj.trim():method==='toLowerCase'?obj.toLowerCase():method==='toUpperCase'?obj.toUpperCase():
                method==='concat'?obj+s:method==='replace'?obj.replaceAll(s,String(a[1])):obj.slice(0,x)+(a.length>1?obj.slice(x+Number(a[1])):''));
              return 0;
            }
            default:return error('Unsupported method '+method);
          }
        };
      }else if(take('++'))return change(base,'+=',literal(1),true);
      else if(take('--'))return change(base,'-=',literal(1),true);
      else break;
    }
    return result;
  }
  function expr(min=1):Expr{
    let lhs=atom();
    while((precedence.get(peek())??0)>=min){
      const symbol=tokens[pos++],p=precedence.get(symbol)!,a=lhs,b=expr(p===1?1:p+1);
      if(p===1)lhs=change(a,symbol,b);
      else lhs=function*(env){
        const v=yield* a(env);
        if(symbol==='&&'&&!v)return 0;
        if(symbol==='||'&&v)return 1;
        return op(symbol,v,yield* b(env));
      };
    }
    if(min<=2&&take('?')){
      const cond=lhs,yes=expr();expect(':');const no=expr();
      return function*(env){return (yield* cond(env))?yield* yes(env):yield* no(env);};
    }
    return lhs;
  }
  function sequence(list:Statement[],scope=false):Statement{
    return function*(env){
      if(scope)env=[new Map(),...env];
      for(const run of list){yield;const flow=yield* run(env);if(flow)return flow;}
      return undefined;
    };
  }
  function initializer():Expr{
    if(!take('{'))return expr();
    const items:Expr[]=[];
    while(!take('}')){
      items.push(initializer());
      if(!take(',')){expect('}');break;}
    }
    return function*(env){return yield* values(env,items);};
  }
  function declaration(t:string,n:string,isStatic=false):Statement{
    const id=pos;
    const dims:Expr[]=[];
    while(take('[')){dims.push(peek()===']'?literal(0):expr());expect(']');}
    const ctor=take('(')?args():[];
    const initial=take('=')?initializer():undefined;
    return function*(env){
      if(isStatic && statics.has(id)){env[0].set(n,statics.get(id)!);return;}
      const params=yield* values(env,ctor);
      const sizes=(yield* values(env,dims)).map(Number);
      let space=0;
      function make(v:Value|undefined,level=0):Value{
        if(++space>4096)error('Array size limit exceeded.');
        if(level<sizes.length){
          const data=Array.isArray(v)?v:typeof v==='string'?[...new TextEncoder().encode(v),0]:[];
          const size=sizes[level]||data.length;
          if(size<data.length||size>4096||!Number.isInteger(size))error('Invalid array size.');
          return Array.from({length:size},(_,i)=>make(data[i],level+1));
        }
        if(t==='Servo'||t==='LiquidCrystal_I2C')return '@'+t+':'+id+':'+space;
        return cast(t,v??(t==='String'?'':0));
      }
      const value=make(initial?yield* initial(env):params[0]);
      if(t==='LiquidCrystal_I2C')yield* call(value+'.constructor',params);
      const variable={type:t,value};
      if(isStatic)statics.set(id,variable);
      env[0].set(n,variable);
      return undefined;
    };
  }
  function declarations(t:string,n:string,isStatic:boolean){
    const list=[declaration(t,n,isStatic)];
    while(take(','))list.push(declaration(t,name(),isStatic));
    expect(';');return sequence(list);
  }
  function stmt():Statement{
    if(take(';'))return sequence([]);
    if(take('{')){
      const body:Statement[]=[];
      while(!take('}'))body.push(stmt());
      return sequence(body,true);
    }
    if(take('if')){
      expect('(');const test=expr();expect(')');
      const yes=stmt(),no=take('else')?stmt():sequence([]);
      return function*(env){return yield* ((yield* test(env))?yes:no)(env);};
    }
    if(peek()==='for'||peek()==='while'||peek()==='do'){
      const kind=tokens[pos++],post=kind==='do',count=kind==='for';
      if(!post)expect('(');
      const start=count?stmt():sequence([]);
      const test=post||peek()===';'?literal(1):expr();
      if(count)expect(';');
      const step=count && peek()!==')'?expr():literal(0);
      if(!post)expect(')');
      const body=stmt();
      let end=literal(1);
      if(post){expect('while');expect('(');end=expr();expect(')');expect(';');}
      return function*(env){
        env=[new Map(),...env];yield* start(env);
        while((yield* test(env))){
          yield;
          const flow=yield* body(env);
          if(flow?.action==='return')return flow;
          if(flow?.action==='break'||!(yield* end(env)))break;
          yield* step(env);
        }
        return undefined;
      };
    }
    if(take('switch')){
      expect('(');const value=expr();expect(')');expect('{');
      const cases:{match?:Expr;body:Statement[]}[]=[];
      while(!take('}')){
        if(take('case')){cases.push({match:expr(),body:[]});expect(':');}
        else if(take('default')){cases.push({body:[]});expect(':');}
        else if(cases.length)cases.at(-1)!.body.push(stmt());
        else error('Expected case.');
      }
      return function*(env){
        const v=yield* value(env);
        let first=cases.findIndex(c=>!c.match);
        for(const [i,c] of cases.entries())if(c.match&&(yield* c.match(env))===v){first=i;break;}
        for(let i=first;i>=0&&i<cases.length;i++){
          const flow=yield* sequence(cases[i].body)(env);
          if(flow)return flow.action==='break'?undefined:flow;
        }
        return undefined;
      };
    }
    if(take('return')){
      const v=peek()===';'?literal(0):expr();expect(';');
      return function*(env){return {action:'return',value:yield* v(env)};};
    }
    if(take('break')||take('continue')){
      const action=tokens[pos-1] as 'break'|'continue';expect(';');
      return function*(){return {action,value:0};};
    }
    const isStatic=peek()==='static',t=type();
    if(t)return declarations(t,name(),isStatic);
    const v=expr();expect(';');
    return function*(env){yield* v(env);return undefined;};
  }
  while(pos<tokens.length){
    if(take(';'))continue;
    const t=type();
    if(!t)error('Unsupported declaration near '+peek());
    take('IRAM_ATTR');take('ICACHE_RAM_ATTR');
    const n=name();
    if(peek()!=='('||t==='LiquidCrystal_I2C'||t==='String'&&!types.has(tokens[pos+1])&&tokens[pos+1]!==')'){
      init.push(declarations(t,n,false));continue;
    }
    expect('(');
    const params:string[]=[];
    if(peek()==='void')pos++;
    if(!take(')')){
      do{
        if(!type())error('Expected parameter type in '+n);
        take('&');params.push(name());
        if(take('['))expect(']');
      }while(take(','));
      expect(')');
    }
    if(take(';'))continue;
    funcs.set(n,{params,type:t,body:stmt()});
  }
  if(!funcs.has('setup')||!funcs.has('loop'))error('Expected setup() and loop().');
  const run=function*():Task<void>{
    depth=0;globals.clear();statics.clear();
    yield* sequence(init)([globals]);
    yield* invoke('setup',[]);
    while(true){yield* invoke('loop',[]);yield* call('@frame',[]);}
  };
  return {run,interrupt:(name:string)=>invoke(name,[])};
}
