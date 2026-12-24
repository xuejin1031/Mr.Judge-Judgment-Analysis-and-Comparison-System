use crate::{ApiError, ApiResult, App, Payload, setting};
use argon2::{
    Argon2, PasswordHash, PasswordHasher, PasswordVerifier,
    password_hash::{SaltString, rand_core::OsRng},
};
use axum::{
    Json,
    extract::{Multipart, State},
    http::{HeaderMap, StatusCode, header::SET_COOKIE},
    response::{IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::STANDARD};
use lettre::{
    AsyncSmtpTransport, AsyncTransport, Message, Tokio1Executor, message::Mailbox,
    transport::smtp::authentication::Credentials,
};
use serde_json::json;
use sqlx::Row;
use std::{collections::HashMap, sync::Mutex};

pub type MockAccounts = Mutex<HashMap<u64, MockAccount>>;

pub struct MockAccount {
    email: String,
    name: String,
    password: String,
    headshot: String,
    pub history: Vec<(String, String)>,
}

impl crate::AppState {
    pub fn mock_user<T>(
        &self,
        id: u64,
        f: impl FnOnce(&mut MockAccount) -> T,
    ) -> Result<T, ApiError> {
        self.mock_accounts
            .lock()
            .unwrap()
            .get_mut(&id)
            .map(f)
            .ok_or(ApiError(StatusCode::UNAUTHORIZED, "請重新登入"))
    }
}

pub struct Mailer {
    transport: AsyncSmtpTransport<Tokio1Executor>,
    sender: Mailbox,
}

impl Mailer {
    pub fn from_env() -> Option<Self> {
        let user = setting("MAIL_USER", "");
        let pass = setting("MAIL_PASS", "");
        if user.is_empty() || pass.is_empty() {
            return None;
        }
        let sender = setting("MAIL_FROM", &user).parse().ok()?;
        let transport = AsyncSmtpTransport::<Tokio1Executor>::relay("smtp.gmail.com")
            .ok()?
            .credentials(Credentials::new(user, pass))
            .build();
        Some(Self { transport, sender })
    }

    fn send(&self, email: &str, name: &str) -> Result<(), ApiError> {
        let failed = ApiError(StatusCode::INTERNAL_SERVER_ERROR, "發送登入通知失敗");
        let time = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
        let message = Message::builder().from(self.sender.clone())
            .to(email.parse().map_err(|_| ApiError::bad("無效的電子郵件地址"))?)
            .subject("Mr.Judger登入通知")
            .body(format!("您好，{name}，您剛剛登入了您的 Mr.Judger 帳戶。時間：{time}。如果這不是您本人操作，請立即聯繫開發團隊，謝謝。"))
            .map_err(|_| failed)?;
        let transport = self.transport.clone();
        tokio::spawn(async move {
            if transport.send(message).await.is_err() {
                eprintln!("發送登入通知失敗");
            }
        });
        Ok(())
    }
}

pub async fn notify(State(app): State<App>, headers: HeaderMap, body: Payload) -> ApiResult {
    let id = body.user_id()?;
    app.authorize(&headers, id)?;
    if let Some(db) = &app.db {
        let mailer = app.mail.as_ref().ok_or(ApiError(
            StatusCode::SERVICE_UNAVAILABLE,
            "尚未設定郵件服務",
        ))?;
        let (email, name) =
            sqlx::query_as::<_, (String, String)>("SELECT EMAIL, NAME FROM Accounts WHERE ID = ?")
                .bind(id)
                .fetch_optional(db)
                .await?
                .ok_or(ApiError(
                    StatusCode::NOT_FOUND,
                    "找不到使用者的電子郵件地址",
                ))?;
        mailer.send(&email, &name)?;
    }
    Ok(Json(json!({"message":"登入通知已發送"})))
}

async fn hash(password: &str) -> Result<String, ApiError> {
    let password = password.to_owned();
    tokio::task::spawn_blocking(move || {
        Argon2::default()
            .hash_password(password.as_bytes(), &SaltString::generate(&mut OsRng))
            .map(|encoded| encoded.to_string())
    })
    .await
    .map_err(|_| ApiError::internal())?
    .map_err(|_| ApiError::internal())
}

async fn matches(stored: &str, password: &str) -> Result<bool, ApiError> {
    if !stored.starts_with("$argon2") {
        // Read legacy accounts without changing their password on login.
        return Ok(stored == password);
    }
    let stored = stored.to_owned();
    let password = password.to_owned();
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&stored).is_ok_and(|hash| {
            Argon2::default()
                .verify_password(password.as_bytes(), &hash)
                .is_ok()
        })
    })
    .await
    .map_err(|_| ApiError::internal())
}

