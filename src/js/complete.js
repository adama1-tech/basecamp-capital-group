// Step 3: final details, saved to Netlify Forms with the lead_id from Steps 1 and 2.
// Order on submit: bank statements go to private storage, then the server creates the signed
// PDFs, then the Netlify form records where everything is. Fields without a `name` (birth date,
// addresses, signature) go only into the PDFs, never into Netlify Forms or its email alerts.
(function () {
  var MAX_FILES = 6;
  var MAX_BYTES = 25 * 1024 * 1024;
  var STALL_MS = 30000; // give up on an upload that makes no progress for this long
  var DONE_KEY = 'bcg_completed';
  var FILES_KEY = 'bcg_completed_files';

  var $ = function (id) { return document.getElementById(id); };
  var form = $('complete-form');
  var submitButton = form.querySelector('[type=submit]');
  var picker = $('statements');
  var leadId = new URLSearchParams(window.location.search).get('lead_id') || '';
  var files = []; // { file, path, percent }; path is set once the file is stored
  var statementsLink = ''; // where Basecamp opens the files after signing in
  var signed = null; // { key, paths } for the last answers the server turned into PDFs
  var busy = false;

  function show(id) {
    ['view-form', 'view-done', 'view-missing'].forEach(function (view) { $(view).hidden = view !== id; });
  }
  function recall(key) { try { return sessionStorage.getItem(key); } catch (e) { return null; } }
  function showDone(withFiles) {
    $('done-uploaded').hidden = !withFiles;
    $('done-no-files').hidden = withFiles;
    show('view-done');
  }

  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(leadId)) return; // "start here" view stays up
  if (recall(DONE_KEY) === leadId) showDone(recall(FILES_KEY) === leadId);
  else show('view-form');

  /* Answers from Steps 1 and 2 */
  function fillAnswers() {
    var saved;
    try { saved = JSON.parse(recall('bcg_answers')); } catch (e) { /* unreadable */ }
    if (!saved || saved.lead_id !== leadId) return;
    var a = saved.answers;
    ['industry', 'monthly_revenue', 'time_in_business', 'funding_amount', 'use_of_funds', 'phone', 'email']
      .forEach(function (id) { $(id).value = a[id] || ''; });
    $('legal_name').value = a.business_name || '';
    $('owner_name').value = [a.first_name, a.last_name].filter(Boolean).join(' ');
  }
  fillAnswers();

  /* Dates, typed as MM/DD/YYYY */
  function dateField(input, minYears, message) {
    input.addEventListener('input', function () { input.setCustomValidity(''); });
    input.addEventListener('change', function () {
      var parts = input.value.trim().match(/^(\d{1,2})[\/. -](\d{1,2})[\/. -](\d{4})$/) || input.value.match(/^(\d{2})(\d{2})(\d{4})$/);
      if (parts) input.value = parts[1].padStart(2, '0') + '/' + parts[2].padStart(2, '0') + '/' + parts[3];
    });
    return function () {
      var p = input.value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      var date = p && new Date(+p[3], p[1] - 1, +p[2]);
      var latest = new Date();
      latest.setFullYear(latest.getFullYear() - minYears);
      var ok = p && date.getMonth() === p[1] - 1 && date.getDate() === +p[2] && +p[3] > 1900 && date <= latest;
      input.setCustomValidity(input.value && !ok ? message : '');
    };
  }

  /* ID numbers */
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
    idNumber(form.elements.business_ein, [/^(\d{2})(\d{7})$/, '$1-$2'], 'Enter all 9 digits of your EIN.'),
    dateField($('start_date'), 0, 'Enter the date your business started, as MM/DD/YYYY.'),
    dateField($('dob'), 18, 'Enter your date of birth as MM/DD/YYYY. You must be at least 18.'),
    function () {
      var digits = $('phone').value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
      $('phone').setCustomValidity($('phone').value && digits.length !== 10 ? 'Enter a 10-digit US phone number.' : '');
    }
  ];

  $('phone').addEventListener('input', function () { $('phone').setCustomValidity(''); });

  /* Signature */
  var canvas = $('signature');
  var pen = canvas.getContext('2d');
  var inkLength = 0; // how far the pen has travelled, so a stray dot doesn't count
  var lastPoint = null;

  function typing() { return $('mode-type').checked; }
  function hasSignature() { return typing() ? $('typed_name').value.trim().length > 1 : inkLength > 120; }
  function clearSignature() {
    pen.clearRect(0, 0, canvas.width, canvas.height);
    inkLength = 0;
    lastPoint = null;
    $('pad-hint').hidden = typing();
  }
  function drawTyped() {
    clearSignature();
    var name = $('typed_name').value.trim();
    var size = 170;
    var font = function () { return 'italic ' + size + 'px "Snell Roundhand", "Segoe Script", "Brush Script MT", "Dancing Script", cursive'; };
    pen.fillStyle = '#0F172A';
    pen.textBaseline = 'middle';
    pen.font = font();
    size = Math.min(size, size * 1080 / Math.max(pen.measureText(name).width, 1));
    pen.font = font();
    pen.fillText(name, 50, canvas.height / 2);
  }
  function setMode(typed) {
    $('mode-type').checked = typed;
    $('mode-draw').checked = !typed;
    $('typed-field').hidden = !typed;
    canvas.classList.toggle('typed', typed);
    $('signature-problem').hidden = true;
    if (typed && !$('typed_name').value) $('typed_name').value = $('owner_name').value.trim();
    if (typed) drawTyped(); else clearSignature();
  }
  function point(e) {
    var box = canvas.getBoundingClientRect();
    return { x: (e.clientX - box.left) * canvas.width / box.width, y: (e.clientY - box.top) * canvas.height / box.height };
  }
  canvas.addEventListener('pointerdown', function (e) {
    if (typing() || busy || !e.isPrimary) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
    lastPoint = point(e);
    $('pad-hint').hidden = true;
    $('signature-problem').hidden = true;
  });
  canvas.addEventListener('pointermove', function (e) {
    if (!lastPoint || !e.isPrimary) return;
    var next = point(e);
    pen.strokeStyle = '#0F172A';
    pen.lineWidth = 7;
    pen.lineCap = pen.lineJoin = 'round';
    pen.beginPath();
    pen.moveTo(lastPoint.x, lastPoint.y);
    pen.lineTo(next.x, next.y);
    pen.stroke();
    inkLength += Math.hypot(next.x - lastPoint.x, next.y - lastPoint.y);
    lastPoint = next;
  });
  ['pointerup', 'pointercancel'].forEach(function (type) {
    canvas.addEventListener(type, function () { lastPoint = null; });
  });
  $('mode-draw').addEventListener('change', function () { setMode(false); });
  $('mode-type').addEventListener('change', function () { setMode(true); });
  $('typed_name').addEventListener('input', function () { $('signature-problem').hidden = true; drawTyped(); });
  $('clear-signature').addEventListener('click', function () {
    if (busy) return;
    $('typed_name').value = '';
    clearSignature();
  });

  function address(prefix) {
    return $(prefix + '_street').value.trim() + ', ' + $(prefix + '_city').value.trim() + ', ' +
      $(prefix + '_state').value + ' ' + $(prefix + '_zip').value.trim();
  }
  function application() {
    var fields = {};
    ['legal_name', 'dba', 'entity_type', 'start_date', 'time_in_business', 'industry', 'funding_amount', 'use_of_funds',
      'monthly_revenue', 'credit_score', 'owner_name', 'dob', 'ssn', 'phone', 'email']
      .forEach(function (id) { fields[id] = $(id).value.trim(); });
    fields.ein = $('business_ein').value.trim();
    fields.ownership = Number($('ownership').value) + '%';
    fields.business_address = address('business');
    fields.home_address = address('home');
    return JSON.stringify({
      lead_id: leadId,
      authorized: $('authorized').checked,
      method: typing() ? 'typed' : 'drawn',
      signature: canvas.toDataURL('image/png'),
      fields: fields
    });
  }

  // Creates both signed PDFs. Rejects unless the server has stored them. If only the form
  // submission failed last time, unchanged answers reuse the PDFs already signed.
  function signApplication(body) {
    if (signed && signed.key === body) return Promise.resolve(signed.paths);
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, STALL_MS);
    return fetch('/api/sign-application', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body,
      signal: controller.signal
    }).then(function (res) {
      return res.json().then(function (data) {
        if (res.ok && data.full && data.lender) { signed = { key: body, paths: data }; return data; }
        var error = new Error('Signing failed: ' + res.status);
        if (res.status === 400) error.userMessage = data.error; // names the field to fix
        throw error;
      });
    }).finally(function () { clearTimeout(timer); });
  }

  /* Bank statements */
  function sizeText(bytes) {
    return bytes < 1024 * 1024 ? Math.max(1, Math.round(bytes / 1024)) + ' KB' : (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function drawFiles() {
    var list = $('file-list');
    list.textContent = '';
    list.hidden = !files.length;
    files.forEach(function (item) {
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.className = 'file-name';
      name.textContent = name.title = item.file.name;
      var state = document.createElement('span');
      state.className = 'file-state';
      state.textContent = item.path ? 'Uploaded' : item.percent == null ? sizeText(item.file.size) : 'Uploading, ' + item.percent + '%';
      li.append(name, state);
      if (!busy && !item.path) {
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'file-remove';
        remove.textContent = 'Remove';
        remove.setAttribute('aria-label', 'Remove ' + item.file.name);
        remove.addEventListener('click', function () {
          files = files.filter(function (other) { return other !== item; });
          problem('');
          $('upload-error').hidden = true;
          drawFiles();
          picker.focus();
        });
        li.append(remove);
      }
      if (item.percent != null && !item.path) {
        var bar = document.createElement('progress');
        bar.max = 100;
        bar.value = item.percent;
        bar.setAttribute('aria-label', 'Upload progress for ' + item.file.name);
        li.append(bar);
      }
      list.append(li);
    });
    picker.disabled = busy || files.length >= MAX_FILES;
  }

  function problem(text) {
    $('file-problem').textContent = text;
    $('file-problem').hidden = !text;
  }

  picker.addEventListener('change', function () {
    var problems = [];
    Array.from(picker.files).forEach(function (file) {
      var repeat = files.some(function (item) { return item.file.name === file.name && item.file.size === file.size; });
      if (repeat) return;
      if (!/\.pdf$/i.test(file.name)) problems.push(file.name + ' isn’t a PDF.');
      else if (!file.size) problems.push(file.name + ' is empty.');
      else if (file.size > MAX_BYTES) problems.push(file.name + ' is larger than 25 MB.');
      else if (files.length >= MAX_FILES) problems.push(file.name + ' wasn’t added. The limit is 6 files.');
      else files.push({ file: file, path: '', percent: null });
    });
    picker.value = ''; // lets the same file be chosen again after removing it
    $('upload-error').hidden = true;
    problem(problems.join(' '));
    drawFiles();
  });

  function getUploadLinks(waiting) {
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, STALL_MS);
    return fetch('/api/statement-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lead_id: leadId,
        files: waiting.map(function (item) { return { name: item.file.name, size: item.file.size }; })
      }),
      signal: controller.signal
    }).then(function (res) {
      if (!res.ok) throw new Error('No upload links: ' + res.status);
      return res.json();
    }).then(function (data) { statementsLink = data.link; return data.uploads; })
      .finally(function () { clearTimeout(timer); });
  }

  // XMLHttpRequest, because fetch cannot report upload progress.
  function putFile(item, link) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      var timer;
      var restart = function () {
        clearTimeout(timer);
        timer = setTimeout(function () { xhr.abort(); }, STALL_MS);
      };
      xhr.open('PUT', link.url);
      xhr.setRequestHeader('Content-Type', 'application/pdf');
      xhr.upload.onprogress = function (e) {
        restart();
        if (e.lengthComputable) { item.percent = Math.round(e.loaded / e.total * 100); drawFiles(); }
      };
      xhr.onloadend = function () {
        clearTimeout(timer);
        if (xhr.status >= 200 && xhr.status < 300) { item.path = link.path; resolve(); }
        else reject(new Error('Upload failed: ' + xhr.status));
      };
      restart();
      xhr.send(item.file);
    });
  }

  // Uploads whatever isn't stored yet, one file at a time. Rejects if any file fails.
  function uploadFiles() {
    var waiting = files.filter(function (item) { return !item.path; });
    if (!waiting.length) return Promise.resolve();
    $('upload-status').textContent = 'Uploading your statements. Keep this page open.';
    return getUploadLinks(waiting).then(function (links) {
      var failures = 0;
      return waiting.reduce(function (previous, item, i) {
        return previous.then(function () {
          item.percent = 0;
          drawFiles();
          return putFile(item, links[i]).catch(function () { failures += 1; });
        }).then(function () { item.percent = null; drawFiles(); });
      }, Promise.resolve()).then(function () {
        if (failures) throw new Error(failures + ' uploads failed');
      });
    });
  }

  /* Submit */
  function setWorking(on, label) {
    busy = on;
    setBusy(submitButton, on, label);
    drawFiles();
  }

  function record(paths) {
    form.elements.signed_app_full_path.value = paths.full;
    form.elements.signed_app_lender_path.value = paths.lender;
    form.elements.lead_id.value = leadId;
    form.elements.uploaded_statements.value =
      files.map(function (item) { return item.path; }).join(',') || 'none';
    form.elements.statements_link.value = files.length ? statementsLink : 'none';
  }

  function submit() {
    if (busy) return;
    checks.forEach(function (check) { check(); });
    if (!form.reportValidity()) return;
    $('signature-problem').hidden = hasSignature();
    if (!hasSignature()) {
      $('signature-problem').scrollIntoView({ block: 'center' });
      if (typing()) $('typed_name').focus({ preventScroll: true });
      return;
    }
    var body = application();
    $('submit-error').hidden = true;
    $('signing-error').hidden = true;
    $('upload-error').hidden = true;
    problem('');
    setWorking(true, files.length ? 'Uploading…' : 'Submitting…');

    uploadFiles().then(function () {
      submitButton.textContent = 'Signing…';
      return signApplication(body).then(function (paths) { record(paths); }, function (error) {
        $('signing-error-text').textContent = error.userMessage || 'We couldn’t create your signed application.';
        $('signing-error').hidden = false;
        throw error;
      }).then(function () {
        submitButton.textContent = 'Submitting…';
        return sendForm(form).then(finish, function () { $('submit-error').hidden = false; });
      }, function () { /* already shown */ });
    }, function () {
      var left = files.filter(function (item) { return !item.path; }).map(function (item) { return item.file.name; });
      $('upload-error-text').textContent = 'We couldn’t upload ' + left.join(', ') +
        '. Your application hasn’t been submitted yet. Try again, or submit now and send your statements later.';
      $('upload-error').hidden = false;
    }).then(function () {
      $('upload-status').textContent = '';
      setWorking(false);
    });
  }

  function finish() {
    var withFiles = files.length > 0;
    try {
      sessionStorage.setItem(DONE_KEY, leadId);
      if (withFiles) sessionStorage.setItem(FILES_KEY, leadId);
      sessionStorage.removeItem('bcg_lead_id'); // a new application gets a new ID
      sessionStorage.removeItem('bcg_answers');
    } catch (e) { /* storage blocked */ }
    form.reset();
    setMode(false);
    signed = null;
    files = [];
    showDone(withFiles);
    document.querySelector('#view-done h1').focus();
    window.scrollTo(0, 0);
  }

  form.noValidate = true;
  form.addEventListener('submit', function (e) { e.preventDefault(); submit(); });
  $('retry-upload').addEventListener('click', submit);
  $('skip-upload').addEventListener('click', function () {
    files = files.filter(function (item) { return item.path; });
    submit();
  });
})();
