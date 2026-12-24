use super::*;
use axum::http::HeaderMap;
use axum::{
    body::{Body, to_bytes},
    http::{
        Request as HttpRequest,
        header::{ACCESS_CONTROL_ALLOW_ORIGIN, ACCESS_CONTROL_REQUEST_METHOD, COOKIE, ORIGIN},
    },
};
use tower::ServiceExt;

fn state(mock: bool) -> AppState {
    AppState {
        db: (!mock).then(|| {
            MySqlPoolOptions::new()
                .connect_lazy_with(MySqlConnectOptions::new().host("127.0.0.1").port(1))
        }),
        sessions: Default::default(),
        mock_accounts: Default::default(),
        gemini: analysis::Gemini {
            client: reqwest::Client::builder().no_proxy().build().unwrap(),
            url: "http://127.0.0.1:1".into(),
            key: String::new(),
        },
        mail: None,
    }
}

fn app(s: AppState) -> Router {
    router(
        Arc::new(s),
        HeaderValue::from_static("http://localhost:8000"),
    )
}

async fn read(response: Response, status: u16) -> Value {
    assert_eq!(response.status(), status);
    let bytes = to_bytes(response.into_body(), 1_000_000).await.unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn post(app: &Router, path: &str, body: Value, status: u16) -> Value {
    let request = HttpRequest::post(path)
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    read(app.clone().oneshot(request).await.unwrap(), status).await
}

#[tokio::test]
async fn mock_analysis_follows_browser_contract() {
    let app = app(state(true));
    let response = post(
        &app,
        "/gemini",
        json!({"contents":[{"parts":[{"text":"測試"}]}]}),
        200,
    )
    .await;
    assert_eq!(
        response["candidates"][0]["content"]["parts"][0]["text"],
        "MOCK 分析結果"
    );
    assert_eq!(
        post(&app, "/gemini", json!({"contents":[]}), 400).await["message"],
        "缺少有效的分析內容"
    );
}

#[tokio::test]
async fn mock_search_endpoints_preserve_keys_and_types() {
    let app = app(state(true));
    let cases = post(&app, "/searchCases", json!({}), 200).await;
    assert_eq!(cases[0]["裁判案由"], "違約");
    let laws = post(&app, "/searchLaws", json!({"keyword":"民法"}), 200).await;
    assert_eq!(laws[0]["法律名稱"], "民法");
    for (path, field, expected) in [
        ("/getCases?caseReason=example", "裁判日期", "2023-01-01"),
        (
            "/getJudgeResults?judgeName=example",
            "winPercentage",
            "60.00",
        ),
    ] {
        let req = HttpRequest::get(path).body(Body::empty()).unwrap();
        let data = read(app.clone().oneshot(req).await.unwrap(), 200).await;
        assert_eq!(data[0][field], expected);
    }
}

async fn register_and_login(app: &Router) -> String {
    let account = json!({"username":"測試者","email":"example@example.org","password":"demo"});
    assert_eq!(post(app, "/register", account, 200).await["userId"], 1);
    let request = HttpRequest::post("/login")
        .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(Body::from("email=example%40example.org&password=demo"))
        .unwrap();
    let response = app.clone().oneshot(request).await.unwrap();
    let cookie = response.headers()["set-cookie"]
        .to_str()
        .unwrap()
        .split(';')
        .next()
        .unwrap()
        .to_owned();
    assert_eq!(read(response, 200).await["name"], "測試者");
    cookie
}

async fn signed(app: &Router, cookie: &str, path: &str, data: Value, status: u16) -> Value {
    let request = HttpRequest::post(path)
        .header(COOKIE, cookie)
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(data.to_string()))
        .unwrap();
    read(app.clone().oneshot(request).await.unwrap(), status).await
}

#[tokio::test]
async fn accounts_validate_credentials_and_revoke_old_sessions() {
    let app = app(state(true));
    let cookie = register_and_login(&app).await;
    let account = json!({"username":"測試者","email":"example@example.org","password":"demo"});
    post(&app, "/register", account.clone(), 400).await;
    post(&app, "/register", json!({}), 400).await;
    post(
        &app,
        "/register",
        json!({"username":"demo","email":"invalid","password":"pw"}),
        400,
    )
    .await;
    let other = HttpRequest::post("/login")
        .header(CONTENT_TYPE, "application/json")
        .body(Body::from(account.to_string()))
        .unwrap();
    let response = app.clone().oneshot(other).await.unwrap();
    let old = response.headers()["set-cookie"].to_str().unwrap();
    let changes =
        json!({"userId":"1","currentPassword":"demo","newPassword":"changed","newName":"新名字"});
    signed(
        &app,
        &cookie,
        "/updatePassword",
        json!({"userId":1,"currentPassword":"bad","newPassword":"new"}),
        401,
    )
    .await;
    for path in [
        "/updateName",
        "/verifyPassword",
        "/loginNotification",
        "/updatePassword",
    ] {
        signed(&app, &cookie, path, changes.clone(), 200).await;
    }
    signed(&app, old, "/historicalRecord", json!({"userId":1}), 401).await;
    post(&app, "/login", account, 401).await;
    let logged = post(
        &app,
        "/login",
        json!({"email":"example@example.org","password":"changed"}),
        200,
    )
    .await;
    assert_eq!(logged["name"], "新名字");
    signed(&app, &cookie, "/logout", json!({}), 200).await;
    signed(&app, &cookie, "/updateName", changes, 401).await;
}

