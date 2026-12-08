// Injected into the application page (and its frames) on demand.
// Fills what it can work out from the profile, the saved answers and the
// application preferences, and reports the rest. It never clicks submit and
// never overwrites a field that already has a value.
//
// Field colours: green = profile, blue = answer you gave before,
// violet = AI draft, orange = needs you.

(() => {
  const VERSION = 2;
  if (window.__jobHunter?.version === VERSION) return;

  const COLORS = { profile: "#22c55e", saved: "#3b82f6", ai: "#8b5cf6", pending: "#f59e0b" };
  const SKIP_TYPES = new Set(["hidden", "password", "submit", "button", "search", "reset", "image"]);

  const clean = (text) => String(text || "").replace(/\s+/g, " ").trim();
  const plain = (text) =>
    clean(text)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[*:_\-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  // Same normalisation as questionKey() in the web app.
  const questionKey = (text) =>
    clean(text)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/^\s*\d+[.)]\s*/, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  // ---------------------------------------------------------------- profile

  // Order matters: the first rule that matches a field's label wins.
  // "short" rules only apply to short labels, so a question like
  // "Years of experience in mobile development?" is not taken for a phone field.
  const RULES = [
    { key: "email", test: /e ?mail|correo/, short: true },
    { key: "linkedin", test: /linkedin/ },
    { key: "github", test: /github/ },
    { key: "portfolio", test: /portfolio|portafolio|website|sitio web|web personal|personal site|personal url|other url|otro link/ },
    { key: "phone", test: /phone|telefono|celular|mobile|movil|whatsapp|\btel\b/, short: true },
    { key: "firstName", test: /preferred (first )?name|name you.?d prefer|nombre preferido/ },
    { key: "fullName", test: /legal name|nombre legal/ },
    { key: "firstName", test: /first name|given name|primer nombre|^nombres?$|^nombre \(/ },
    { key: "lastName", test: /last name|family name|surname|apellido/ },
    { key: "fullName", test: /full name|nombre completo|nombre y apellido|^name$|^your name$|^nombre$/ },
    { key: "country", test: /country|^pais\b|pais de residencia/, short: true, unless: /sponsor|visa|relocat|authori|citizen/ },
    { key: "location", test: /city|ciudad|localidad|location|ubicacion|where are you (based|located)|donde (vivis|vives|resides)/, short: true, unless: /sponsor|visa|relocat|authori|office|willing/ },
    { key: "title", test: /current (title|role|position)|job title|puesto actual|cargo actual|titulo profesional/ },
    { key: "yearsExperience", test: /years of (professional |relevant |total )?experience|anos de experiencia/ },
    { key: "salaryExpectation", test: /salary|compensation|pretension|remuneracion|expectativa salarial|desired rate|hourly rate/ },
    { key: "noticePeriod", test: /notice period|when can you start|start date|availability to start|disponibilidad|fecha de inicio/ },
    { key: "englishLevel", test: /english (level|proficiency)|level of english|nivel de ingles/ },
    { key: "coverLetter", test: /cover letter|carta de presentacion|carta de motivacion/ },
  ];

  function ruleFor(label) {
    return RULES.find(
      (rule) =>
        (!rule.short || label.length <= 70) &&
        !(rule.unless && rule.unless.test(label)) &&
        rule.test.test(label)
    );
  }

  const CV_FILE = /resume|curriculum|\bcv\b|hoja de vida/;
  const CONSENT = /acknowledg|i agree|i consent|consent to|privacy (policy|notice)|terms|i have read|i confirm|confirm that|double.check|acepto|declaro|autorizo|sms/;

  // ------------------------------------------------------------------ DOM

  function isVisible(el) {
    if (!el) return false;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return el.getClientRects().length > 0;
  }

  function labelFor(input) {
    return input.id ? document.querySelector(`label[for="${CSS.escape(input.id)}"]`) : null;
  }

  function isVisibleChoice(input) {
    return isVisible(input) || isVisible(input.closest("label")) || isVisible(labelFor(input));
  }

  const hasField = (el) => el.matches("input, textarea, select") || el.querySelector("input, textarea, select");

  // The text right before a node: a previous sibling, or one of its ancestors'.
  function textBefore(node, depth = 4) {
    let el = node;
    for (let level = 0; level < depth && el && el !== document.body; level++) {
      for (let sibling = el.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (hasField(sibling)) return "";
        const text = clean(sibling.innerText);
        if (text) return text.slice(0, 500);
      }
      el = el.parentElement;
    }
    return "";
  }

  // The question a short sub-label belongs to, e.g. "How many years with…?" for "React.js".
  function questionContext(node, label) {
    let el = node;
    for (let level = 0; level < 6 && el && el !== document.body; level++) {
      for (let sibling = el.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (hasField(sibling)) continue;
        const text = clean(sibling.innerText);
        if (text && text !== label && (/\?/.test(text) || /^\d+[.)]\s/.test(text))) return text.slice(0, 400);
      }
      el = el.parentElement;
    }
    return "";
  }

  function ownLabel(field) {
    const textOf = (el) => (el ? el.innerText || el.textContent : "");
    const parts = [textOf(labelFor(field))];
    const wrapping = field.closest("label");
    if (wrapping) parts.push(textOf(wrapping));
    const labelledBy = field.getAttribute("aria-labelledby");
    if (labelledBy) for (const id of labelledBy.split(/\s+/)) parts.push(document.getElementById(id)?.textContent);
    parts.push(field.getAttribute("aria-label"));
    const unique = [];
    for (const part of parts.map(clean).filter(Boolean)) {
      if (!unique.some((kept) => plain(kept).includes(plain(part)) || plain(part).includes(plain(kept)))) unique.push(part);
    }
    return unique.join(" ");
  }

  function describeField(field) {
    const label = clean(ownLabel(field) || textBefore(field) || field.getAttribute("placeholder") || "");
    const context = label.length < 40 && !label.includes("?") ? questionContext(field, label) : "";
    return {
      label,
      context,
      question: context ? `${context} — ${label}` : label,
      match: plain(`${label} ${field.getAttribute("placeholder") || ""} ${field.name || ""} ${field.id || ""} ${field.autocomplete || ""}`),
    };
  }

  function commonAncestor(nodes) {
    let el = nodes[0].parentElement;
    while (el && !nodes.every((node) => el.contains(node))) el = el.parentElement;
    return el || document.body;
  }

  function choiceGroup(field, type) {
    if (field.name) {
      const scope = field.form || document;
      return [...scope.querySelectorAll(`input[type="${type}"]`)].filter((input) => input.name === field.name);
    }
    let el = field.parentElement;
    for (let level = 0; level < 4 && el; level++, el = el.parentElement) {
      const inputs = [...el.querySelectorAll(`input[type="${type}"]:not([name])`)];
      if (inputs.length > 1) return inputs;
    }
    return [field];
  }

  function optionText(input) {
    const label = labelFor(input) || input.closest("label");
    const text = clean(label?.textContent) || input.getAttribute("aria-label") || clean(input.nextSibling?.textContent);
    return text || input.value;
  }

  function groupQuestion(inputs) {
    const fieldset = inputs[0].closest("fieldset");
    if (fieldset && inputs.every((input) => fieldset.contains(input))) {
      const legend = fieldset.querySelector("legend");
      if (legend) return clean(legend.textContent);
    }
    const group = inputs[0].closest('[role="radiogroup"], [role="group"]');
    if (group && inputs.every((input) => group.contains(input))) {
      const labelledBy = group.getAttribute("aria-labelledby");
      const text = labelledBy ? clean(document.getElementById(labelledBy)?.textContent) : group.getAttribute("aria-label");
      if (text) return text;
    }
    const anchor = inputs.length > 1 ? commonAncestor(inputs) : inputs[0].closest("label") || inputs[0];
    return textBefore(anchor, 5);
  }

  function collectUnits() {
    const units = [];
    const grouped = new Set();
    for (const field of document.querySelectorAll("input, textarea, select")) {
      const type = (field.type || "").toLowerCase();
      // aria-hidden inputs are helpers of custom widgets (react-select keeps one per dropdown).
      if (SKIP_TYPES.has(type) || field.disabled || field.getAttribute("aria-hidden") === "true") continue;

      if (type === "radio" || type === "checkbox") {
        if (grouped.has(field)) continue;
        const inputs = choiceGroup(field, type);
        inputs.forEach((input) => grouped.add(input));
        if (!inputs.some(isVisibleChoice)) continue;
        const question = clean(groupQuestion(inputs) || (inputs.length === 1 ? optionText(inputs[0]) : ""));
        units.push({
          kind: type,
          inputs,
          options: inputs.map(optionText),
          label: question,
          context: "",
          question,
          match: plain(question),
          anchor: inputs.length > 1 ? commonAncestor(inputs) : inputs[0].closest("label") || inputs[0],
        });
        continue;
      }

      if (type !== "file" && (field.readOnly || !isVisible(field))) continue;
      const described = describeField(field);
      let kind = field.tagName === "SELECT" ? "select" : field.tagName === "TEXTAREA" ? "textarea" : type === "file" ? "file" : type === "number" ? "number" : "text";
      if (kind === "text" && field.getAttribute("role") === "combobox") kind = "combobox";
      const unit = { kind, field, anchor: field, ...described };
      if (kind === "select") {
        unit.optionEls = [...field.options].filter((option) => option.value !== "" && !/^(select|seleccion|choose|elegi)/i.test(clean(option.textContent)));
        unit.options = unit.optionEls.map((option) => clean(option.textContent));
      }
      units.push(unit);
    }
    return units;
  }

  // -------------------------------------------------------------- writing

  // React and friends track the value through the native setter, so assigning
  // field.value directly is not enough for the page to notice the change.
  function setValue(field, value) {
    const proto =
      field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
      : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value").set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function optionIndex(options, wanted) {
    if (wanted instanceof RegExp) return options.findIndex((option) => wanted.test(plain(option)));
    if (Array.isArray(wanted)) {
      for (const item of wanted) {
        const index = optionIndex(options, item);
        if (index >= 0) return index;
      }
      return -1;
    }
    const target = plain(wanted);
    if (!target) return -1;
    let index = options.findIndex((option) => plain(option) === target);
    if (index < 0) index = options.findIndex((option) => plain(option).startsWith(target));
    if (index < 0 && target.length > 3) index = options.findIndex((option) => plain(option).includes(target));
    return index;
  }

  function hasValue(unit) {
    if (unit.inputs) return unit.inputs.some((input) => input.checked);
    if (unit.kind === "file") return unit.field.files.length > 0;
    if (unit.kind === "select") return unit.optionEls.some((option) => option.selected);
    return Boolean(unit.field.value && unit.field.value.trim());
  }

  function currentAnswer(unit) {
    if (unit.inputs) {
      return unit.inputs.filter((input) => input.checked).map(optionText).join(", ");
    }
    if (unit.kind === "select") return clean(unit.optionEls.find((option) => option.selected)?.textContent);
    if (unit.kind === "combobox") {
      let el = unit.field;
      for (let level = 0; level < 3 && el.parentElement; level++) el = el.parentElement;
      const shown = clean(el.innerText);
      return /^(select|seleccion|elegi|choose)/i.test(shown) ? "" : shown;
    }
    return clean(unit.field.value);
  }

  /** Writes an answer. Returns true when the field now holds it. */
  function apply(unit, answer) {
    if (answer == null || answer === "") return false;
    if (unit.kind === "radio" || unit.kind === "checkbox") {
      const index = optionIndex(unit.options, answer);
      if (index < 0) return false;
      const input = unit.inputs[index];
      if (!input.checked) input.click();
      return true;
    }
    if (unit.kind === "select") {
      const index = optionIndex(unit.options, answer);
      if (index < 0) return false;
      setValue(unit.field, unit.optionEls[index].value);
      return true;
    }
    if (unit.kind === "combobox" || typeof answer !== "string") return false;
    if (unit.kind === "number" && !/^\d+([.,]\d+)?$/.test(answer)) return false;
    setValue(unit.field, answer);
    return true;
  }

  function mark(unit, color) {
    const target = unit.anchor || unit.field;
    target.style.outline = `2px solid ${color}`;
    target.style.outlineOffset = "2px";
    target.style.borderRadius = target.style.borderRadius || "4px";
  }

  // ------------------------------------------------------- what to answer

  const YES = /^(yes|si|sí)\b/;
  const NO = /^no\b/;
  const FOREIGN = /united states|\bu ?s\b|\busa\b|\bus based|h ?1b|canada|united kingdom|\buk\b|europe|\beu\b|germany|netherlands|ireland|spain|poland|portugal|france|india|australia/;
  const EU = /europe|\beu\b|germany|netherlands|ireland|spain|poland|portugal|france|italy/;
  const DECLINE = /decline|prefer not|not to (say|answer|disclose)|don.?t wish|do not wish|prefiero no|no deseo/;

  // Spanish answers the person may have typed in the profile, mapped to the
  // usual English options.
  const SYNONYMS = [
    [/^(masculino|hombre|varon)$/, [/^(male|man)\b/, /^masculino/]],
    [/^(femenino|mujer)$/, [/^(female|woman)\b/, /^femenino/]],
    [/hispan|latin/, [/hispanic|latin/]],
    [/^no\b|ninguna|sin discapacidad|no soy/, [/\bnot\b|^no\b|don.?t have|do not have/]],
    [/^si\b|^yes\b/, [YES]],
  ];

  function prefAnswer(unit, value) {
    if (!value) return null;
    if (!unit.options) return value;
    const wanted = plain(value);
    if (DECLINE.test(wanted)) return DECLINE;
    const direct = optionIndex(unit.options, value);
    if (direct >= 0) return unit.options[direct];
    for (const [test, options] of SYNONYMS) if (test.test(wanted)) return options;
    return null;
  }

  function parseTechYears(text) {
    const map = {};
    for (const part of String(text || "").split(/[,;\n]+/)) {
      const match = part.match(/^\s*(.+?)\s*[:=]\s*(\d+(?:[.,]\d+)?)/);
      if (match) map[techKey(match[1])] = match[2];
    }
    return map;
  }
  const techKey = (name) => plain(name).replace(/\.?js$/, "").replace(/^golang$/, "go").replace(/[^a-z0-9+#]/g, "");

  /**
   * Answers that follow from the preferences. Returns a string or RegExp(s)
   * describing the option to pick, PENDING when the person must decide, or
   * null when there is no rule.
   */
  const PENDING = Symbol("pending");
  const SKIP = Symbol("skip");

  function ruleAnswer(unit, ctx) {
    const q = plain(unit.question);
    const p = ctx.prefs;
    const isChoice = Boolean(unit.options) || unit.kind === "combobox";
    const auth = p.workAuthorization;
    const mode = p.workMode;

    if ((unit.kind === "checkbox" || isChoice) && CONSENT.test(q)) return PENDING;

    // Optional demographic questions: only answered when set in the profile,
    // otherwise left alone (they are voluntary).
    const demographic = (value) => (value ? prefAnswer(unit, value) ?? SKIP : SKIP);
    if (/pronoun/.test(q)) return demographic(p.pronouns);
    if (/sexual orientation|transgender/.test(q)) return SKIP;
    if (/gender|genero|\bsexo\b/.test(q)) return demographic(p.gender);
    if (/race|racial|ethnic|etnia|hispanic|latino/.test(q)) {
      if (!p.ethnicity) return SKIP;
      if (unit.options && unit.options.length <= 3 && unit.options.some((o) => YES.test(plain(o))) && /hispanic|latino/.test(q)) {
        return /hispan|latin/.test(plain(p.ethnicity)) ? YES : NO;
      }
      return demographic(p.ethnicity);
    }
    if (/veteran|armed forces/.test(q)) return demographic(p.veteran);
    if (/disabilit|discapacidad|chronic condition/.test(q)) return demographic(p.disability);

    if (/how (did )?you (hear|find|learn)|where did you (first )?(hear|find|see)|how did you find out|como (te enteraste|nos conociste|llegaste)/.test(q)) {
      const heard = p.howHeard || "LinkedIn";
      return isChoice ? [heard, /job board|bolsa|other|otro/] : heard;
    }

    if (!isChoice) {
      // Years per technology and front-end/back-end split, usually number fields.
      if (ctx.techYears && /years|anos|experience|experiencia/.test(plain(unit.context)) && unit.label.length < 40) {
        const years = ctx.techYears[techKey(unit.label)];
        if (years != null) return years;
      }
      if (/percent|porcentaje|%/.test(plain(unit.context) + q) && p.frontendPercent) {
        if (/front ?end/.test(plain(unit.label))) return String(p.frontendPercent);
        if (/back ?end/.test(plain(unit.label))) return String(100 - Number(p.frontendPercent));
      }
      return null;
    }

    if (/(at least|over|older than) 18|18 years|mayor de edad/.test(q)) return YES;

    // "Are you a Singapore citizen?", "Are you a US permanent resident?"
    const citizen = q.match(/are you an? (.+?) (citizen|national|permanent resident|resident)\b/);
    if (citizen && ctx.profile.country) {
      return plain(ctx.profile.country).includes(citizen[1]) || citizen[1].includes(plain(ctx.profile.country).slice(0, 6)) ? YES : NO;
    }

    if (/sponsor|visa\b|immigration/.test(q)) {
      if (!auth) return null;
      if (auth === "eu_citizen" && EU.test(q) && !/united states|canada|\buk\b|united kingdom/.test(q)) return [NO, /\bnot\b|do not/];
      if (FOREIGN.test(q)) return [YES, /require|need/];
      return null; // depends on where the job is: the AI reads the job text.
    }

    if (/authori[sz](ed|ation) to work|legally (authorized|eligible|able) to work|right to work|eligible to work|work permit|permiso (de|para) trabajar/.test(q)) {
      if (!auth) return null;
      if (/where you live|country you live|your country|reside|donde vivis/.test(q)) return [/nationality|citizen|ciudadan/, YES];
      if (/argentin/.test(q)) return YES;
      if (auth === "eu_citizen" && EU.test(q)) return YES;
      if (FOREIGN.test(q)) return [NO, /\bnot\b/];
      return null;
    }

    if (/relocat|reubic|mudarte|mudarse|willing to move/.test(q)) {
      if (!mode) return null;
      return mode === "relocate" ? [/plan to relocate|willing|^yes|^si/] : [/^no\b|not willing|do not live|not located|^no,/];
    }

    if (/in.?office|on.?site|onsite|hybrid|hibrid|presencial|days (per|a) week|dias (por|a la) semana|commute/.test(q)) {
      if (mode === "remote_only") return [/^no\b|^no,|not located|do not|not willing/];
      return null;
    }

    if (/(based|located|live|living|reside|residing) in|country (of residence|are you (based|located))|where are you (based|located)|current (country|location)|pais de residencia|donde (vivis|resid)/.test(q)) {
      const home = plain(ctx.profile.country || "");
      if (home && unit.options) {
        const index = optionIndex(unit.options, ctx.profile.country);
        if (index >= 0) return unit.options[index];
      }
      if (home && unit.kind === "combobox") {
        // The options are hidden until the dropdown opens: suggest what to pick.
        const listsPlaces = /one of the following|any of these|which of/.test(q);
        if (q.includes(home)) return listsPlaces ? ctx.profile.country : YES;
        if (FOREIGN.test(q) || /\bstates?\b|alabama|texas|california|new york/.test(q)) return NO;
        return ctx.profile.country;
      }
      if (home && unit.options?.some((o) => YES.test(plain(o)))) {
        if (q.includes(home) || (home === "argentina" && /latam|latin america|south america|americas/.test(q))) return YES;
        if (FOREIGN.test(q) || /state|alabama|texas|california|new york/.test(q)) return NO;
      }
      return null;
    }

    if (/(previously|ever|currently|have you) (worked|been employed|consulted)|worked (at|for)|employee of|trabajaste (en|para)|trabajado (en|para)/.test(q)) return NO;
    if (/referr|referid|recomendad/.test(q)) return NO;
    if (/(relationship|relacion|related|family|familiar|pariente).{0,80}(competitor|government|official|staff|employee|director|funcionario|competencia)|government official|non.?compete|non.?solicit|post.employment|employment agreement|restrictive covenant/.test(q)) return NO;

    if (/english|ingles/.test(q)) {
      const level = plain(ctx.profile.englishLevel || "");
      if (!level) return null;
      if (unit.options?.some((o) => YES.test(plain(o)))) {
        return /basic|basico|\ba1\b|\ba2\b|beginner|elementary/.test(level) ? NO : YES;
      }
      return ctx.profile.englishLevel;
    }

    return null;
  }

  function findSaved(question, saved) {
    const key = questionKey(question);
    if (key.length < 6) return null;
    const words = (text) => new Set(questionKey(text).split(" ").filter((w) => w.length > 2));
    const mine = words(question);
    let best = null;
    let bestScore = 0;
    for (const item of saved) {
      if (questionKey(item.question) === key) return item;
      const theirs = words(item.question);
      if (!mine.size || !theirs.size) continue;
      let shared = 0;
      mine.forEach((w) => theirs.has(w) && shared++);
      const score = shared / Math.max(mine.size, theirs.size);
      if (score > bestScore) [best, bestScore] = [item, score];
    }
    return bestScore >= 0.8 ? best : null;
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

  // ---------------------------------------------------------------- state

  const frameId = Math.random().toString(36).slice(2, 7);
  let counter = 0;
  const asked = new Map(); // question id -> unit

  function isRequired(unit) {
    const field = unit.field || unit.inputs[0];
    return field.required || field.getAttribute("aria-required") === "true" || /\*/.test(unit.label);
  }

  function fill(profile) {
    const language = pageLanguage();
    const ctx = {
      profile,
      prefs: profile.prefs || {},
      saved: profile.savedAnswers || [],
      techYears: parseTechYears(profile.prefs?.techYears),
    };
    const values = {
      ...profile,
      coverLetter: language === "es" ? profile.coverLetterEs || profile.coverLetterEn : profile.coverLetterEn || profile.coverLetterEs,
    };

    const units = collectUnits();
    const hasLastName = units.some((unit) => /last name|family name|surname|apellido/.test(unit.match));
    const fileInputs = units.filter((unit) => unit.kind === "file");
    const report = { filled: [], saved: [], pending: [], manual: [], questions: [], language };
    const name = (unit) => (unit.question || unit.field?.name || "Campo sin nombre").slice(0, 140);

    for (const unit of units) {
      if (unit.kind === "file") {
        if (hasValue(unit)) continue;
        if (profile.cv && (CV_FILE.test(unit.match) || fileInputs.length === 1)) {
          attachFile(unit.field, profile.cv);
          report.filled.push(`CV adjunto (${profile.cv.fileName})`);
        } else if (CV_FILE.test(unit.match)) {
          report.pending.push("Adjuntar CV");
        }
        continue;
      }
      if (hasValue(unit)) continue;

      // 1. Profile data (name, email, links…), for plain fields and selects.
      if (!unit.inputs) {
        let rule = ruleFor(plain(unit.label)) || (unit.label ? null : ruleFor(unit.match));
        if (rule?.key === "fullName" && hasLastName && !/legal/.test(plain(unit.label))) rule = RULES.find((item) => item.key === "firstName");
        if (rule) {
          const candidates = unit.kind === "select" && rule.key === "location" ? [values.country, values.city] : [values[rule.key]];
          const value = candidates.find((candidate) => candidate && (unit.kind !== "select" || optionIndex(unit.options, candidate) >= 0));
          if (value && unit.kind === "combobox") {
            report.manual.push({ question: name(unit), answer: value });
            mark(unit, COLORS.pending);
            continue;
          }
          if (value && apply(unit, value)) {
            mark(unit, COLORS.profile);
            report.filled.push(name(unit));
            continue;
          }
          if (["email", "phone", "firstName", "lastName", "fullName", "linkedin", "github", "portfolio", "country", "location", "salaryExpectation", "noticePeriod", "englishLevel", "title", "yearsExperience"].includes(rule.key)) {
            if (isRequired(unit)) {
              mark(unit, COLORS.pending);
              report.pending.push(`${name(unit)} (cargalo en tu perfil)`);
            }
            continue;
          }
        }
      }

      // 2. Something the person already answered in another form.
      const saved = findSaved(unit.question, ctx.saved);
      if (saved) {
        if (unit.kind === "combobox") {
          report.manual.push({ question: name(unit), answer: saved.answer });
          mark(unit, COLORS.pending);
          continue;
        }
        if (apply(unit, saved.answer)) {
          mark(unit, COLORS.saved);
          report.saved.push(name(unit));
          continue;
        }
      }

      // 3. Fixed preferences: work authorization, work mode, demographics…
      const answer = ruleAnswer(unit, ctx);
      if (answer === SKIP) continue;
      if (answer === PENDING) {
        if (isRequired(unit)) {
          mark(unit, COLORS.pending);
          report.pending.push(`${name(unit)} (aceptación: marcala vos)`);
        }
        continue;
      }
      if (answer != null) {
        if (unit.kind === "combobox") {
          report.manual.push({ question: name(unit), answer: describeAnswer(answer) });
          mark(unit, COLORS.pending);
          continue;
        }
        if (apply(unit, answer)) {
          mark(unit, COLORS.profile);
          report.filled.push(name(unit));
          continue;
        }
      }

      // 4. Left for the AI (or the person).
      const meaningful = unit.question.length >= 12 || unit.kind === "textarea";
      const askable =
        meaningful &&
        !(unit.kind === "checkbox" && unit.inputs.length === 1) &&
        (!unit.options || unit.options.length <= 40);
      if (askable) {
        const id = `${frameId}-${++counter}`;
        asked.set(id, unit);
        report.questions.push({
          id,
          label: unit.question,
          options: unit.options,
          kind: unit.kind === "number" ? "number" : undefined,
        });
      } else if (isRequired(unit)) {
        mark(unit, COLORS.pending);
        report.pending.push(name(unit));
      }
    }
    return report;
  }

  function describeAnswer(answer) {
    if (typeof answer === "string") return answer;
    const first = Array.isArray(answer) ? answer[0] : answer;
    if (typeof first === "string") return first;
    const source = first.source || "";
    if (/nationality|citizen/.test(source)) return "Authorized through nationality / citizen";
    if (first === YES || /yes|willing/.test(source)) return "Yes";
    if (first === NO || /\^no|not/.test(source)) return "No";
    return source.replace(/[\\^$()]/g, "").split("|")[0];
  }

  function attachFile(input, cv) {
    const bytes = Uint8Array.from(atob(cv.base64), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], cv.fileName, { type: cv.type }));
    input.files = transfer.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // Writes the AI drafts. Returns what was written and what must be picked by hand.
  function answer(answers) {
    const result = { written: 0, manual: [], unanswered: [] };
    for (const [id, unit] of asked) {
      const text = answers[id];
      if (!text) {
        if (!hasValue(unit) && isRequired(unit)) {
          mark(unit, COLORS.pending);
          result.unanswered.push(unit.question.slice(0, 140));
        }
        continue;
      }
      if (hasValue(unit)) continue;
      if (unit.kind === "combobox") {
        result.manual.push({ question: unit.question.slice(0, 140), answer: text });
        mark(unit, COLORS.pending);
        continue;
      }
      if (apply(unit, text)) {
        mark(unit, COLORS.ai);
        result.written += 1;
      }
    }
    asked.clear();
    return result;
  }

  // Question/answer pairs the person filled in, to reuse in future forms.
  // Profile fields (name, email, links…) and legal acknowledgements are left out.
  function collectAnswers() {
    const answers = [];
    for (const unit of collectUnits()) {
      if (unit.kind === "file" || unit.question.length < 8) continue;
      if (!unit.inputs && ruleFor(plain(unit.label))) continue;
      if (CONSENT.test(plain(unit.question))) continue;
      if (unit.kind === "checkbox" && unit.inputs.length === 1) continue;
      const value = currentAnswer(unit);
      if (value) answers.push({ question: unit.question.slice(0, 400), answer: value.slice(0, 4000) });
    }
    return answers.slice(0, 60);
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
      jobText: document.body.innerText.slice(0, 6000),
    };
  }

  window.__jobHunter = { version: VERSION, fill, answer, collectAnswers, jobInfo };
})();
