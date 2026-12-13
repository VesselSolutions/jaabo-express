/* Jaabo Express – driver application wizard (demo, stores to localStorage) */
(() => {
  const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
  const DRAFT_KEY = "je_app_draft";
  const form = document.getElementById("appForm");
  const panels = [...form.querySelectorAll(".step-panel:not([data-success])")];
  const successPanel = form.querySelector("[data-success]");
  const stepsEl = document.getElementById("steps");
  const bar = document.getElementById("bar");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const docs = {}; // key -> {name, type, size, data}
  let step = 0, maxReached = 0;

  document.getElementById("yr").textContent = new Date().getFullYear();
  form.querySelector('[name="sigDate"]').value = new Date().toLocaleDateString();

  const toast = (msg) => { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 3500); };

  function fillStates(root = document) {
    root.querySelectorAll(".state-select").forEach(s => {
      if (s.options.length) return;
      s.innerHTML = '<option value="">Select…</option>' + STATES.map(x => `<option>${x}</option>`).join("");
    });
  }
  fillStates();

  /* ---------- Steps header ---------- */
  stepsEl.innerHTML = panels.map((p, i) => `<div class="step-pill" data-i="${i}"><div class="dot">${i + 1}</div><div class="lbl">${p.dataset.title}</div></div>`).join("");
  stepsEl.addEventListener("click", e => {
    const pill = e.target.closest(".step-pill"); if (!pill) return;
    const i = +pill.dataset.i; if (i <= maxReached) go(i);
  });

  function go(i) {
    step = i; maxReached = Math.max(maxReached, i);
    panels.forEach((p, n) => p.classList.toggle("active", n === i));
    [...stepsEl.children].forEach((c, n) => { c.classList.toggle("active", n === i); c.classList.toggle("done", n < i || (n <= maxReached && n !== i)); });
    bar.style.width = ((i + 1) / panels.length * 100) + "%";
    prevBtn.style.visibility = i === 0 ? "hidden" : "visible";
    nextBtn.textContent = i === panels.length - 1 ? "Submit Application ✓" : "Continue →";
    if (i === panels.length - 1) { renderReview(); setTimeout(sizeCanvas, 30); }
    window.scrollTo({ top: document.querySelector(".app-wrap").offsetTop - 100, behavior: "smooth" });
  }

  /* ---------- Repeaters ---------- */
  const lists = { prevAddr: "prevAddrList", employer: "employerList", accident: "accidentList", violation: "violationList" };
  function addItem(type, values = {}) {
    const node = document.getElementById("tpl-" + type).content.firstElementChild.cloneNode(true);
    fillStates(node);
    node.querySelectorAll("[data-k]").forEach(el => { if (values[el.dataset.k] != null) el.value = values[el.dataset.k]; });
    node.querySelector(".remove-btn").onclick = () => { node.remove(); renumber(); saveDraft(); };
    document.getElementById(lists[type]).appendChild(node);
    renumber();
    return node;
  }
  function renumber() {
    Object.entries(lists).forEach(([type, id]) => {
      const label = { prevAddr: "Previous address", employer: "Employer", accident: "Accident", violation: "Violation" }[type];
      [...document.getElementById(id).children].forEach((n, i) => n.querySelector("h4").textContent = `${label} #${i + 1}`);
    });
  }
  form.querySelectorAll("[data-add]").forEach(b => b.onclick = () => addItem(b.dataset.add));
  const readList = type => [...document.getElementById(lists[type]).children].map(n => Object.fromEntries([...n.querySelectorAll("[data-k]")].map(el => [el.dataset.k, el.value])));

  const toggleWrap = (cb, wrap, type) => {
    const sync = () => {
      wrap.style.display = cb.checked ? "none" : "block";
      if (!cb.checked && !document.getElementById(lists[type]).children.length) addItem(type);
    };
    cb.addEventListener("change", sync); return sync;
  };
  const syncAcc = toggleWrap(form.noAccidents, document.getElementById("accidentWrap"), "accident");
  const syncVio = toggleWrap(form.noViolations, document.getElementById("violationWrap"), "violation");

  /* ---------- Uploads ---------- */
  const upIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>';
  form.querySelectorAll(".upload").forEach(box => {
    const key = box.dataset.doc;
    box.innerHTML = `${upIcon}<div class="u-title">Tap to upload or take a photo</div><div class="u-sub">or drag &amp; drop · JPG, PNG, PDF</div>
      <input type="file" accept="image/*,application/pdf"><img class="u-preview" alt=""><div class="file-name"></div>`;
    const input = box.querySelector("input");
    input.addEventListener("change", () => input.files[0] && handleFile(box, key, input.files[0]));
    ["dragenter", "dragover"].forEach(ev => box.addEventListener(ev, e => { e.preventDefault(); box.classList.add("drag"); }));
    ["dragleave", "drop"].forEach(ev => box.addEventListener(ev, () => box.classList.remove("drag")));
    box.addEventListener("drop", e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) handleFile(box, key, f); });
  });

  async function handleFile(box, key, file) {
    if (!/^image\/|application\/pdf/.test(file.type)) return toast("Please upload an image or PDF.");
    if (file.size > 10 * 1024 * 1024) return toast("File is larger than 10 MB.");
    let data, blob = file, name = file.name, type = file.type;
    if (file.type.startsWith("image/")) {
      try {
        data = await shrinkImage(file);
        blob = await (await fetch(data)).blob();
        name = file.name.replace(/\.[^.]+$/, "") + ".jpg"; type = "image/jpeg";
      } catch { data = null; } // e.g. HEIC the browser can't decode: send original
    }
    docs[key] = { name, type, size: blob.size, data, blob };
    box.classList.add("has-file"); box.classList.remove("invalid");
    box.querySelector(".u-title").textContent = "Uploaded ✓  (tap to replace)";
    box.querySelector(".file-name").textContent = `${file.name} · ${(file.size / 1024).toFixed(0)} KB`;
    const img = box.querySelector(".u-preview");
    if (data) { img.src = data; img.classList.add("show"); } else img.classList.remove("show");
  }
  const readAsDataURL = f => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
  async function shrinkImage(file) {
    const url = await readAsDataURL(file);
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const max = 1400, scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.78);
  }

  /* ---------- Input masks ---------- */
  form.ssn.addEventListener("input", e => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 9);
    e.target.value = d.length > 5 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : d.length > 3 ? `${d.slice(0, 3)}-${d.slice(3)}` : d;
  });
  form.phone.addEventListener("input", e => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 10);
    e.target.value = d.length > 6 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d.length > 3 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : d;
  });

  /* ---------- Validation ---------- */
  const today = new Date(); today.setHours(0, 0, 0, 0);
  function checkField(el) {
    const v = (el.value || "").trim();
    if (el.required && !v) return false;
    if (!v) return true;
    switch (el.name) {
      case "email": return /^\S+@\S+\.\S+$/.test(v);
      case "phone": return v.replace(/\D/g, "").length === 10;
      case "ssn": return v.replace(/\D/g, "").length === 9;
      case "zip": return /^\d{5}(-?\d{4})?$/.test(v);
      case "dob": { const d = new Date(v), a = new Date(d); a.setFullYear(a.getFullYear() + 21); return a <= today; }
      case "cdlExp": case "medExp": return new Date(v) >= today;
    }
    return true;
  }
  function validatePanel(panel) {
    let ok = true;
    panel.querySelectorAll("input[required], select[required], textarea[required]").forEach(el => {
      if (el.offsetParent === null) return; // hidden
      const good = checkField(el);
      el.closest(".field")?.classList.toggle("invalid", !good);
      if (!good) ok = false;
    });
    panel.querySelectorAll("[data-group][data-required]").forEach(g => {
      const good = !!g.querySelector("input:checked");
      g.closest(".field").classList.toggle("invalid", !good); if (!good) ok = false;
    });
    panel.querySelectorAll(".upload[data-required]").forEach(b => {
      const good = !!docs[b.dataset.doc]; b.classList.toggle("invalid", !good); if (!good) ok = false;
    });
    panel.querySelectorAll(".consent[data-required]").forEach(c => {
      const good = c.querySelector("input").checked; c.classList.toggle("invalid", !good); if (!good) ok = false;
    });
    if (panel.contains(sig) ) {
      const good = sigHasInk; document.getElementById("sigErr").style.display = good ? "none" : "block"; if (!good) ok = false;
    }
    if (panel.querySelector("#employerList") && !readList("employer").length) { toast("Please add at least one employer (or an unemployment period)."); ok = false; }
    if (!ok) {
      const first = panel.querySelector(".invalid");
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (panel.querySelector(".invalid")) toast("Please fix the highlighted fields.");
    }
    return ok;
  }
  form.addEventListener("input", e => { const f = e.target.closest(".field.invalid"); if (f && checkField(e.target)) f.classList.remove("invalid"); });
  form.addEventListener("change", e => { const c = e.target.closest(".consent.invalid"); if (c && e.target.checked) c.classList.remove("invalid"); const g = e.target.closest("[data-group]"); if (g) g.closest(".field").classList.remove("invalid"); });

  /* ---------- Collect / draft ---------- */
  function collect() {
    const out = {};
    form.querySelectorAll("input[name], select[name], textarea[name]").forEach(el => {
      if (el.type === "checkbox") {
        const group = form.querySelectorAll(`input[name="${el.name}"]`);
        if (group.length > 1) { out[el.name] = out[el.name] || []; if (el.checked) out[el.name].push(el.value); }
        else out[el.name] = el.checked;
      } else if (el.type === "radio") { if (el.checked) out[el.name] = el.value; }
      else out[el.name] = el.value;
    });
    out.prevAddresses = readList("prevAddr");
    out.employers = readList("employer");
    out.accidents = out.noAccidents ? [] : readList("accident");
    out.violations = out.noViolations ? [] : readList("violation");
    return out;
  }
  function saveDraft() {
    const d = collect(); delete d.ssn; // never keep SSN in drafts
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ d, step: maxReached })); } catch {}
  }
  function loadDraft() {
    let raw; try { raw = JSON.parse(localStorage.getItem(DRAFT_KEY)); } catch {}
    const params = new URLSearchParams(location.search);
    if (!raw) {
      addItem("employer");
      const pos = params.get("position"); if (pos) { const r = form.querySelector(`input[name="position"][value="${pos}"]`); if (r) r.checked = true; }
      return;
    }
    const d = raw.d;
    Object.entries(d).forEach(([k, v]) => {
      const els = form.querySelectorAll(`[name="${k}"]`); if (!els.length) return;
      els.forEach(el => {
        if (el.type === "checkbox") el.checked = Array.isArray(v) ? v.includes(el.value) : !!v;
        else if (el.type === "radio") el.checked = el.value === v;
        else if (el.name !== "sigDate") el.value = v ?? "";
      });
    });
    (d.prevAddresses || []).forEach(v => addItem("prevAddr", v));
    (d.employers?.length ? d.employers : [{}]).forEach(v => addItem("employer", v));
    (d.accidents || []).forEach(v => addItem("accident", v));
    (d.violations || []).forEach(v => addItem("violation", v));
    syncAcc(); syncVio();
    maxReached = Math.min(raw.step || 0, panels.length - 1);
    if (maxReached > 0) toast("Welcome back! Your saved progress was restored.");
  }
  let draftTimer; form.addEventListener("input", () => { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 400); });
  form.addEventListener("change", saveDraft);

  /* ---------- Review ---------- */
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function renderReview() {
    const d = collect();
    const block = (title, i, rows) => `<div class="review-block"><h4>${title}<a data-go="${i}">Edit</a></h4><dl>${rows.filter(r => r[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></div>`;
    document.getElementById("review").innerHTML =
      block("Personal", 0, [["Position", d.position], ["Name", `${d.firstName} ${d.lastName}`], ["Email", d.email], ["Phone", d.phone], ["Date of birth", d.dob], ["SSN", d.ssn ? "•••-••-" + d.ssn.slice(-4) : ""], ["Work authorized", d.workAuth]]) +
      block("Address", 1, [["Current", `${d.street}, ${d.city}, ${d.state} ${d.zip}`], ["Since", d.addrSince], ["Previous", d.prevAddresses.map(a => `${a.street}, ${a.city} ${a.state}`).join(" · ")]]) +
      block("License", 2, [["CDL", `${d.cdlNumber} (${d.cdlState}) Class ${d.cdlClass}`], ["CDL expires", d.cdlExp], ["Medical card expires", d.medExp], ["Experience", d.experience], ["Endorsements", d.endorsements.join(", ")], ["Equipment", d.equipment.join(", ")]]) +
      block("Employment", 3, d.employers.map((e, i) => [`#${i + 1}`, `${e.company} — ${e.position} (${e.from || "?"} to ${e.to || "present"})`])) +
      block("Safety record", 4, [["Accidents", d.accidents.length ? d.accidents.length + " reported" : "None"], ["Violations", d.violations.length ? d.violations.length + " reported" : "None"]]) +
      block("Documents", 5, Object.entries(docs).map(([k, v]) => [docLabel(k), v.name]));
    document.querySelectorAll("[data-go]").forEach(a => a.onclick = () => go(+a.dataset.go));
  }
  const docLabel = k => ({ cdlFront: "CDL front", cdlBack: "CDL back", medCard: "Medical card", ssnCard: "SS card", mvr: "MVR", other: "Other" }[k] || k);

  /* ---------- Signature ---------- */
  const sig = document.getElementById("sigPad"), ctx = sig.getContext("2d");
  let drawing = false, sigHasInk = false;
  function sizeCanvas() {
    const r = sig.getBoundingClientRect(); if (!r.width) return;
    const data = sigHasInk ? sig.toDataURL() : null;
    sig.width = r.width * devicePixelRatio; sig.height = r.height * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio); ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.strokeStyle = "#17204a";
    if (data) { const i = new Image(); i.onload = () => ctx.drawImage(i, 0, 0, r.width, r.height); i.src = data; }
  }
  window.addEventListener("resize", sizeCanvas);
  const pos = e => { const r = sig.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  sig.addEventListener("pointerdown", e => { drawing = true; sig.setPointerCapture(e.pointerId); ctx.beginPath(); ctx.moveTo(...pos(e)); });
  sig.addEventListener("pointermove", e => { if (!drawing) return; ctx.lineTo(...pos(e)); ctx.stroke(); sigHasInk = true; document.getElementById("sigErr").style.display = "none"; });
  sig.addEventListener("pointerup", () => drawing = false);
  document.getElementById("sigClear").onclick = () => { ctx.clearRect(0, 0, sig.width, sig.height); sigHasInk = false; };

  /* ---------- Nav & submit ---------- */
  prevBtn.onclick = () => step > 0 && go(step - 1);
  nextBtn.onclick = () => {
    if (!validatePanel(panels[step])) return;
    if (step < panels.length - 1) { go(step + 1); saveDraft(); return; }
    submit();
  };

  async function submit() {
    const d = collect();
    const fd = new FormData();
    fd.append("kind", "application");
    fd.append("payload", JSON.stringify(d));
    fd.append("signature", sig.toDataURL("image/png"));
    Object.entries(docs).forEach(([k, v]) => fd.append(k, v.blob, v.name));
    nextBtn.disabled = prevBtn.disabled = true;
    nextBtn.textContent = "Submitting…";
    let ref;
    try {
      const res = await fetch(window.JE_API + "/jaabo-submit", { method: "POST", body: fd });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || !out.ok) throw new Error(out.error || "Submission failed");
      ref = out.ref;
    } catch (err) {
      nextBtn.disabled = prevBtn.disabled = false;
      nextBtn.textContent = "Submit Application ✓";
      return toast("Could not submit: " + err.message + ". Please try again.");
    }
    localStorage.removeItem(DRAFT_KEY);
    document.getElementById("okName").textContent = d.firstName;
    document.getElementById("okRef").textContent = ref;
    panels.forEach(p => p.classList.remove("active"));
    successPanel.classList.add("active");
    document.getElementById("wizNav").style.display = "none";
    stepsEl.style.display = "none"; bar.style.width = "100%";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  loadDraft();
  go(0);
  maxReached = Math.max(maxReached, 0);
  go(Math.min(maxReached, panels.length - 1));
})();
