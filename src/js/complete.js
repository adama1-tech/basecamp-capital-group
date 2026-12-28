// Step 3: final details, saved to Netlify Forms with the lead_id from Steps 1 and 2.
// Optional bank statements go to private storage first; the form then records their paths.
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
    idNumber(form.elements.business_ein, [/^(\d{2})(\d{7})$/, '$1-$2'], 'Enter all 9 digits of your EIN.')
  ];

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

  function submit() {
    if (busy) return;
    checks.forEach(function (check) { check(); });
    if (!form.reportValidity()) return;
    $('submit-error').hidden = true;
    $('upload-error').hidden = true;
    problem('');
    setWorking(true, files.length ? 'Uploading…' : 'Submitting…');

    uploadFiles().then(function () {
      submitButton.textContent = 'Submitting…';
      form.elements.lead_id.value = leadId;
      form.elements.uploaded_statements.value =
        files.map(function (item) { return item.path; }).join(',') || 'none';
      form.elements.statements_link.value = files.length ? statementsLink : 'none';
      return sendForm(form).then(finish, function () { $('submit-error').hidden = false; });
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
    } catch (e) { /* storage blocked */ }
    form.reset();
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
