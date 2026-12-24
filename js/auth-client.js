const AUTH_DEFAULT_HEADSHOT = "../images/profile.png";

let currentUser = null;

function clearAnalysis() {
  for (const key of Object.keys(sessionStorage)) {
    if (/^(case_|caseDetails|pdfText|geminiText|caseReason|judgeName)/.test(key)) {
      sessionStorage.removeItem(key);
    }
  }
}

function announceAccountChange() {
  clearAnalysis();
  localStorage.setItem("accountChange", String(Date.now()));
}

window.addEventListener("storage", event => {
  if (event.key === "accountChange") {
    clearAnalysis();
    window.location.reload();
  }
});

window.addEventListener("pageshow", event => {
  if (event.persisted) window.location.reload();
});

async function loadSession() {
  // Retire cached identity fields from the old client. Only the server owns sign-in state.
  for (const key of ["isLoggedIn", "userId", "userName", "userHeadshot", "caseReason", "judgeName"]) {
    localStorage.removeItem(key);
  }
  try {
    const response = await fetch("/session", { cache: "no-store" });
    if (!response.ok) throw new Error("無法確認登入狀態");
    const session = await response.json();
    if (session.success) {
      currentUser = session;
      if (!session.headshot || session.headshot === "images/profile.png") {
        currentUser.headshot = AUTH_DEFAULT_HEADSHOT;
      }
    }
  } catch (error) {
    console.error("無法確認登入狀態", error);
  }
  authApplyLoginState();
  return currentUser;
}

const authReady = loadSession();

async function requireUser() {
  const user = await authReady;
  if (!user) window.location.replace("homepage.html");
  return user;
}

function authUpdateDropdown(isLoggedIn) {
  const dropdownMenu = document.getElementById("dropdown-menu");
  const overlay = document.getElementById("overlay");
  const userNameElement = document.getElementById("user-name");

  if (!dropdownMenu || !overlay) {
    return;
  }

  dropdownMenu.classList.remove("show");
  dropdownMenu.classList.add("hide");
  overlay.classList.remove("show");

  if (userNameElement) {
    userNameElement.classList.remove("hidden");
  }

  if (!isLoggedIn) {
    dropdownMenu.classList.remove("show", "hide");
  }
}

function authApplyLoginState() {
  const isLoggedIn = Boolean(currentUser);
  const userName = currentUser?.name;
  const userHeadshot = currentUser?.headshot;
  const loginButton = document.getElementById("login-button");
  const signupButton = document.getElementById("signup-button");
  const userInfo = document.getElementById("user-info");
  const userAvatar = document.getElementById("user-avatar");
  const dropdownHeader = document.getElementById("dropdown-header");
  const userNameElement = document.getElementById("user-name");

  if (loginButton) {
    loginButton.style.display = isLoggedIn ? "none" : "inline-block";
  }

  if (signupButton) {
    signupButton.style.display = isLoggedIn ? "none" : "inline-block";
  }

  if (userInfo) {
    userInfo.style.display = isLoggedIn ? "flex" : "none";
  }

  if (!isLoggedIn) {
    if (userAvatar) {
      userAvatar.style.backgroundImage = "";
    }

    if (userNameElement) {
      userNameElement.textContent = "";
    }

    if (dropdownHeader) {
      dropdownHeader.textContent = "";
    }

    authUpdateDropdown(false);
    return;
  }

  if (userAvatar) {
    userAvatar.style.backgroundImage = `url('${userHeadshot}')`;
  }

  if (userNameElement) {
    userNameElement.textContent = userName || "";
  }

  if (dropdownHeader) {
    dropdownHeader.textContent = `您好，${userName || ""}`;
  }
}

async function authHandleRegisterSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  const formData = new FormData(form);
  const payload = {
    username: formData.get("username"),
    email: formData.get("email"),
    password: formData.get("password"),
  };

  try {
    const response = await fetch("/register", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();

    if (!response.ok) {
      alert(result.message || "註冊失敗");
      return;
    }

    alert(result.message || "註冊成功");

    const signupSlider = document.querySelector(".slider2");
    const switchToLoginButton = document.querySelector(".log-acc");

    if (signupSlider) {
      signupSlider.style.display = "none";
    }

    if (switchToLoginButton) {
      switchToLoginButton.click();
    }

    form.reset();
    document.querySelector("#loginForm [name=email]").value = payload.email;
  } catch (error) {
    console.error("Register request failed:", error);
    alert("無法完成註冊，請稍後再試。");
  } finally {
    submit.disabled = false;
  }
}

