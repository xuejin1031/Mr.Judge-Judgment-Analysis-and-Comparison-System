mod accounts;
mod analysis;
mod cases;
mod session;

#[cfg(test)]
mod tests;

use axum::{
    Form, Json, Router,
    extract::{DefaultBodyLimit, FromRequest, Request},
    http::{HeaderValue, Method, StatusCode, header::CONTENT_TYPE},
    response::{IntoResponse, Redirect, Response},
    routing::{get, post},
};
use serde_json::{Value, json};
use sqlx::{
    MySqlPool,
    mysql::{MySqlConnectOptions, MySqlPoolOptions},
};
use std::{env, sync::Arc, time::Duration};
use tower_http::{cors::CorsLayer, services::ServeDir};

type App = Arc<AppState>;
type ApiResult = Result<Json<Value>, ApiError>;

struct AppState {
    db: Option<MySqlPool>,
    sessions: session::Sessions,
    mock_accounts: accounts::MockAccounts,
    gemini: analysis::Gemini,
    mail: Option<accounts::Mailer>,
}

#[derive(Debug)]
struct ApiError(StatusCode, &'static str);

impl ApiError {
    fn bad(message: &'static str) -> Self {
        Self(StatusCode::BAD_REQUEST, message)
    }

    fn internal() -> Self {
        Self(StatusCode::INTERNAL_SERVER_ERROR, "伺服器發生錯誤")
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        if let Some(db) = error.as_database_error() {
            eprintln!("MySQL error code: {:?}", db.code());
        } else {
            eprintln!("MySQL query failed: {error}");
        }
        Self::internal()
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"success":false,"message":self.1}))).into_response()
    }
}

// Older clients submit form fields. The browser also sends numeric IDs as strings.
struct Payload(Value);

impl<S: Send + Sync> FromRequest<S> for Payload {
    type Rejection = ApiError;

    async fn from_request(req: Request, state: &S) -> Result<Self, ApiError> {
        let is_form = req.headers().get(CONTENT_TYPE).is_some_and(|h| {
            h.as_bytes()
                .starts_with(b"application/x-www-form-urlencoded")
        });
        if is_form {
            Form::<Value>::from_request(req, state)
                .await
                .map(|v| Self(v.0))
                .map_err(|e| ApiError(e.status(), "無效的表單"))
        } else {
            Json::<Value>::from_request(req, state)
                .await
                .map(|v| Self(v.0))
                .map_err(|e| ApiError(e.status(), "無效的 JSON"))
        }
    }
}

impl Payload {
    fn text(&self, key: &str) -> &str {
        self.0[key].as_str().unwrap_or_default()
    }

    fn required(&self, key: &str) -> Result<&str, ApiError> {
        let value = self.text(key);
        if value.trim().is_empty() {
            return Err(ApiError::bad("缺少必填欄位"));
        }
        Ok(value)
    }

    fn user_id(&self) -> Result<u64, ApiError> {
        self.0["userId"]
            .as_u64()
            .or_else(|| self.text("userId").parse().ok())
            .filter(|id| *id > 0)
            .ok_or(ApiError::bad("缺少有效的 userId"))
    }
}

fn router(state: App, origin: HeaderValue) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(origin)
        .allow_credentials(true)
        .allow_headers([CONTENT_TYPE])
        .allow_methods([Method::GET, Method::POST]);
    let mut app = Router::new()
        .route(
            "/",
            get(|| async { Redirect::temporary("/pages/homepage.html") }),
        )
        .route("/register", post(accounts::register))
        .route("/login", post(accounts::login))
        .route("/session", get(accounts::session))
        .route("/logout", post(session::logout))
        .route("/loginNotification", post(accounts::notify))
        .route("/updateName", post(accounts::update_name))
        .route("/verifyPassword", post(accounts::verify_password))
        .route("/updatePassword", post(accounts::update_password))
        .route("/uploadProfilePic", post(accounts::upload))
        .route("/gemini", post(analysis::generate))
        .route("/save-history", post(analysis::save))
        .route("/historicalRecord", post(analysis::history))
        .route("/getCases", get(cases::get))
        .route("/getJudgeResults", get(cases::judges))
        .route("/searchCases", post(cases::search))
        .route("/searchLaws", post(cases::laws))
        .layer(DefaultBodyLimit::max(8 * 1024 * 1024))
        .layer(cors);
    // Never serve the repository root, which contains .env and backend sources.
    for dir in ["pages", "assets", "css", "js", "images", "style"] {
        app = app.nest_service(&format!("/{dir}"), ServeDir::new(dir));
    }
    app.with_state(state)
}

fn setting(key: &str, fallback: &str) -> String {
    env::var(key)
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| fallback.to_owned())
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    if let Err(e) = dotenvy::from_path(".env")
        && !e.not_found()
    {
        return Err(e.into());
    }
    let port: u16 = setting("PORT", "3000").parse()?;
    let origin = setting("CORS_ORIGIN", "http://localhost:8000");
    if origin == "*" {
        return Err("CORS_ORIGIN must be an explicit origin when using cookies".into());
    }
    let db = match setting("USE_MOCK", "true").as_str() {
        "true" => {
            println!("MOCK 模式，使用範例資料，不會連接外部服務");
            None
        }
        "false" => {
            let options = MySqlConnectOptions::new()
                .host(&setting("DB_HOST", "127.0.0.1"))
                .port(setting("DB_PORT", "3306").parse()?)
                .username(&setting("DB_USER", "root"))
                .password(&setting("DB_PASSWORD", ""))
                .database(&setting("DB_NAME", "judgement_analysis"))
                .charset("utf8mb4");
            Some(
                MySqlPoolOptions::new()
                    .max_connections(setting("DB_CONNECTION_LIMIT", "10").parse()?)
                    .acquire_timeout(Duration::from_secs(10))
                    .connect_lazy_with(options),
            )
        }
        _ => return Err("USE_MOCK must be true or false".into()),
    };
    let state = AppState {
        mail: db.as_ref().and_then(|_| accounts::Mailer::from_env()),
        db,
        sessions: Default::default(),
        mock_accounts: Default::default(),
        gemini: analysis::Gemini::from_env()?,
    };
    let app = router(Arc::new(state), origin.parse()?);
    let listener = tokio::net::TcpListener::bind(("127.0.0.1", port)).await?;
    println!(
        "判決書分析系統 http://localhost:{}/",
        listener.local_addr()?.port()
    );
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
