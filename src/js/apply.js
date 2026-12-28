// Steps 1 and 2 of the application. Each step is saved to Netlify Forms with the same lead_id.
(function () {
  var step1 = document.getElementById('step-1');
  var step2 = document.getElementById('step-2');
  var progress = document.querySelectorAll('.progress li');
  var error = step2.querySelector('.form-error');
  var contactError = document.getElementById('contact-error');
  var KEY = 'bcg_lead_id';
  var SAVE_WAIT_MS = 5000;
  var savedLead = ''; // the Step 1 answers Netlify has accepted

  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = Array.from(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  }

  // Some in-app browsers block sessionStorage, so the page also keeps the ID itself.
  var leadId;
  try { leadId = sessionStorage.getItem(KEY); } catch (e) { /* storage blocked */ }
  leadId = leadId || newId();
  try { sessionStorage.setItem(KEY, leadId); } catch (e) { /* storage blocked */ }

  function setIds() {
    step1.elements.lead_id.value = leadId;
    step2.elements.lead_id.value = leadId;
  }

  // Step 3 fills these in so the applicant doesn't retype them. They stay in this browser tab.
  function keepAnswers() {
    var answers = {};
    [step1, step2].forEach(function (form) {
      new FormData(form).forEach(function (value, name) {
        if (!/^(lead_id|bot-field|consent)$/.test(name)) answers[name] = value;
      });
    });
    try { sessionStorage.setItem('bcg_answers', JSON.stringify({ lead_id: leadId, answers: answers })); } catch (e) { /* storage blocked */ }
  }

  var phone = step1.elements.phone;
  function phoneDigits() { return phone.value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''); }
  phone.addEventListener('input', function () { phone.setCustomValidity(''); });
  [phone, step1.elements.email].forEach(function (input) {
    input.addEventListener('input', function () { contactError.hidden = true; });
  });
  phone.addEventListener('change', function () {
    var d = phoneDigits();
    if (d.length === 10) phone.value = '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
  });

  function show(step) {
    step1.hidden = step !== 1;
    step2.hidden = step !== 2;
    progress.forEach(function (li, i) {
      li.classList.toggle('done', i + 1 < step);
      if (i + 1 === step) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    });
    document.getElementById('application').scrollIntoView({ block: 'start' });
    (step === 1 ? step1 : step2).querySelector('h3').focus({ preventScroll: true });
  }

  function saveLead() {
    setIds();
    var answers = new URLSearchParams(new FormData(step1)).toString();
    if (answers === savedLead) return Promise.resolve();
    var done = function () { savedLead = answers; };
    return sendForm(step1).catch(function () { return sendForm(step1); }).then(done);
  }

  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

  step1.noValidate = true;
  step1.addEventListener('submit', function (e) {
    e.preventDefault();
    ['first_name', 'last_name', 'email'].forEach(function (name) {
      step1.elements[name].value = step1.elements[name].value.trim();
    });
    phone.setCustomValidity(phone.value && phoneDigits().length !== 10 ? 'Enter a 10-digit US phone number.' : '');
    contactError.hidden = true;
    if (!step1.reportValidity()) return;
    // A first name and one way to reach them is enough. Everything else may be empty.
    if (!phone.value.trim() && !step1.elements.email.value) {
      contactError.hidden = false;
      phone.focus();
      return;
    }

    var button = step1.querySelector('[type=submit]');
    setBusy(button, true, 'Saving…');
    // Save first, then advance. A slow or failed save never traps the applicant:
    // Step 2 carries the same contact details.
    Promise.race([saveLead().catch(function () {}), wait(SAVE_WAIT_MS)]).then(function () {
      setBusy(button, false);
      ['first_name', 'last_name', 'phone', 'email'].forEach(function (name) {
        step2.elements[name].value = step1.elements[name].value;
      });
      step2.elements.consent.value = step1.elements.consent.checked ? 'yes' : 'no';
      show(2);
    });
  });

  document.getElementById('back').addEventListener('click', function () { show(1); });

  step2.addEventListener('submit', function (e) {
    e.preventDefault();
    var button = step2.querySelector('[type=submit]');
    error.hidden = true;
    setBusy(button, true, 'Saving…');
    setIds();
    sendForm(step2).then(function () {
      keepAnswers();
      window.location.href = '/complete-application?lead_id=' + encodeURIComponent(leadId);
    }).catch(function () {
      setBusy(button, false);
      error.hidden = false;
    });
  });

  // Coming back with the browser's Back button restores the page mid-submit.
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) setBusy(step2.querySelector('[type=submit]'), false);
  });
})();
