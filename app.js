"use strict";
/* 高频英语词汇学习应用 —— learn/app.js（纯前端，无框架） */
(function () {
  const $ = (s) => document.querySelector(s);
  const WORD = window.WORDS || [];
  const TOTAL = WORD.length;
  const IDX = new Map(); // word -> 数组下标
  WORD.forEach((r, i) => IDX.set(r[0], i));

  /* ================= 状态（localStorage 持久化） ================= */
  const LS = "hfw_";
  let learned = new Set(loadArr("learned"));
  let review = new Set(loadArr("review"));

  function loadArr(key) {
    try {
      const v = JSON.parse(localStorage.getItem(LS + key) || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) { return []; }
  }
  function persist() {
    try { localStorage.setItem(LS + "learned", JSON.stringify([...learned])); } catch (e) {}
    try { localStorage.setItem(LS + "review", JSON.stringify([...review])); } catch (e) {}
    updateStats();
  }
  function updateStats() {
    $("#stats").innerHTML =
      `共 <b>${TOTAL}</b> 词 · 已掌握 <b>${learned.size}</b> · 待复习 <b>${review.size}</b>`;
  }

  /* ================= 发音（浏览器 TTS） ================= */
  let rate = 0.85;
  function speak(word, r) {
    if (!("speechSynthesis" in window)) return;
    try { speechSynthesis.cancel(); } catch (e) {}
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    u.rate = (r === undefined ? rate : r);
    const v = pickVoice();
    if (v) u.voice = v;
    try { speechSynthesis.speak(u); } catch (e) {}
  }
  function pickVoice() {
    try {
      const vs = speechSynthesis.getVoices();
      if (!vs.length) return null;
      return vs.find((v) => /en[-_]US/i.test(v.lang)) ||
             vs.find((v) => /^en/i.test(v.lang)) || vs[0];
    } catch (e) { return null; }
  }
  if ("speechSynthesis" in window) {
    speechSynthesis.onvoiceschanged = function () {}; // 触发语音列表异步加载
  }

  /* ================= 释义（在线词典 dictionaryapi.dev，缓存） ================= */
  const DEF_API = "https://api.dictionaryapi.dev/api/v2/entries/en/";
  function defCache() {
    try { return JSON.parse(localStorage.getItem(LS + "defs") || "{}"); } catch (e) { return {}; }
  }
  function saveDefCache(c) {
    const keys = Object.keys(c);
    if (keys.length > 1000) { // 简单上限：超出后按时间丢一半
      keys.sort((a, b) => (c[a].t || 0) - (c[b].t || 0));
      keys.slice(0, keys.length - 800).forEach((k) => delete c[k]);
    }
    try { localStorage.setItem(LS + "defs", JSON.stringify(c)); } catch (e) {}
  }
  /* cb(entry): {d:[{pos,def,ex}],ph} | {nf:1} | {err:1} */
  function fetchDef(word, cb) {
    const c = defCache();
    if (c[word]) { cb(c[word]); return; }
    fetch(DEF_API + encodeURIComponent(word))
      .then((r) => {
        if (r.status === 404) { c[word] = { nf: 1, t: Date.now() }; saveDefCache(c); cb(c[word]); return null; }
        if (!r.ok) throw new Error("http " + r.status);
        return r.json();
      })
      .then((data) => {
        if (!data || !data.length) { c[word] = { nf: 1, t: Date.now() }; saveDefCache(c); cb(c[word]); return; }
        const e = data[0];
        const ph = (e.phonetics || []).map((p) => p.text).find(Boolean) || "";
        const defs = [];
        for (const m of (e.meanings || [])) {
          for (const d of (m.definitions || [])) {
            defs.push({ pos: m.partOfSpeech || "", def: d.definition || "", ex: d.example || "" });
            if (defs.length >= 3) break;
          }
          if (defs.length >= 3) break;
        }
        c[word] = { d: defs, ph: ph, t: Date.now() };
        saveDefCache(c);
        cb(c[word]);
      })
      .catch(() => cb({ err: 1 }));
  }
  function renderDefInto(el, word, entry) {
    const zh = zhBlock(word);
    if (!entry || entry.err) {
      el.innerHTML = zh || '<div class="muted center">网络不可用，无法获取释义（发音、学习功能不受影响）</div>';
      return;
    }
    if (entry.nf) {
      el.innerHTML = zh || '<div class="muted center">在线词典未收录该词</div>';
      return;
    }
    el.innerHTML = zh + enBlock(entry);
    el.querySelectorAll(".tr").forEach((sp) => {
      const ex = sp.dataset.ex;
      translateText(ex, (t) => { if (t) sp.textContent = " " + t; });
    });
  }

  /* 中文释义区（本地 ECDICT 数据，离线可用） */
  function zhBlock(w) {
    const z = (window.ZH || {})[w];
    if (!z || !z.t) return "";
    let h = '<div class="def-section zh"><div class="def-title">中文释义</div>';
    h += z.t.split("\n").map((l) => `<div class="zh-line">${esc(l)}</div>`).join("");
    if (z.f) h += `<div class="forms">常用词形：${esc(z.f)}</div>`;
    h += "</div>";
    return h;
  }

  /* 英文释义区（dictionaryapi.dev，联网） */
  function enBlock(entry) {
    if (!entry || !entry.d || !entry.d.length) return "";
    let h = '<div class="def-section en"><div class="def-title">英文释义</div>';
    if (entry.ph) h += `<div class="muted">/${esc(entry.ph)}/</div>`;
    h += entry.d.map((d) => {
      let s = `<div class="def-item"><span class="pos">${esc(d.pos)}</span>${esc(d.def)}`;
      if (d.ex) s += `<div class="ex">例：${esc(d.ex)}<span class="tr" data-ex="${esc(d.ex)}"></span></div>`;
      return s + "</div>";
    }).join("");
    return h + "</div>";
  }

  /* 中文释义第一行（用于听写结果等简短提示） */
  function zhFirst(w) {
    const z = (window.ZH || {})[w];
    if (!z || !z.t) return "";
    return z.t.split("\n")[0];
  }

  /* ================= 例句中文翻译（MyMemory，缓存） ================= */
  const TR_API = "https://api.mymemory.translated.net/get?langpair=en%7Czh-CN&q=";
  function trCache() {
    try { return JSON.parse(localStorage.getItem(LS + "tr") || "{}"); } catch (e) { return {}; }
  }
  function saveTrCache(c) {
    const keys = Object.keys(c);
    if (keys.length > 800) {
      keys.slice(0, keys.length - 600).forEach((k) => delete c[k]);
    }
    try { localStorage.setItem(LS + "tr", JSON.stringify(c)); } catch (e) {}
  }
  function translateText(text, cb) {
    const c = trCache();
    if (c[text] !== undefined) { cb(c[text]); return; }
    fetch(TR_API + encodeURIComponent(text))
      .then((r) => r.json())
      .then((d) => {
        const t = d && d.responseData && d.responseData.translatedText;
        const ok = d && !d.quotaFinished &&
          (d.responseStatus === 200 || String(d.responseStatus) === "200");
        if (ok && t) { c[text] = t; saveTrCache(c); cb(t); }
        else cb(null);
      })
      .catch(() => cb(null));
  }

  /* ================= 通用 ================= */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function metaLine(w, rank, z, m) {
    const parts = [`#${rank}`];
    if (m != null) parts.push(`每百万词约 ${m} 次`);
    if (learned.has(w)) parts.push("✅ 已掌握");
    if (review.has(w)) parts.push("📌 待复习");
    return parts.join(" · ");
  }

  /* ================= 视图切换 ================= */
  const VIEWS = ["browse", "flash", "spell", "review"];
  function switchView(name) {
    VIEWS.forEach((v) => $("#view-" + v).classList.toggle("active", v === name));
    document.querySelectorAll(".tab").forEach((t) =>
      t.classList.toggle("active", t.dataset.view === name));
    if (name === "browse") renderBrowse();
    if (name === "flash" && !flashQueue.length) {
      $("#flash-card").hidden = true;
      $("#flash-card").classList.remove("done");
    }
    if (name === "review") renderReviewList();
  }
  document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => switchView(t.dataset.view)));

  /* ================= 浏览 ================= */
  const BAND = 1000;
  let browseBand = 0;
  let browseLimit = 500;
  let browseQuery = "";

  function renderBrowse() {
    const chipsBox = $("#browse-bands");
    chipsBox.innerHTML = "";
    const labels = ["全部", ...Array.from({ length: 10 }, (_, i) => `${i * BAND + 1}–${(i + 1) * BAND}`)];
    labels.forEach((lb, i) => {
      const c = document.createElement("button");
      c.className = "chip" + (i === browseBand ? " active" : "");
      c.textContent = lb;
      c.addEventListener("click", () => { browseBand = i; browseLimit = 500; renderBrowse(); });
      chipsBox.appendChild(c);
    });

    const q = browseQuery;
    const rows = [];
    for (let i = 0; i < TOTAL; i++) {
      const rank = i + 1;
      if (browseBand > 0 && (rank < (browseBand - 1) * BAND + 1 || rank > browseBand * BAND)) continue;
      if (q && !WORD[i][0].includes(q)) continue;
      rows.push(i);
    }

    const grid = $("#browse-grid");
    grid.innerHTML = "";
    rows.slice(0, browseLimit).forEach((i) => {
      const w = WORD[i][0];
      const b = document.createElement("button");
      b.className = "word-card";
      if (learned.has(w)) b.classList.add("learned");
      if (review.has(w)) b.classList.add("reviewing");
      b.dataset.word = w;
      b.innerHTML = `<span class="wc-word">${esc(w)}</span><span class="wc-rank">#${i + 1}</span>`;
      b.addEventListener("click", () => openModal(i));
      grid.appendChild(b);
    });

    $("#browse-count").textContent = `显示 ${Math.min(browseLimit, rows.length)} / ${rows.length} 词`;
    $("#browse-more").hidden = rows.length <= browseLimit;
  }
  $("#browse-search").addEventListener("input", (e) => {
    browseQuery = e.target.value.trim().toLowerCase();
    browseLimit = 500;
    renderBrowse();
  });
  $("#browse-more").addEventListener("click", () => { browseLimit += 500; renderBrowse(); });

  /* ================= 单词详情弹窗 ================= */
  let modalIdx = -1;
  function openModal(i) {
    modalIdx = i;
    const [w, z, m] = WORD[i];
    $("#modal-word").textContent = w;
    $("#modal-meta").innerHTML = metaLine(w, i + 1, z, m);
    $("#modal-def").innerHTML = "";
    $("#modal").hidden = false;
  }
  function closeModal() { $("#modal").hidden = true; modalIdx = -1; }
  $("#modal-close").addEventListener("click", closeModal);
  $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

  $("#modal-speak").addEventListener("click", () => { if (modalIdx >= 0) speak(WORD[modalIdx][0]); });
  $("#modal-def-toggle").addEventListener("click", () => {
    if (modalIdx < 0) return;
    const w = WORD[modalIdx][0];
    $("#modal-def").innerHTML = '<div class="muted center">加载中…</div>';
    fetchDef(w, (e) => { renderDefInto($("#modal-def"), w, e); });
  });
  $("#modal-known").addEventListener("click", () => {
    if (modalIdx < 0) return;
    const w = WORD[modalIdx][0];
    learned.add(w); review.delete(w); persist();
    syncCard(w);
    $("#modal-meta").innerHTML = metaLine(w, modalIdx + 1, WORD[modalIdx][1], WORD[modalIdx][2]);
  });
  $("#modal-review").addEventListener("click", () => {
    if (modalIdx < 0) return;
    const w = WORD[modalIdx][0];
    review.add(w); learned.delete(w); persist();
    syncCard(w);
    $("#modal-meta").innerHTML = metaLine(w, modalIdx + 1, WORD[modalIdx][1], WORD[modalIdx][2]);
  });
  function syncCard(w) {
    if (!$("#view-browse").classList.contains("active")) return;
    document.querySelectorAll(`#browse-grid .word-card[data-word="${w}"]`).forEach((c) => {
      c.classList.toggle("learned", learned.has(w));
      c.classList.toggle("reviewing", review.has(w));
    });
  }

  /* ================= 闪卡 ================= */
  let flashQueue = []; // 单词下标
  let flashPos = 0;
  let flashTotal = 0;
  let flashCorrect = 0;

  function flashCur() { return WORD[flashQueue[flashPos]]; }

  function flashBuildQueue() {
    const mode = $("#flash-scope").value;
    const idxs = [];
    if (mode === "all") {
      for (let i = 0; i < TOTAL; i++) idxs.push(i);
    } else if (mode === "random") {
      const seen = new Set();
      while (idxs.length < Math.min(50, TOTAL)) {
        const i = Math.floor(Math.random() * TOTAL);
        if (!seen.has(i)) { seen.add(i); idxs.push(i); }
      }
    } else if (mode === "review") {
      review.forEach((w) => { const i = IDX.get(w); if (i !== undefined) idxs.push(i); });
    } else {
      const b = parseInt(mode, 10);
      const lo = (b - 1) * BAND, hi = Math.min(b * BAND, TOTAL);
      for (let i = lo; i < hi; i++) idxs.push(i);
    }
    flashQueue = idxs; flashPos = 0; flashTotal = idxs.length; flashCorrect = 0;
    if (!flashTotal) {
      $("#flash-card").hidden = true;
      $("#flash-progress").textContent = "";
      return false;
    }
    $("#flash-card").hidden = false;
    $("#flash-card").classList.remove("done");
    flashShow();
    return true;
  }
  function flashShow() {
    const [w, z, m] = flashCur();
    const rank = flashQueue[flashPos] + 1;
    $("#flash-word").textContent = w;
    $("#flash-meta").innerHTML = metaLine(w, rank, z, m);
    $("#flash-def").innerHTML = "";
    $("#flash-progress").textContent = `第 ${flashPos + 1} / ${flashTotal} 词`;
    speak(w);
  }
  function flashGrade(kind) {
    if (!flashQueue.length) return;
    const w = flashCur()[0];
    if (kind === "known") { learned.add(w); review.delete(w); flashCorrect++; }
    else { review.add(w); learned.delete(w); }
    persist();
    flashPos++;
    if (flashPos >= flashQueue.length) {
      $("#flash-word").textContent = "🎉 本轮完成";
      $("#flash-meta").textContent = `共 ${flashTotal} 词，认识 ${flashCorrect} 个`;
      $("#flash-def").innerHTML = "";
      $("#flash-progress").textContent = "";
      $("#flash-card").classList.add("done");
      flashQueue = [];
      return;
    }
    flashShow();
  }
  $("#flash-start").addEventListener("click", flashStart);
  function flashStart() { flashBuildQueue(); }
  $("#flash-speak").addEventListener("click", () => { if (flashQueue.length) speak(flashCur()[0]); });
  $("#flash-known").addEventListener("click", () => flashGrade("known"));
  $("#flash-fuzzy").addEventListener("click", () => flashGrade("fuzzy"));
  $("#flash-unknown").addEventListener("click", () => flashGrade("unknown"));
  $("#flash-def-toggle").addEventListener("click", () => {
    if (!flashQueue.length) return;
    const w = flashCur()[0];
    $("#flash-def").innerHTML = '<div class="muted center">加载中…</div>';
    fetchDef(w, (e) => { renderDefInto($("#flash-def"), w, e); });
  });

  /* ================= 听写 ================= */
  let spellQueue = [];
  let spellPos = 0;
  let spellRight = 0, spellWrong = 0;
  let spellAnswered = false;

  function spellStart() {
    const band = parseInt($("#spell-band").value, 10);
    const lo = band === 0 ? 0 : (band - 1) * BAND;
    const hi = band === 0 ? TOTAL : Math.min(band * BAND, TOTAL);
    const pool = [];
    for (let i = lo; i < hi; i++) pool.push(i);
    for (let i = pool.length - 1; i > 0; i--) { // Fisher-Yates 洗牌
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    spellQueue = pool.slice(0, Math.min(10, pool.length));
    spellPos = 0; spellRight = 0; spellWrong = 0; spellAnswered = false;
    if (!spellQueue.length) { $("#spell-card").hidden = true; return; }
    $("#spell-card").hidden = false;
    $("#spell-result").textContent = ""; $("#spell-result").className = "center";
    spellShow();
  }
  function spellShow() {
    $("#spell-progress").textContent =
      `第 ${spellPos + 1} / ${spellQueue.length} 词 · 已对 ${spellRight} 错 ${spellWrong}`;
    $("#spell-input").value = "";
    $("#spell-input").disabled = false;
    $("#spell-next").hidden = true;
    spellAnswered = false;
    $("#spell-input").focus();
    speak(WORD[spellQueue[spellPos]][0], 0.7);
  }
  function spellCheck() {
    if (spellAnswered || !spellQueue.length) return;
    const w = WORD[spellQueue[spellPos]][0];
    const norm = (s) => s.trim().toLowerCase().replace(/[\u2019\u2018']/g, "'");
    const ans = norm($("#spell-input").value);
    const target = norm(w);
    spellAnswered = true;
    const res = $("#spell-result");
    if (ans === target) {
      spellRight++; learned.add(w); review.delete(w);
      res.textContent = "✅ 正确！";
      res.className = "center correct";
    } else {
      spellWrong++; review.add(w); learned.delete(w);
      res.innerHTML = `❌ 正确答案：<b>${esc(w)}</b>` +
        (zhFirst(w) ? ` <span class="muted">${esc(zhFirst(w))}</span>` : "");
      res.className = "center wrong";
      speak(w, 0.7);
    }
    persist();
    $("#spell-input").disabled = true;
    $("#spell-next").hidden = false;
    $("#spell-next").textContent = (spellPos + 1 >= spellQueue.length) ? "完成 🎉" : "下一词";
  }
  function spellNext() {
    if (!spellQueue.length) return;
    spellPos++;
    if (spellPos >= spellQueue.length) {
      const res = $("#spell-result");
      res.innerHTML = `🎉 本轮完成！共 ${spellQueue.length} 词，对 ${spellRight} 错 ${spellWrong}`;
      res.className = "center";
      $("#spell-progress").textContent = "";
      $("#spell-next").hidden = true;
      $("#spell-input").disabled = true;
      $("#spell-input").value = "";
      spellQueue = [];
      return;
    }
    spellShow();
  }
  $("#spell-start").addEventListener("click", spellStart);
  $("#spell-replay").addEventListener("click", () => {
    if (spellQueue.length) speak(WORD[spellQueue[spellPos]][0], 0.7);
  });
  $("#spell-check").addEventListener("click", spellCheck);
  $("#spell-giveup").addEventListener("click", () => {
    if (!spellQueue.length || spellAnswered) return;
    const w = WORD[spellQueue[spellPos]][0];
    spellWrong++; review.add(w); learned.delete(w); persist();
    spellAnswered = true;
    const res = $("#spell-result");
    res.innerHTML = `单词是：<b>${esc(w)}</b>` +
      (zhFirst(w) ? ` <span class="muted">${esc(zhFirst(w))}</span>` : "") +
      "，已加入复习队列";
    res.className = "center wrong";
    $("#spell-input").disabled = true;
    $("#spell-next").hidden = false;
    $("#spell-next").textContent = (spellPos + 1 >= spellQueue.length) ? "完成 🎉" : "下一词";
    speak(w, 0.7);
  });
  $("#spell-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      if (!spellAnswered) spellCheck(); else spellNext();
      e.preventDefault();
    }
  });
  $("#spell-next").addEventListener("click", spellNext);

  /* ================= 复习队列 ================= */
  function renderReviewList() {
    const box = $("#review-list");
    const words = [...review];
    if (!words.length) {
      box.innerHTML = '<div class="empty">复习队列是空的 🎉 去「闪卡」或「听写」里标记一些生词吧</div>';
      $("#rv-export").disabled = true;
      return;
    }
    $("#rv-export").disabled = false;
    box.innerHTML = "";
    words.forEach((w) => {
      const i = IDX.get(w);
      if (i === undefined) return;
      const b = document.createElement("button");
      b.className = "word-card reviewing";
      b.innerHTML = `<span class="wc-word">${esc(w)}</span><span class="wc-rank">#${i + 1}</span>`;
      b.addEventListener("click", () => openModal(i));
      box.appendChild(b);
    });
  }
  $("#rv-start").addEventListener("click", () => {
    $("#flash-scope").value = "review";
    switchView("flash");
    flashStart();
  });
  $("#rv-export").addEventListener("click", () => {
    const words = [...review];
    if (!words.length) return;
    const blob = new Blob([words.join("\n")], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "review_words.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $("#rv-clear").addEventListener("click", () => {
    if (!review.size) return;
    if (!confirm("确定清空复习队列？")) return;
    review.clear(); persist(); renderReviewList();
  });

  /* ================= 重置 & 快捷键 & 初始化 ================= */
  $("#btn-reset").addEventListener("click", () => {
    if (!confirm("确定清空全部学习进度（已掌握、待复习）？")) return;
    learned.clear(); review.clear(); persist();
    if ($("#view-browse").classList.contains("active")) renderBrowse();
    if ($("#view-review").classList.contains("active")) renderReviewList();
  });

  document.addEventListener("keydown", (e) => {
    if (!$("#view-flash").classList.contains("active") || !flashQueue.length) return;
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    if (e.key === " ") { e.preventDefault(); speak(flashCur()[0]); }
    else if (e.key === "1") flashGrade("known");
    else if (e.key === "2") flashGrade("fuzzy");
    else if (e.key === "3") flashGrade("unknown");
  });

  renderBrowse();
  updateStats();
})();
