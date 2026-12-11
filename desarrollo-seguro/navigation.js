const supportsModalDialog =
  typeof HTMLDialogElement !== "undefined" &&
  typeof HTMLDialogElement.prototype.showModal === "function";

if (supportsModalDialog) {
  document.documentElement.classList.add("has-mobile-navigation");
}

for (const header of document.querySelectorAll(".site-header")) {
  const opener = header.querySelector(".mobile-nav-toggle");
  const dialog = header.querySelector(".mobile-nav");
  const closer = header.querySelector(".mobile-nav__close");

  if (
    !(opener instanceof HTMLButtonElement) ||
    !supportsModalDialog ||
    !(dialog instanceof HTMLDialogElement) ||
    !(closer instanceof HTMLButtonElement)
  ) {
    continue;
  }

  opener.addEventListener("click", () => {
    dialog.showModal();
    opener.setAttribute("aria-expanded", "true");
  });

  closer.addEventListener("click", () => dialog.close());

  dialog.addEventListener("close", () => {
    opener.setAttribute("aria-expanded", "false");
    opener.focus();
  });
}
