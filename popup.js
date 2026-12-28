const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const MAX_ALLOWED_SECONDS = 604800; // 1 hafta
const MAX_ALLOWED_MINUTES = 10080;  // 1 hafta

const PROFILE_PRESETS = {
  software: {
    keywords: ".NET Developer",
    text: `Full Stack Yazılım Geliştirici (.NET & Node.js) (İstanbul — Uzaktan/Hibrit/Ofis).
Deneyim: 3+ yıl kurumsal web ve backend yazılım geliştirme.
Teknolojiler: C#, .NET Core, ASP.NET MVC/Web API, Node.js/Express.js, MSSQL, PostgreSQL, JavaScript, Angular, Python, Docker, REST/SOAP API.
Alanlar: Kurumsal web uygulamaları, ERP/WMS entegrasyonları, B2B e-ticaret.
Dil: İngilizce B2.`
  },
  general: {
    keywords: "Mekatronik Mühendisi",
    text: `Mekatronik Mühendisi | Endüstriyel Otomasyon & Yazılım Geliştirici (İstanbul — Ofis/Hibrit/Uzaktan).
Deneyim: Endüstriyel sistemler, saha mühendisliği, otomasyon ve kurumsal yazılım/veri entegrasyonu.
Yetkinlikler: CNC, elektromekanik bakım, hidrolik-pnömatik, PLC, gömülü sistemler, C/C++, C#, .NET Core, Python, SQL, Docker.
Dil: İngilizce B2.`
  }
};

