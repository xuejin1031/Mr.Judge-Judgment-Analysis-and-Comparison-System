const AUTH_API_BASE = "http://localhost:3000";
const AUTH_DEFAULT_HEADSHOT = "../images/profile.png";

function authGetStoredUser() {
  const isLoggedIn = localStorage.getItem("isLoggedIn") === "true";
  const userId = localStorage.getItem("userId");
  const userName = localStorage.getItem("userName");
  const userHeadshot =
    localStorage.getItem("userHeadshot") || AUTH_DEFAULT_HEADSHOT;

  return {
    isLoggedIn,
    userId,
    userName,
    userHeadshot,
  };
}

function authStoreUser(user) {
  localStorage.setItem("isLoggedIn", "true");
  localStorage.setItem("userId", String(user.id));
  localStorage.setItem("userName", user.name || "");
  localStorage.setItem(
    "userHeadshot",
    user.headshot || AUTH_DEFAULT_HEADSHOT
  );
}

function authClearUser() {
  localStorage.removeItem("isLoggedIn");
  localStorage.removeItem("userId");
  localStorage.removeItem("userName");
  localStorage.removeItem("userHeadshot");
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
  const { isLoggedIn, userName, userHeadshot } = authGetStoredUser();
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
    userNameElement.style.width = `${userNameElement.scrollWidth}px`;
  }

  if (dropdownHeader) {
    dropdownHeader.textContent = `您好，${userName || ""}`;
  }
}

async function authHandleRegisterSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const formData = new FormData(form);
  const payload = {
    username: formData.get("username"),
    email: formData.get("email"),
    password: formData.get("password"),
  };

  try {
    const response = await fetch(`${AUTH_API_BASE}/register`, {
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
  } catch (error) {
    console.error("Register request failed:", error);
    alert("無法完成註冊，請稍後再試。");
  }
}

async function authHandleLoginSubmit(event) {
  event.preventDefault();

  const form = event.currentTarget;
  const emailInput = form.querySelector('input[name="email"]');
  const passwordInput = form.querySelector('input[name="password"]');
  const payload = {
    email: emailInput ? emailInput.value : "",
    password: passwordInput ? passwordInput.value : "",
  };

  try {
    const response = await fetch(`${AUTH_API_BASE}/login`, {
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

    authStoreUser(result);
    authApplyLoginState();
    window.location.reload();
  } catch (error) {
    console.error("Login request failed:", error);
    alert("無法登入，請稍後再試。");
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

function authLogout() {
  authClearUser();
  window.location.reload();
}

function authBindStaticButtons() {
  const overlay = document.getElementById("overlay");
  const logoutButton = document.getElementById("logout-button");
  const accountSettingButton = document.getElementById("accountSettingButton");
  const historyButton = document.getElementById("historyButton");
  const switchAccountButton = document.getElementById("switchAccountButton");
  const loginTrigger = document.querySelector(".left");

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
