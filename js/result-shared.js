let resultOriginalOrder = [];

function resultInitializeCaseList() {
  const caseList = document.getElementById("caseList");
  const cases = Array.from(caseList.getElementsByClassName("case-item"));
  resultOriginalOrder = cases.slice();
}

function resultExtractDate(caseItem) {
  const innerHTML = caseItem.innerHTML;
  const dateMatch = innerHTML.match(/<strong>裁判日期:<\/strong>\s*([0-9-]+)/);

  if (dateMatch && dateMatch[1]) {
    return new Date(dateMatch[1].trim());
  }

  console.error("裁判日期 not found in button innerHTML:", innerHTML);
  return new Date(0);
}

function resultSortCases(criteria) {
  const caseList = document.getElementById("caseList");
  const cases = Array.from(caseList.getElementsByClassName("case-item"));

  if (criteria === "default") {
    caseList.innerHTML = "";
    resultOriginalOrder.forEach((caseItem) => caseList.appendChild(caseItem));
    return;
  }

  cases.sort((a, b) => {
    const dateA = resultExtractDate(a);
    const dateB = resultExtractDate(b);

    if (criteria === "date-asc") {
      return dateA - dateB;
    }

    if (criteria === "date-desc") {
      return dateB - dateA;
    }

    return 0;
  });

  caseList.innerHTML = "";
  cases.forEach((caseItem) => caseList.appendChild(caseItem));
}

function resultFormatGeminiText(geminiText) {
  return geminiText
    ? geminiText
        .replace(/\#\#/g, "🧑🏻‍⚖️")
        .replace(/\*\*/g, "")
        .replace(/\*/g, "•")
        .replace(/\n/g, "<br>")
    : "";
}

function resultDisplayGeminiText(text) {
  const container = document.getElementById("geminiText");

  if (!container) {
    return;
  }

  container.innerHTML = "";

  if (typeof text !== "string") {
    console.error("Gemini 回傳的內容不是字符串：", text);
    return;
  }

  const lines = text.split(/<br\s*\/?>/);

  lines.forEach((line, index) => {
    const lineElement = document.createElement("div");
    lineElement.textContent = line;
    lineElement.classList.add("fade-in-line");
    lineElement.style.animationDelay = `${index * 0.1}s`;
    container.appendChild(lineElement);
  });
}

function resultTruncateText(text, maxLength) {
  if (!text) return "";
  return text.length > maxLength ? `${text.substring(0, maxLength)}...` : text;
}

async function resultGenerateAnalysis(baseText, caseText, prompt) {
  try {
    const analysisResult = await AnalysisShared.generateText(
      `案件一:\n${baseText}\n案件二:\n${caseText}\n\n${prompt}`
    );

    return analysisResult
      .replace(/\#\#/g, "⚖️")
      .replace(/\*\*/g, "")
      .replace(/\*/g, "•")
      .replace(/\n/g, "<br>");
  } catch (error) {
    console.error("Error:", error);
    return "分析失敗，請稍後再試。";
  }
}

function resultCloseDynamicModal(modal, modalBackground) {
  modal.classList.remove("showing");
  modal.classList.add("hiding");
  modalBackground.style.display = "none";

  setTimeout(() => {
    document.body.removeChild(modal);
    document.body.removeChild(modalBackground);
  }, 300);
}

async function resultOpenCaseAnalysisModal(caseData, baseText, comparisonPrompt) {
  const modalBackground = document.createElement("div");
  modalBackground.classList.add("modal-background");

  const video = document.createElement("video");
  video.src = "../assets/videos/Abstract Colorful Motion Background.mp4";
  video.autoplay = true;
  video.loop = true;
  video.muted = true;
  video.playsInline = true;
  video.disablePictureInPicture = true;

  modalBackground.appendChild(video);
  document.body.appendChild(modalBackground);

  const modal = document.createElement("div");
  modal.classList.add("modal-content", "showing");
  modal.innerHTML = `
    <span class="close-button">&times;</span>
    <h2>案件詳細內容</h2>
    <p><strong>裁判案由:</strong> ${caseData.裁判案由}</p>
    <p><strong>法官姓名:</strong> ${caseData.法官姓名}</p>
    <p><strong>裁判日期:</strong> ${caseData.裁判日期}</p>
    <p><strong>內文:</strong> ${caseData.內文}</p>
    <p id="analysisResult" style="color: orange;"></br><strong>為何會有不同的判決結果?</strong><br>正在生成分析結果...</p>
  `;
  document.body.appendChild(modal);

  modal.style.display = "block";
  modalBackground.style.display = "block";

  const analysisResult = await resultGenerateAnalysis(
    baseText,
    caseData.內文,
    comparisonPrompt
  );
  document.getElementById(
    "analysisResult"
  ).innerHTML = `</br><strong>為何會有不同的判決結果?</strong><br>${analysisResult}`;

  const closeButton = modal.querySelector(".close-button");
  closeButton.addEventListener("click", () =>
    resultCloseDynamicModal(modal, modalBackground)
  );
  modalBackground.addEventListener("click", () =>
    resultCloseDynamicModal(modal, modalBackground)
  );
}

async function resultSendQuestion(buildQuestionContext) {
  const loadingIndicator = document.getElementById("loadingIndicator");
  const question = document.getElementById("user-question").value.trim();
  const sendButton = document.getElementById("send-question-button");

  if (!question) {
    alert("請輸入您的問題");
    return;
  }

  loadingIndicator.style.display = "block";
  sendButton.classList.add("disabled");
  sendButton.disabled = true;

  try {
    const replyText = await AnalysisShared.generateText(
      buildQuestionContext(question)
    );
    const formattedReplyText = replyText
      .replace(/\*\*/g, "")
      .replace(/\*/g, "")
      .replace(/\n/g, "<br>");

    document.getElementById(
      "response-container"
    ).innerHTML = `<p><strong>Mr.Judger:</strong> ${formattedReplyText}</p>`;
  } catch (error) {
    console.error("Error:", error);
    alert("分析失敗，請稍後再試：" + error.message);
  } finally {
    loadingIndicator.style.display = "none";
    sendButton.classList.remove("disabled");
    sendButton.disabled = false;
  }
}

function resultShowDialog() {
  const dialogOverlay = document.getElementById("dialog-overlay");
  dialogOverlay.classList.remove("hiding");
  dialogOverlay.classList.add("showing");
  dialogOverlay.style.visibility = "visible";
}

function resultHideDialog() {
  const dialogOverlay = document.getElementById("dialog-overlay");
  dialogOverlay.classList.remove("showing");
  dialogOverlay.classList.add("hiding");

  setTimeout(() => {
    dialogOverlay.style.visibility = "hidden";
  }, 300);
}

function resultBindDialogEvents(buildQuestionContext) {
  document
    .getElementById("advanced-question-button")
    .addEventListener("click", resultShowDialog);
  document
    .getElementById("close-button")
    .addEventListener("click", resultHideDialog);
  document
    .getElementById("send-question-button")
    .addEventListener("click", () => resultSendQuestion(buildQuestionContext));
  document
    .getElementById("user-question")
    .addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        resultSendQuestion(buildQuestionContext);
      }
    });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      resultHideDialog();
    }
  });
  document
    .getElementById("dialog-overlay")
    .addEventListener("click", (event) => {
      if (event.target === document.getElementById("dialog-overlay")) {
        resultHideDialog();
      }
    });
}