async function authHandleLoginSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  const emailInput = form.querySelector('input[name="email"]');
  const passwordInput = form.querySelector('input[name="password"]');
  const payload = {
    email: emailInput ? emailInput.value : "",
    password: passwordInput ? passwordInput.value : "",
  };

  try {
    const response = await fetch("/login", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      alert(result.message || "登入失敗");
      return;
    }

    announceAccountChange();
    window.location.reload();
  } catch (error) {
    console.error("Login request failed:", error);
    alert("無法登入，請稍後再試。");
  } finally {
    submit.disabled = false;
  }
}

function authToggleDropdown() {
  const dropdownMenu = document.getElementById("dropdown-menu");
  const overlay = document.getElementById("overlay");
  const userNameElement = document.getElementById("user-name");

  if (!dropdownMenu || !overlay) {
    return;
  }

  const isOpen = dropdownMenu.classList.contains("show");

  dropdownMenu.classList.toggle("show", !isOpen);
  dropdownMenu.classList.toggle("hide", isOpen);
  overlay.classList.toggle("show", !isOpen);

  if (userNameElement) {
    userNameElement.classList.toggle("hidden", !isOpen);
  }
}

async function authLogout(redirect) {
  try {
    const response = await fetch("/logout", { method: "POST" });
    if (!response.ok) throw new Error("登出失敗");
    announceAccountChange();
    if (redirect) {
      window.location.href = redirect;
    } else {
      window.location.reload();
    }
  } catch {
    alert("登出失敗，請確認連線後再試。");
  }
}

async function accountFetch(url, options) {
  const response = await fetch(url, options);
  if (response.status === 401) {
    const error = await response.clone().json();
    if (error.message === "請重新登入") {
      currentUser = null;
      announceAccountChange();
      authApplyLoginState();
      alert("登入已過期，請重新登入。");
      window.location.replace("homepage.html");
    }
  }
  return response;
}

function authBindStaticButtons() {
  const overlay = document.getElementById("overlay");
  const logoutButton = document.getElementById("logout-button");
  const accountSettingButton = document.getElementById("accountSettingButton");
  const historyButton = document.getElementById("historyButton");
  const switchAccountButton = document.getElementById("switchAccountButton");
  const loginTrigger = document.getElementById("login-button");

  if (overlay) {
    overlay.addEventListener("click", () => {
      authUpdateDropdown(true);
    });
  }

  if (logoutButton) {
    logoutButton.addEventListener("click", (event) => {
      event.preventDefault();
      authLogout();
    });
  }

  if (accountSettingButton) {
    accountSettingButton.addEventListener("click", (event) => {
      event.preventDefault();
      window.location.href = "accountSetting.html";
    });
  }

  if (historyButton) {
    historyButton.addEventListener("click", (event) => {
      event.preventDefault();
      window.location.href = "historicalRecord.html";
    });
  }

  if (switchAccountButton) {
    switchAccountButton.addEventListener("click", (event) => {
      event.preventDefault();
      authUpdateDropdown(true);

      if (loginTrigger) {
        setTimeout(() => {
          loginTrigger.click();
        }, 100);
      }
    });
  }
}

function authInit() {
  const registerForm = document.getElementById("registerForm");
  const loginForm = document.getElementById("loginForm");

  if (registerForm) {
    for (const input of registerForm.querySelectorAll("input")) input.required = true;
    registerForm.elements.username.maxLength = 12;
    registerForm.addEventListener("submit", authHandleRegisterSubmit);
  }

  if (loginForm) {
    loginForm.addEventListener("submit", authHandleLoginSubmit);
  }

  authBindStaticButtons();
  authApplyLoginState();
}

window.toggleDropdown = authToggleDropdown;
window.checkLoginStatus = authApplyLoginState;
window.logout = authLogout;

document.addEventListener("DOMContentLoaded", authInit);
