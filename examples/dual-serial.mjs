// Only serve the sample page on this computer. No directory listing or serial access.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('./dual-serial.html',import.meta.url));
const server=createServer((req,res)=>{
  if(req.url!=='/'||req.method!=='GET'){
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end(page);
});
server.listen(8765,'127.0.0.1',()=>console.log('Open http://127.0.0.1:8765/ in Web Preview. Press Ctrl+C to stop.'));
