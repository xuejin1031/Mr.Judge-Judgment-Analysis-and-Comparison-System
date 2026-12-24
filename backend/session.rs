use crate::{ApiError, App, AppState};
use argon2::password_hash::rand_core::{OsRng, RngCore};
use axum::{
    Json,
    extract::State,
    http::{
        HeaderMap, StatusCode,
        header::{COOKIE, SET_COOKIE},
    },
    response::IntoResponse,
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde_json::json;
use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

const LIFETIME: Duration = Duration::from_secs(8 * 3600);

#[derive(Default)]
pub struct Sessions(Mutex<HashMap<String, (u64, Instant)>>);

fn token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(COOKIE)?
        .to_str()
        .ok()?
        .split(';')
        .find_map(|s| s.trim().strip_prefix("judger_session="))
}

fn cookie(value: &str, seconds: u64) -> String {
    format!("judger_session={value}; Path=/; HttpOnly; SameSite=Strict; Max-Age={seconds}")
}

impl Sessions {
    pub fn create(&self, id: u64, headers: &HeaderMap) -> String {
        let mut bytes = [0; 32];
        OsRng.fill_bytes(&mut bytes);
        let key = URL_SAFE_NO_PAD.encode(bytes);
        let mut sessions = self.0.lock().unwrap();
        sessions.retain(|_, (_, expiry)| *expiry > Instant::now());
        if let Some(old) = token(headers) {
            sessions.remove(old);
        }
        sessions.insert(key.clone(), (id, Instant::now() + LIFETIME));
        cookie(&key, LIFETIME.as_secs())
    }

    pub fn invalidate_others(&self, id: u64, headers: &HeaderMap) {
        self.0
            .lock()
            .unwrap()
            .retain(|key, (owner, _)| *owner != id || Some(key.as_str()) == token(headers));
    }
}

impl AppState {
    pub fn session_user(&self, headers: &HeaderMap) -> Option<u64> {
        let sessions = self.sessions.0.lock().unwrap();
        let (owner, expiry) = sessions.get(token(headers)?)?;
        (*expiry > Instant::now()).then_some(*owner)
    }

    pub fn authorize(&self, headers: &HeaderMap, id: u64) -> Result<(), ApiError> {
        if self.session_user(headers) == Some(id) {
            Ok(())
        } else {
            Err(ApiError(StatusCode::UNAUTHORIZED, "請重新登入"))
        }
    }
}

pub async fn logout(State(app): State<App>, headers: HeaderMap) -> impl IntoResponse {
    if let Some(key) = token(&headers) {
        app.sessions.0.lock().unwrap().remove(key);
    }
    ([(SET_COOKIE, cookie("", 0))], Json(json!({"success":true})))
}