function normalizeModelName(raw) {
  const cleaned = (raw || "").trim().replace(/^models\//i, "");
  return cleaned || DEFAULT_GEMINI_MODEL;
}

function getSelectedMaxAgeMinutes() {
  const tpr = els.searchTimeSelect.value || "r604800";
  const sec = Number((tpr.match(/r(\d+)/) || [])[1]) || MAX_ALLOWED_SECONDS;
  const clampedSec = Math.min(MAX_ALLOWED_SECONDS, Math.max(3600, sec));
  return Math.round(clampedSec / 60);
}

const els = {
  openSidePanelBtn: document.getElementById("openSidePanelBtn"),
  statusBox: document.getElementById("statusBox"),
  settingsDetails: document.getElementById("settingsDetails"),
  settingsStatusText: document.getElementById("settingsStatusText"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  toggleKeyBtn: document.getElementById("toggleKeyBtn"),
  modelInput: document.getElementById("modelInput"),
  minScoreSelect: document.getElementById("minScoreSelect"),
  profileInput: document.getElementById("profileInput"),
  presetSoftwareBtn: document.getElementById("presetSoftwareBtn"),
  presetGeneralBtn: document.getElementById("presetGeneralBtn"),
  autoEnforceOneWeekInput: document.getElementById("autoEnforceOneWeekInput"),
  hideAppliedInput: document.getElementById("hideAppliedInput"),
  saveSettingsBtn: document.getElementById("saveSettingsBtn"),
  searchKeywordsInput: document.getElementById("searchKeywordsInput"),
  searchLocationInput: document.getElementById("searchLocationInput"),
  searchTimeSelect: document.getElementById("searchTimeSelect"),
  openSearchBtn: document.getElementById("openSearchBtn"),
  applyAiToPageBtn: document.getElementById("applyAiToPageBtn"),
  sortDateOnlyBtn: document.getElementById("sortDateOnlyBtn"),
  resetPageBtn: document.getElementById("resetPageBtn"),
  listCountText: document.getElementById("listCountText"),
  resetDismissedBtn: document.getElementById("resetDismissedBtn"),
  clearListBtn: document.getElementById("clearListBtn"),
  jobsContainer: document.getElementById("jobsContainer")
};

let currentMatchedJobs = [];
let dismissedJobIds = new Set();

if (window.innerHeight > 610 || !chrome.sidePanel || !chrome.sidePanel.open) {
  els.openSidePanelBtn.style.display = "none";
}

function showStatus(message, type = "info") {
  if (!message) {
    els.statusBox.className = "status-box";
    els.statusBox.textContent = "";
    return;
  }
  els.statusBox.className = `status-box ${type}`;
  els.statusBox.textContent = message;
}

function setBusy(busy) {
  els.applyAiToPageBtn.disabled = busy;
  els.sortDateOnlyBtn.disabled = busy;
  els.resetPageBtn.disabled = busy;
  els.openSearchBtn.disabled = busy;
  els.saveSettingsBtn.disabled = busy;
}

function updateSettingsBadge(hasKey, hasProfile) {
  if (hasKey && hasProfile) {
    els.settingsStatusText.textContent = "Hazır";
    els.settingsStatusText.style.color = "#137333";
  } else {
    els.settingsStatusText.textContent = "API anahtarı gerekli";
    els.settingsStatusText.style.color = "#b06000";
  }
}

function formatAgeLabel(job) {
  if (job.postedText) return job.postedText;
  const mins = job.effectiveAgeMinutes;
  if (!mins || mins >= Number.MAX_SAFE_INTEGER) {
    return job.isPromoted ? "Tanıtılan" : "Yeni ilan";
  }
  if (mins < 60) return `~${mins} dk önce`;
  if (mins < 1440) return `~${Math.round(mins / 60)} saat önce`;
  return `~${Math.round(mins / 1440)} gün önce`;
}

async function loadState() {
  const data = await chrome.storage.local.get([
    "geminiApiKey",
    "geminiModel",
    "minScore",
    "candidateProfile",
    "autoEnforceOneWeek",
    "hideApplied",
    "searchKeywords",
    "searchLocation",
    "searchTime",
    "savedMatchedJobs",
    "dismissedJobIds"
  ]);

  const apiKey = data.geminiApiKey || "";
  const storedModel = normalizeModelName(data.geminiModel);
  const model = storedModel === "gemini-2.5-flash" ? DEFAULT_GEMINI_MODEL : storedModel;
  const minScore = String(data.minScore || "60");

  const storedProfile = data.candidateProfile || "";
  const hasOldVerbose = storedProfile.includes("İletişim:");
  const profile = !storedProfile || hasOldVerbose ? PROFILE_PRESETS.software.text : storedProfile;

  const autoEnforceOneWeek = data.autoEnforceOneWeek !== false;
  const hideApplied = data.hideApplied !== false;

  const rawSavedKw = data.searchKeywords || "";
  const searchKeywords =
    !rawSavedKw || rawSavedKw.includes(" OR ")
      ? PROFILE_PRESETS.software.keywords
      : rawSavedKw;
  const searchLocation = data.searchLocation || "İstanbul";

  // Clamp saved time window strictly to <= 1 week (r604800)
  const validTprs = new Set(["r3600", "r86400", "r259200", "r604800"]);
  const searchTime = validTprs.has(data.searchTime) ? data.searchTime : "r604800";

  els.apiKeyInput.value = apiKey;
  els.modelInput.value = model;
  els.minScoreSelect.value = minScore;
  els.profileInput.value = profile;
  els.autoEnforceOneWeekInput.checked = autoEnforceOneWeek;
  els.hideAppliedInput.checked = hideApplied;
  els.searchKeywordsInput.value = searchKeywords;
  els.searchLocationInput.value = searchLocation;
  els.searchTimeSelect.value = searchTime;

  dismissedJobIds = new Set(Array.isArray(data.dismissedJobIds) ? data.dismissedJobIds : []);
  currentMatchedJobs = Array.isArray(data.savedMatchedJobs) ? data.savedMatchedJobs : [];

  const isReady = Boolean(apiKey.trim() && profile.trim());
  updateSettingsBadge(Boolean(apiKey.trim()), Boolean(profile.trim()));

  if (isReady) {
    els.settingsDetails.removeAttribute("open");
  } else {
    els.settingsDetails.setAttribute("open", "");
  }

  renderJobs();
}

async function saveSettings() {
  const geminiApiKey = els.apiKeyInput.value.trim();
  const geminiModel = normalizeModelName(els.modelInput.value);
  const minScore = Number(els.minScoreSelect.value) || 60;
  const candidateProfile = els.profileInput.value.trim();
  const autoEnforceOneWeek = els.autoEnforceOneWeekInput.checked;
  const hideApplied = els.hideAppliedInput.checked;
  const searchKeywords = els.searchKeywordsInput.value.trim();
  const searchLocation = els.searchLocationInput.value.trim();
  const searchTime = els.searchTimeSelect.value || "r604800";

  els.modelInput.value = geminiModel;

  await chrome.storage.local.set({
    geminiApiKey,
    geminiModel,
    minScore,
    candidateProfile,
    autoEnforceOneWeek,
    hideApplied,
    searchKeywords,
    searchLocation,
    searchTime
  });

  updateSettingsBadge(Boolean(geminiApiKey), Boolean(candidateProfile));

  if (geminiApiKey && candidateProfile) {
    showStatus("Ayarlar kaydedildi.", "success");
    els.settingsDetails.removeAttribute("open");
  } else {
    showStatus("Kaydedildi. AI eşleştirme için Gemini API anahtarınızı da ekleyin.", "info");
  }
}

async function getActiveLinkedInTab() {
  const focusedTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (focusedTabs && focusedTabs[0] && focusedTabs[0].url?.startsWith("https://www.linkedin.com/")) {
    return focusedTabs[0];
  }
  const currentTabs = await chrome.tabs.query({ active: true, currentWindow: true });
  if (currentTabs && currentTabs[0] && currentTabs[0].url?.startsWith("https://www.linkedin.com/")) {
    return currentTabs[0];
  }
  const anyLinkedIn = await chrome.tabs.query({ url: "https://www.linkedin.com/jobs/*" });
  return anyLinkedIn && anyLinkedIn[0] ? anyLinkedIn[0] : null;
}

async function ensureContentScript(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content.js"]
  });
}

