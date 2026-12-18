//! Outbound requests from simulated firmware. The main editor is the sole IPC caller.
use std::{collections::HashMap, io::Read, time::Duration};
use serde::{Deserialize,Serialize};
use std::{io::{self,Write},net::{TcpStream,ToSocketAddrs},sync::{Arc,Mutex},collections::VecDeque};

trait Wire:Read+Write+Send{}
impl<T:Read+Write+Send> Wire for T{}
struct Socket {wire:Box<dyn Wire>,pending:VecDeque<u8>}
#[derive(Default)]pub struct Sockets(Arc<Mutex<HashMap<String,Arc<Mutex<Socket>>>>>);
#[derive(Deserialize)]pub struct SocketRequest {
    action:String,token:String,
    #[serde(default)]host:String,
    #[serde(default)]port:u16,
    #[serde(default)]tls:bool,
    #[serde(default="verified")]verify:bool,
    #[serde(default)]ca:String,
    #[serde(default)]bytes:Vec<u8>,
}
fn verified()->bool{true}
#[derive(Serialize)]pub struct SocketReply {connected:bool,bytes:Vec<u8>,written:usize,address:String}

#[tauri::command]
pub async fn radio_socket(state:tauri::State<'_,Sockets>,input:SocketRequest)->Result<SocketReply,String>{
    let sockets=state.0.clone();
    tauri::async_runtime::spawn_blocking(move||socket_request(&sockets,input)).await.map_err(|e|e.to_string())?
}
fn socket_request(sockets:&Mutex<HashMap<String,Arc<Mutex<Socket>>>>,input:SocketRequest)->Result<SocketReply,String>{
    if input.token.len()>160||input.token.is_empty()||input.bytes.len()>16384{return Err("Invalid socket request".into());}
    let reply=|connected,bytes,written|SocketReply{connected,bytes,written,address:String::new()};
    if input.action=="dns" {
        let address=(input.host.as_str(),0).to_socket_addrs().map_err(|e|e.to_string())?.find(|a|a.is_ipv4()).ok_or("No IPv4 address")?.ip().to_string();
        return Ok(SocketReply{address,..reply(false,vec![],0)});
    }
    if input.action=="close" {sockets.lock().map_err(|e|e.to_string())?.remove(&input.token);return Ok(reply(false,vec![],0));}
    if input.action=="open" {
        if sockets.lock().map_err(|e|e.to_string())?.len()>=64{return Err("Too many outbound sockets".into());}
        let addresses=(input.host.as_str(),input.port).to_socket_addrs().map_err(|e|e.to_string())?;
        let mut connected=None;
        for address in addresses {if let Ok(stream)=TcpStream::connect_timeout(&address,Duration::from_secs(4)){connected=Some(stream);break;}}
        let stream=connected.ok_or("TCP connection failed")?;
        let address=stream.peer_addr().map_err(|e|e.to_string())?.ip().to_string();
        stream.set_read_timeout(Some(Duration::from_secs(6))).map_err(|e|e.to_string())?;
        stream.set_write_timeout(Some(Duration::from_secs(6))).map_err(|e|e.to_string())?;
        let wire:Box<dyn Wire>=if input.tls {
            let mut builder=native_tls::TlsConnector::builder();
            if !input.verify {builder.danger_accept_invalid_certs(true).danger_accept_invalid_hostnames(true);}
            if !input.ca.is_empty(){builder.disable_built_in_roots(true).add_root_certificate(native_tls::Certificate::from_pem(input.ca.as_bytes()).map_err(|e|e.to_string())?);}
            let tls=builder.build().map_err(|e|e.to_string())?.connect(&input.host,stream).map_err(|e|e.to_string())?;
            tls.get_ref().set_nonblocking(true).map_err(|e|e.to_string())?;Box::new(tls)
        }else {stream.set_nonblocking(true).map_err(|e|e.to_string())?;Box::new(stream)};
        sockets.lock().map_err(|e|e.to_string())?.insert(input.token,Arc::new(Mutex::new(Socket{wire,pending:VecDeque::new()})));
        return Ok(SocketReply{address,..reply(true,vec![],0)});
    }
    let socket=sockets.lock().map_err(|e|e.to_string())?.get(&input.token).cloned().ok_or("Socket closed")?;
    let mut socket=socket.lock().map_err(|e|e.to_string())?;
    let mut written=0;
    if input.action=="write"&&socket.pending.len()+input.bytes.len()<=16384 {written=input.bytes.len();socket.pending.extend(input.bytes);}
    loop {
        let bytes=socket.pending.make_contiguous().to_vec();if bytes.is_empty(){break;}
        match socket.wire.write(&bytes){
            Ok(0)=>return Ok(reply(false,vec![],written)),
            Ok(n)=>{socket.pending.drain(..n);},
            Err(e)if e.kind()==io::ErrorKind::WouldBlock=>break,
            Err(e)=>return Err(e.to_string()),
        }
    }
    // Writes never consume input: the poller owns all reads and flow control.
    if input.action!="poll" {return Ok(reply(true,vec![],written));}
    let mut bytes=vec![0;1400];
    match socket.wire.read(&mut bytes){
        Ok(0)=>Ok(reply(false,vec![],written)),
        Ok(n)=>{bytes.truncate(n);Ok(reply(true,bytes,written))},
        Err(e)if e.kind()==io::ErrorKind::WouldBlock=>Ok(reply(true,vec![],written)),
        Err(e)=>Err(e.to_string()),
    }
}
pub fn exchange(state:&Sockets,input:SocketRequest)->Result<SocketReply,String>{socket_request(&state.0,input)}

