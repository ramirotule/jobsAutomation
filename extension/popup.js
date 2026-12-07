const $ = (id) => document.getElementById(id);
const statusEl = $("status");

let questions = [];
let language = "en";

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = isError ? "error" : "muted";
}

function showList(sectionId, items) {
  const section = $(sectionId);
  const list = section.querySelector("ul");
  list.replaceChildren(
    ...items.map((item) => {
      const li = document.createElement("li");
      li.textContent = item;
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
    const filled = reports.flatMap((report) => report.filled);
    const pending = reports.flatMap((report) => report.pending);
    questions = reports.flatMap((report) => report.questions);
    language = reports.find((report) => report.filled.length > 0)?.language || reports[0]?.language || "en";

    showList("filled", filled);
    showList("pending", pending);
    showList("questions", questions.map((question) => question.label));
    $("draft").hidden = questions.length === 0 || !profile.hasLlm;

    const notes = [];
    if (profile.cvError) notes.push("no pude descargar el CV");
    if (!profile.cv && !profile.cvError) notes.push("no hay CV en PDF cargado en tu perfil");
    if (questions.length > 0 && !profile.hasLlm) notes.push("configurá una key de IA en Perfil → Tokens para redactar respuestas");
    setStatus(
      filled.length === 0
        ? "No encontré campos que pueda completar en esta página."
        : `Completé ${filled.length} campos. Revisalos antes de enviar.${notes.length ? ` Nota: ${notes.join("; ")}.` : ""}`
    );
  })
);

$("draft").addEventListener("click", () =>
  run($("draft"), async () => {
    const tab = await activeTab();
    setStatus("Redactando respuestas con tu CV…");
    const [info] = await inPage(tab.id, "jobInfo");
    const { answers } = await ask({ type: "draftAnswers", questions, jobText: info?.jobText || "", language });
    const written = (await inPage(tab.id, "answer", answers)).reduce((total, count) => total + count, 0);
    setStatus(
      written === 0
        ? "Tu CV no alcanza para responder estas preguntas. Completalas a mano."
        : `Redacté ${written} de ${questions.length} respuestas (borde violeta). Son borradores: leelas y corregilas.`
    );
  })
);

$("track").addEventListener("click", () =>
  run($("track"), async () => {
    const tab = await activeTab();
    const [info] = await inPage(tab.id, "jobInfo");
    if (!info) throw new Error("No pude leer esta página.");
    const { jobText, ...application } = info;
    const result = await ask({ type: "trackApplication", application });
    setStatus(
      result.alreadyTracked
        ? "Esta postulación ya estaba registrada."
        : `Registrada en Postulaciones: ${application.title} · ${application.company}`
    );
  })
);

$("saveUrl").addEventListener("click", () =>
  run($("saveUrl"), async () => {
    const url = new URL($("appUrl").value.trim());
    const granted = await chrome.permissions.request({ origins: [`${url.origin}/*`] });
    if (!granted) throw new Error("Sin ese permiso la extensión no puede leer tu perfil.");
    await chrome.storage.sync.set({ appUrl: url.origin });
    setStatus(`Conectada a ${url.origin}`);
  })
);

chrome.storage.sync.get("appUrl").then(({ appUrl }) => {
  $("appUrl").value = appUrl || "http://localhost:3000";
});
