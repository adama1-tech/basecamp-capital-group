// Shared by every page: mobile menu and the Netlify Forms sender.
(function () {
  var button = document.querySelector('.menu-btn');
  var nav = document.getElementById('nav');
  if (button && nav) {
    var setOpen = function (open) {
      nav.classList.toggle('open', open);
      button.setAttribute('aria-expanded', String(open));
    };
    button.addEventListener('click', function () { setOpen(!nav.classList.contains('open')); });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });
  }

  // Posts a form to Netlify Forms. Rejects unless Netlify accepted it.
  window.sendForm = function (form) {
    var body = new URLSearchParams(new FormData(form));
    body.set('form-name', form.getAttribute('name'));
    var consent = form.elements.consent;
    if (consent && consent.type === 'checkbox') body.set('consent', consent.checked ? 'yes' : 'no');
    return fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      keepalive: true // finish sending even if the visitor leaves the page
    }).then(function (res) {
      if (!res.ok) throw new Error('Form was not accepted: ' + res.status);
    });
  };

  window.setBusy = function (button, busy, label) {
    if (busy) button.dataset.label = button.textContent;
    button.disabled = busy;
    button.textContent = busy ? label : (button.dataset.label || button.textContent);
  };
})();