function resultBindFadeEffect() {
  const fadeEffect = document.getElementById("fadeEffect");
  fadeEffect.addEventListener("click", () => {
    const hiddenItems = document.querySelectorAll(".case-item.hidden");
    const visibleItems = document.querySelectorAll(".case-item:not(.hidden)");
    const isExpanding = fadeEffect.innerText === "查看更多";

    if (isExpanding) {
      hiddenItems.forEach((item, index) => {
        if (index < 6) {
          item.classList.remove("hidden");
        }
      });
      fadeEffect.innerText = "查看更少";
      return;
    }

    visibleItems.forEach((item, index) => {
      if (index >= 4) {
        item.classList.add("hidden");
      }
    });
    fadeEffect.innerText = "查看更多";
  });
}

async function resultFetchCases(caseReason, baseText, comparisonPrompt) {
  const loadingMessage = document.getElementById("loadingMessage");
  loadingMessage.style.display = "block";

  try {
    const response = await fetch(
      `/getCases?caseReason=${encodeURIComponent(
        caseReason || ""
      )}`
    );
    if (!response.ok) throw new Error("查詢案件失敗");
    const data = await response.json();
    const caseList = document.getElementById("caseList");
    caseList.innerHTML = "";
    caseList.appendChild(loadingMessage);

    if (data.length === 0) {
      loadingMessage.textContent = "目前沒有相似案件";
      document.getElementById("fadeEffect").hidden = true;
      return;
    }

    data.forEach((caseItem, index) => {
      const button = document.createElement("button");
      button.classList.add("case-item");

      if (index >= 4) {
        button.classList.add("hidden");
      }

      const judgeDisplay = resultTruncateText(caseItem.法官姓名, 16);
      const contentDisplay = resultTruncateText(caseItem.內文, 17);

      button.innerHTML = `<strong>裁判案由:</strong> ${caseItem.裁判案由}<br>
        <strong>法官姓名:</strong> ${judgeDisplay}<br>
        <strong>裁判日期:</strong> ${caseItem.裁判日期}<br>
        <strong>內文:</strong> ${contentDisplay}`;

      sessionStorage.setItem(`case_${caseItem.id}`, JSON.stringify(caseItem));
      caseList.appendChild(button);

      button.addEventListener("click", async () => {
        const storedCaseData = JSON.parse(
          sessionStorage.getItem(`case_${caseItem.id}`)
        );

        if (!storedCaseData) {
          console.error("未找到案件詳細信息");
          return;
        }

        await resultOpenCaseAnalysisModal(
          storedCaseData,
          baseText,
          comparisonPrompt
        );
      });
    });

    resultInitializeCaseList();
    resultSortCases(document.getElementById("sortCriteria").value);
    loadingMessage.style.display = "none";
    document.getElementById("fadeEffect").style.display = data.length > 4 ? "block" : "none";
  } catch (error) {
    loadingMessage.textContent = "案件查詢失敗，請稍後再試。";
    console.error("Error fetching cases:", error);
  }
}

function initResultPage(config) {
  document.addEventListener("DOMContentLoaded", () => {
    const geminiText = sessionStorage.getItem("geminiText") || "";
    resultDisplayGeminiText(resultFormatGeminiText(geminiText));

    const caseReason =
      sessionStorage.getItem("caseReason") || sessionStorage.getItem("judgeName");
    console.log("Case Reason:", caseReason);

    resultFetchCases(
      caseReason,
      config.getBaseText(),
      config.comparisonPrompt
    );
    resultBindDialogEvents(config.buildQuestionContext);
    resultBindFadeEffect();
  });
}

window.sortCases = resultSortCases;
window.initResultPage = initResultPage;