#[tokio::test]
async fn history_requires_its_owner() {
    let app = app(state(true));
    let cookie = register_and_login(&app).await;
    let record = json!({"userId":"1","fullPdfText":"判決","geminiText":"摘要"});
    post(&app, "/save-history", record.clone(), 401).await;
    signed(&app, &cookie, "/save-history", record, 200).await;
    let data = signed(&app, &cookie, "/historicalRecord", json!({"userId":1}), 200).await;
    assert_eq!(data["data"][0]["fullPdfText"], "判決");
    signed(&app, &cookie, "/historicalRecord", json!({"userId":2}), 401).await;
}

#[tokio::test]
async fn multipart_upload_uses_file_signature_and_accepts_file_first() {
    let app = app(state(true));
    let cookie = register_and_login(&app).await;
    for (bytes, status) in [(b"GIF89a".as_slice(), 200), (b"text".as_slice(), 400)] {
        let body = [
            b"--pic\r\nContent-Disposition: form-data; name=\"profile-pic\"; filename=\"test.gif\"\r\nContent-Type: image/gif\r\n\r\n".as_slice(),
            bytes,
            b"\r\n--pic\r\nContent-Disposition: form-data; name=\"userId\"\r\n\r\n1\r\n--pic--\r\n"
        ].concat();
        let request = HttpRequest::post("/uploadProfilePic")
            .header(COOKIE, &cookie)
            .header(CONTENT_TYPE, "multipart/form-data; boundary=pic")
            .body(Body::from(body))
            .unwrap();
        let data = read(app.clone().oneshot(request).await.unwrap(), status).await;
        if status == 200 {
            assert_eq!(data["headshot"], "data:image/gif;base64,R0lGODlh");
        }
    }
}

#[tokio::test]
async fn production_validation_precedes_database_access() {
    let app = app(state(false));
    post(&app, "/searchLaws", json!({"keyword":" "}), 400).await;
    post(&app, "/searchCases", json!({}), 400).await;
    let invalid = json!({"startYear":"2023","startMonth":"2","startDay":"29",
                         "endYear":2024,"endMonth":3,"endDay":1});
    let res = post(&app, "/searchCases", invalid, 400).await;
    assert_eq!(res["message"], "無效的日期格式");
    let reversed = json!({"startYear":"2024","startMonth":"2","startDay":"29",
                          "endYear":2024,"endMonth":2,"endDay":28});
    assert_eq!(
        post(&app, "/searchCases", reversed, 400).await["message"],
        "開始日期不能晚於結束日期"
    );
    post(&app, "/gemini", json!({"contents":[{}]}), 500).await;
    for path in [
        "/updateName",
        "/updatePassword",
        "/verifyPassword",
        "/loginNotification",
        "/historicalRecord",
        "/save-history",
    ] {
        post(
            &app,
            path,
            json!({"userId":1,"newName":"test","newPassword":"new"}),
            401,
        )
        .await;
    }
}

#[tokio::test]
async fn sessions_are_bound_to_one_account_and_revoked_on_logout() {
    let state = Arc::new(state(false));
    let cookie = state.sessions.create(7, &HeaderMap::new());
    let mut headers = HeaderMap::new();
    headers.insert(COOKIE, cookie.split(';').next().unwrap().parse().unwrap());
    state.authorize(&headers, 7).unwrap();
    assert!(state.authorize(&headers, 8).is_err());
    let _ = session::logout(axum::extract::State(state.clone()), headers.clone()).await;
    assert!(state.authorize(&headers, 7).is_err());
}

#[tokio::test]
async fn gemini_forwards_only_contents_and_preserves_upstream_status() {
    let upstream = Router::new().route("/model", post_handler());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut s = state(false);
    s.gemini.url = format!("http://{}/model", listener.local_addr().unwrap());
    s.gemini.key = "test-key".into();
    let server = tokio::spawn(async move { axum::serve(listener, upstream).await.unwrap() });
    let res = post(
        &app(s),
        "/gemini",
        json!({"contents":[{"text":"case"}],"ignored":true}),
        429,
    )
    .await;
    assert_eq!(res["error"], "test");
    server.abort();

    fn post_handler() -> axum::routing::MethodRouter {
        axum::routing::post(|headers: HeaderMap, Json(body): Json<Value>| async move {
            assert_eq!(headers["x-goog-api-key"], "test-key");
            assert_eq!(body, json!({"contents":[{"text":"case"}]}));
            (StatusCode::TOO_MANY_REQUESTS, Json(json!({"error":"test"})))
        })
    }
}

#[tokio::test]
async fn static_assets_are_public_but_config_and_sources_are_private() {
    let app = app(state(true));
    for (path, status) in [
        ("/", 307),
        ("/pages/homepage.html", 200),
        ("/js/auth-client.js", 200),
        ("/.env", 404),
        ("/backend/main.rs", 404),
        ("/pages/%2e%2e/.env", 404),
    ] {
        let request = HttpRequest::get(path).body(Body::empty()).unwrap();
        assert_eq!(
            app.clone().oneshot(request).await.unwrap().status(),
            status,
            "{path}"
        );
    }
    let request = HttpRequest::builder()
        .method(Method::OPTIONS)
        .uri("/login")
        .header(ORIGIN, "http://localhost:8000")
        .header(ACCESS_CONTROL_REQUEST_METHOD, "POST")
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    assert_eq!(
        response.headers()[ACCESS_CONTROL_ALLOW_ORIGIN],
        "http://localhost:8000"
    );
}
