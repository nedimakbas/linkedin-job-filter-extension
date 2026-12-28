(() => {
  const MAX_ALLOWED_SECONDS = 604800; // 7 gün (1 hafta)
  const MAX_ALLOWED_MINUTES = 10080;  // 7 gün (dakika)
  const STYLE_ID = "la-injected-styles";
  const BANNER_ID = "la-page-banner";
  const BADGE_CLASS = "la-card-badge";

  function cleanText(raw) {
    if (!raw) return "";
    return raw.replace(/\s+/g, " ").trim();
  }

  function deduplicateRepeatedString(str) {
    const s = cleanText(str);
    if (s.length < 8) return s;

    if (s.length % 2 === 0) {
      const half = s.length / 2;
      if (s.slice(0, half) === s.slice(half)) {
        return s.slice(0, half).trim();
      }
    }

    const words = s.split(" ");
    if (words.length >= 2 && words.length % 2 === 0) {
      const halfWords = words.length / 2;
      const firstHalf = words.slice(0, halfWords).join(" ");
      const secondHalf = words.slice(halfWords).join(" ");
      if (firstHalf === secondHalf) {
        return firstHalf;
      }
    }

    return s;
  }

  function extractCleanNodeText(el) {
    if (!el) return "";
    const clone = el.cloneNode(true);
    clone.querySelectorAll(`.${BADGE_CLASS}, .visually-hidden, .sr-only, svg, button`).forEach((n) => n.remove());
    const ariaHidden = clone.querySelector("[aria-hidden='true']");
    if (ariaHidden) {
      const text = cleanText(ariaHidden.textContent);
      if (text) return deduplicateRepeatedString(text);
    }
    const cleaned = cleanText(clone.textContent);
    if (cleaned) return deduplicateRepeatedString(cleaned);
    return deduplicateRepeatedString(el.textContent);
  }

  function parseJobIdFromString(str) {
    if (!str) return "";
    const viewMatch = str.match(/\/jobs\/view\/(?:[^/?#]*-)?(\d{6,})/);
    if (viewMatch) return viewMatch[1];
    const paramMatch = str.match(/currentJobId=(\d{6,})/);
    if (paramMatch) return paramMatch[1];
    const urnMatch = str.match(/jobPosting:(\d{6,})/);
    if (urnMatch) return urnMatch[1];
    return "";
  }

  function extractJobIdFromCard(card) {
    if (!card) return "";

    const directAttrs = [
      card.getAttribute("data-occludable-job-id"),
      card.getAttribute("data-job-id"),
      card.querySelector("[data-job-id]")?.getAttribute("data-job-id")
    ];

    for (const val of directAttrs) {
      if (val && /^\d{6,}$/.test(val.trim())) {
        return val.trim();
      }
    }

    const urnAttrs = [
      card.getAttribute("data-entity-urn"),
      card.getAttribute("data-chameleon-result-urn"),
      card.getAttribute("componentkey"),
      card.querySelector("[data-entity-urn]")?.getAttribute("data-entity-urn"),
      card.querySelector("[componentkey*='jobPosting']")?.getAttribute("componentkey")
    ];

    for (const urn of urnAttrs) {
      const parsed = parseJobIdFromString(urn);
      if (parsed) return parsed;
    }

    const links = card.querySelectorAll("a[href*='/jobs/view/'], a[href*='currentJobId=']");
    for (const link of links) {
      const parsed = parseJobIdFromString(link.getAttribute("href") || link.href || "");
      if (parsed) return parsed;
    }

    return "";
  }

  function isInsideDetailPane(el) {
    return Boolean(
      el.closest(
        ".jobs-search__job-details, .jobs-search__job-details--container, .scaffold-layout__detail, [data-view-name='job-details']"
      )
    );
  }

  function parsePostedAgeMinutes(postedText, datetimeAttr) {
    const text = (postedText || "").toLowerCase().trim();

    if (text) {
      if (/(az önce|şimdi|just now|\bnow\b|dakikadan az)/i.test(text)) {
        return 1;
      }

      const patterns = [
        { regex: /(\d+)\s*(saniye|sn|sec|second)/i, mult: 0.02 },
        { regex: /(\d+)\s*(dakika|dk|min|minute)/i, mult: 1 },
        { regex: /(\d+)\s*(saat|sa|hr|hour)/i, mult: 60 },
        { regex: /(\d+)\s*(gün|gun|day)/i, mult: 1440 },
        { regex: /(\d+)\s*(hafta|wk|week)/i, mult: 10080 },
        { regex: /(\d+)\s*(ay|mo|month)/i, mult: 43200 },
        { regex: /(?:^|\s|•|·)(\d+)\s*m(?:\s*ago)?$/i, mult: 1 },
        { regex: /(?:^|\s|•|·)(\d+)\s*h(?:\s*ago)?$/i, mult: 60 },
        { regex: /(?:^|\s|•|·)(\d+)\s*d(?:\s*ago)?$/i, mult: 1440 },
        { regex: /(?:^|\s|•|·)(\d+)\s*w(?:\s*ago)?$/i, mult: 10080 }
      ];

      for (const { regex, mult } of patterns) {
        const match = text.match(regex);
        if (match) {
          return Math.max(1, Math.round(Number(match[1]) * mult));
        }
      }

      if (/\bdün\b|\byesterday\b/i.test(text)) {
        return 1440;
      }
    }

    if (datetimeAttr) {
      const parsedDate = Date.parse(datetimeAttr);
      if (!Number.isNaN(parsedDate)) {
        const diffMinutes = Math.round((Date.now() - parsedDate) / 60000);
        return Math.max(1, diffMinutes);
      }
    }

    return null;
  }

  function extractPostedTime(card, lines) {
    const timeEl = card.querySelector("time");
    let postedText = "";
    let datetimeAttr = "";

    if (timeEl) {
      datetimeAttr = timeEl.getAttribute("datetime") || "";
      postedText = cleanText(timeEl.textContent);
    }

    const timeRegex =
      /(az önce|şimdi|just now|\b\d+\s*(saniye|sn|dakika|dk|saat|sa|gün|gun|hafta|ay|min|minute|hour|hr|day|week|wk|month|mo)s?\s*(önce|ago)|\b\d+\s*[mhdw]\s*ago\b|\bdün\b|\byesterday\b)/i;

    if (!postedText) {
      for (const line of lines) {
        if (line.length <= 55 && timeRegex.test(line)) {
          postedText = line;
          break;
        }
      }
    }

    postedText = postedText.replace(/^Listed\s+/i, "").trim();
    const ageMinutes = parsePostedAgeMinutes(postedText, datetimeAttr);

    return {
      postedText: postedText || datetimeAttr || "",
      datetimeAttr,
      ageMinutes
    };
  }

  function compareBigIntIdsDesc(idA, idB) {
    try {
      const a = BigInt(idA || "0");
      const b = BigInt(idB || "0");
      if (b > a) return 1;
      if (b < a) return -1;
      return 0;
    } catch (_e) {
      return String(idB || "").localeCompare(String(idA || ""));
    }
  }

  /**
   * Computes effective age in minutes (using LinkedIn monotonic jobId anchors for
   * Promoted cards whose timestamps are hidden) and sorts strictly NEWEST -> OLDEST.
   */
  function enrichAndSortNewestFirst(jobs) {
    const anchors = jobs
      .filter(
        (j) =>
          typeof j.ageMinutes === "number" &&
          j.ageMinutes > 0 &&
          !/yeniden|repost/i.test(j.postedText || "") &&
          /^\d+$/.test(j.jobId || "")
      )
      .map((j) => ({
        id: BigInt(j.jobId),
        age: j.ageMinutes
      }))
      .sort((a, b) => (b.id > a.id ? 1 : b.id < a.id ? -1 : 0));

    for (const job of jobs) {
      if (typeof job.ageMinutes === "number" && job.ageMinutes > 0) {
        job.effectiveAgeMinutes = job.ageMinutes;
        continue;
      }

      if (anchors.length > 0 && /^\d+$/.test(job.jobId || "")) {
        const id = BigInt(job.jobId);
        if (id >= anchors[0].id) {
          job.effectiveAgeMinutes = Math.max(1, anchors[0].age - 1);
        } else if (id <= anchors[anchors.length - 1].id) {
          job.effectiveAgeMinutes = anchors[anchors.length - 1].age + 2880;
        } else {
          let estimated = anchors[anchors.length - 1].age;
          for (let i = 0; i < anchors.length - 1; i++) {
            const newer = anchors[i];
            const older = anchors[i + 1];
            if (id <= newer.id && id >= older.id) {
              const span = Number(newer.id - older.id);
              const pos = Number(newer.id - id);
              const ratio = span > 0 ? pos / span : 0.5;
              estimated = Math.round(newer.age + ratio * (older.age - newer.age));
              break;
            }
          }
          job.effectiveAgeMinutes = Math.max(1, estimated);
        }
      } else {
        job.effectiveAgeMinutes = Number.MAX_SAFE_INTEGER;
      }
    }

    return [...jobs].sort((a, b) => {
      const ageDiff =
        (a.effectiveAgeMinutes ?? Number.MAX_SAFE_INTEGER) -
        (b.effectiveAgeMinutes ?? Number.MAX_SAFE_INTEGER);
      if (ageDiff !== 0) return ageDiff;
      return compareBigIntIdsDesc(a.jobId, b.jobId);
    });
  }

  function formatAgeBadgeText(job) {
    if (job.postedText) return job.postedText;
    const mins = job.effectiveAgeMinutes;
    if (!mins || mins >= Number.MAX_SAFE_INTEGER) {
      return job.isPromoted ? "Tanıtılan" : "Yeni";
    }
    if (mins < 60) return `~${mins} dk önce`;
    if (mins < 1440) return `~${Math.round(mins / 60)} saat önce`;
    return `~${Math.round(mins / 1440)} gün önce`;
  }

  function findScrollableListContainer() {
    const containerSelectors = [
      ".jobs-search-results-list",
      ".scaffold-layout__list > div",
      ".scaffold-layout__list"
    ];

    for (const sel of containerSelectors) {
      const candidates = Array.from(document.querySelectorAll(sel));
      const found = candidates.find((el) => el.scrollHeight > el.clientHeight + 80);
      if (found) return found;
    }

    const firstAnchor = document.querySelector(
      "li[data-occludable-job-id], div[data-job-id], [data-view-name='job-card'], a[href*='/jobs/view/'], a[href*='currentJobId=']"
    );
    let parent = firstAnchor ? firstAnchor.parentElement : null;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      const style = window.getComputedStyle(parent);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        parent.scrollHeight > parent.clientHeight + 80
      ) {
        return parent;
      }
      parent = parent.parentElement;
    }
    return null;
  }

  async function scrollJobListToLoadCards() {
    const scrollEl = findScrollableListContainer();
    if (!scrollEl) return;

    const initialTop = scrollEl.scrollTop;
    const maxScroll = scrollEl.scrollHeight;
    const steps = 5;

    for (let i = 1; i <= steps; i++) {
      scrollEl.scrollTop = Math.floor((maxScroll * i) / steps);
      await new Promise((r) => setTimeout(r, 140));
    }

    scrollEl.scrollTop = initialTop;
    await new Promise((r) => setTimeout(r, 80));
  }

  function findCardContainerForLink(link) {
    const semanticCard = link.closest(
      "li[data-occludable-job-id], .jobs-search-results__list-item, li.scaffold-layout__list-item, div.job-card-container, div[data-job-id], [data-view-name='job-card'], li, article"
    );
    if (semanticCard && !isInsideDetailPane(semanticCard)) {
      return semanticCard;
    }

    let current = link;
    let best = link.parentElement || link;
    for (let depth = 0; depth < 7; depth++) {
      const parent = current.parentElement;
      if (!parent || parent === document.body || isInsideDetailPane(parent)) break;

      const innerLinks = parent.querySelectorAll("a[href*='/jobs/view/'], a[href*='currentJobId=']");
      const ids = new Set();
      for (const l of innerLinks) {
        const id = parseJobIdFromString(l.getAttribute("href") || l.href || "");
        if (id) ids.add(id);
      }
      if (ids.size > 1) break;

      best = parent;
      current = parent;
    }
    return best;
  }

  /**
   * Resolves the common list parent and each card's direct list-item wrapper so we can
   * safely reorder via CSS Flexbox `order` and hide via `display: none` without breaking
   * LinkedIn's Ember/React DOM tree.
   */
  function resolveListStructure(cardEntries) {
    if (cardEntries.length === 0) return { listParent: null, itemMap: new Map() };

    const parentCounts = new Map();
    const candidateItemForCard = new Map();

    for (const entry of cardEntries) {
      const el = entry.cardEl;
      const li = el.closest("li[data-occludable-job-id], li.scaffold-layout__list-item, li.jobs-search-results__list-item, li");
      const itemEl = li && !isInsideDetailPane(li) ? li : el;
      candidateItemForCard.set(entry.jobId, itemEl);

      const parent = itemEl.parentElement;
      if (parent) {
        parentCounts.set(parent, (parentCounts.get(parent) || 0) + 1);
      }
    }

    let bestParent = null;
    let bestCount = 0;
    for (const [parent, count] of parentCounts.entries()) {
      if (count > bestCount) {
        bestCount = count;
        bestParent = parent;
      }
    }

    const itemMap = new Map();
    for (const entry of cardEntries) {
      let node = candidateItemForCard.get(entry.jobId) || entry.cardEl;
      // Walk up until node is a direct child of bestParent (if bestParent is an ancestor)
      if (bestParent && bestParent.contains(node)) {
        while (node && node.parentElement && node.parentElement !== bestParent) {
          node = node.parentElement;
        }
      }
      itemMap.set(entry.jobId, node);
    }

    return { listParent: bestParent, itemMap };
  }

  function ensureStylesInjected() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .la-flex-list {
        display: flex !important;
        flex-direction: column !important;
      }
      .la-hidden-card {
        display: none !important;
      }
      .la-matched-card {
        border-left: 4px solid #0a66c2 !important;
        background-color: rgba(10, 102, 194, 0.03) !important;
      }
      .la-matched-card.la-high-match {
        border-left-color: #137333 !important;
        background-color: rgba(19, 115, 51, 0.035) !important;
      }
      .${BADGE_CLASS} {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        width: 100%;
        box-sizing: border-box;
        padding: 5px 10px;
        margin: 0;
        background: #f3f7fc;
        border-bottom: 1px solid #d9e6f5;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 11.5px;
        line-height: 1.35;
        color: #191919;
      }
      .${BADGE_CLASS} .la-badge-left {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 5px;
      }
      .${BADGE_CLASS} .la-pill {
        display: inline-block;
        padding: 1px 7px;
        border-radius: 999px;
        font-weight: 700;
        font-size: 11px;
      }
      .${BADGE_CLASS} .la-pill-time {
        background: #e6f4ea;
        color: #137333;
      }
      .${BADGE_CLASS} .la-pill-time.la-older {
        background: #eef1f4;
        color: #475569;
      }
      .${BADGE_CLASS} .la-pill-score {
        background: #e8f3ff;
        color: #0a66c2;
      }
      .${BADGE_CLASS} .la-pill-score.la-high {
        background: #137333;
        color: #ffffff;
      }
      .${BADGE_CLASS} .la-reason {
        width: 100%;
        color: #334155;
        font-size: 11px;
        margin-top: 2px;
      }
      .${BADGE_CLASS} .la-dismiss-btn {
        background: #ffffff;
        color: #475569;
        border: 1px solid #cbd5e1;
        border-radius: 5px;
        padding: 2px 7px;
        font-size: 10.5px;
        font-weight: 600;
        cursor: pointer;
      }
      .${BADGE_CLASS} .la-dismiss-btn:hover {
        background: #fee2e2;
        color: #b91c1c;
        border-color: #fca5a5;
      }
      #${BANNER_ID} {
        position: sticky;
        top: 0;
        z-index: 99;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 8px 11px;
        background: #0a66c2;
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 12px;
        border-bottom: 1px solid #004182;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.12);
      }
      #${BANNER_ID} .la-banner-stats {
        font-weight: 600;
      }
      #${BANNER_ID} .la-banner-btns {
        display: flex;
        gap: 5px;
      }
      #${BANNER_ID} button {
        background: rgba(255, 255, 255, 0.16);
        color: #ffffff;
        border: 1px solid rgba(255, 255, 255, 0.45);
        border-radius: 5px;
        padding: 3px 8px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
      }
      #${BANNER_ID} button:hover {
        background: rgba(255, 255, 255, 0.28);
      }
    `;
    document.head.appendChild(style);
  }

  /**
   * Collects all job cards currently present in the LinkedIn DOM (without hiding anything first).
   */
  function collectJobCardsRaw() {
    const candidateElements = [];

    const containerNodes = document.querySelectorAll(
      "li[data-occludable-job-id], .jobs-search-results__list-item, li.scaffold-layout__list-item, div.job-card-container, div[data-job-id], [data-view-name='job-card'], [data-entity-urn*='jobPosting'], [componentkey*='jobPosting']"
    );
    for (const node of containerNodes) {
      if (!isInsideDetailPane(node)) {
        candidateElements.push(node);
      }
    }

    const allJobLinks = document.querySelectorAll("a[href*='/jobs/view/'], a[href*='currentJobId=']");
    for (const link of allJobLinks) {
      if (isInsideDetailPane(link)) continue;
      const id = parseJobIdFromString(link.getAttribute("href") || link.href || "");
      if (!id) continue;
      const card = findCardContainerForLink(link);
      if (card) candidateElements.push(card);
    }

    const seenIds = new Set();
    const entries = [];

    const noiseLineRegex =
      /^(tanıtılan|promoted|kolay başvuru|easy apply|başvuruldu|applied|görüntülendi|viewed|kaydedildi|saved|aktif olarak işe alım yapıyor|actively recruiting|ilk başvuranlardan biri olun|be an early applicant|\d+\s*mezun.*|\d+\s*bağlantı.*)$/i;

    for (const card of candidateElements) {
      const jobId = extractJobIdFromCard(card);
      if (!jobId || seenIds.has(jobId)) continue;

      const titleEl = card.querySelector(
        ".job-card-list__title--link, a.job-card-container__link, a.job-card-list__title, a[href*='/jobs/view/'] strong, a[href*='/jobs/view/'], a[href*='currentJobId=']"
      );

      // Temporarily ignore our injected badge when reading card text
      const cloneForLines = card.cloneNode(true);
      cloneForLines.querySelectorAll(`.${BADGE_CLASS}`).forEach((n) => n.remove());

      const rawLines = (cloneForLines.innerText || cloneForLines.textContent || "")
        .split(/\r?\n/)
        .map((l) => deduplicateRepeatedString(l))
        .filter((l) => l.length > 1);

      let title = extractCleanNodeText(titleEl);
      if (!title && rawLines.length > 0) {
        title = rawLines[0];
      }

      title = title
        .replace(/\s+with verification$/i, "")
        .replace(/\s+doğrulama ile$/i, "")
        .trim();

      if (!title) continue;
      seenIds.add(jobId);

      const companyEl = card.querySelector(
        ".artdeco-entity-lockup__subtitle, .job-card-container__primary-description, .job-card-container__company-name"
      );
      let company = extractCleanNodeText(companyEl);

      const locationEl = card.querySelector(
        ".artdeco-entity-lockup__caption, .job-card-container__metadata-wrapper, .job-card-container__metadata-item"
      );
      let location = extractCleanNodeText(locationEl);

      if (!company || !location) {
        const contentLines = rawLines.filter(
          (line) =>
            line !== title &&
            !title.includes(line) &&
            !noiseLineRegex.test(line) &&
            !/(\d+\s*(dakika|dk|saat|gün|hafta|ay|min|hour|day|week|month).*önce|\bago\b)/i.test(line)
        );
        if (!company && contentLines.length > 0) company = contentLines[0];
        if (!location && contentLines.length > 1) location = contentLines[1];
      }

      const fullCardText = cleanText(cloneForLines.innerText || cloneForLines.textContent);
      const isPromoted = /\b(Tanıtılan|Promoted)\b/i.test(fullCardText);
      const isApplied = /\b(Başvuruldu|Applied)\b/i.test(fullCardText);
      const isEasyApply = /\b(Kolay Başvuru|Easy Apply)\b/i.test(fullCardText);

      const { postedText, datetimeAttr, ageMinutes } = extractPostedTime(card, rawLines);

      entries.push({
        cardEl: card,
        jobId,
        title,
        company: company || "Şirket Bilgisi Yok",
        location: location || "",
        url: `https://www.linkedin.com/jobs/view/${jobId}/`,
        postedText,
        datetimeAttr,
        ageMinutes,
        isPromoted,
        isApplied,
        isEasyApply
      });
    }

    return entries;
  }

  let lastAppliedState = {
    showingAll: false,
    listParent: null
  };

  function clearPageIntervention() {
    document.querySelectorAll(`.${BADGE_CLASS}`).forEach((el) => el.remove());
    const banner = document.getElementById(BANNER_ID);
    if (banner) banner.remove();

    document.querySelectorAll(".la-hidden-card").forEach((el) => {
      el.classList.remove("la-hidden-card");
    });
    document.querySelectorAll(".la-matched-card").forEach((el) => {
      el.classList.remove("la-matched-card", "la-high-match");
    });
    document.querySelectorAll("[data-la-ordered='1']").forEach((el) => {
      el.style.order = "";
      el.removeAttribute("data-la-ordered");
    });
    document.querySelectorAll(".la-flex-list").forEach((el) => {
      el.classList.remove("la-flex-list");
    });
    lastAppliedState = { showingAll: false, listParent: null };
  }

  function renderPageBanner(listParent, stats, modeLabel) {
    let banner = document.getElementById(BANNER_ID);
    if (!banner) {
      banner = document.createElement("div");
      banner.id = BANNER_ID;
      const scrollContainer = findScrollableListContainer();
      if (scrollContainer) {
        scrollContainer.prepend(banner);
      } else if (listParent && listParent.parentElement) {
        listParent.parentElement.insertBefore(banner, listParent);
      }
    }

    banner.textContent = "";

    const statsSpan = document.createElement("span");
    statsSpan.className = "la-banner-stats";
    statsSpan.textContent = modeLabel;

    const btnWrap = document.createElement("div");
    btnWrap.className = "la-banner-btns";

    if (stats.hiddenCount > 0) {
      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.textContent = lastAppliedState.showingAll
        ? "Sadece Filtrelenenleri Göster"
        : `Gizlenenleri Göster (${stats.hiddenCount})`;
      toggleBtn.addEventListener("click", () => {
        lastAppliedState.showingAll = !lastAppliedState.showingAll;
        document.querySelectorAll("[data-la-should-hide='1']").forEach((el) => {
          if (lastAppliedState.showingAll) {
            el.classList.remove("la-hidden-card");
            el.style.opacity = "0.45";
          } else {
            el.classList.add("la-hidden-card");
            el.style.opacity = "";
          }
        });
        toggleBtn.textContent = lastAppliedState.showingAll
          ? "Sadece Filtrelenenleri Göster"
          : `Gizlenenleri Göster (${stats.hiddenCount})`;
      });
      btnWrap.appendChild(toggleBtn);
    }

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.textContent = "Sıfırla";
    resetBtn.addEventListener("click", () => {
      clearPageIntervention();
    });
    btnWrap.appendChild(resetBtn);

    banner.appendChild(statsSpan);
    banner.appendChild(btnWrap);
  }

  /**
   * Directly manipulates the LinkedIn DOM:
   * - Hides cards older than maxAgeMinutes (max 7 days)
   * - Optionally hides AI-unsuitable cards (when aiResults provided) and dismissed/applied cards
   * - Reorders remaining cards strictly NEWEST -> OLDEST via CSS Flexbox `order`
   * - Injects age + AI score + short reason badges directly onto matching cards
   */
  function applyPageIntervention({
    maxAgeMinutes = MAX_ALLOWED_MINUTES,
    aiResults = null,
    minScore = 60,
    hideApplied = true,
    dismissedIds = [],
    hideUnsuitable = true
  } = {}) {
    ensureStylesInjected();
    const clampedMaxAge = Math.min(MAX_ALLOWED_MINUTES, Math.max(60, Number(maxAgeMinutes) || MAX_ALLOWED_MINUTES));
    const dismissedSet = new Set(dismissedIds.map(String));
    const aiMap = Array.isArray(aiResults) ? new Map(aiResults.map((r) => [String(r.jobId), r])) : null;

    // Clear old badges/hidden flags before re-applying
    document.querySelectorAll(`.${BADGE_CLASS}`).forEach((el) => el.remove());
    document.querySelectorAll(".la-hidden-card").forEach((el) => {
      el.classList.remove("la-hidden-card");
      el.style.opacity = "";
      el.removeAttribute("data-la-should-hide");
    });
    document.querySelectorAll(".la-matched-card").forEach((el) => {
      el.classList.remove("la-matched-card", "la-high-match");
    });

    const rawEntries = collectJobCardsRaw();
    if (rawEntries.length === 0) {
      return { ok: false, error: "Sayfada müdahale edilecek iş ilanı kartı bulunamadı." };
    }

    const sortedEntries = enrichAndSortNewestFirst(rawEntries);
    const { listParent, itemMap } = resolveListStructure(sortedEntries);

    if (listParent) {
      listParent.classList.add("la-flex-list");
      lastAppliedState.listParent = listParent;
      lastAppliedState.showingAll = false;

      // Push non-job children (like pagination or empty spacers) to the bottom
      const jobItemSet = new Set(itemMap.values());
      for (const child of Array.from(listParent.children)) {
        if (!jobItemSet.has(child) && child.id !== BANNER_ID) {
          child.style.order = "999999";
          child.setAttribute("data-la-ordered", "1");
        }
      }
    }

    let visibleCount = 0;
    let hiddenOldCount = 0;
    let hiddenUnsuitableCount = 0;
    let hiddenAppliedOrDismissedCount = 0;

    sortedEntries.forEach((entry, index) => {
      const itemEl = itemMap.get(entry.jobId) || entry.cardEl;
      itemEl.style.order = String(index + 1);
      itemEl.setAttribute("data-la-ordered", "1");

      const isTooOld =
        typeof entry.effectiveAgeMinutes === "number" &&
        entry.effectiveAgeMinutes < Number.MAX_SAFE_INTEGER &&
        entry.effectiveAgeMinutes > clampedMaxAge;

      const isDismissed = dismissedSet.has(String(entry.jobId));
      const isAppliedHidden = hideApplied && entry.isApplied;

      const ev = aiMap ? aiMap.get(String(entry.jobId)) : null;
      const score = ev ? Math.max(0, Math.min(100, Number(ev.score) || 0)) : null;
      const isUnsuitable = aiMap !== null && hideUnsuitable && (score === null || score < minScore);

      let shouldHide = false;
      if (isTooOld) {
        shouldHide = true;
        hiddenOldCount++;
      } else if (isDismissed || isAppliedHidden) {
        shouldHide = true;
        hiddenAppliedOrDismissedCount++;
      } else if (isUnsuitable) {
        shouldHide = true;
        hiddenUnsuitableCount++;
      }

      if (shouldHide) {
        itemEl.classList.add("la-hidden-card");
        itemEl.setAttribute("data-la-should-hide", "1");
        return;
      }

      visibleCount++;

      // Inject visual badge right on the LinkedIn job card
      const badge = document.createElement("div");
      badge.className = BADGE_CLASS;

      const left = document.createElement("div");
      left.className = "la-badge-left";

      const timePill = document.createElement("span");
      const isVeryFresh = typeof entry.effectiveAgeMinutes === "number" && entry.effectiveAgeMinutes <= 1440;
      timePill.className = "la-pill la-pill-time" + (isVeryFresh ? "" : " la-older");
      timePill.textContent = formatAgeBadgeText(entry);
      left.appendChild(timePill);

      if (score !== null) {
        itemEl.classList.add("la-matched-card");
        if (score >= 75) itemEl.classList.add("la-high-match");

        const scorePill = document.createElement("span");
        scorePill.className = "la-pill la-pill-score" + (score >= 75 ? " la-high" : "");
        scorePill.textContent = `%${score} Uyum`;
        left.appendChild(scorePill);
      }

      const dismissBtn = document.createElement("button");
      dismissBtn.type = "button";
      dismissBtn.className = "la-dismiss-btn";
      dismissBtn.textContent = "× Gizle";
      dismissBtn.title = "Bu ilanı gizle";
      dismissBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        itemEl.classList.add("la-hidden-card");
        itemEl.setAttribute("data-la-should-hide", "1");
        chrome.storage.local.get(["dismissedJobIds"], (d) => {
          const arr = Array.isArray(d.dismissedJobIds) ? d.dismissedJobIds : [];
          if (!arr.includes(entry.jobId)) {
            arr.push(entry.jobId);
            chrome.storage.local.set({ dismissedJobIds: arr.slice(-500) });
          }
        });
      });

      badge.appendChild(left);
      badge.appendChild(dismissBtn);

      if (ev && ev.reason) {
        const reasonEl = document.createElement("div");
        reasonEl.className = "la-reason";
        reasonEl.textContent = ev.reason;
        badge.appendChild(reasonEl);
      }

      const badgeHost = itemEl.querySelector(".job-card-container") || itemEl;
      badgeHost.prepend(badge);
    });

    const totalHidden = hiddenOldCount + hiddenUnsuitableCount + hiddenAppliedOrDismissedCount;
    const modeLabel = aiMap
      ? `🎯 ${visibleCount} Uygun İlan (Yeni → Eski) • >1 Hafta: ${hiddenOldCount} | Uygunsuz: ${hiddenUnsuitableCount}`
      : `🗓️ Max 1 Hafta • Yeni → Eski (${visibleCount} ilan, ${hiddenOldCount} eski gizlendi)`;

    renderPageBanner(listParent, { hiddenCount: totalHidden }, modeLabel);

    const scrollEl = findScrollableListContainer();
    if (scrollEl) scrollEl.scrollTop = 0;

    return {
      ok: true,
      totalScanned: sortedEntries.length,
      visibleCount,
      hiddenOldCount,
      hiddenUnsuitableCount,
      hiddenAppliedOrDismissedCount,
      jobs: sortedEntries.map(({ cardEl, ...rest }) => rest)
    };
  }

  /**
   * Scans all cards (scrolling first so virtualized cards mount) and returns clean job data.
   */
  async function scanJobCards(maxAgeMinutes = MAX_ALLOWED_MINUTES) {
    await scrollJobListToLoadCards();
    const rawEntries = collectJobCardsRaw();

    if (rawEntries.length === 0) {
      return {
        ok: false,
        error:
          "Bu sayfada iş ilanı kartı bulunamadı. Lütfen LinkedIn İş İlanları (linkedin.com/jobs/search) sayfasında ilan listesinin yüklendiğinden emin olun."
      };
    }

    const sorted = enrichAndSortNewestFirst(rawEntries);
    const clampedMax = Math.min(MAX_ALLOWED_MINUTES, Math.max(60, Number(maxAgeMinutes) || MAX_ALLOWED_MINUTES));

    return {
      ok: true,
      pageUrl: window.location.href,
      maxAgeMinutes: clampedMax,
      jobs: sorted.map(({ cardEl, ...rest }) => rest)
    };
  }

  /**
   * Automatically enforces:
   * 1) Max 1 week (`f_TPR=r604800`, preserving shorter windows like 24h/1h)
   * 2) Newest first (`sortBy=DD`)
   * whenever the user enters the LinkedIn Jobs tab (`/jobs/` or `/jobs/search*`).
   */
  let lastCheckedHref = "";
  let autoDomTimer = null;

  async function enforceJobsTabDefaults() {
    if (window.location.href === lastCheckedHref) return;
    lastCheckedHref = window.location.href;

    const path = window.location.pathname || "";
    if (!path.startsWith("/jobs")) return;

    // Never touch individual job view, tracker, alerts, or saved items
    if (
      path.startsWith("/jobs/view") ||
      path.startsWith("/jobs/tracker") ||
      path.startsWith("/jobs/job-alerts") ||
      path.startsWith("/jobs/application")
    ) {
      return;
    }

    const settings = await chrome.storage.local.get([
      "autoEnforceOneWeek",
      "searchLocation",
      "searchTime",
      "hideApplied",
      "dismissedJobIds"
    ]);

    if (settings.autoEnforceOneWeek === false) return;

    const preferredTpr = settings.searchTime || "r604800";
    const preferredSeconds = Math.min(
      MAX_ALLOWED_SECONDS,
      Number((preferredTpr.match(/r(\d+)/) || [])[1]) || MAX_ALLOWED_SECONDS
    );
    const effectiveTpr = `r${preferredSeconds}`;

    // Case 1: User clicked the main "Jobs / İş İlanları" tab (`/jobs/` or `/jobs`)
    if (path === "/jobs" || path === "/jobs/") {
      const guardKey = "la_redirect_jobs_home";
      const lastTs = Number(sessionStorage.getItem(guardKey) || "0");
      if (Date.now() - lastTs > 5000) {
        sessionStorage.setItem(guardKey, String(Date.now()));
        const params = new URLSearchParams();
        if (settings.searchLocation) params.set("location", settings.searchLocation);
        params.set("f_TPR", effectiveTpr);
        params.set("sortBy", "DD");
        window.location.replace(`https://www.linkedin.com/jobs/search/?${params.toString()}`);
        return;
      }
    }

    // Case 2: User is on `/jobs/search` or `/jobs/search-results`
    if (path.startsWith("/jobs/search")) {
      const url = new URL(window.location.href);
      const currentTpr = url.searchParams.get("f_TPR") || "";
      const currentTprSeconds = Number((currentTpr.match(/r(\d+)/) || [])[1]) || 0;
      const currentSort = url.searchParams.get("sortBy") || "";

      const needsTpr = !currentTpr || currentTprSeconds > MAX_ALLOWED_SECONDS;
      const needsSort = currentSort !== "DD";

      if (needsTpr || needsSort) {
        const sig = `la_redir_${path}_${url.searchParams.get("keywords") || ""}_${url.searchParams.get("start") || "0"}`;
        const lastTs = Number(sessionStorage.getItem(sig) || "0");
        if (Date.now() - lastTs > 12000) {
          sessionStorage.setItem(sig, String(Date.now()));
          if (needsTpr) url.searchParams.set("f_TPR", effectiveTpr);
          if (needsSort) url.searchParams.set("sortBy", "DD");
          window.location.replace(url.toString());
          return;
        }
      }

      // Also apply lightweight client-side <=1-week + Newest->Oldest DOM sort once cards render
      const effectiveDomSeconds =
        currentTprSeconds > 0 && currentTprSeconds <= MAX_ALLOWED_SECONDS
          ? currentTprSeconds
          : MAX_ALLOWED_SECONDS;

      if (autoDomTimer) clearTimeout(autoDomTimer);
      autoDomTimer = setTimeout(() => {
        const currentRaw = collectJobCardsRaw();
        if (currentRaw.length > 0) {
          applyPageIntervention({
            maxAgeMinutes: Math.round(effectiveDomSeconds / 60),
            aiResults: null,
            hideApplied: settings.hideApplied !== false,
            dismissedIds: Array.isArray(settings.dismissedJobIds) ? settings.dismissedJobIds : []
          });
        }
      }, 2200);
    }
  }

  // Expose latest functions globally in isolated world for direct executeScript invocation
  window.__linkedinScanJobCards = scanJobCards;
  window.__linkedinApplyPageIntervention = applyPageIntervention;
  window.__linkedinClearPageIntervention = clearPageIntervention;

  if (!window.__linkedinJobsAutoWatcherStarted) {
    window.__linkedinJobsAutoWatcherStarted = true;
    enforceJobsTabDefaults();
    setInterval(enforceJobsTabDefaults, 900);
  }
})();
