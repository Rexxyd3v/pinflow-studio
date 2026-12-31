type TokenKind='comment'|'string'|'keyword'|'constant'|'number'|'function'|'call';
export type CodeToken={start:number;end:number;kind:TokenKind};

export const keywords=new Set((
  'alignas alignof and asm auto bool break case catch char char8_t char16_t char32_t class const constexpr consteval constinit '+
  'const_cast continue decltype default delete do double dynamic_cast else enum explicit export extern float for friend goto if '+
  'inline int long mutable namespace new noexcept not operator or private protected public register reinterpret_cast requires '+
  'return short signed sizeof static static_assert static_cast struct switch template this thread_local throw try typedef typeid '+
  'typename union unsigned using virtual void volatile wchar_t while xor '+
  'boolean byte word uint8_t uint16_t uint32_t uint64_t int8_t int16_t int32_t int64_t size_t String'
).split(' '));

export const constants=new Set(['true','false','nullptr','HIGH','LOW','INPUT','OUTPUT','INPUT_PULLUP','LED_BUILTIN','HEX','DEC','BIN','OCT','CHANGE','RISING','FALLING','MSBFIRST','LSBFIRST','PI','HALF_PI','TWO_PI']);

// The opening token consumes the whole literal or comment. Characters inside
// one never get reclassified as C++ syntax, even while its closing quote is still being typed.
const lexemes=/(?<comment>\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$))|(?<raw>(?:u8|u|U|L)?R"(?<delimiter>[^\s()\\]{0,16})\([\s\S]*?(?:\)\k<delimiter>"|$))|(?<string>(?:u8|u|U|L)?(?:"(?:\\[\s\S]|[^"\\\r\n])*"?|'(?:\\[\s\S]|[^'\\\r\n])*'?)|(?<=#[ \t]*include[ \t]*)<[^>\r\n]+>)|(?<directive>#[ \t]*[A-Za-z_]\w*)|(?<number>(?:\b0[xX][\da-fA-F](?:[\da-fA-F'])*(?:\.[\da-fA-F']*)?(?:[pP][+-]?\d+)?|\b0[bB][01][01']*|\b\d[\d']*(?:\.[\d']*)?(?:[eE][+-]?\d[\d']*)?|\.\d[\d']*(?:[eE][+-]?\d[\d']*)?)[uUlLfFzZ]*)|(?<identifier>[A-Za-z_]\w*)/g;

export function cppHighlight(source:string):CodeToken[] {
  const tokens:CodeToken[]=[];
  const after=/\s*\(/y;
  for(const match of source.matchAll(lexemes)) {
    const word=match[0], group=match.groups!;
    const start=match.index!,end=start+word.length;
    let kind:TokenKind|undefined;
    if(group.comment) kind='comment';
    else if(group.raw||group.string) kind='string';
    else if(group.directive||keywords.has(word)) kind='keyword';
    else if(group.number) kind='number';
    else if(constants.has(word)||/^[A-Z][A-Z_0-9]+$/.test(word)) kind='constant';
    else {
      after.lastIndex=end;
      if(after.test(source)) kind=word==='setup'||word==='loop'?'function':'call';
    }
    if(kind) tokens.push({start,end,kind});
  }
  return tokens;
}
