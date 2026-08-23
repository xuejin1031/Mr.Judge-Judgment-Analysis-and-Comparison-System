const overlay = document.querySelector(".animation");
const primarySlider = document.querySelector(".slider");
const secondarySlider = document.querySelector(".slider2");
const loginTrigger = document.querySelector(".left");
const signupTrigger = document.querySelector(".right");
const closePrimaryButton = document.querySelector(".close-button");
const closeSecondaryButton = document.querySelector(".close-button2");
const switchToSignupButton = document.querySelector(".set-acc");
const switchToLoginButton = document.querySelector(".log-acc");

const canInitializeModal =
  overlay &&
  primarySlider &&
  secondarySlider &&
  loginTrigger &&
  signupTrigger &&
  closePrimaryButton &&
  closeSecondaryButton &&
  switchToSignupButton &&
  switchToLoginButton;

if (canInitializeModal) {
  const body = document.body;

  function setScrollLocked(isLocked) {
    body.style.overflow = isLocked ? "hidden" : "";
  }

  function showModal(targetSlider, animationName) {
    overlay.style.display = "block";
    primarySlider.style.display = targetSlider === primarySlider ? "flex" : "none";
    secondarySlider.style.display =
      targetSlider === secondarySlider ? "flex" : "none";
    targetSlider.style.animation = animationName;
    setScrollLocked(true);
  }

  function hideSlider(slider, animationName) {
    return new Promise((resolve) => {
      slider.style.animation = animationName;
      slider.addEventListener(
        "animationend",
        () => {
          slider.style.display = "none";
          resolve();
        },
        { once: true }
      );
    });
  }

  async function closeModal(activeSlider, animationName) {
    await hideSlider(activeSlider, animationName);
    overlay.style.display = "none";
    setScrollLocked(false);
  }

  loginTrigger.addEventListener("click", () => {
    showModal(primarySlider, "fadeInFromBottom 0.5s ease-out forwards");
  });

  signupTrigger.addEventListener("click", () => {
    showModal(secondarySlider, "fadeInFromBottom2 0.5s ease-out forwards");
  });

  closePrimaryButton.addEventListener("click", () => {
    closeModal(primarySlider, "fadeInFromBottom-1 0.5s ease-in forwards");
  });

  closeSecondaryButton.addEventListener("click", () => {
    closeModal(secondarySlider, "fadeInFromBottom2-1 0.5s ease-in forwards");
  });

  switchToSignupButton.addEventListener("click", () => {
    showModal(secondarySlider, "fadeInFromBottom2 0.5s ease-out forwards");
  });

  switchToLoginButton.addEventListener("click", () => {
    showModal(primarySlider, "fadeInFromBottom 0.5s ease-out forwards");
  });

  overlay.addEventListener("click", async (event) => {
    if (event.target !== overlay) {
      return;
    }

    if (primarySlider.style.display === "flex") {
      await closeModal(
        primarySlider,
        "fadeInFromBottom-1 0.5s ease-in forwards"
      );
      return;
    }

    if (secondarySlider.style.display === "flex") {
      await closeModal(
        secondarySlider,
        "fadeInFromBottom2-1 0.5s ease-in forwards"
      );
      return;
    }

    overlay.style.display = "none";
    setScrollLocked(false);
  });
}
