// Test-only JSON-line bridge. This example is not part of the desktop executable.
#[allow(dead_code)]#[path="../src-tauri/src/radio_net.rs"]mod bridge;
use std::io::{self,BufRead,Write};
fn main(){
    let sockets=bridge::Sockets::default();
    for line in io::stdin().lock().lines(){
        let Ok(line)=line else{break};
        let response=(||->Result<serde_json::Value,String>{
            let value:serde_json::Value=serde_json::from_str(&line).map_err(|e|e.to_string())?;
            if value["kind"]=="http" {serde_json::to_value(bridge::request(serde_json::from_value(value["input"].clone()).map_err(|e|e.to_string())?)?).map_err(|e|e.to_string())}
            else {serde_json::to_value(bridge::exchange(&sockets,serde_json::from_value(value["input"].clone()).map_err(|e|e.to_string())?)?).map_err(|e|e.to_string())}
        })();
        match response {Ok(value)=>println!("{}",serde_json::json!({"ok":value})),Err(error)=>println!("{}",serde_json::json!({"error":error}))};
        io::stdout().flush().unwrap();
    }
}