async function openNewestSearchOnLinkedIn() {
  const keywords = els.searchKeywordsInput.value.trim();
  const location = els.searchLocationInput.value.trim();
  const timeFilter = els.searchTimeSelect.value || "r604800";

  await chrome.storage.local.set({
    searchKeywords: keywords,
    searchLocation: location,
    searchTime: timeFilter
  });

  const params = new URLSearchParams();
  if (keywords) params.set("keywords", keywords);
  if (location) params.set("location", location);
  params.set("f_TPR", timeFilter);
  params.set("sortBy", "DD");

  const targetUrl = `https://www.linkedin.com/jobs/search/?${params.toString()}`;
  const tab = await getActiveLinkedInTab();

  if (tab && tab.id) {
    await chrome.tabs.update(tab.id, { url: targetUrl, active: true });
    showStatus("LinkedIn Max 1 Hafta + En Yeni sıralı açılıyor...", "info");
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

async function evaluateJobsWithGemini(apiKey, model, profile, jobs) {
  const cleanModel = normalizeModelName(model);
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const systemPrompt = [
    "Sen teknik bir kariyer ve iş eşleştirme uzmanısın.",
    "Verilen aday CV özeti ile LinkedIn iş ilanı listesini karşılaştır.",
    "Her ilan için adayın yetkinlikleri, teknoloji yığını, unvanı ve deneyim seviyesiyle gerçekten uyumlu olup olmadığını değerlendir.",
    "- Adayın alanıyla alakasız pozisyonlara (farklı yazılım dili/alan, satış, muhasebe, aşırı kıdem farkı vb.) düşük puan (<50) ver.",
    "- Başvuru tipine (Kolay Başvuru / Şirket Sitesi) göre ayrım YAPMA, yalnızca pozisyon uygunluğunu puanla.",
    "Yanıtını YALNIZCA aşağıdaki JSON formatında ver:",
    "{",
    '  "results": [',
    '    { "jobId": "12345", "score": 85, "reason": "Tek cümlelik kısa Türkçe uyum nedeni" }',
    "  ]",
    "}"
  ].join("\n");

  const compactJobs = jobs.map((j) => ({
    jobId: j.jobId,
    title: j.title,
    company: j.company,
    location: j.location
  }));

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: JSON.stringify({ candidateProfile: profile, jobs: compactJobs }, null, 2)
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: "application/json"
      }
    })
  });

  if (!response.ok) {
    let detail = "";
    try {
      const errBody = await response.json();
      detail = errBody?.error?.message || "";
    } catch (_e) {
      detail = await response.text();
    }
    throw new Error(`Gemini API hatası (${response.status}): ${detail || "Bilinmeyen hata"}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) throw new Error("Gemini API boş yanıt döndürdü.");

  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed?.results) ? parsed.results : [];
}

/**
 * Instant (non-AI) direct DOM intervention on LinkedIn:
 * hides >1-week cards and reorders visible cards strictly Newest -> Oldest right on the LinkedIn page.
 */
async function handleSortDateOnlyOnPage() {
  try {
    setBusy(true);
    showStatus("LinkedIn sayfası taranıp tarihe göre yeniden eskiye düzenleniyor...", "info");

    const tab = await getActiveLinkedInTab();
    if (!tab || !tab.id) {
      throw new Error("Açık bir LinkedIn sekmesi bulunamadı. Önce LinkedIn İş İlanları sayfasını açın.");
    }

    const maxAgeMinutes = getSelectedMaxAgeMinutes();
    const hideApplied = els.hideAppliedInput.checked;

    await ensureContentScript(tab.id);

    // Scroll & scan first so virtualized cards mount
    const scanExec = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [maxAgeMinutes],
      func: async (maxMin) =>
        typeof window.__linkedinScanJobCards === "function"
          ? await window.__linkedinScanJobCards(maxMin)
          : null
    });

    const scanRes = scanExec?.[0]?.result;
    if (!scanRes || !scanRes.ok) {
      throw new Error(scanRes?.error || "Sayfadaki ilan kartları okunamadı.");
    }

    // Apply direct DOM filtering + newest-first CSS order right on LinkedIn
    const applyExec = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [
        {
          maxAgeMinutes,
          aiResults: null,
          hideApplied,
          dismissedIds: Array.from(dismissedJobIds)
        }
      ],
      func: (opts) =>
        typeof window.__linkedinApplyPageIntervention === "function"
          ? window.__linkedinApplyPageIntervention(opts)
          : null
    });

    const applyRes = applyExec?.[0]?.result;
    if (!applyRes || !applyRes.ok) {
      throw new Error(applyRes?.error || "Sayfa düzenlenemedi.");
    }

    showStatus(
      `Sayfa düzenlendi: ${applyRes.visibleCount} taze ilan Yeni→Eski sıralandı (${applyRes.hiddenOldCount} adet >1 haftalık ilan gizlendi).`,
      "success"
    );
  } catch (err) {
    showStatus(err.message || "İşlem sırasında hata oluştu.", "error");
  } finally {
    setBusy(false);
  }
}

/**
 * Full AI + Date direct DOM intervention on LinkedIn:
 * 1) Scrolls & scans LinkedIn job cards
 * 2) Pre-filters out >1-week & dismissed/applied cards
 * 3) Evaluates remaining cards via Gemini against CV
 * 4) Directly mutates LinkedIn page DOM: hides >1-week and unsuitable cards, reorders remaining
 *    strictly Newest->Oldest, and stamps score/time/reason badges directly onto LinkedIn cards!
 * 5) Also displays the matched list in the popup.
 */
async function handleApplyAiToPage() {
  try {
    setBusy(true);
    showStatus("LinkedIn sayfasındaki ilanlar taranıyor...", "info");

    const apiKey = els.apiKeyInput.value.trim();
    const model = normalizeModelName(els.modelInput.value);
    const minScore = Number(els.minScoreSelect.value) || 60;
    const profile = els.profileInput.value.trim();
    const hideApplied = els.hideAppliedInput.checked;
    const maxAgeMinutes = getSelectedMaxAgeMinutes();

    if (!apiKey || !profile) {
      els.settingsDetails.setAttribute("open", "");
      throw new Error("AI filtreleme için önce Gemini API anahtarınızı ve kısa CV özetinizi girip kaydedin (veya 'Sadece Tarih Filtrele' kullanın).");
    }

    await chrome.storage.local.set({
      geminiApiKey: apiKey,
      geminiModel: model,
      minScore,
      candidateProfile: profile,
      autoEnforceOneWeek: els.autoEnforceOneWeekInput.checked,
      hideApplied,
      searchTime: els.searchTimeSelect.value || "r604800"
    });
    updateSettingsBadge(true, true);

    const tab = await getActiveLinkedInTab();
    if (!tab || !tab.id) {
      throw new Error("Açık bir LinkedIn sekmesi bulunamadı. Önce LinkedIn İş İlanları sayfasını açın.");
    }

    await ensureContentScript(tab.id);

    const scanExec = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [maxAgeMinutes],
      func: async (maxMin) =>
        typeof window.__linkedinScanJobCards === "function"
          ? await window.__linkedinScanJobCards(maxMin)
          : null
    });

    const scanRes = scanExec?.[0]?.result;
    if (!scanRes || !scanRes.ok) {
      throw new Error(scanRes?.error || "Sayfadaki ilan kartları okunamadı.");
    }

    // Only send fresh (<= maxAgeMinutes) & non-dismissed cards to Gemini
    const freshCandidates = (scanRes.jobs || []).filter((j) => {
      if (dismissedJobIds.has(j.jobId)) return false;
      if (hideApplied && j.isApplied) return false;
      if (
        typeof j.effectiveAgeMinutes === "number" &&
        j.effectiveAgeMinutes < Number.MAX_SAFE_INTEGER &&
        j.effectiveAgeMinutes > maxAgeMinutes
      ) {
        return false;
      }
      return true;
    });

    if (freshCandidates.length === 0) {
      // Still apply date hiding on page so user sees why
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        args: [
          {
            maxAgeMinutes,
            aiResults: [],
            minScore,
            hideApplied,
            dismissedIds: Array.from(dismissedJobIds)
          }
        ],
        func: (opts) => window.__linkedinApplyPageIntervention?.(opts)
      });
      showStatus("Bu sayfada seçilen süre (max 1 hafta) içinde yeni ilan bulunamadı.", "info");
      return;
    }

    showStatus(`${freshCandidates.length} güncel ilan ${model} ile elenip LinkedIn sayfası güncelleniyor...`, "info");

    const aiResults = await evaluateJobsWithGemini(apiKey, model, profile, freshCandidates);
    const evalMap = new Map(aiResults.map((r) => [String(r.jobId), r]));

    // Directly intervene on LinkedIn's DOM!
    const applyExec = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [
        {
          maxAgeMinutes,
          aiResults,
          minScore,
          hideApplied,
          dismissedIds: Array.from(dismissedJobIds),
          hideUnsuitable: true
        }
      ],
      func: (opts) =>
        typeof window.__linkedinApplyPageIntervention === "function"
          ? window.__linkedinApplyPageIntervention(opts)
          : null
    });

    const applyRes = applyExec?.[0]?.result;

    // Also update popup list (already sorted newest -> oldest by content.js)
    const matchedForPopup = freshCandidates
      .map((j) => {
        const ev = evalMap.get(String(j.jobId));
        const score = ev ? Math.max(0, Math.min(100, Number(ev.score) || 0)) : 0;
        return {
          ...j,
          score,
          reason: ev?.reason || "Profilinizle uyumlu pozisyon."
        };
      })
      .filter((j) => j.score >= minScore);

    currentMatchedJobs = matchedForPopup;
    await chrome.storage.local.set({ savedMatchedJobs: currentMatchedJobs });
    renderJobs();

    const oldHidden = applyRes?.hiddenOldCount ?? 0;
    const unsuitHidden = applyRes?.hiddenUnsuitableCount ?? 0;
    showStatus(
      `Sayfa güncellendi: ${matchedForPopup.length} uygun ilan Yeni→Eski sıralandı (Eski: ${oldHidden}, Uygunsuz: ${unsuitHidden} gizlendi).`,
      "success"
    );
  } catch (err) {
    showStatus(err.message || "Sayfa filtrelenirken hata oluştu.", "error");
  } finally {
    setBusy(false);
  }
}

async function handleResetPage() {
  try {
    const tab = await getActiveLinkedInTab();
    if (!tab || !tab.id) return;
    await ensureContentScript(tab.id);
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.__linkedinClearPageIntervention?.()
    });
    showStatus("LinkedIn sayfası orijinal haline sıfırlandı.", "info");
  } catch (err) {
    showStatus(err.message || "Sıfırlama sırasında hata oluştu.", "error");
  }
}

async function openJobUrl(url, inNewTab = false) {
  if (inNewTab) {
    await chrome.tabs.create({ url });
    return;
  }
  const tab = await getActiveLinkedInTab();
  if (tab && tab.id) {
    await chrome.tabs.update(tab.id, { url, active: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

async function dismissJob(jobId) {
  dismissedJobIds.add(jobId);
  currentMatchedJobs = currentMatchedJobs.filter((j) => j.jobId !== jobId);
  await chrome.storage.local.set({
    savedMatchedJobs: currentMatchedJobs,
    dismissedJobIds: Array.from(dismissedJobIds).slice(-500)
  });
  renderJobs();
}

function renderJobs() {
  const visibleJobs = currentMatchedJobs.filter((j) => !dismissedJobIds.has(j.jobId));
  els.listCountText.textContent = `Uygun İlanlar (${visibleJobs.length}) • Yeni → Eski`;
  els.resetDismissedBtn.style.display = dismissedJobIds.size > 0 ? "inline-block" : "none";

  els.jobsContainer.textContent = "";

  if (visibleJobs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent =
      "LinkedIn Jobs sayfasında 'Sayfayı Filtrele & Sırala' butonuna bastığınızda hem LinkedIn sayfası doğrudan düzenlenir hem de uygun ilanlar burada listelenir.";
    els.jobsContainer.appendChild(empty);
    return;
  }

  for (const job of visibleJobs) {
    const card = document.createElement("div");
    card.className = "job-item";

    const top = document.createElement("div");
    top.className = "job-top";

    const timePill = document.createElement("span");
    const isFresh = typeof job.effectiveAgeMinutes === "number" && job.effectiveAgeMinutes <= 1440;
    timePill.className = "time-pill" + (isFresh ? " fresh" : "");
    timePill.textContent = formatAgeLabel(job);

    const scorePill = document.createElement("span");
    scorePill.className = "score-pill " + (job.score >= 75 ? "score-high" : "score-mid");
    scorePill.textContent = `%${job.score} Uyum`;

    top.appendChild(timePill);
    top.appendChild(scorePill);

    const titleRow = document.createElement("div");
    titleRow.className = "job-title-row";

    const link = document.createElement("a");
    link.className = "job-link";
    link.href = job.url;
    link.textContent = job.title;
    link.addEventListener("click", (e) => {
      e.preventDefault();
      openJobUrl(job.url, false);
    });

    const newTabBtn = document.createElement("button");
    newTabBtn.type = "button";
    newTabBtn.className = "btn-ghost btn-mini";
    newTabBtn.textContent = "↗";
    newTabBtn.title = "Yeni sekmede aç";
    newTabBtn.addEventListener("click", () => openJobUrl(job.url, true));

    titleRow.appendChild(link);
    titleRow.appendChild(newTabBtn);

    const sub = document.createElement("div");
    sub.className = "job-sub";
    sub.textContent = job.location ? `${job.company} • ${job.location}` : job.company;

    const tags = document.createElement("div");
    tags.className = "job-tags";

    const applyTag = document.createElement("span");
    applyTag.className = "tag" + (job.isEasyApply ? " easy" : "");
    applyTag.textContent = job.isEasyApply ? "Kolay Başvuru" : "Şirket Başvurusu";
    tags.appendChild(applyTag);

    if (job.isPromoted) {
      const promTag = document.createElement("span");
      promTag.className = "tag";
      promTag.textContent = "Tanıtılan";
      tags.appendChild(promTag);
    }

    const reason = document.createElement("p");
    reason.className = "job-reason";
    reason.textContent = job.reason;

    const footer = document.createElement("div");
    footer.className = "job-footer";

    const dismissBtn = document.createElement("button");
    dismissBtn.type = "button";
    dismissBtn.className = "btn-ghost btn-mini";
    dismissBtn.textContent = "✓ Başvurdum / Gizle";
    dismissBtn.addEventListener("click", () => dismissJob(job.jobId));

    footer.appendChild(dismissBtn);

    card.appendChild(top);
    card.appendChild(titleRow);
    card.appendChild(sub);
    card.appendChild(tags);
    card.appendChild(reason);
    card.appendChild(footer);

    els.jobsContainer.appendChild(card);
  }
}

els.openSidePanelBtn.addEventListener("click", async () => {
  try {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  } catch (err) {
    showStatus("Yan panel açılamadı: " + (err.message || ""), "error");
  }
});

els.toggleKeyBtn.addEventListener("click", () => {
  const isPassword = els.apiKeyInput.type === "password";
  els.apiKeyInput.type = isPassword ? "text" : "password";
  els.toggleKeyBtn.textContent = isPassword ? "Gizle" : "Göster";
});

els.presetSoftwareBtn.addEventListener("click", () => {
  els.profileInput.value = PROFILE_PRESETS.software.text;
  els.searchKeywordsInput.value = PROFILE_PRESETS.software.keywords;
  showStatus("Yazılım CV özeti yüklendi.", "info");
});

els.presetGeneralBtn.addEventListener("click", () => {
  els.profileInput.value = PROFILE_PRESETS.general.text;
  els.searchKeywordsInput.value = PROFILE_PRESETS.general.keywords;
  showStatus("Genel / Mekatronik CV özeti yüklendi.", "info");
});

els.saveSettingsBtn.addEventListener("click", saveSettings);
els.openSearchBtn.addEventListener("click", openNewestSearchOnLinkedIn);
els.applyAiToPageBtn.addEventListener("click", handleApplyAiToPage);
els.sortDateOnlyBtn.addEventListener("click", handleSortDateOnlyOnPage);
els.resetPageBtn.addEventListener("click", handleResetPage);

document.querySelectorAll(".kw-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const kw = btn.getAttribute("data-kw") || "";
    els.searchKeywordsInput.value = kw;
    openNewestSearchOnLinkedIn();
  });
});

els.clearListBtn.addEventListener("click", async () => {
  currentMatchedJobs = [];
  await chrome.storage.local.set({ savedMatchedJobs: [] });
  renderJobs();
});

els.resetDismissedBtn.addEventListener("click", async () => {
  dismissedJobIds.clear();
  await chrome.storage.local.set({ dismissedJobIds: [] });
  renderJobs();
  showStatus("Gizlenen ilanlar sıfırlandı.", "info");
});

document.addEventListener("DOMContentLoaded", loadState);
