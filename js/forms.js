(function () {
  var LEAD_KEY = "bcg_lead_id";
  var STEP1_KEY = "bcg_step1";
  var STEP2_KEY = "bcg_step2_saved";

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "lead_" + Date.now() + "_" + Math.random().toString(16).slice(2);
  }

  function getLeadId() {
    var existing = sessionStorage.getItem(LEAD_KEY);
    if (existing) return existing;
    var created = uuid();
    sessionStorage.setItem(LEAD_KEY, created);
    return created;
  }

  function digits(value) {
    return String(value || "").replace(/\D/g, "");
  }

  function formatPhone(input) {
    var v = digits(input.value).slice(0, 10);
    if (v.length >= 6) input.value = "(" + v.slice(0, 3) + ") " + v.slice(3, 6) + "-" + v.slice(6);
    else if (v.length >= 3) input.value = "(" + v.slice(0, 3) + ") " + v.slice(3);
    else input.value = v;
  }

  function showError(id, message) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
  }

  function clearError(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = "";
    el.classList.remove("show");
  }

  function setInvalid(field, invalid) {
    if (!field) return;
    field.classList.toggle("invalid", Boolean(invalid));
  }

  async function postNetlifyForm(formName, fields) {
    var body = new URLSearchParams();
    body.set("form-name", formName);
    body.set("bot-field", "");
    Object.keys(fields).forEach(function (key) {
      body.set(key, fields[key] == null ? "" : String(fields[key]));
    });

    var response = await fetch("/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error("Submission failed with status " + response.status);
    }
  }

  function readStep1() {
    return {
      first_name: document.getElementById("first_name").value.trim(),
      last_name: document.getElementById("last_name").value.trim(),
      email: document.getElementById("email").value.trim(),
      phone: document.getElementById("phone").value.trim(),
      consent: document.getElementById("consent").checked ? "yes" : "no",
    };
  }

  function validateStep1(data) {
    var ok = true;
    ["first_name", "last_name", "email", "phone"].forEach(function (id) {
      var field = document.getElementById(id);
      var empty = !data[id];
      setInvalid(field, empty);
      if (empty) ok = false;
    });
    var emailField = document.getElementById("email");
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      setInvalid(emailField, true);
      ok = false;
    }
    var phoneField = document.getElementById("phone");
    if (data.phone && digits(data.phone).length !== 10) {
      setInvalid(phoneField, true);
      ok = false;
    }
    return ok;
  }

  function showStep(step) {
    document.getElementById("step1").classList.toggle("active", step === 1);
    document.getElementById("step2").classList.toggle("active", step === 2);
    document.getElementById("dot1").classList.toggle("active", step === 1);
    document.getElementById("dot1").classList.toggle("done", step === 2);
    document.getElementById("conn1").classList.toggle("done", step === 2);
    document.getElementById("dot2").classList.toggle("active", step === 2);
    document.getElementById("lbl1").classList.toggle("active", step === 1);
    document.getElementById("lbl2").classList.toggle("active", step === 2);
    var lead = document.getElementById("formLead");
    if (lead) {
      lead.textContent = step === 2
        ? "Your contact details are saved. Add your business information to continue."
        : "Start with your contact details. We save your progress as you go, and our team will follow up within 1 business hour.";
    }
    var card = document.querySelector(".form-container");
    if (card) window.scrollTo({ top: card.offsetTop - 90, behavior: "smooth" });
  }

  async function goToStep2() {
    clearError("step1Error");
    var data = readStep1();
    if (!validateStep1(data)) {
      showError("step1Error", "Please enter a valid first name, last name, email, and 10-digit phone number.");
      return;
    }

    var btn = document.getElementById("nextBtn");
    btn.disabled = true;
    btn.textContent = "Saving...";

    var leadId = getLeadId();
    try {
      await postNetlifyForm("lead-capture", {
        lead_id: leadId,
        first_name: data.first_name,
        last_name: data.last_name,
        email: data.email,
        phone: data.phone,
        consent: data.consent,
        application_stage: "partial_lead",
      });
      sessionStorage.setItem(STEP1_KEY, JSON.stringify(data));
      document.getElementById("carry_lead_id").value = leadId;
      document.getElementById("carry_first_name").value = data.first_name;
      document.getElementById("carry_last_name").value = data.last_name;
      document.getElementById("carry_phone").value = data.phone;
      document.getElementById("carry_email").value = data.email;
      document.getElementById("carry_consent").value = data.consent;
      showStep(2);
    } catch (error) {
      showError("step1Error", "We could not save your information. Please try again.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Continue: Business Details →";
    }
  }

  function goToStep1() {
    showStep(1);
  }

  function validateStep2(form) {
    var required = ["business_name", "industry", "monthly_revenue", "time_in_business", "funding_amount", "use_of_funds"];
    var ok = true;
    required.forEach(function (name) {
      var field = form.elements[name];
      var empty = !field || !String(field.value || "").trim();
      setInvalid(field, empty);
      if (empty) ok = false;
    });
    return ok;
  }

  async function submitStep2(event) {
    event.preventDefault();
    clearError("step2Error");
    var form = event.target;
    if (!validateStep2(form)) {
      showError("step2Error", "Please complete all business details before submitting.");
      return;
    }

    var leadId = getLeadId();
    var step1 = {};
    try {
      step1 = JSON.parse(sessionStorage.getItem(STEP1_KEY) || "{}");
    } catch (error) {
      step1 = {};
    }

    if (!step1.email || !step1.phone) {
      showError("step2Error", "Please complete Step 1 before submitting business details.");
      showStep(1);
      return;
    }

    var btn = document.getElementById("submitBtn");
    btn.disabled = true;
    btn.textContent = "Submitting...";

    try {
      await postNetlifyForm("merchant-application", {
        lead_id: leadId,
        first_name: step1.first_name,
        last_name: step1.last_name,
        email: step1.email,
        phone: step1.phone,
        consent: step1.consent || "no",
        business_name: form.elements.business_name.value.trim(),
        industry: form.elements.industry.value,
        monthly_revenue: form.elements.monthly_revenue.value,
        time_in_business: form.elements.time_in_business.value,
        funding_amount: form.elements.funding_amount.value,
        use_of_funds: form.elements.use_of_funds.value,
        application_stage: "business_details",
      });
      sessionStorage.setItem(STEP2_KEY, "yes");
      window.location.href = "/complete-application?lead_id=" + encodeURIComponent(leadId);
    } catch (error) {
      showError("step2Error", "We could not save your business details. Please try again.");
      btn.disabled = false;
      btn.textContent = "Submit Application";
    }
  }

  function maskSsn(input) {
    var v = digits(input.value).slice(0, 9);
    if (v.length > 5) input.value = v.slice(0, 3) + "-" + v.slice(3, 5) + "-" + v.slice(5);
    else if (v.length > 3) input.value = v.slice(0, 3) + "-" + v.slice(3);
    else input.value = v;
  }

  function maskEin(input) {
    var v = digits(input.value).slice(0, 9);
    if (v.length > 2) input.value = v.slice(0, 2) + "-" + v.slice(2);
    else input.value = v;
  }

  function resolveCompleteLeadId() {
    var params = new URLSearchParams(window.location.search);
    var fromQuery = params.get("lead_id");
    var fromSession = sessionStorage.getItem(LEAD_KEY);
    var leadId = fromQuery || fromSession;
    if (fromQuery) sessionStorage.setItem(LEAD_KEY, fromQuery);
    return leadId;
  }

  function initLandingForm() {
    var phone = document.getElementById("phone");
    if (phone) phone.addEventListener("input", function () { formatPhone(phone); });

    var nextBtn = document.getElementById("nextBtn");
    if (nextBtn) nextBtn.addEventListener("click", goToStep2);

    var backBtn = document.getElementById("backBtn");
    if (backBtn) backBtn.addEventListener("click", goToStep1);

    var step2 = document.getElementById("step2");
    if (step2) step2.addEventListener("submit", submitStep2);
  }

  function initCompleteApplication() {
    var missing = document.getElementById("missingLead");
    var formWrap = document.getElementById("completeFormWrap");
    var form = document.getElementById("completeForm");
    if (!form) return;

    var leadId = resolveCompleteLeadId();
    if (!leadId) {
      if (missing) missing.hidden = false;
      if (formWrap) formWrap.hidden = true;
      return;
    }

    if (missing) missing.hidden = true;
    if (formWrap) formWrap.hidden = false;
    document.getElementById("complete_lead_id").value = leadId;

    var ssn = document.getElementById("ssn");
    var ein = document.getElementById("business_ein");
    if (ssn) ssn.addEventListener("input", function () { maskSsn(ssn); });
    if (ein) ein.addEventListener("input", function () { maskEin(ein); });

    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      clearError("completeError");
      var ssnDigits = digits(ssn.value);
      var einDigits = digits(ein.value);
      setInvalid(ssn, ssnDigits.length !== 9);
      setInvalid(ein, einDigits.length !== 9);
      if (ssnDigits.length !== 9 || einDigits.length !== 9) {
        showError("completeError", "Please enter a valid 9-digit SSN and EIN.");
        return;
      }

      var btn = document.getElementById("completeBtn");
      btn.disabled = true;
      btn.textContent = "Saving...";

      var step1 = {};
      try {
        step1 = JSON.parse(sessionStorage.getItem(STEP1_KEY) || "{}");
      } catch (error) {
        step1 = {};
      }

      try {
        await postNetlifyForm("complete-application", {
          lead_id: leadId,
          first_name: step1.first_name || "",
          last_name: step1.last_name || "",
          email: step1.email || "",
          phone: step1.phone || "",
          ssn: ssn.value,
          business_ein: ein.value,
          application_stage: "identity_complete",
        });
        sessionStorage.removeItem(STEP2_KEY);
        window.location.href = "/thank-you";
      } catch (error) {
        showError("completeError", "We could not save these details. Please try again.");
        btn.disabled = false;
        btn.textContent = "Finish Application";
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initLandingForm();
    initCompleteApplication();
  });
})();
