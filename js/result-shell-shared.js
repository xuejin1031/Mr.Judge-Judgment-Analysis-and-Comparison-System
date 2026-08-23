function renderResultShell(options = {}) {
  const root = document.getElementById("result-shell-root");

  if (!root) {
    return;
  }

  const pageTitle = options.pageTitle || "判決書分析結果";
  const showPageTitle = Boolean(options.pageTitle);
  const showBrand = Boolean(options.showBrand);
  const showBackButton = options.showBackButton !== false;
  const brandHref = options.brandHref || "homepage.html";
  const brandImageSrc =
    options.brandImageSrc || "../images/Frame_1-removebg-preview.png";
  const navLinks = Array.isArray(options.navLinks) ? options.navLinks : [];
  const navLinksMarkup = navLinks
    .map(
      (link) => `
                <li>
                  <a href="${link.href}" class="nav-link">${link.label}</a>
                </li>`
    )
    .join("");
  const titleMarkup = showPageTitle
    ? `
    <div class="system-title">
      <h1>${pageTitle}</h1>
    </div>`
    : "";
  const brandMarkup = showBrand
    ? `
            <a
              href="${brandHref}"
              aria-current="page"
              class="navbar-brand w-nav-brand w--current"
            >
              <img
                class="image-container"
                src="${brandImageSrc}"
                loading="lazy"
                width="78"
                sizes="78px"
                alt="Mr. Judger"
              />
            </a>`
    : "";
  const backButtonMarkup = showBackButton
    ? `
            <a href="#" class="back-button" onclick="goBack()">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="icon"
              >
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
            </a>`
    : "";

  root.innerHTML = `
    <div class="slider">
      <div class="login-img">
        <img src="../images/logimage_0.jpg" alt="Login image" />
      </div>
      <div class="login-content">
        <button class="close-button" type="button">x</button>
        <div class="title">
          <h1 class="login-title">登入您的帳戶</h1>
          <div class="title-2">
            <h5 class="login-subtitle">還沒有帳號嗎？</h5>
            <button class="set-acc" type="button">建立帳戶</button>
          </div>
        </div>
        <form id="loginForm">
          <p class="email">電子郵件</p>
          <input
            type="email"
            class="email"
            name="email"
            placeholder="Ex: abc123456@gmail.com"
            required
          />
          <p class="password">密碼</p>
          <input
            type="password"
            class="password"
            name="password"
            placeholder="請輸入密碼"
            required
          />
          <button type="submit">登入</button>
        </form>
      </div>
    </div>
    <div class="slider2">
      <div class="set-content">
        <div class="title">
          <h1 class="login-title">註冊您的帳戶</h1>
          <div class="title-2">
            <h5 class="login-subtitle">已經有帳號了嗎？</h5>
            <button class="log-acc" type="button">返回登入</button>
          </div>
        </div>
        <form id="registerForm">
          <p class="username">使用者名稱</p>
          <input
            type="text"
            class="username"
            name="username"
            placeholder="請輸入使用者名稱"
          />
          <p class="email">電子郵件</p>
          <input
            type="email"
            class="email"
            name="email"
            placeholder="Ex: abc123456@gmail.com"
          />
          <p class="password">密碼</p>
          <input
            type="password"
            class="password"
            name="password"
            placeholder="請輸入密碼"
          />
          <button type="submit">註冊</button>
        </form>
      </div>
      <div class="set-img">
        <button class="close-button2" type="button">x</button>
        <img src="../images/signimage_0.png" alt="Signup image" />
      </div>
    </div>
    <div class="overlay" id="overlay"></div>
    <div class="navbar-no-shadow">
      <div
        data-animation="default"
        data-collapse="medium"
        data-duration="400"
        data-easing="ease"
        data-easing2="ease"
        role="banner"
        class="navbar-no-shadow-container w-nav"
      >
        <div class="container-for-hero">
          <div class="navbar-wrapper">
            ${backButtonMarkup}
            ${brandMarkup}
            <nav role="navigation" class="nav-menu-wrapper w-nav-menu">
              <ul role="list" class="nav-menu w-list-unstyled">
                ${navLinksMarkup}
                <li class="mobile-margin-top-10">
                  <div class="nav-button-wrapper">
                    <a
                      id="login-button"
                      href="#"
                      class="button-primary sing-up w-button left"
                    >Login</a>
                    <a
                      id="signup-button"
                      href="#"
                      class="button-primary login w-button right"
                    >Sign up</a>
                    <div id="user-info" class="user-info" style="display: none">
                      <div id="user-name" class="user-name"></div>
                      <div
                        id="user-avatar"
                        class="user-avatar"
                        onclick="toggleDropdown()"
                      ></div>
                    </div>
                    <div id="dropdown-menu" class="dropdown-menu">
                      <div id="dropdown-header" class="dropdown-header"></div>
                      <a href="#" id="accountSettingButton" class="dropdown-item">
                        <img
                          src="../assets/images/setting.png"
                          alt="Settings Icon"
                          class="dropdown-icon"
                        />帳號設定
                      </a>
                      <a href="#" id="historyButton" class="dropdown-item">
                        <img
                          src="../assets/images/history.png"
                          alt="History Icon"
                          class="dropdown-icon"
                        />歷史紀錄
                      </a>
                      <a href="#" id="switchAccountButton" class="dropdown-item">
                        <img
                          src="../assets/images/switch-account.png"
                          alt="Switch Icon"
                          class="dropdown-icon"
                        />切換帳戶
                      </a>
                      <a href="#" id="logout-button" class="dropdown-item">
                        <img
                          src="../assets/images/log-out.png"
                          alt="Logout Icon"
                          class="dropdown-icon"
                        />登出
                      </a>
                    </div>
                  </div>
                </li>
              </ul>
            </nav>
          </div>
        </div>
      </div>
    </div>
    ${titleMarkup}
  `;
}

window.renderResultShell = renderResultShell;
