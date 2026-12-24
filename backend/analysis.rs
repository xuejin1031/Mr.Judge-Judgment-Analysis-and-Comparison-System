use crate::{ApiError, ApiResult, App, Payload, setting};
use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode, header::CONTENT_TYPE},
    response::{IntoResponse, Response},
};
use serde_json::json;
use std::time::Duration;

pub struct Gemini {
    pub client: reqwest::Client,
    pub url: String,
    pub key: String,
}

impl Gemini {
    pub fn from_env() -> Result<Self, reqwest::Error> {
        let base = setting(
            "GEMINI_API_URL",
            "https://generativelanguage.googleapis.com",
        );
        let model = setting("GEMINI_MODEL", "gemini-1.5-flash");
        Ok(Self {
            client: reqwest::Client::builder()
                .timeout(Duration::from_secs(90))
                .redirect(reqwest::redirect::Policy::none())
                .build()?,
            url: format!(
                "{}/v1/models/{model}:generateContent",
                base.trim_end_matches('/')
            ),
            key: setting("GEMINI_API_KEY", ""),
        })
    }
}

pub async fn generate(State(app): State<App>, body: Payload) -> Result<Response, ApiError> {
    let contents = body.0["contents"]
        .as_array()
        .filter(|a| !a.is_empty())
        .ok_or(ApiError::bad("缺少有效的分析內容"))?;
    if app.db.is_none() {
        return Ok(Json(json!({
            "candidates":[{"content":{"parts":[{"text":"MOCK 分析結果"}]}}]
        }))
        .into_response());
    }
    let gemini = &app.gemini;
    if gemini.key.is_empty() {
        return Err(ApiError(
            StatusCode::INTERNAL_SERVER_ERROR,
            "尚未設定 GEMINI_API_KEY",
        ));
    }
    let failed = |_| ApiError(StatusCode::BAD_GATEWAY, "Gemini API 請求失敗");
    let response = gemini
        .client
        .post(&gemini.url)
        .header("x-goog-api-key", &gemini.key)
        .json(&json!({"contents":contents}))
        .send()
        .await
        .map_err(failed)?;
    Ok((
        response.status(),
        [(CONTENT_TYPE, "application/json")],
        response.bytes().await.map_err(failed)?,
    )
        .into_response())
}

pub async fn save(State(app): State<App>, headers: HeaderMap, body: Payload) -> ApiResult {
    let id = body.user_id()?;
    app.authorize(&headers, id)?;
    let text = body.required("fullPdfText")?;
    let summary = body.required("geminiText")?;
    if let Some(db) = &app.db {
        sqlx::query("INSERT INTO History (userId, fullPdfText, geminiText) VALUES (?, ?, ?)")
            .bind(id)
            .bind(text)
            .bind(summary)
            .execute(db)
            .await?;
    } else {
        app.mock_user(id, |u| u.history.push((text.into(), summary.into())))?;
    }
    Ok(Json(json!({"success":true})))
}

pub async fn history(State(app): State<App>, headers: HeaderMap, body: Payload) -> ApiResult {
    let id = body.user_id()?;
    app.authorize(&headers, id)?;
    let rows = if let Some(db) = &app.db {
        sqlx::query_as::<_, (String, String)>(
            "SELECT fullPdfText, geminiText FROM History WHERE userId = ?",
        )
        .bind(id)
        .fetch_all(db)
        .await?
    } else {
        app.mock_user(id, |u| u.history.clone())?
    };
    if rows.is_empty() {
        return Ok(Json(
            json!({"success":false,"message":"The records found for this user is empty. 您的歷史紀錄為空。"}),
        ));
    }
    let data: Vec<_> = rows
        .into_iter()
        .map(|(text, summary)| json!({"fullPdfText":text, "geminiText":summary}))
        .collect();
    Ok(Json(json!({"success":true, "data":data})))
}
