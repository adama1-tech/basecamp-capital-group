// Step 3: final details, saved to Netlify Forms with the lead_id from Steps 1 and 2.
(function () {
  var form = document.getElementById('complete-form');
  var error = form.querySelector('.form-error');
  var DONE_KEY = 'bcg_completed';
  var leadId = new URLSearchParams(window.location.search).get('lead_id') || '';

  function show(id) {
    ['view-form', 'view-done', 'view-missing'].forEach(function (view) {
      document.getElementById(view).hidden = view !== id;
    });
  }
  function alreadyDone() {
    try { return sessionStorage.getItem(DONE_KEY) === leadId; } catch (e) { return false; }
  }

  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(leadId)) return; // "start here" view stays up
  show(alreadyDone() ? 'view-done' : 'view-form');

  function idNumber(input, dashes, message) {
    var digits = function () { return input.value.replace(/\D/g, ''); };
    input.addEventListener('input', function () { input.setCustomValidity(''); });
    input.addEventListener('change', function () {
      if (digits().length === 9) input.value = digits().replace(dashes[0], dashes[1]);
    });
    return function () { input.setCustomValidity(input.value && digits().length !== 9 ? message : ''); };
  }
  var checks = [
    idNumber(form.elements.ssn, [/^(\d{3})(\d{2})(\d{4})$/, '$1-$2-$3'], 'Enter all 9 digits of your SSN.'),
    idNumber(form.elements.business_ein, [/^(\d{2})(\d{7})$/, '$1-$2'], 'Enter all 9 digits of your EIN.')
  ];

  form.noValidate = true;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    checks.forEach(function (check) { check(); });
    if (!form.reportValidity()) return;

    var button = form.querySelector('[type=submit]');
    error.hidden = true;
    setBusy(button, true, 'Submitting…');
    form.elements.lead_id.value = leadId;
    sendForm(form).then(function () {
      form.reset();
      try {
        sessionStorage.setItem(DONE_KEY, leadId);
        sessionStorage.removeItem('bcg_lead_id'); // a new application gets a new ID
      } catch (err) { /* storage blocked */ }
      show('view-done');
      document.querySelector('#view-done h1').focus();
      window.scrollTo(0, 0);
    }).catch(function () {
      error.hidden = false;
    }).then(function () {
      setBusy(button, false);
    });
  });
})();