#[derive(Deserialize)]
pub struct Request {
    url:String,
    method:String,
    #[serde(default)] body:String,
    #[serde(default)] headers:HashMap<String,String>,
    #[serde(default)]ca:String,
    #[serde(default="verified")]verify:bool,
}
#[derive(Serialize)]
pub struct Reply {pub status:u16,pub body:String,#[serde(rename="type")] pub content_type:String}

pub fn request(input:Request)->Result<Reply,String>{
    let url=reqwest::Url::parse(&input.url).map_err(|_|"Invalid HTTP URL")?;
    if !matches!(url.scheme(),"http"|"https")||!url.username().is_empty()||url.password().is_some() {
        return Err("Expected an HTTP or HTTPS URL without embedded credentials".into());
    }
    if input.body.len()>128*1024||input.headers.len()>32{return Err("Request too large".into());}
    let mut builder=reqwest::blocking::Client::builder().timeout(Duration::from_secs(12))
        .connect_timeout(Duration::from_secs(5)).redirect(reqwest::redirect::Policy::limited(5))
        .danger_accept_invalid_certs(!input.verify);
    if !input.ca.is_empty(){builder=builder.tls_certs_only([reqwest::Certificate::from_pem(input.ca.as_bytes()).map_err(|e|e.to_string())?]);}
    let client=builder.build().map_err(|e|e.to_string())?;
    let method=reqwest::Method::from_bytes(input.method.as_bytes()).map_err(|_|"Invalid HTTP method")?;
    let mut request=client.request(method,url).body(input.body);
    for (name,value) in input.headers {request=request.header(name,value);}
    let reply=request.send().map_err(|e|e.to_string())?;
    let status=reply.status().as_u16();
    let content_type=reply.headers().get("content-type").and_then(|v|v.to_str().ok()).unwrap_or("application/octet-stream").to_owned();
    let mut bytes=Vec::new();
    reply.take(128*1024+1).read_to_end(&mut bytes).map_err(|e|e.to_string())?;
    if bytes.len()>128*1024{return Err("Response exceeds 128 KiB".into());}
    Ok(Reply{status,content_type,body:String::from_utf8(bytes).map_err(|_|"HTTPClient text response is not UTF-8")?})
}

#[tauri::command]
pub async fn radio_http(input:Request)->Result<Reply,String>{
    tauri::async_runtime::spawn_blocking(move||request(input)).await.map_err(|e|e.to_string())?
}

#[cfg(test)]
mod tests{
    use super::*;
    use std::{net::TcpListener,io::{Read,Write},thread};
    #[test]fn raw_tcp_transports_binary_and_closes(){
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();let port=listener.local_addr().unwrap().port();
        let server=thread::spawn(move||{let(mut stream,_)=listener.accept().unwrap();let mut data=[0;5];stream.read_exact(&mut data).unwrap();assert_eq!(data,[0,124,255,10,65]);stream.write_all(&data).unwrap();});
        let state=Sockets::default();
        let input=|action:&str,bytes:Vec<u8>|SocketRequest{action:action.into(),token:"test".into(),host:"127.0.0.1".into(),port,tls:false,verify:true,ca:String::new(),bytes};
        assert!(exchange(&state,input("open",vec![])).unwrap().connected);
        assert_eq!(exchange(&state,input("write",vec![0,124,255,10,65])).unwrap().written,5);
        let mut received=Vec::new();for _ in 0..200 {received.extend(exchange(&state,input("poll",vec![])).unwrap().bytes);if received.len()==5{break;}thread::sleep(Duration::from_millis(5));}
        assert_eq!(received,[0,124,255,10,65]);exchange(&state,input("close",vec![])).unwrap();assert!(state.0.lock().unwrap().is_empty());server.join().unwrap();
    }
    #[test]
    fn sends_real_http_headers_body_and_preserves_non_success_status(){
        let listener=TcpListener::bind("127.0.0.1:0").unwrap();let port=listener.local_addr().unwrap().port();
        let server=thread::spawn(move||{
            let(mut stream,_)=listener.accept().unwrap();let mut bytes=[0;4096];let n=stream.read(&mut bytes).unwrap();
            let text=String::from_utf8_lossy(&bytes[..n]);assert!(text.starts_with("POST /control"));assert!(text.to_lowercase().contains("x-pinflow: yes"));
            stream.write_all(b"HTTP/1.1 201 Created\r\nContent-Type: text/plain\r\nContent-Length: 2\r\nConnection: close\r\n\r\nOK").unwrap();
        });
        let result=request(Request{url:format!("http://127.0.0.1:{port}/control"),method:"POST".into(),body:"angle=42".into(),headers:HashMap::from([("X-PinFlow".into(),"yes".into())]),ca:String::new(),verify:true}).unwrap();
        assert_eq!(result.status,201);assert_eq!(result.body,"OK");server.join().unwrap();
    }
    #[test]fn rejects_privileged_protocols(){assert!(request(Request{url:"file:///C:/Windows/win.ini".into(),method:"GET".into(),body:String::new(),headers:HashMap::new(),ca:String::new(),verify:true}).is_err());}
    #[test]#[ignore="requires internet"]fn verifies_a_real_https_connection(){
        let result=request(Request{url:"https://example.com/".into(),method:"GET".into(),body:String::new(),headers:HashMap::new(),ca:String::new(),verify:true}).unwrap();
        assert_eq!(result.status,200);assert!(result.body.contains("Example Domain"));
    }
}
