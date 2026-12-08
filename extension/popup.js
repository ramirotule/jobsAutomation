const $ = (id) => document.getElementById(id);
const statusEl = $("status");
const PRESETS = ["https://buscatrabajo.vercel.app", "http://localhost:3000"];

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = isError ? "error" : "muted";
  // Most errors mean "log in to the app": offer the shortcut.
  $("openApp").hidden = !isError || !/sesión|conectar/i.test(text);
}

function showList(sectionId, items) {
  const section = $(sectionId);
  const list = section.querySelector("ul");
  list.replaceChildren(
    ...items.map((item) => {
      const li = document.createElement("li");
      if (typeof item === "string") {
        li.textContent = item;
      } else {
        li.append(`${item.question} → `);
        const answer = document.createElement("b");
        answer.textContent = item.answer;
        li.append(answer);
      }
      return li;
    })
  );
  section.hidden = items.length === 0;
}

async function ask(message) {
  const reply = await chrome.runtime.sendMessage(message);
  if (!reply?.ok) throw new Error(reply?.error || "La extensión no respondió");
  return reply.data;
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https?:/.test(tab.url || "")) throw new Error("Abrí la página del formulario de postulación.");
  return tab;
}

// Runs a function from autofill.js in every frame the extension can reach
// (the form is often inside an iframe) and returns one result per frame.
async function inPage(tabId, method, argument) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["autofill.js"] });
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: (name, value) => window.__jobHunter?.[name](value),
    args: [method, argument ?? null],
  });
  return results.map((frame) => frame.result).filter((result) => result != null);
}

async function run(button, work) {
  button.disabled = true;
  try {
    await work();
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    button.disabled = false;
  }
}

$("fill").addEventListener("click", () =>
  run($("fill"), async () => {
    const tab = await activeTab();
    setStatus("Cargando tu perfil…");
    const profile = await ask({ type: "getProfile" });

    setStatus("Completando…");
    const reports = await inPage(tab.id, "fill", profile);
    const all = (key) => reports.flatMap((report) => report[key] || []);
    const filled = all("filled");
    const saved = all("saved");
    const manual = all("manual");
    let pending = all("pending");
    const questions = all("questions");
    const language = reports.find((report) => report.filled.length > 0)?.language || reports[0]?.language || "en";

    let drafted = 0;
    const notes = [];
    if (questions.length > 0 && profile.hasLlm) {
      setStatus(`Redactando ${questions.length} respuestas con tu CV…`);
      try {
        const [info] = await inPage(tab.id, "jobInfo");
        const { answers } = await ask({ type: "draftAnswers", questions, jobText: info?.jobText || "", language });
        const results = await inPage(tab.id, "answer", answers);
        drafted = results.reduce((total, result) => total + result.written, 0);
        manual.push(...results.flatMap((result) => result.manual));
        pending = pending.concat(results.flatMap((result) => result.unanswered));
      } catch (error) {
        notes.push(`no pude redactar las preguntas abiertas (${error.message})`);
        pending = pending.concat(questions.map((question) => question.label));
      }
    } else if (questions.length > 0) {
      notes.push("configurá una key de IA en Perfil → Tokens para que redacte las preguntas abiertas");
      pending = pending.concat(questions.map((question) => question.label));
    }

    showList("filled", drafted ? [...filled, `${drafted} respuestas redactadas con IA (borde violeta): leelas y corregilas`] : filled);
    showList("saved", saved);
    showList("manual", manual);
    showList("pending", pending);

    if (profile.cvError) notes.push("no pude descargar el CV");
    if (!profile.cv && !profile.cvError) notes.push("no hay CV en PDF cargado en tu perfil");
    const total = filled.length + saved.length + drafted;
    setStatus(
      total === 0 && manual.length === 0
        ? "No encontré campos que pueda completar en esta página."
        : `Completé ${total} campos. Revisalos antes de enviar.${notes.length ? ` Nota: ${notes.join("; ")}.` : ""}`
    );
  })
);

$("track").addEventListener("click", () =>
  run($("track"), async () => {
    const tab = await activeTab();
    const answers = (await inPage(tab.id, "collectAnswers")).flat();
    let savedCount = 0;
    if (answers.length > 0) {
      ({ saved: savedCount } = await ask({ type: "saveAnswers", answers }));
    }
    const [info] = await inPage(tab.id, "jobInfo");
    if (!info) throw new Error("No pude leer esta página.");
    const { jobText, ...application } = info;
    const result = await ask({ type: "trackApplication", application });
    const remembered = savedCount ? ` Guardé ${savedCount} respuestas para la próxima.` : "";
    setStatus(
      result.alreadyTracked
        ? `Esta postulación ya estaba registrada.${remembered}`
        : `Registrada en Postulaciones: ${application.title} · ${application.company}.${remembered}`
    );
  })
);

$("openApp").addEventListener("click", async () => {
  const { appUrl } = await chrome.storage.sync.get("appUrl");
  chrome.tabs.create({ url: `${appUrl || PRESETS[0]}/login` });
});

$("appTarget").addEventListener("change", () => {
  $("appUrl").hidden = $("appTarget").value !== "custom";
});

$("saveUrl").addEventListener("click", () =>
  run($("saveUrl"), async () => {
    const choice = $("appTarget").value;
    const url = new URL(choice === "custom" ? $("appUrl").value.trim() : choice);
    const granted = await chrome.permissions.request({ origins: [`${url.origin}/*`] });
    if (!granted) throw new Error("Sin ese permiso la extensión no puede leer tu perfil.");
    await chrome.storage.sync.set({ appUrl: url.origin });
    setStatus(`Conectada a ${url.origin}`);
  })
);

chrome.storage.sync.get("appUrl").then(({ appUrl }) => {
  const current = appUrl || PRESETS[0];
  const preset = PRESETS.includes(current);
  $("appTarget").value = preset ? current : "custom";
  $("appUrl").value = preset ? "" : current;
  $("appUrl").hidden = preset;
});