pub async fn register(State(app): State<App>, body: Payload) -> ApiResult {
    let name = body.required("username")?.trim();
    let email = body.required("email")?.trim();
    if email.len() > 254 || email.parse::<lettre::Address>().is_err() {
        return Err(ApiError::bad("請輸入有效的電子郵件地址"));
    }
    if name.chars().count() > 12 {
        return Err(ApiError::bad("使用者名稱最多 12 個字"));
    }
    let password = body.required("password")?;
    let duplicate = ApiError::bad("此帳號已被註冊");
    let Some(db) = &app.db else {
        let encoded = hash(password).await?;
        let mut users = app.mock_accounts.lock().unwrap();
        if users.values().any(|u| u.email.eq_ignore_ascii_case(email)) {
            return Err(duplicate);
        }
        let id = users.len() as u64 + 1;
        users.insert(
            id,
            MockAccount {
                name: name.into(),
                email: email.into(),
                password: encoded,
                headshot: "images/profile.png".into(),
                history: Vec::new(),
            },
        );
        return Ok(Json(
            json!({"message":"註冊成功（模擬帳號僅保留至伺服器重啟）", "userId":id}),
        ));
    };
    if sqlx::query("SELECT 1 FROM Accounts WHERE EMAIL = ? LIMIT 1")
        .bind(email)
        .fetch_optional(db)
        .await?
        .is_some()
    {
        return Err(duplicate);
    }
    let result = sqlx::query("INSERT INTO Accounts (NAME, EMAIL, PASSWORD) VALUES (?, ?, ?)")
        .bind(name)
        .bind(email)
        .bind(hash(password).await?)
        .execute(db)
        .await
        .map_err(|e| {
            if e.as_database_error()
                .is_some_and(|e| e.is_unique_violation())
            {
                duplicate
            } else {
                e.into()
            }
        })?;
    Ok(Json(
        json!({"message":"註冊成功", "userId":result.last_insert_id()}),
    ))
}

async fn profile(app: &App, id: u64) -> ApiResult {
    let (name, headshot) = if let Some(db) = &app.db {
        let row = sqlx::query("SELECT NAME, HEADSHOT, IMAGE_FORMAT FROM Accounts WHERE ID = ?")
            .bind(id)
            .fetch_optional(db)
            .await?
            .ok_or(ApiError(StatusCode::UNAUTHORIZED, "請重新登入"))?;
        let pic: Option<&str> = row.try_get_unchecked("HEADSHOT")?;
        let format: Option<&str> = row.try_get("IMAGE_FORMAT")?;
        let url = match (pic, format) {
            (Some(data), Some(kind)) if !data.is_empty() => {
                format!("data:image/{kind};base64,{data}")
            }
            _ => "images/profile.png".to_owned(),
        };
        (row.try_get::<String, _>("NAME")?, url)
    } else {
        app.mock_user(id, |u| (u.name.clone(), u.headshot.clone()))?
    };
    Ok(Json(
        json!({"success":true,"id":id,"headshot":headshot,"name":name}),
    ))
}

pub async fn session(State(app): State<App>, headers: HeaderMap) -> Result<Response, ApiError> {
    let user = match app.session_user(&headers) {
        Some(id) => profile(&app, id).await?,
        None => Json(json!({"success":false})),
    };
    Ok(([("cache-control", "no-store")], user).into_response())
}

pub async fn login(
    State(app): State<App>,
    headers: HeaderMap,
    body: Payload,
) -> Result<Response, ApiError> {
    let email = body.required("email")?.trim();
    let password = body.required("password")?;
    let invalid = || ApiError(StatusCode::UNAUTHORIZED, "帳號或密碼錯誤");
    let (id, stored, recipient) =
        if let Some(db) = &app.db {
            sqlx::query_as::<_,(u64,String,String)>(
            "SELECT CAST(ID AS UNSIGNED), PASSWORD, EMAIL FROM Accounts WHERE EMAIL = ? LIMIT 1"
        ).bind(email).fetch_optional(db).await?.ok_or_else(invalid)?
        } else {
            app.mock_accounts
                .lock()
                .unwrap()
                .iter()
                .find(|(_, u)| u.email.eq_ignore_ascii_case(email))
                .map(|(&id, u)| (id, u.password.clone(), u.email.clone()))
                .ok_or_else(invalid)?
        };
    if !matches(&stored, password).await? {
        return Err(invalid());
    }
    let user = profile(&app, id).await?;
    if let Some(mailer) = &app.mail {
        let _ = mailer.send(&recipient, user.0["name"].as_str().unwrap_or_default());
    }
    Ok(([(SET_COOKIE, app.sessions.create(id, &headers))], user).into_response())
}

