use std::{
    collections::HashSet,
    fs::File,
    io::{Read, Write},
    path::PathBuf,
    sync::Mutex,
};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tempfile::NamedTempFile;

const LIMIT: u64 = 2 * 1024 * 1024;

#[derive(Default)]
pub struct Projects(Mutex<HashSet<PathBuf>>);

#[derive(serde::Serialize)]
pub struct OpenedProject {
    path: String,
    contents: String,
}

#[tauri::command]
pub async fn open_project(app: AppHandle) -> Result<Option<OpenedProject>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("PinFlow project", &["json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let path = file.into_path().map_err(|error| error.to_string())?;
        let mut contents = String::new();
        File::open(&path)
            .map_err(|error| format!("Could not open the project. {error}"))?
            .take(LIMIT + 1)
            .read_to_string(&mut contents)
            .map_err(|error| format!("Could not read the project as UTF-8. {error}"))?;
        if contents.len() as u64 > LIMIT {
            return Err("Project files are limited to 2 MB.".into());
        }
        app.state::<Projects>()
            .0
            .lock()
            .map_err(|_| "Project file access is unavailable.")?
            .insert(path.clone());
        Ok(Some(OpenedProject {
            path: path.to_string_lossy().into_owned(),
            contents,
        }))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn save_project(
    app: AppHandle,
    path: Option<String>,
    filename: String,
    contents: String,
) -> Result<Option<String>, String> {
    if contents.len() as u64 > LIMIT {
        return Err("Project files are limited to 2 MB.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<Projects>();
        let path = match path {
            Some(path) => {
                let path = PathBuf::from(path);
                if !state.0.lock().map_err(|_| "Project file access is unavailable.")?.contains(&path) {
                    return Err("Use Save As to choose this location.".into());
                }
                path
            }
            None => {
                let Some(file) = app
                    .dialog()
                    .file()
                    .add_filter("PinFlow project", &["json"])
                    .set_file_name(&filename)
                    .blocking_save_file()
                else {
                    return Ok(None);
                };
                let mut path = file.into_path().map_err(|error| error.to_string())?;
                if path.extension().is_none() {
                    path.set_extension("pinflow.json");
                }
                path
            }
        };
        let parent = path.parent().ok_or("Choose a folder for this project.")?;
        let mut temporary = NamedTempFile::new_in(parent)
            .map_err(|error| format!("Could not create a file in the selected folder. {error}"))?;
        temporary.write_all(contents.as_bytes())
            .and_then(|_| temporary.as_file().sync_all())
            .map_err(|error| format!("Could not write the project. {error}"))?;
        temporary.persist(&path)
            .map_err(|error| format!("Could not replace the project file. {error}"))?;
        state.0.lock().map_err(|_| "Project file access is unavailable.")?.insert(path.clone());
        Ok(Some(path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|error| error.to_string())?
}
