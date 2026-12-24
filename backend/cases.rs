use crate::{ApiError, ApiResult, App, Payload};
use axum::{
    Json,
    extract::{Query, State},
};
use chrono::NaiveDate;
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{Column, Row, TypeInfo, ValueRef, mysql::MySqlRow};

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Filters {
    case_reason: String,
    judge_name: String,
    case_result: String,
}

fn sample() -> Json<Value> {
    Json(
        json!([{"id":1, "裁判案由":"違約","法官姓名":"王大明","裁判日期":"2023-01-01",
        "內文":"範例判決內文：當事人A於2020年與B簽訂契約..."}]),
    )
}

// Both search APIs return all columns, including installation-specific fields.
fn results(rows: Vec<MySqlRow>) -> ApiResult {
    let mut results = Vec::with_capacity(rows.len());
    for row in rows {
        let mut object = serde_json::Map::new();
        for (i, col) in row.columns().iter().enumerate() {
            let raw = row.try_get_raw(i)?;
            let value = if raw.is_null() {
                Value::Null
            } else {
                match col.type_info().name() {
                    "TINYINT" | "SMALLINT" | "MEDIUMINT" | "INT" | "BIGINT" | "BOOLEAN" => {
                        json!(row.try_get::<i64, _>(i)?)
                    }
                    ty if ty.ends_with(" UNSIGNED") => json!(row.try_get::<u64, _>(i)?),
                    "FLOAT" => json!(row.try_get::<f32, _>(i)?),
                    "DOUBLE" => json!(row.try_get::<f64, _>(i)?),
                    "DATE" => json!(row.try_get::<NaiveDate, _>(i)?),
                    "DATETIME" | "TIMESTAMP" => json!(row.try_get::<chrono::NaiveDateTime, _>(i)?),
                    _ => json!(row.try_get_unchecked::<&str, _>(i)?),
                }
            };
            object.insert(col.name().to_owned(), value);
        }
        results.push(Value::Object(object));
    }
    Ok(Json(Value::Array(results)))
}

pub async fn get(State(app): State<App>, Query(filters): Query<Filters>) -> ApiResult {
    let Some(db) = &app.db else {
        return Ok(sample());
    };
    let reason = if filters.case_reason.is_empty() {
        filters.judge_name
    } else {
        filters.case_reason
    };
    let rows = sqlx::query(
        "SELECT DISTINCT id, 裁判案由, 法官姓名, DATE_FORMAT(裁判日期, '%Y-%m-%d') AS 裁判日期, 內文
         FROM `Table` WHERE 裁判案由 = ? AND (? = '' OR 判決結果 LIKE CONCAT('%', ?, '%'))
         ORDER BY RAND() LIMIT 10",
    )
    .bind(reason)
    .bind(&filters.case_result)
    .bind(&filters.case_result)
    .fetch_all(db)
    .await?;
    results(rows)
}

fn parse_date(body: &Payload, prefix: &str) -> Result<NaiveDate, ApiError> {
    let component = |name: &str| {
        let field = &body.0[format!("{prefix}{name}")];
        if field.is_null() || field == "" {
            return Err(ApiError::bad("日期欄位不能為空"));
        }
        field
            .as_str()
            .and_then(|s| s.parse::<u32>().ok())
            .or_else(|| field.as_u64().and_then(|n| n.try_into().ok()))
            .ok_or(ApiError::bad("無效的日期格式"))
    };
    let year = component("Year")?;
    NaiveDate::from_ymd_opt(year as i32, component("Month")?, component("Day")?)
        .filter(|_| (1000..=9999).contains(&year))
        .ok_or(ApiError::bad("無效的日期格式"))
}

pub async fn search(State(app): State<App>, body: Payload) -> ApiResult {
    let Some(db) = &app.db else {
        return Ok(sample());
    };
    let start = parse_date(&body, "start")?;
    let end = parse_date(&body, "end")?;
    if start > end {
        return Err(ApiError::bad("開始日期不能晚於結束日期"));
    }
    let reason = body.text("reason");
    let text = body.text("mainText").replace([' ', '\r', '\n'], "");
    let rows = sqlx::query(
        "SELECT * FROM `Table`
         WHERE 裁判日期 >= ? AND 裁判日期 < DATE_ADD(?, INTERVAL 1 DAY)
         AND (? = '' OR 裁判案由 LIKE CONCAT('%', ?, '%'))
         AND REPLACE(REPLACE(REPLACE(主文, CHAR(10), ''), CHAR(13), ''), ' ', '') LIKE ?
         ORDER BY 裁判日期 DESC LIMIT 100",
    )
    .bind(start)
    .bind(end)
    .bind(reason)
    .bind(reason)
    .bind(format!("%{text}%"))
    .fetch_all(db)
    .await?;
    results(rows)
}

pub async fn laws(State(app): State<App>, body: Payload) -> ApiResult {
    let Some(db) = &app.db else {
        return Ok(Json(
            json!([{"法律名稱":"民法","條文內容":"民法第xxx條..."}]),
        ));
    };
    let keyword = body.text("keyword").trim();
    if keyword.is_empty() {
        return Err(ApiError::bad("關鍵字為必填"));
    }
    let pattern = format!("%{keyword}%");
    let rows = sqlx::query("SELECT * FROM 民法知識庫 WHERE 法律名稱 LIKE ? OR 條文內容 LIKE ?")
        .bind(&pattern)
        .bind(&pattern)
        .fetch_all(db)
        .await?;
    results(rows)
}

pub async fn judges(State(app): State<App>, Query(filters): Query<Filters>) -> ApiResult {
    let Some(db) = &app.db else {
        return Ok(Json(
            json!([{"judgeName":"王大明","winPercentage":"60.00","losePercentage":"40.00"}]),
        ));
    };
    // The original client uses judgeName to pass the reason for the case.
    let rows = sqlx::query_as::<_, (String, i64, i64)>(
        "SELECT COALESCE(法官姓名, ''), CAST(SUM(原告勝率 = 1) AS SIGNED), CAST(COUNT(*) AS SIGNED)
         FROM `Table` WHERE 裁判案由 = ? AND 原告勝率 IN (0, 1) GROUP BY 法官姓名",
    )
    .bind(filters.judge_name)
    .fetch_all(db)
    .await?;
    let values = rows.into_iter().map(|(name, wins, total)| {
        let percent = |count: i64| format!("{:.2}", count as f64 * 100.0 / total as f64);
        json!({"judgeName":name, "winPercentage":percent(wins), "losePercentage":percent(total-wins)})
    }).collect();
    Ok(Json(Value::Array(values)))
}