pub async fn update_name(State(app): State<App>, headers: HeaderMap, body: Payload) -> ApiResult {
    let id = body.user_id()?;
    let name = body.required("newName")?.trim();
    if name.chars().count() > 12 {
        return Err(ApiError::bad("使用者名稱最多 12 個字"));
    }
    app.authorize(&headers, id)?;
    if let Some(db) = &app.db {
        sqlx::query("UPDATE Accounts SET NAME = ? WHERE ID = ?")
            .bind(name)
            .bind(id)
            .execute(db)
            .await?;
    } else {
        app.mock_user(id, |u| u.name = name.to_owned())?;
    }
    Ok(Json(json!({"success":true})))
}

async fn check_current(app: &App, id: u64, body: &Payload) -> Result<String, ApiError> {
    let invalid = || ApiError(StatusCode::UNAUTHORIZED, "密碼錯誤");
    let current = body.required("currentPassword")?;
    let stored: String = if let Some(db) = &app.db {
        sqlx::query_scalar("SELECT PASSWORD FROM Accounts WHERE ID = ?")
            .bind(id)
            .fetch_optional(db)
            .await?
            .ok_or_else(invalid)?
    } else {
        app.mock_user(id, |u| u.password.clone())?
    };
    if !matches(&stored, current).await? {
        return Err(invalid());
    }
    Ok(stored)
}

pub async fn verify_password(
    State(app): State<App>,
    headers: HeaderMap,
    body: Payload,
) -> ApiResult {
    let id = body.user_id()?;
    app.authorize(&headers, id)?;
    check_current(&app, id, &body).await?;
    Ok(Json(json!({"success":true})))
}

pub async fn update_password(
    State(app): State<App>,
    headers: HeaderMap,
    body: Payload,
) -> ApiResult {
    let id = body.user_id()?;
    let new_password = body.required("newPassword")?;
    app.authorize(&headers, id)?;
    let stored = check_current(&app, id, &body).await?;
    let encoded = hash(new_password).await?;
    if let Some(db) = &app.db {
        let result = sqlx::query(
            "UPDATE Accounts SET PASSWORD = ? WHERE ID = ? AND CAST(PASSWORD AS BINARY) = ?",
        )
        .bind(encoded)
        .bind(id)
        .bind(stored)
        .execute(db)
        .await?;
        if result.rows_affected() != 1 {
            return Err(ApiError(StatusCode::CONFLICT, "密碼已變更，請重試"));
        }
    } else {
        app.mock_user(id, |u| {
            if u.password != stored {
                return Err(ApiError(StatusCode::CONFLICT, "密碼已變更，請重試"));
            }
            u.password = encoded;
            Ok(())
        })??;
    }
    app.sessions.invalidate_others(id, &headers);
    Ok(Json(json!({"success":true, "message":"密碼已更新"})))
}

pub async fn upload(State(app): State<App>, headers: HeaderMap, mut form: Multipart) -> ApiResult {
    let mut id = None;
    let mut picture = None;
    let invalid =
        |e: axum::extract::multipart::MultipartError| ApiError(e.status(), "無效的檔案上傳");
    while let Some(field) = form.next_field().await.map_err(invalid)? {
        match field.name() {
            Some("userId") => id = field.text().await.map_err(invalid)?.parse::<u64>().ok(),
            Some("profile-pic") => {
                let data = field.bytes().await.map_err(invalid)?;
                let kind = if data.starts_with(b"\x89PNG\r\n\x1a\n") {
                    "png"
                } else if data.starts_with(b"\xff\xd8\xff") {
                    "jpeg"
                } else if data.starts_with(b"GIF89a") || data.starts_with(b"GIF87a") {
                    "gif"
                } else if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") {
                    "webp"
                } else {
                    return Err(ApiError::bad("不支援的圖片格式"));
                };
                picture = Some((kind, STANDARD.encode(data)));
            }
            _ => {}
        }
    }
    let (Some(id), Some((kind, encoded))) = (id.filter(|v| *v > 0), picture) else {
        return Err(ApiError::bad("Missing userId or file"));
    };
    app.authorize(&headers, id)?;
    let url = format!("data:image/{kind};base64,{encoded}");
    if let Some(db) = &app.db {
        sqlx::query("UPDATE Accounts SET HEADSHOT = ?, IMAGE_FORMAT = ? WHERE ID = ?")
            .bind(&encoded)
            .bind(kind)
            .bind(id)
            .execute(db)
            .await?;
    } else {
        app.mock_user(id, |u| u.headshot = url.clone())?;
    }
    Ok(Json(json!({"success":true, "headshot":url})))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn passwords_support_existing_and_new_accounts() {
        assert!(matches("old", "old").await.unwrap());
        assert!(!matches("old", "wrong").await.unwrap());
        let encoded = hash("password").await.unwrap();
        assert!(encoded.starts_with("$argon2id$"));
        assert!(matches(&encoded, "password").await.unwrap());
        assert!(!matches(&encoded, "wrong").await.unwrap());
        assert!(
            !matches("$argon2id$broken", "$argon2id$broken")
                .await
                .unwrap()
        );
    }
}
