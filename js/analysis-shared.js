const ANALYSIS_API_KEY = "REDACTED_GOOGLE_API_KEY";
const ANALYSIS_API_URL =
  `https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent?key=${ANALYSIS_API_KEY}`;

const CASE_REASON_PROMPT =
  "請問此案件以台灣現有的法律裁判案由是甚麼？請一定要給我個答案，且答案必須是完全符合以下其中之一裁判案由，並回覆我裁判案由名稱就好:清償借款、給付借款、返還借款、損害賠償、遷讓房屋、清償債務、分割共有物、侵權行為損害賠償、分割遺產、損害賠償(交通)、給付工程款、給付電信費、返還不當得利、給付工資、侵權行為損害賠償(交通)、給付資遣費、返還信用卡消費款、返還消費借貸款、請求分割共有物、請求損害賠償、給付買賣價金、給付貨款、給付承攬報酬、返還價金、請求給付資遣費、請求遷讓房屋、給付違約金、給付退休金差額、撤銷遺產分割登記、代位分割遺產、代位請求分割遺產、請求侵權行為損害賠償、給付簽帳卡消費款、給付薪資、請求給付薪資、給付報酬、請求給付工資、返還土地、返還買賣價金、請求清償借款、返還所有物、返還投資款、債務不履行損害賠償、給付保險金、給付租金、給付扣押款、給付分期買賣價金、請求分割遺產、返還代墊款、返還租賃物、返還房屋、返還定金、失業給付損害賠償、遷讓土地、給付薪資扣押款、給付服務費、請求給付工程款、給付委任報酬、給付職業災害補償、給付代墊款、請求給付職業災害補償、給付服務報酬、給付管理費、履行遺產分割協議、返還股份、返還牌照、請求返還不當得利、拆除地上物返還土地、返還借名登記土地、返還不動產、返還押租金、國家損害賠償、請求職業災害損害賠償、侵權配偶權損害賠償、返還代墊借款、確認借款債權不存在、遷讓房地、給付差額價金、給付應分擔款、給付薪資債權、給付合夥清算財產、給付薪資差額、收取給付保險解約金、給付代收款項、給付預告工資、給付醫療費用、給付電費、給付必要費用、給付醫療費、給付信用卡消費款、給付加班費、給付獎助學金、給付票款、給付土地尾款、給付工資獎金、給付工資差額、給付款項、給付房地使用補償金、請求給付遲延利息、請求給付扣押款、變價分割共有物、返還報酬、返還履約保證金、返還工程款、返還保管物、返還派下全員證明書、請求返還買賣價金、返還本票、返還權狀、返還稅籍登記、返還墊付款、返還服務費、返還金錢、返還不動產所有權、返還買賣價款、返還承攬報酬、返還款項、請求返還押租保證金、請求返還土地、請求返還價金、返還租金及支票、返還投資金、返還獎金、返還房地、返還保險費、返還保管款、返還就學貸款、返還墊款，不准擅自更改以上裁判案由文字";

async function analysisGenerateText(fullText) {
  const response = await fetch(ANALYSIS_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: fullText,
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorMessage = await response.text();
    throw new Error(`API request failed: ${response.status} ${errorMessage}`);
  }

  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    throw new Error("API 回應結構不正確");
  }

  return text;
}

async function analysisIdentifyCaseReason(sourceText) {
  const caseReason = await analysisGenerateText(
    `${sourceText}\n\n${CASE_REASON_PROMPT}`
  );
  const normalizedCaseReason = caseReason.trim();
  localStorage.setItem("caseReason", normalizedCaseReason);
  localStorage.setItem("judgeName", normalizedCaseReason);
  return normalizedCaseReason;
}

async function analysisSaveHistory(fullPdfText, geminiText) {
  const userId = localStorage.getItem("userId");

  if (!userId) {
    return;
  }

  const historyResponse = await fetch("http://localhost:3000/save-history", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      userId,
      fullPdfText,
      geminiText,
    }),
  });

  if (!historyResponse.ok) {
    throw new Error("Failed to save history.");
  }
}

async function analysisExtractPdfText(file) {
  if (!file) {
    throw new Error("請選擇一個PDF文件進行分析。");
  }

  const arrayBuffer = await file.arrayBuffer();
  const pdfData = new Uint8Array(arrayBuffer);
  const loadingTask = pdfjsLib.getDocument({ data: pdfData });
  const pdf = await loadingTask.promise;
  let fullPdfText = "";

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    const pageText = textContent.items.map((item) => item.str).join(" ");
    fullPdfText += `${pageText}\n`;
  }

  return fullPdfText;
}

window.AnalysisShared = {
  generateText: analysisGenerateText,
  identifyCaseReason: analysisIdentifyCaseReason,
  saveHistory: analysisSaveHistory,
  extractPdfText: analysisExtractPdfText,
};
