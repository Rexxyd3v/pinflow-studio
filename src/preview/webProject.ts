export function browserAddress(input:string) {
  const raw=input.trim();
  const invalid=()=>new Error('Enter a valid HTTP or HTTPS address.');
  if(!raw || /[\x00-\x1f\\]/.test(raw)) throw invalid();
  const local=/^(localhost|127\.[\d.]+|\[::1\]|10\.[\d.]+|192\.168\.[\d.]+|172\.(1[6-9]|2\d|3[01])\.[\d.]+|[\w.-]+\.local)([:/?#]|$)/i.test(raw);
  // Keep explicit addresses and LAN devices local to the address parser.
  const explicit=/^https?:\/\//i.test(raw);
  const authority=raw.split(/[/?#]/,1)[0];
  const hostPort=/^[\w.-]+:\d+$/.test(authority);
  if(raw.startsWith('/') || (!explicit && /^[a-z][\w+.-]*:/i.test(raw) && !hostPort))
    throw invalid();
  if(!explicit && !local && !hostPort && !authority.includes('@') &&
     (/\s/.test(authority) || (!authority.includes('.') && !raw.includes('/') && !authority.startsWith('[')))) {
    const search=new URL('https://www.google.com/search');
    search.searchParams.set('q',raw);
    return search.href;
  }
  let url:URL;
  try {
    url=new URL(/^https?:\/\//i.test(raw)?raw:(local?'http://':'https://')+raw);
  } catch { throw invalid(); }
  if(url.username || url.password || /\.localhost\.?$/i.test(url.hostname)) throw invalid();
  return url.href;
}
