// Injected into the application page (and its frames) on demand.
// Fills what it can recognise from the profile and reports the rest.
// It never clicks submit and never overwrites a field that already has a value.

(() => {
  if (window.__jobHunter) return;

  const plain = (text) =>
    String(text || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[*:_\-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  // Order matters: the first rule that matches a field's label wins.
  const RULES = [
    { key: "email", test: /e ?mail|correo/ },
    { key: "linkedin", test: /linkedin/ },
    { key: "github", test: /github/ },
    { key: "portfolio", test: /portfolio|portafolio|website|sitio web|web personal|personal site|personal url|other url|otro link/ },
    { key: "phone", test: /phone|telefono|celular|mobile|movil|whatsapp|\btel\b/ },
    { key: "firstName", test: /first name|given name|primer nombre|^nombres?$|^nombre \(/ },
    { key: "lastName", test: /last name|family name|surname|apellido/ },
    { key: "fullName", test: /full name|nombre completo|nombre y apellido|legal name|^name$|^your name$|^nombre$/ },
    { key: "country", test: /country|^pais\b|pais de residencia/ },
    { key: "location", test: /city|ciudad|localidad|location|ubicacion|where are you (based|located)|donde (vivis|vives|resides)/ },
    { key: "title", test: /current (title|role|position)|job title|puesto actual|cargo actual|titulo profesional/ },
    { key: "yearsExperience", test: /years of (professional |relevant |total )?experience|anos de experiencia/ },
    { key: "salaryExpectation", test: /salary|compensation|pretension|remuneracion|expectativa salarial|desired rate|hourly rate/ },
    { key: "noticePeriod", test: /notice period|when can you start|start date|availability to start|disponibilidad|fecha de inicio/ },
    { key: "englishLevel", test: /english (level|proficiency)|level of english|nivel de ingles/ },
    { key: "coverLetter", test: /cover letter|carta de presentacion|carta de motivacion/ },
  ];
  const ruleFor = (label) => RULES.find((rule) => rule.test.test(label.label) || rule.test.test(label.match));
  const CV_FILE = /resume|curriculum|\bcv\b|hoja de vida/;

  function labelOf(field) {
    const parts = [];
    if (field.id) {
      const label = document.querySelector(`label[for="${CSS.escape(field.id)}"]`);
      if (label) parts.push(label.textContent);
    }
    const wrapping = field.closest("label");
    if (wrapping) parts.push(wrapping.textContent);
    const labelledBy = field.getAttribute("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) parts.push(document.getElementById(id)?.textContent);
    }
    parts.push(field.getAttribute("aria-label"), field.getAttribute("placeholder"));
    if (!parts.some(Boolean)) {
      // Fall back to the nearest block of text above the field.
      const block = field.closest("div, li, fieldset, section");
      const heading = block?.querySelector("label, legend, h3, h4, p, span");
      if (heading) parts.push(heading.textContent);
    }
    const visible = parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    return {
      visible,
      // "label" is what the person reads; "match" adds the technical attributes.
      label: plain(visible),
      match: plain(`${visible} ${field.name || ""} ${field.id || ""} ${field.autocomplete || ""}`),
    };
  }

  function isUsable(field) {
    if (field.disabled || field.readOnly) return false;
    if (field.type === "file") return true; // usually hidden behind a styled button
    const style = getComputedStyle(field);
    return style.display !== "none" && style.visibility !== "hidden" && field.offsetParent !== null;
  }

  // React and friends track the value through the native setter, so assigning
  // field.value directly is not enough for the page to notice the change.
  function setValue(field, value) {
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function selectOption(select, value) {
    const wanted = plain(value);
    if (!wanted) return false;
    const options = [...select.options];
    const option =
      options.find((item) => plain(item.textContent) === wanted) ||
      options.find((item) => item.value && plain(item.textContent).includes(wanted));
    if (!option) return false;
    select.value = option.value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function attachFile(input, cv) {
    const bytes = Uint8Array.from(atob(cv.base64), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], cv.fileName, { type: cv.type }));
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function mark(field, color) {
    field.style.outline = `2px solid ${color}`;
    field.style.outlineOffset = "1px";
  }

  function pageLanguage() {
    const declared = (document.documentElement.lang || "").toLowerCase();
    if (declared.startsWith("es")) return "es";
    if (declared.startsWith("en")) return "en";
    const sample = plain(document.body.innerText.slice(0, 4000));
    const spanish = (sample.match(/\b(el|la|los|las|para|con|una|que|experiencia|nombre|apellido)\b/g) || []).length;
    const english = (sample.match(/\b(the|and|for|with|your|you|experience|name)\b/g) || []).length;
    return spanish > english ? "es" : "en";
  }

  let questionCounter = 0;

  function fill(profile) {
    const language = pageLanguage();
    const values = {
      ...profile,
      coverLetter: language === "es" ? profile.coverLetterEs || profile.coverLetterEn : profile.coverLetterEn || profile.coverLetterEs,
    };

    const fields = [...document.querySelectorAll("input, textarea, select")].filter(isUsable);
    const hasLastName = fields.some((field) => /last name|family name|surname|apellido/.test(labelOf(field).match));
    const report = { filled: [], pending: [], questions: [], language };

    for (const field of fields) {
      const type = (field.type || "").toLowerCase();
      if (["hidden", "password", "submit", "button", "checkbox", "radio", "search"].includes(type)) continue;
      const label = labelOf(field);
      const name = label.visible.slice(0, 120) || field.name || "Campo sin nombre";

      if (type === "file") {
        const fileInputs = fields.filter((item) => item.type === "file");
        if (field.files.length > 0) continue;
        if (profile.cv && (CV_FILE.test(label.match) || fileInputs.length === 1)) {
          attachFile(field, profile.cv);
          report.filled.push(`CV adjunto (${profile.cv.fileName})`);
        } else if (CV_FILE.test(label.match)) {
          report.pending.push("Adjuntar CV");
        }
        continue;
      }

      if (field.value && field.value.trim()) continue;

      let rule = ruleFor(label);
      // "Name" alone means full name unless the form also asks for a last name.
      if (rule?.key === "fullName" && hasLastName) rule = RULES.find((item) => item.key === "firstName");
      const value = rule ? values[rule.key] : "";

      if (rule && value) {
        const done = field instanceof HTMLSelectElement ? selectOption(field, value) : (setValue(field, value), true);
        if (done) {
          mark(field, "#22c55e");
          report.filled.push(name);
          continue;
        }
      }

      const openQuestion =
        !rule && (field instanceof HTMLTextAreaElement || (type === "text" && label.visible.length > 25));
      if (openQuestion) {
        const id = field.dataset.jobHunterId || `q${++questionCounter}`;
        field.dataset.jobHunterId = id;
        report.questions.push({ id, label: name });
      } else if (field.required || field.getAttribute("aria-required") === "true" || /\*/.test(label.visible)) {
        mark(field, "#f59e0b");
        report.pending.push(name);
      }
    }
    return report;
  }

  function answer(answers) {
    let written = 0;
    for (const [id, text] of Object.entries(answers)) {
      const field = document.querySelector(`[data-job-hunter-id="${CSS.escape(id)}"]`);
      if (!field || (field.value && field.value.trim())) continue;
      setValue(field, text);
      mark(field, "#6366f1");
      written += 1;
    }
    return written;
  }

  function jobInfo() {
    const text = (selector) => document.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() || "";
    const meta = (name) => document.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.content || "";
    const title = text("h1") || meta("og:title") || document.title;
    const company =
      meta("og:site_name") ||
      text('[class*="company-name"], [class*="companyName"], [data-qa="company-name"]') ||
      location.hostname.replace(/^www\./, "");
    return {
      title: title.slice(0, 300),
      company: company.slice(0, 200),
      applyUrl: location.href.split("#")[0],
      platform: location.hostname,
      jobText: document.body.innerText.slice(0, 5000),
    };
  }

  window.__jobHunter = { fill, answer, jobInfo };
})();
