(function () {
  var config = window.SITE_CONFIG || {};

  function applyContact() {
    document.querySelectorAll("[data-config='email']").forEach(function (el) {
      if (config.email) el.textContent = config.email;
    });
    document.querySelectorAll("[data-config='phone']").forEach(function (el) {
      if (config.phoneDisplay) el.textContent = config.phoneDisplay;
    });
    document.querySelectorAll("[data-config='mailto']").forEach(function (el) {
      if (config.email) el.setAttribute("href", "mailto:" + config.email);
    });
    document.querySelectorAll("[data-config='tel']").forEach(function (el) {
      if (config.phoneTel) el.setAttribute("href", "tel:" + config.phoneTel);
    });
    document.querySelectorAll("[data-config='legal-name']").forEach(function (el) {
      if (config.legalName) el.textContent = config.legalName;
    });
  }

  applyContact();

  var toggle = document.querySelector(".mobile-toggle");
  var navLinks = document.getElementById("navLinks");
  if (toggle && navLinks) {
    toggle.addEventListener("click", function () {
      navLinks.classList.toggle("open");
    });
  }

  document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
    anchor.addEventListener("click", function (event) {
      var target = document.querySelector(this.getAttribute("href"));
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: "smooth" });
      if (navLinks) navLinks.classList.remove("open");
    });
  });

  window.toggleFaq = function (btn) {
    var item = btn.parentElement;
    var wasOpen = item.classList.contains("open");
    document.querySelectorAll(".faq-item").forEach(function (faq) {
      faq.classList.remove("open");
    });
    if (!wasOpen) item.classList.add("open");
  };
})();
