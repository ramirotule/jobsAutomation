// Service worker: the only place that talks to the Job Hunter web app.
// Requests carry the user's session cookie, so they work while the user is
// logged in to the app in this browser. Nothing is stored except the app URL.

const DEFAULT_APP_URL = "https://buscatrabajo.vercel.app";

async function appUrl() {
  const { appUrl } = await chrome.storage.sync.get("appUrl");
  return (appUrl || DEFAULT_APP_URL).replace(/\/+$/, "");
}

async function api(path, options = {}) {
  const base = await appUrl();
  let response;
  try {
    response = await fetch(`${base}${path}`, {
      credentials: "include",
      headers: options.body ? { "Content-Type": "application/json" } : undefined,
      ...options,
    });
  } catch {
    throw new Error(`No pude conectar con Job Hunter en ${base}. Revisá la URL en Ajustes.`);
  }

  // Without a session the app redirects to /login and answers with HTML.
  const isJson = (response.headers.get("content-type") || "").includes("application/json");
  if (response.status === 401 || response.redirected || !isJson) {
    throw new Error(`Iniciá sesión en Job Hunter (${base}) y volvé a intentar.`);
  }
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `Error ${response.status}`);
  return data;
}

async function fileAsBase64(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("No pude descargar el CV");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return { base64: btoa(binary), type: response.headers.get("content-type") || "application/pdf" };
}

const handlers = {
  async getProfile() {
    const profile = await api("/api/extension/profile");
    if (profile.cv) {
      try {
        const file = await fileAsBase64(profile.cv.url);
        profile.cv = { fileName: profile.cv.fileName, ...file };
      } catch {
        profile.cv = null;
        profile.cvError = true;
      }
    }
    return profile;
  },
  draftAnswers({ questions, jobText, language }) {
    return api("/api/extension/answers", {
      method: "POST",
      body: JSON.stringify({ questions, jobText, language }),
    });
  },
  saveAnswers({ answers }) {
    return api("/api/extension/memory", { method: "POST", body: JSON.stringify({ answers }) });
  },
  trackApplication({ application }) {
    return api("/api/extension/applications", { method: "POST", body: JSON.stringify(application) });
  },
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  handler(message)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));
  return true; // keep the channel open for the async reply
});
