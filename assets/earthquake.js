/* DWAニュースデスク 地震情報
   P2P地震情報API（https://api.p2pquake.net / https://api.p2pquake.com）と
   気象庁の地震リスト（https://www.jma.go.jp/bosai/quake/data/list.json）から
   地震情報を取得して表示します。APIキー不要・無料。
   地震タブ：最新の地震を大きく表示し、過去30件の一覧（観測点の展開表示付き）。
   ヘッダー下バナー：緊急地震速報（EEW）発表中、または大きな地震（震度3以上／M5.0以上）が
   最近（30分以内）に起きたときに表示します。
   津波バナー：津波注意報・警報・大津波警報が出ているときに表示します。
   データ元は P2P地震情報API /v2/jma/tsunami（失敗時は地震リストの domesticTsunami）。
   津波バナーに閉じるボタンはありません（解除されたら自動で消えます）。
   取得した地震情報は端末内（localStorage）に時刻付きで保存し、1分以内なら
   キャッシュから即描画して裏で再取得します。
*/
(function () {
  "use strict";

  /* ---------- ユーティリティ ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  /* UTCミリ秒を JST（UTC+9）で「M/D HH:MM」と表示する（ブラウザのタイムゾーンに依存しない） */
  function fmtJST(ms) {
    var d = new Date(ms + 9 * 3600 * 1000);
    return (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + " " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
  }
  function fmtJSTFull(ms) {
    var d = new Date(ms + 9 * 3600 * 1000);
    return d.getUTCFullYear() + "年" + (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日 " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
  }
  /* P2Pの日時文字列 "2026/12/06 09:31:00"（JST）をUTCミリ秒に変換する。
     Safariは "YYYY/MM/DD HH:MM:SS" を Date で解釈できないため自前で分解する。 */
  function parseP2PTime(s) {
    if (!s || typeof s !== "string") return 0;
    var m = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.(\d+))?/);
    if (!m) return 0;
    var ms = m[7] ? Number((m[7] + "00").slice(0, 3)) : 0;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 9, +m[5], +(m[6] || 0), ms);
  }
  /* 震度 scale 数値→表示文字列（10=1、20=2、30=3、40=4、45=5弱、50=5強、55=6弱、60=6強、70=7） */
  function scaleText(scale) {
    var map = { 10: "1", 20: "2", 30: "3", 40: "4", 45: "5弱", 50: "5強", 55: "6弱", 60: "6強", 70: "7" };
    return map[scale] || "―";
  }
  /* 震度 scale 数値→バッジの色クラス（1-2は青、3は黄、4は橙、5弱以上は赤） */
  function scaleClass(scale) {
    if (scale >= 45) return "wx-scale-5";
    if (scale >= 40) return "wx-scale-4";
    if (scale >= 30) return "wx-scale-3";
    if (scale >= 10) return "wx-scale-12";
    return "wx-scale-none";
  }
  /* 津波コード→表示文字列 */
  function tsunamiText(t) {
    if (t === "Warning") return "津波警報";
    if (t === "Watch") return "津波注意報";
    if (t === "Checking" || t === "Unknown") return "津波情報確認中";
    if (t === "None" || t === "NonEffective") return "津波の心配なし";
    return "";
  }
  /* 大きな地震かどうか（最大震度3以上 または M5.0以上） */
  function isBigQuake(q) {
    if (!q) return false;
    if (q.maxScale >= 30) return true;
    if (q.magnitude != null && q.magnitude >= 5.0) return true;
    return false;
  }

  /* ---------- データ元 ---------- */
  var P2P_HOSTS = ["https://api.p2pquake.net", "https://api.p2pquake.com"];
  var P2P_QUAKE_PATH = "/v2/jma/quake?limit=50";
  var P2P_EEW_PATH = "/v2/history?codes=556&limit=1";
  var P2P_TSUNAMI_PATH = "/v2/jma/tsunami?limit=1";
  var TSUNAMI_CACHE_KEY = "dwa-tsunami";
  var TSUNAMI_CACHE_MS = 60 * 1000; /* 1分 */
  var JMA_QUAKE_LIST_URL = "https://www.jma.go.jp/bosai/quake/data/list.json";
  var JMA_QUAKE_MAP_URL = "https://www.jma.go.jp/bosai/map.html#contents=earthquake_map";
  var QUAKE_CACHE_KEY = "dwa-quake";
  var QUAKE_CACHE_MS = 60 * 1000; /* 1分 */
  var DISMISSED_KEY = "dwa-quake-dismissed";
  var RATE_LIMIT_COOLDOWN_MS = 60 * 1000; /* 429を受けたら60秒は再取得しない */
  var rateLimitedUntil = 0;

  /* P2Pのホストを net→com の順に試す。429を受けたら60秒クールダウン。 */
  function fetchP2P(path) {
    if (Date.now() < rateLimitedUntil) return Promise.reject(new Error("rate-limited"));
    var attempt = 0;
    function next() {
      if (attempt >= P2P_HOSTS.length) return Promise.reject(new Error("P2P地震情報APIに接続できません"));
      var url = P2P_HOSTS[attempt] + path;
      attempt++;
      return fetch(url, { cache: "no-store" }).then(function (res) {
        if (res.status === 429) {
          rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
          return Promise.reject(new Error("rate-limited"));
        }
        if (!res.ok) return next();
        return res.json();
      }).catch(function (e) {
        if (e && e.message === "rate-limited") throw e;
        return next();
      });
    }
    return next();
  }
  function fetchJMAList() {
    return fetch(JMA_QUAKE_LIST_URL, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("JMA list HTTP " + res.status);
      return res.json();
    });
  }

  /* ---------- 正規化 ---------- */
  /* P2P code 551 の1件を共通の形に変換する */
  function normalizeQuake(item) {
    if (!item || !item.earthquake || !item.earthquake.hypocenter) return null;
    var eq = item.earthquake, hyp = eq.hypocenter;
    var timeMs = parseP2PTime(eq.time || item.time || "");
    if (!timeMs) return null;
    var mag = (hyp.magnitude != null && hyp.magnitude >= 0) ? Number(hyp.magnitude) : null;
    var depth = (hyp.depth != null && hyp.depth >= 0) ? Number(hyp.depth) : null;
    var scale = (eq.maxScale != null && eq.maxScale > 0) ? Number(eq.maxScale) : 0;
    var points = (item.points || []).map(function (p) {
      return { addr: p.addr || "", pref: p.pref || "", scale: Number(p.scale) || 0 };
    });
    return {
      id: String(item.id || ("p2p-" + timeMs + "-" + (hyp.name || ""))),
      timeMs: timeMs,
      name: hyp.name || "震源不明",
      magnitude: mag,
      depth: depth,
      maxScale: scale,
      tsunami: eq.domesticTsunami || "",
      points: points,
      source: "p2p"
    };
  }
  /* JMA list.json の1件を共通の形に変換する */
  function normalizeJMAQuake(item) {
    if (!item || !item.at || !item.anm) return null;
    var timeMs = Date.parse(item.at);
    if (!timeMs) return null;
    var mag = null;
    if (item.mag != null && String(item.mag).trim() !== "") {
      var m = parseFloat(String(item.mag).replace(/[^0-9.]/g, ""));
      if (!isNaN(m)) mag = m;
    }
    var depth = null;
    if (item.cod) {
      var cm = String(item.cod).match(/^\+[0-9.]+\+[0-9.]+([+-][0-9]+)?\//);
      if (cm && cm[1] != null) depth = Math.abs(Number(cm[1])) / 1000;
    }
    var maxiMap = { "1": 10, "2": 20, "3": 30, "4": 40, "5-": 45, "5+": 50, "6-": 55, "6+": 60, "7": 70 };
    var scale = maxiMap[String(item.maxi)] || 0;
    return {
      id: String(item.eid || ("jma-" + timeMs + "-" + item.anm)),
      timeMs: timeMs,
      name: item.anm,
      magnitude: mag,
      depth: depth,
      maxScale: scale,
      tsunami: "",
      points: [],
      source: "jma"
    };
  }
  /* 同じ地震の重複報を除く（発生時刻を分単位に丸めたもの＋震源地名が同じものを1件にする） */
  function dedupeQuakes(list) {
    var seen = {}, out = [];
    list.forEach(function (q) {
      var key = Math.floor(q.timeMs / 60000) + "|" + q.name;
      if (seen[key]) {
        /* 重複は観測点の多い方を残す */
        var prev = seen[key];
        if (q.points.length > prev.points.length) {
          var idx = out.indexOf(prev);
          if (idx >= 0) out[idx] = q;
          seen[key] = q;
        }
        return;
      }
      seen[key] = q;
      out.push(q);
    });
    return out;
  }
  /* P2Pの地震リスト（code 551 のみ）を正規化・重複除去して新しい順に並べる */
  function parseQuakeList(data) {
    if (!Array.isArray(data)) return [];
    var list = [];
    data.forEach(function (item) {
      if (item && item.code === 551) {
        var q = normalizeQuake(item);
        if (q) list.push(q);
      }
    });
    list.sort(function (a, b) { return b.timeMs - a.timeMs; });
    return dedupeQuakes(list);
  }
  /* JMAの地震リストを正規化・重複除去して新しい順に並べる */
  function parseJMAList(data) {
    if (!Array.isArray(data)) return [];
    var list = [];
    data.forEach(function (item) {
      var q = normalizeJMAQuake(item);
      if (q) list.push(q);
    });
    list.sort(function (a, b) { return b.timeMs - a.timeMs; });
    return dedupeQuakes(list);
  }
  /* EEW（code 556）の最新1件を判定する。最近（originTime が現在から3分以内）かつ
     cancelled が false のときだけ「発表中のEEW」とみなす。 */
  function parseEEW(data, nowMs) {
    if (!Array.isArray(data) || !data.length) return null;
    var item = data[0];
    if (!item || item.code !== 556 || item.cancelled) return null;
    var eq = item.earthquake || {};
    var originMs = parseP2PTime(eq.originTime || "");
    if (!originMs) return null;
    if (nowMs - originMs > 3 * 60 * 1000 || originMs > nowMs + 60 * 1000) return null;
    var hyp = eq.hypocenter || {};
    var maxScale = 0;
    (item.areas || []).forEach(function (a) {
      if (a.scaleTo != null && Number(a.scaleTo) > maxScale) maxScale = Number(a.scaleTo);
    });
    var areas = (item.areas || []).map(function (a) { return a.name || ""; }).filter(Boolean);
    return {
      id: "eew-" + originMs + "-" + (hyp.name || ""),
      originMs: originMs,
      name: hyp.name || "震源不明",
      magnitude: (hyp.magnitude != null && hyp.magnitude >= 0) ? Number(hyp.magnitude) : null,
      depth: (hyp.depth != null && hyp.depth >= 0) ? Number(hyp.depth) : null,
      maxScale: maxScale,
      areas: areas
    };
  }

  /* ---------- キャッシュ ---------- */
  function loadCache() {
    try {
      var raw = localStorage.getItem(QUAKE_CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || !Array.isArray(c.quakes)) return null;
      return c;
    } catch (e) { return null; }
  }
  function saveCache(quakes, source) {
    try {
      localStorage.setItem(QUAKE_CACHE_KEY, JSON.stringify({ at: Date.now(), quakes: quakes, source: source }));
    } catch (e) {}
  }
  function loadDismissed() {
    try {
      var raw = localStorage.getItem(DISMISSED_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveDismissed(id) {
    try {
      var arr = loadDismissed();
      if (arr.indexOf(id) < 0) arr.push(id);
      if (arr.length > 20) arr = arr.slice(-20);
      localStorage.setItem(DISMISSED_KEY, JSON.stringify(arr));
    } catch (e) {}
  }

  /* ---------- 取得（P2P→JMAフォールバック） ---------- */
  /* 地震リストを取得する。P2Pが失敗したらJMAのリストを使う。両方失敗したら例外。 */
  function getQuakes() {
    return fetchP2P(P2P_QUAKE_PATH).then(function (data) {
      var list = parseQuakeList(data);
      if (!list.length) throw new Error("P2P quake list empty");
      saveCache(list, "p2p");
      return { quakes: list, source: "p2p" };
    }).catch(function () {
      return fetchJMAList().then(function (data) {
        var list = parseJMAList(data);
        if (!list.length) throw new Error("JMA quake list empty");
        saveCache(list, "jma");
        return { quakes: list, source: "jma" };
      });
    });
  }
  /* EEWを取得する（P2Pのみ。失敗したら null＝発表中のEEWなしとみなす） */
  function getEEW() {
    return fetchP2P(P2P_EEW_PATH).then(function (data) {
      return parseEEW(data, Date.now());
    }).catch(function () { return null; });
  }

  /* ---------- 津波注意報・警報のヘッダー下バナー ---------- */
  /* P2P /v2/jma/tsunami の1件（code 552）を解析する。
     cancelled が true、areas が空、最高グレードが Unknown なら null（非表示）。
     グレード：MajorWarning（大津波警報）=4、Warning（津波警報）=3、
     Watch（津波注意報）=2、Unknown=1（bousai0111.info と同じ）。 */
  function tsunamiGradeRank(g) {
    if (g === "MajorWarning") return 4;
    if (g === "Warning") return 3;
    if (g === "Watch") return 2;
    if (g === "Checking" || g === "Unknown") return 1;
    return 0;
  }
  function parseTsunami(data) {
    if (!Array.isArray(data) || !data.length) return null;
    var item = data[0];
    if (!item || item.code !== 552) return null;
    if (item.cancelled) return null;
    var areas = (item.areas || []).map(function (a) {
      return { name: a.name || "", grade: a.grade || "" };
    }).filter(function (a) { return a.name && a.grade; });
    if (!areas.length) return null;
    var topRank = 0, topGrade = "";
    areas.forEach(function (a) {
      var r = tsunamiGradeRank(a.grade);
      if (r > topRank) { topRank = r; topGrade = a.grade; }
    });
    if (topRank < 2) return null; /* 最高グレードが Unknown なら非表示 */
    var issueMs = 0;
    if (item.issue && item.issue.time) issueMs = parseP2PTime(item.issue.time);
    return {
      id: String(item.id || ("tsunami-" + (issueMs || Date.now()))),
      grade: topGrade,
      gradeRank: topRank,
      areas: areas,
      issueMs: issueMs
    };
  }
  function loadTsunamiCache() {
    try {
      var raw = localStorage.getItem(TSUNAMI_CACHE_KEY);
      if (!raw) return null;
      var c = JSON.parse(raw);
      if (!c || typeof c.at !== "number") return null;
      if (Date.now() - c.at > TSUNAMI_CACHE_MS) return null;
      return c;
    } catch (e) { return null; }
  }
  function saveTsunamiCache(data) {
    try { localStorage.setItem(TSUNAMI_CACHE_KEY, JSON.stringify({ at: Date.now(), data: data })); } catch (e) {}
  }
  /* 津波情報を取得する。1分以内のキャッシュがあればそれを使う。
     取得できたら parseTsunami の結果（津波情報なしなら null）を返す。
     取得に失敗したら例外（フォールバックは呼び出し側で行う）。 */
  function getTsunami() {
    var cached = loadTsunamiCache();
    if (cached) return Promise.resolve(cached.data);
    return fetchP2P(P2P_TSUNAMI_PATH).then(function (data) {
      var t = parseTsunami(data);
      saveTsunamiCache(t);
      return t;
    });
  }
  /* 地震リストの中で津波の心配がある最初の地震の震源地名
     （q.tsunami が None/NonEffective でないもの）。無ければ ""。 */
  function findTsunamiQuakeName(quakes) {
    if (!quakes) return "";
    for (var i = 0; i < quakes.length; i++) {
      var t = quakes[i].tsunami;
      if (t && t !== "None" && t !== "NonEffective") return quakes[i].name || "";
    }
    return "";
  }

  /* ---------- 地震タブの描画 ---------- */
  var tabTimer = null;
  var tabRendering = false;

  function quakeRowHTML(q, isLatest) {
    var big = isBigQuake(q);
    var mag = (q.magnitude != null) ? ("M" + q.magnitude.toFixed(1)) : "M―";
    var depth = (q.depth != null) ? ("深さ" + Math.round(q.depth) + "km") : "深さ―";
    var scale = q.maxScale ? ('<span class="wx-scale ' + scaleClass(q.maxScale) + '">震度' + scaleText(q.maxScale) + "</span>") : '<span class="wx-scale wx-scale-none">震度―</span>';
    var cls = "wx-quake-row" + (big ? " wx-quake-big-row" : "") + (isLatest ? " wx-quake-latest-row" : "");
    return '<li class="' + cls + '" data-id="' + esc(q.id) + '">' +
      '<button type="button" class="wx-quake-row-btn" aria-expanded="false">' +
      '<span class="wx-quake-time">' + esc(fmtJST(q.timeMs)) + "</span>" +
      '<span class="wx-quake-place">' + esc(q.name) + "</span>" +
      '<span class="wx-quake-mag">' + esc(mag) + "</span>" +
      scale +
      "</button>" +
      '<div class="wx-quake-points" hidden></div>' +
      "</li>";
  }
  function pointsHTML(q) {
    if (!q.points || !q.points.length) return '<p class="wx-quake-points-none">観測点の情報がありません。</p>';
    var pts = q.points.slice().sort(function (a, b) { return b.scale - a.scale; });
    var html = '<ul class="wx-quake-points-list">';
    pts.forEach(function (p) {
      html += '<li><span class="wx-quake-point-addr">' + esc(p.addr || p.pref || "") + '</span>' +
        '<span class="wx-scale ' + scaleClass(p.scale) + '">震度' + scaleText(p.scale) + "</span></li>";
    });
    return html + "</ul>";
  }
  function renderQuakeTab(quakes, source, fetchedAtMs, errMsg) {
    var box = $("wx-quake");
    if (!box) return;
    if (errMsg) {
      box.innerHTML = '<p class="wx-note">地震情報を取得できませんでした。気象庁の公式ページで確認してください。</p>' +
        '<p><a href="' + JMA_QUAKE_MAP_URL + '" target="_blank" rel="noopener noreferrer">気象庁 地震情報（地図）</a></p>';
      return;
    }
    if (!quakes || !quakes.length) {
      box.innerHTML = '<p class="empty">地震情報を取得できませんでした。</p>';
      return;
    }
    var latest = quakes[0];
    var big = isBigQuake(latest);
    var mag = (latest.magnitude != null) ? ("M" + latest.magnitude.toFixed(1)) : "M―";
    var depth = (latest.depth != null) ? ("深さ約" + Math.round(latest.depth) + "km") : "深さ―";
    var scale = latest.maxScale ? ('<span class="wx-scale ' + scaleClass(latest.maxScale) + '">震度' + scaleText(latest.maxScale) + "</span>") : '<span class="wx-scale wx-scale-none">震度―</span>';
    var tsunami = tsunamiText(latest.tsunami);
    var html = '<article class="wx-quake-latest' + (big ? " wx-quake-big" : "") + '">' +
      "<h4>最新の地震" + (big ? ' <span class="wx-quake-big-tag">大きな地震</span>' : "") + "</h4>" +
      '<p class="wx-quake-time">' + esc(fmtJSTFull(latest.timeMs)) + "</p>" +
      '<p class="wx-quake-place">' + esc(latest.name) + "</p>" +
      '<p class="wx-quake-meta">' + esc(mag) + "　" + esc(depth) + "　最大震度 " + scale + "</p>" +
      (tsunami ? '<p class="wx-quake-tsunami">' + esc(tsunami) + "</p>" : "") +
      "</article>";
    var list = quakes.slice(0, 30);
    html += '<h4 class="wx-quake-list-hd">過去の地震（最新30件）</h4>' +
      '<ul class="wx-quake-list">' + list.map(function (q, i) { return quakeRowHTML(q, i === 0); }).join("") + "</ul>";
    var srcName = (source === "jma") ? "気象庁" : "P2P地震情報API（api.p2pquake.net）・気象庁";
    html += '<p class="wx-src">出典：<a href="' + JMA_QUAKE_MAP_URL + '" target="_blank" rel="noopener noreferrer">気象庁</a>・' + esc(srcName) +
      "（取得 " + esc(fmtJST(fetchedAtMs)) + "）</p>";
    box.innerHTML = html;
  }
  /* 地震タブを開いたときの描画。1分以内のキャッシュがあれば即描画し、裏で再取得する。 */
  function renderTab() {
    var box = $("wx-quake");
    if (!box) return;
    if (tabRendering) return;
    tabRendering = true;
    var cached = loadCache();
    var fresh = cached && (Date.now() - cached.at < QUAKE_CACHE_MS);
    if (fresh) {
      renderQuakeTab(cached.quakes, cached.source, cached.at, null);
      tabRendering = false;
      startTabTimer();
      /* 裏で再取得して差し替える */
      getQuakes().then(function (r) {
        renderQuakeTab(r.quakes, r.source, Date.now(), null);
      }).catch(function () {});
      return;
    }
    if (cached) renderQuakeTab(cached.quakes, cached.source, cached.at, null);
    else box.innerHTML = '<p class="empty">地震情報を読み込んでいます…</p>';
    getQuakes().then(function (r) {
      renderQuakeTab(r.quakes, r.source, Date.now(), null);
    }).catch(function () {
      if (!cached) renderQuakeTab(null, null, 0, "error");
    }).finally(function () {
      tabRendering = false;
      startTabTimer();
    });
  }
  function startTabTimer() {
    stopTabTimer();
    tabTimer = setInterval(function () {
      /* 地震タブが開いているときだけ60秒ごとに再取得する */
      var panel = $("wx-panel-earthquake");
      if (!panel || panel.hidden) { stopTabTimer(); return; }
      getQuakes().then(function (r) {
        renderQuakeTab(r.quakes, r.source, Date.now(), null);
      }).catch(function () {});
    }, 60 * 1000);
  }
  function stopTabTimer() {
    if (tabTimer) { clearInterval(tabTimer); tabTimer = null; }
  }
  /* 行のクリックで観測点を展開・折りたたみする（イベント委任） */
  function wireTabEvents() {
    var box = $("wx-quake");
    if (!box || box._quakeWired) return;
    box._quakeWired = true;
    box.addEventListener("click", function (e) {
      var btn = e.target.closest ? e.target.closest(".wx-quake-row-btn") : null;
      if (!btn) return;
      var li = btn.closest(".wx-quake-row");
      if (!li) return;
      var pts = li.querySelector(".wx-quake-points");
      if (!pts) return;
      var open = pts.hidden;
      if (open) {
        var cached = loadCache();
        var q = null;
        if (cached) {
          for (var i = 0; i < cached.quakes.length; i++) {
            if (cached.quakes[i].id === li.dataset.id) { q = cached.quakes[i]; break; }
          }
        }
        pts.innerHTML = q ? pointsHTML(q) : '<p class="wx-quake-points-none">観測点の情報がありません。</p>';
      }
      pts.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
    });
    var ref = $("wx-quake-refresh");
    if (ref) ref.addEventListener("click", function () {
      ref.disabled = true;
      ref.textContent = "更新中…";
      getQuakes().then(function (r) {
        renderQuakeTab(r.quakes, r.source, Date.now(), null);
      }).catch(function () {
        renderQuakeTab(null, null, 0, "error");
      }).finally(function () {
        ref.disabled = false;
        ref.textContent = "更新する";
      });
    });
  }

  /* ---------- ヘッダー下バナー ---------- */
  function bannerEl() { return $("quake-banner"); }
  function showEEWBanner(eew) {
    var b = bannerEl();
    if (!b) return;
    var mag = (eew.magnitude != null) ? ("M" + eew.magnitude.toFixed(1)) : "M―";
    var scale = eew.maxScale ? ("予想最大震度" + scaleText(eew.maxScale)) : "予想最大震度―";
    var areas = eew.areas.slice(0, 6).join("・");
    if (eew.areas.length > 6) areas += " ほか";
    b.className = "wx-quake-banner wx-quake-banner-eew";
    b.innerHTML =
      '<div class="wx-quake-banner-in">' +
      '<strong class="wx-quake-banner-title">⚠ 緊急地震速報</strong>' +
      '<span class="wx-quake-banner-txt">' + esc(eew.name) + "　" + esc(mag) + "　" + esc(scale) + "</span>" +
      '<span class="wx-quake-banner-txt">強い揺れに警戒してください。身を守る行動をとってください。</span>' +
      (areas ? '<span class="wx-quake-banner-areas">対象地域：' + esc(areas) + "</span>" : "") +
      '<button type="button" class="wx-quake-banner-x" data-dismiss="eew" aria-label="閉じる">✕</button>' +
      "</div>";
    b.hidden = false;
  }
  function showBigQuakeBanner(q) {
    var b = bannerEl();
    if (!b) return;
    var mag = (q.magnitude != null) ? ("M" + q.magnitude.toFixed(1)) : "M―";
    var scale = q.maxScale ? ("最大震度" + scaleText(q.maxScale)) : "最大震度―";
    b.className = "wx-quake-banner wx-quake-banner-big";
    b.innerHTML =
      '<div class="wx-quake-banner-in">' +
      '<strong class="wx-quake-banner-title">地震情報</strong>' +
      '<span class="wx-quake-banner-txt">' + esc(fmtJSTFull(q.timeMs)) + "　" + esc(q.name) + "　" + esc(mag) + "　" + esc(scale) + "</span>" +
      '<button type="button" class="wx-quake-banner-go" data-goto="earthquake">詳細は「地震」タブで見る</button>' +
      '<button type="button" class="wx-quake-banner-x" data-dismiss="' + esc(q.id) + '" aria-label="閉じる">✕</button>' +
      "</div>";
    b.hidden = false;
  }
  function hideBanner() {
    var b = bannerEl();
    if (b) { b.hidden = true; b.innerHTML = ""; }
  }

  /* ---------- 津波バナーの描画 ---------- */
  function tsunamiBannerEl() { return $("tsunami-banner"); }
  /* 「M月D日 HH:MM」（JST） */
  function fmtJSTMonthDay(ms) {
    if (!ms) return "";
    var d = new Date(ms + 9 * 3600 * 1000);
    return (d.getUTCMonth() + 1) + "月" + d.getUTCDate() + "日 " + pad2(d.getUTCHours()) + ":" + pad2(d.getUTCMinutes());
  }
  /* 対象地域テキスト（最大3件。4件以上なら末尾に「ほか」） */
  function tsunamiAreaText(areas) {
    if (!areas || !areas.length) return "";
    var names = areas.slice(0, 3).map(function (a) { return a.name || ""; }).filter(Boolean);
    if (!names.length) return "";
    return "対象: " + names.join("・") + (areas.length > 3 ? "ほか" : "");
  }
  /* グレードごとの文面（bousai0111.info の _showTsunamiBanner と同じ文面）。
     srcName（震源地名）があれば【】付きで使い、無ければ気象庁発表時刻で代用し【】は付けない
     （震源地名は捏造しない）。 */
  function tsunamiBannerContent(grade, srcName, areas, issueMs) {
    var subj = srcName ? "【" + srcName + "】" : ("気象庁発表（" + fmtJSTMonthDay(issueMs) + "）");
    var areaText = tsunamiAreaText(areas);
    var c = { title: "", desc: "", action: "", cls: "" };
    if (grade === "MajorWarning") {
      c.title = "大津波警報 発令中";
      c.desc = subj + "で大規模な津波が発生または発生の恐れがあります。" + areaText;
      c.action = "▶ 直ちに高台へ避難！絶対に海岸・川に近づかないでください";
      c.cls = "wx-tsunami-major";
    } else if (grade === "Warning") {
      c.title = "津波警報 発令中";
      c.desc = subj + "の影響で津波警報が発令されています。" + areaText;
      c.action = "▶ 今すぐ高台へ避難してください";
      c.cls = "wx-tsunami-warning";
    } else if (grade === "Watch") {
      c.title = "津波注意報 発令中";
      c.desc = subj + "の影響で津波注意報が発令されています。" + areaText;
      c.action = "▶ 海岸・河口付近には近づかないでください";
      c.cls = "wx-tsunami-watch";
    } else { /* Checking */
      c.title = "津波の有無を調査中";
      c.desc = subj + "について津波の有無を調査しています。";
      c.action = "▶ 最新情報を確認し、海岸付近の方は注意してください";
      c.cls = "wx-tsunami-checking";
    }
    return c;
  }
  /* 津波バナーには閉じるボタンを付けない（人命に関わる警報なので発令中は表示し続ける。解除されたら自動で消える） */
  function showTsunamiBanner(grade, srcName, areas, issueMs) {
    var b = tsunamiBannerEl();
    if (!b) return;
    var c = tsunamiBannerContent(grade, srcName, areas, issueMs);
    b.className = "wx-quake-banner wx-tsunami-banner " + c.cls;
    b.innerHTML =
      '<div class="wx-quake-banner-in">' +
      '<strong class="wx-quake-banner-title">' + esc(c.title) + "</strong>" +
      '<span class="wx-quake-banner-txt">' + esc(c.desc) + "</span>" +
      '<span class="wx-quake-banner-txt">' + esc(c.action) + "</span>" +
      "</div>";
    b.hidden = false;
  }
  function hideTsunamiBanner() {
    var b = tsunamiBannerEl();
    if (b) { b.hidden = true; b.innerHTML = ""; }
  }
  /* 津波バナーの表示条件をチェックする。ページ読み込み時と30秒ごとに呼ぶ。
     津波APIが失敗したときは地震リストの domesticTsunami を見る。
     津波APIも地震リストも失敗したら非表示にする（エラー表示はしない）。 */
  function checkTsunamiBanner() {
    var b = tsunamiBannerEl();
    if (!b) return;
    getTsunami().then(function (t) {
      if (!t) { hideTsunamiBanner(); return; } /* APIは取得できたが津波情報なし（解除済み・areas空・Unknown） */
      /* 震源地名は地震リストから補完する */
      var cached = loadCache();
      var useCache = cached && (Date.now() - cached.at < QUAKE_CACHE_MS) && cached.quakes && cached.quakes.length;
      if (useCache) {
        showTsunamiBanner(t.grade, findTsunamiQuakeName(cached.quakes), t.areas, t.issueMs);
        return;
      }
      getQuakes().then(function (r) {
        showTsunamiBanner(t.grade, findTsunamiQuakeName(r.quakes), t.areas, t.issueMs);
      }).catch(function () {
        showTsunamiBanner(t.grade, "", t.areas, t.issueMs);
      });
    }).catch(function () {
      fallbackTsunamiFromQuakes();
    });
  }
  /* フォールバック：地震リストの domesticTsunami から最も深刻なものを探して表示する */
  function fallbackTsunamiFromQuakes() {
    var cached = loadCache();
    var useCache = cached && (Date.now() - cached.at < QUAKE_CACHE_MS) && cached.quakes && cached.quakes.length;
    var p = useCache ? Promise.resolve({ quakes: cached.quakes }) : getQuakes();
    p.then(function (r) {
      var best = null, bestRank = 0;
      (r.quakes || []).forEach(function (q) {
        var t = q.tsunami;
        if (!t || t === "None" || t === "NonEffective") return;
        var rank = tsunamiGradeRank(t);
        if (rank > bestRank) { bestRank = rank; best = q; }
      });
      if (best && bestRank >= 1) {
        showTsunamiBanner(best.tsunami, best.name, [], 0);
      } else {
        hideTsunamiBanner();
      }
    }).catch(function () {
      hideTsunamiBanner();
    });
  }
  /* バナーの表示条件をチェックする。ページ読み込み時と30秒ごとに呼ぶ。 */
  function checkBanner() {
    var b = bannerEl();
    if (!b) return;
    var dismissed = loadDismissed();
    getEEW().then(function (eew) {
      if (eew && dismissed.indexOf(eew.id) < 0) {
        showEEWBanner(eew);
        return;
      }
      var cached = loadCache();
      var useCache = cached && (Date.now() - cached.at < QUAKE_CACHE_MS) && cached.quakes && cached.quakes.length;
      var p = useCache ? Promise.resolve({ quakes: cached.quakes, source: cached.source }) : getQuakes();
      p.then(function (r) {
        var latest = r.quakes && r.quakes[0];
        if (!latest) { hideBanner(); return; }
        var recent = (Date.now() - latest.timeMs) <= 30 * 60 * 1000;
        if (recent && isBigQuake(latest) && dismissed.indexOf(latest.id) < 0) {
          showBigQuakeBanner(latest);
        } else {
          hideBanner();
        }
      }).catch(function () {
        /* 取得に失敗してもバナーは出さない（「地震なし」とは言わない） */
        hideBanner();
      });
    });
  }
  function wireBannerEvents() {
    var b = bannerEl();
    if (!b || b._quakeWired) return;
    b._quakeWired = true;
    b.addEventListener("click", function (e) {
      var x = e.target.closest ? e.target.closest("[data-dismiss]") : null;
      if (x) {
        saveDismissed(x.getAttribute("data-dismiss"));
        hideBanner();
        return;
      }
      var go = e.target.closest ? e.target.closest("[data-goto]") : null;
      if (go) {
        if (typeof location !== "undefined") location.hash = "#weather";
        if (typeof window.DWA_WEATHER !== "undefined" && window.DWA_WEATHER.switchTab) {
          window.DWA_WEATHER.switchTab("earthquake");
        }
      }
    });
  }
  function startBannerTimer() {
    checkBanner();
    checkTsunamiBanner();
    setInterval(function () { checkBanner(); checkTsunamiBanner(); }, 30 * 1000);
  }

  /* ---------- 初期化 ---------- */
  function init() {
    wireTabEvents();
    wireBannerEvents();
    startBannerTimer();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  /* 検証用の公開（表示には影響しません） */
  window.DWA_QUAKE = {
    renderTab: renderTab,
    checkBanner: checkBanner,
    stopTabTimer: stopTabTimer,
    parseQuakeList: parseQuakeList,
    parseJMAList: parseJMAList,
    parseEEW: parseEEW,
    normalizeQuake: normalizeQuake,
    normalizeJMAQuake: normalizeJMAQuake,
    dedupeQuakes: dedupeQuakes,
    scaleText: scaleText,
    scaleClass: scaleClass,
    tsunamiText: tsunamiText,
    isBigQuake: isBigQuake,
    parseP2PTime: parseP2PTime,
    fmtJST: fmtJST,
    getQuakes: getQuakes,
    getEEW: getEEW,
    parseTsunami: parseTsunami,
    checkTsunamiBanner: checkTsunamiBanner,
    getTsunami: getTsunami,
    tsunamiGradeRank: tsunamiGradeRank,
    tsunamiBannerContent: tsunamiBannerContent,
    showTsunamiBanner: showTsunamiBanner,
    hideTsunamiBanner: hideTsunamiBanner,
    findTsunamiQuakeName: findTsunamiQuakeName,
    fmtJSTMonthDay: fmtJSTMonthDay
  };
})();
