/* DWAニュースデスク 天気予報
   気象庁の予報API（https://www.jma.go.jp/bosai/forecast/data/forecast/{予報区コード}.json）を
   閲覧者のブラウザから直接取得して表示します。APIキー不要・無料。
   取得した予報は端末内（localStorage）に時刻付きで保存し、取得に失敗したときは
   保存済みの予報を表示します。30分ごとに自動で再取得します。 */
(function () {
  "use strict";

  /* ---------- 地域定義（気象庁の予報区コード） ---------- */
  var REGIONS = [
    { code: "260000", name: "長岡京", label: "長岡京（京都南部）", wx: "南部", tmp: "京都", wk: "南部", wkTmp: "京都" },
    { code: "130000", name: "東京", label: "東京（東京地方）", wx: "東京地方", tmp: "東京", wk: "東京地方", wkTmp: "東京" },
    { code: "270000", name: "大阪", label: "大阪（大阪府）", wx: "大阪府", tmp: "大阪", wk: "大阪府", wkTmp: "大阪" },
    { code: "230000", name: "名古屋", label: "名古屋（愛知県西部）", wx: "西部", tmp: "名古屋", wk: "愛知県", wkTmp: "名古屋" },
    { code: "016000", name: "札幌", label: "札幌（石狩地方）", wx: "石狩地方", tmp: "札幌", wk: "石狩・空知・後志地方", wkTmp: "札幌" },
    { code: "040000", name: "仙台", label: "仙台（宮城県東部）", wx: "東部", tmp: "仙台", wk: "東部", wkTmp: "仙台" },
    { code: "340000", name: "広島", label: "広島（広島県南部）", wx: "南部", tmp: "広島", wk: "南部", wkTmp: "広島" },
    { code: "400000", name: "福岡", label: "福岡（福岡地方）", wx: "福岡地方", tmp: "福岡", wk: "福岡県", wkTmp: "福岡" },
    { code: "430000", name: "熊本", label: "熊本（熊本地方）", wx: "熊本地方", tmp: "熊本", wk: "熊本県", wkTmp: "熊本" },
    { code: "471000", name: "那覇", label: "那覇（沖縄本島中南部）", wx: "本島中南部", tmp: "那覇", wk: "沖縄本島地方", wkTmp: "那覇" }
  ];
  var DEFAULT_CODE = "260000"; /* 長岡京 */
  var API = "https://www.jma.go.jp/bosai/forecast/data/forecast/";
  var CACHE_PREFIX = "dwa-weather-";
  var REGION_KEY = "dwa-weather-region";
  var REFRESH_MS = 30 * 60 * 1000; /* 30分ごとに自動再取得 */
  var STALE_MS = 10 * 60 * 1000;   /* タブ再表示時は10分以上経っていたら再取得 */

  /* ---------- 天気コード表（気象庁の防災情報ページの天気コード表より。コード → [短い天気文言, 代表天気]） ---------- */
  var WCODE = {
 "100": ["晴", "100"],
 "101": ["晴時々曇", "100"],
 "102": ["晴一時雨", "300"],
 "103": ["晴時々雨", "300"],
 "104": ["晴一時雪", "400"],
 "105": ["晴時々雪", "400"],
 "106": ["晴一時雨か雪", "300"],
 "107": ["晴時々雨か雪", "300"],
 "108": ["晴一時雨か雷雨", "300"],
 "110": ["晴後時々曇", "100"],
 "111": ["晴後曇", "100"],
 "112": ["晴後一時雨", "300"],
 "113": ["晴後時々雨", "300"],
 "114": ["晴後雨", "300"],
 "115": ["晴後一時雪", "400"],
 "116": ["晴後時々雪", "400"],
 "117": ["晴後雪", "400"],
 "118": ["晴後雨か雪", "300"],
 "119": ["晴後雨か雷雨", "300"],
 "120": ["晴朝夕一時雨", "300"],
 "121": ["晴朝の内一時雨", "300"],
 "122": ["晴夕方一時雨", "300"],
 "123": ["晴山沿い雷雨", "100"],
 "124": ["晴山沿い雪", "100"],
 "125": ["晴午後は雷雨", "300"],
 "126": ["晴昼頃から雨", "300"],
 "127": ["晴夕方から雨", "300"],
 "128": ["晴夜は雨", "300"],
 "130": ["朝の内霧後晴", "100"],
 "131": ["晴明け方霧", "100"],
 "132": ["晴朝夕曇", "100"],
 "140": ["晴時々雨で雷を伴う", "300"],
 "160": ["晴一時雪か雨", "400"],
 "170": ["晴時々雪か雨", "400"],
 "181": ["晴後雪か雨", "400"],
 "200": ["曇", "200"],
 "201": ["曇時々晴", "200"],
 "202": ["曇一時雨", "300"],
 "203": ["曇時々雨", "300"],
 "204": ["曇一時雪", "400"],
 "205": ["曇時々雪", "400"],
 "206": ["曇一時雨か雪", "300"],
 "207": ["曇時々雨か雪", "300"],
 "208": ["曇一時雨か雷雨", "300"],
 "209": ["霧", "200"],
 "210": ["曇後時々晴", "200"],
 "211": ["曇後晴", "200"],
 "212": ["曇後一時雨", "300"],
 "213": ["曇後時々雨", "300"],
 "214": ["曇後雨", "300"],
 "215": ["曇後一時雪", "400"],
 "216": ["曇後時々雪", "400"],
 "217": ["曇後雪", "400"],
 "218": ["曇後雨か雪", "300"],
 "219": ["曇後雨か雷雨", "300"],
 "220": ["曇朝夕一時雨", "300"],
 "221": ["曇朝の内一時雨", "300"],
 "222": ["曇夕方一時雨", "300"],
 "223": ["曇日中時々晴", "200"],
 "224": ["曇昼頃から雨", "300"],
 "225": ["曇夕方から雨", "300"],
 "226": ["曇夜は雨", "300"],
 "228": ["曇昼頃から雪", "400"],
 "229": ["曇夕方から雪", "400"],
 "230": ["曇夜は雪", "400"],
 "231": ["曇海上海岸は霧か霧雨", "200"],
 "240": ["曇時々雨で雷を伴う", "300"],
 "250": ["曇時々雪で雷を伴う", "400"],
 "260": ["曇一時雪か雨", "400"],
 "270": ["曇時々雪か雨", "400"],
 "281": ["曇後雪か雨", "400"],
 "300": ["雨", "300"],
 "301": ["雨時々晴", "300"],
 "302": ["雨時々止む", "300"],
 "303": ["雨時々雪", "400"],
 "304": ["雨か雪", "300"],
 "306": ["大雨", "300"],
 "308": ["雨で暴風を伴う", "300"],
 "309": ["雨一時雪", "400"],
 "311": ["雨後晴", "300"],
 "313": ["雨後曇", "300"],
 "314": ["雨後時々雪", "400"],
 "315": ["雨後雪", "400"],
 "316": ["雨か雪後晴", "300"],
 "317": ["雨か雪後曇", "300"],
 "320": ["朝の内雨後晴", "300"],
 "321": ["朝の内雨後曇", "300"],
 "322": ["雨朝晩一時雪", "400"],
 "323": ["雨昼頃から晴", "300"],
 "324": ["雨夕方から晴", "300"],
 "325": ["雨夜は晴", "300"],
 "326": ["雨夕方から雪", "400"],
 "327": ["雨夜は雪", "400"],
 "328": ["雨一時強く降る", "300"],
 "329": ["雨一時みぞれ", "300"],
 "340": ["雪か雨", "400"],
 "350": ["雨で雷を伴う", "300"],
 "361": ["雪か雨後晴", "400"],
 "371": ["雪か雨後曇", "400"],
 "400": ["雪", "400"],
 "401": ["雪時々晴", "400"],
 "402": ["雪時々止む", "400"],
 "403": ["雪時々雨", "400"],
 "405": ["大雪", "400"],
 "406": ["風雪強い", "400"],
 "407": ["暴風雪", "400"],
 "409": ["雪一時雨", "400"],
 "411": ["雪後晴", "400"],
 "413": ["雪後曇", "400"],
 "414": ["雪後雨", "400"],
 "420": ["朝の内雪後晴", "400"],
 "421": ["朝の内雪後曇", "400"],
 "422": ["雪昼頃から雨", "400"],
 "423": ["雪夕方から雨", "400"],
 "425": ["雪一時強く降る", "400"],
 "426": ["雪後みぞれ", "400"],
 "427": ["雪一時みぞれ", "400"],
 "450": ["雪で雷を伴う", "400"],
  };
  var REP_NAME = { "100": "晴れ", "200": "くもり", "300": "雨", "400": "雪" };

  /* ---------- 小物 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function clean(s) { return String(s == null ? "" : s).replace(/　/g, " ").replace(/\s+/g, " ").trim(); }
  function num(v) { if (v === "" || v == null) return null; var n = parseInt(v, 10); return isNaN(n) ? null : n; }
  function dayOf(iso) { var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  var DOW = ["日", "月", "火", "水", "木", "金", "土"];
  function fmtDay(iso) { var d = dayOf(iso); if (!d) return esc(iso); return (d.getMonth() + 1) + "月" + d.getDate() + "日（" + DOW[d.getDay()] + "）"; }
  function fmtDateTime(iso) { var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/); return m ? (+m[2]) + "月" + (+m[3]) + "日 " + m[4] + ":" + m[5] : esc(iso); }
  function fmtClock(ms) { var d = new Date(ms); return d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0"); }

  function codeText(code) {
    var e = WCODE[String(code)];
    if (e) return e[0];
    if (!code) return "";
    return REP_NAME[String(code).charAt(0) + "00"] || "";
  }
  function codeRep(code) {
    var e = WCODE[String(code)];
    if (e) return e[1];
    if (!code) return "200";
    return String(code).charAt(0) + "00";
  }
  function iconFor(code) {
    var t = codeText(code);
    if (t.indexOf("雷") >= 0) return "⛈";
    if (String(code) === "209") return "🌫";
    var r = codeRep(code);
    if (r === "100") return "☀";
    if (r === "300") return "☂";
    if (r === "400") return "❄";
    return "☁";
  }
  function regionByCode(code) {
    for (var i = 0; i < REGIONS.length; i++) if (REGIONS[i].code === code) return REGIONS[i];
    return REGIONS[0];
  }
  function pickArea(areas, name) {
    if (!areas || !areas.length) return null;
    for (var i = 0; i < areas.length; i++) {
      if (areas[i].area && areas[i].area.name === name) return areas[i];
    }
    return areas[0];
  }

  /* ---------- 気象庁APIの生データを表示用の形に整える ---------- */
  function parseForecast(region, json) {
    var d0 = json[0] || {}, d1 = json[1] || {};
    var ts = d0.timeSeries || [], wts = d1.timeSeries || [];
    var wArea = pickArea(ts[0] && ts[0].areas, region.wx);
    var pArea = pickArea(ts[1] && ts[1].areas, region.wx);
    var tArea = pickArea(ts[2] && ts[2].areas, region.tmp);
    var wkArea = pickArea(wts[0] && wts[0].areas, region.wk);
    var wkTmp = pickArea(wts[1] && wts[1].areas, region.wkTmp);

    /* 日別の降水確率（3日予報の6時間ごと降水確率を日ごとに最大値でまとめる） */
    var popsByDate = {};
    if (pArea && ts[1] && ts[1].timeDefines) {
      ts[1].timeDefines.forEach(function (td, i) {
        var p = num(pArea.pops && pArea.pops[i]);
        if (p == null) return;
        var d = String(td).slice(0, 10);
        popsByDate[d] = popsByDate[d] == null ? p : Math.max(popsByDate[d], p);
      });
    }
    /* 日別の最低・最高気温（3日予報は最低・最高の2値。同じ日の2値は小さい方が最低、大きい方が最高） */
    var tempsByDate = {};
    if (tArea && ts[2] && ts[2].timeDefines) {
      ts[2].timeDefines.forEach(function (td, i) {
        var v = num(tArea.temps && tArea.temps[i]);
        if (v == null) return;
        var d = String(td).slice(0, 10);
        var e = tempsByDate[d] || (tempsByDate[d] = { vals: [] });
        e.vals.push({ h: +(String(td).slice(11, 13) || 0), v: v });
      });
      Object.keys(tempsByDate).forEach(function (d) {
        var vals = tempsByDate[d].vals;
        var vs = vals.map(function (x) { return x.v; });
        var e = tempsByDate[d];
        if (vals.length >= 2) { e.min = Math.min.apply(null, vs); e.max = Math.max.apply(null, vs); }
        else if (vals[0].h < 9) { e.min = vals[0].v; }
        else { e.max = vals[0].v; }
        delete e.vals;
      });
    }
    /* 週間予報の日別データ */
    var weekByDate = {};
    if (wkArea && wts[0] && wts[0].timeDefines) {
      wts[0].timeDefines.forEach(function (td, i) {
        var d = String(td).slice(0, 10);
        weekByDate[d] = {
          date: d,
          code: String((wkArea.weatherCodes || [])[i] || ""),
          pop: num((wkArea.pops || [])[i]),
          tmin: num(wkTmp && (wkTmp.tempsMin || [])[i]),
          tmax: num(wkTmp && (wkTmp.tempsMax || [])[i]),
          reliab: String((wkArea.reliabilities || [])[i] || "")
        };
      });
    }
    /* 3日予報カード（今日・明日・明後日。空きは週間予報の値で補う） */
    var days = [];
    var defs = (ts[0] && ts[0].timeDefines) || [];
    var labels = ["今日", "明日", "明後日"];
    defs.forEach(function (td, i) {
      var d = String(td).slice(0, 10);
      var wk = weekByDate[d] || {};
      var tp = tempsByDate[d] || {};
      days.push({
        date: d,
        label: labels[i] || "",
        weather: wArea ? clean((wArea.weathers || [])[i]) : "",
        code: wArea ? String((wArea.weatherCodes || [])[i] || "") : "",
        wind: wArea ? clean((wArea.winds || [])[i]) : "",
        pop: popsByDate[d] != null ? popsByDate[d] : (wk.pop != null ? wk.pop : null),
        tmin: tp.min != null ? tp.min : (wk.tmin != null ? wk.tmin : null),
        tmax: tp.max != null ? tp.max : (wk.tmax != null ? wk.tmax : null)
      });
    });
    /* 週間予報テーブル（7日分。空きは3日予報の値で補う） */
    var week = Object.keys(weekByDate).sort().map(function (d) {
      var w = weekByDate[d];
      var tp = tempsByDate[d] || {};
      return {
        date: d,
        code: w.code,
        pop: w.pop != null ? w.pop : (popsByDate[d] != null ? popsByDate[d] : null),
        tmin: w.tmin != null ? w.tmin : (tp.min != null ? tp.min : null),
        tmax: w.tmax != null ? w.tmax : (tp.max != null ? tp.max : null),
        reliab: w.reliab
      };
    });
    return { region: region.code, report: d0.reportDatetime || "", reportW: d1.reportDatetime || "", days: days, week: week };
  }

  /* ---------- キャッシュ（端末内・localStorage） ---------- */
  function cacheKey(code) { return CACHE_PREFIX + code; }
  function loadCache(code) {
    try {
      var raw = localStorage.getItem(cacheKey(code));
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.data || !o.data.days) return null;
      return o;
    } catch (e) { return null; }
  }
  function saveCache(code, data) {
    try { localStorage.setItem(cacheKey(code), JSON.stringify({ savedAt: Date.now(), data: data })); } catch (e) {}
  }

  /* ---------- 描画 ---------- */
  var current = DEFAULT_CODE;
  var lastFetchAt = 0;
  var started = false;

  function renderRegions() {
    var box = $("wx-regions");
    if (!box) return;
    box.innerHTML = REGIONS.map(function (r) {
      return '<button type="button" role="tab" data-code="' + r.code + '" aria-selected="' + (r.code === current) + '">' + esc(r.name) + "</button>";
    }).join("");
    box.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () { selectRegion(b.dataset.code, true); });
    });
  }
  function renderCards(data) {
    var box = $("wx-cards");
    if (!box) return;
    if (!data || !data.days.length) { box.innerHTML = '<p class="empty">天気予報を表示できません。</p>'; return; }
    box.innerHTML = data.days.map(function (d) {
      var tmin = d.tmin != null ? d.tmin + "℃" : "—";
      var tmax = d.tmax != null ? d.tmax + "℃" : "—";
      var pop = d.pop != null ? d.pop + "%" : "—";
      return '<article class="wx-card">' +
        "<h3>" + esc(d.label) + " <span>" + fmtDay(d.date) + "</span></h3>" +
        '<p class="wx-ico" aria-hidden="true">' + iconFor(d.code) + "</p>" +
        '<p class="wx-w">' + esc(d.weather || codeText(d.code)) + "</p>" +
        "<p class=\"wx-t\">最低 " + tmin + " ／ 最高 " + tmax + "</p>" +
        '<p class="wx-p">降水確率 ' + pop + "</p>" +
        (d.wind ? '<p class="wx-wind">風：' + esc(d.wind) + "</p>" : "") +
        "</article>";
    }).join("");
  }
  function renderWeek(data) {
    var box = $("wx-week");
    if (!box) return;
    if (!data || !data.week.length) { box.innerHTML = '<p class="empty">週間予報を表示できません。</p>'; return; }
    var rows = data.week.map(function (w) {
      var rel = w.reliab ? ' <span class="wx-rel">信頼度' + esc(w.reliab) + "</span>" : "";
      return "<tr><th scope=\"row\">" + fmtDay(w.date) + "</th>" +
        '<td class="wx-ico" aria-hidden="true">' + iconFor(w.code) + "</td>" +
        "<td>" + esc(codeText(w.code)) + rel + "</td>" +
        "<td>" + (w.pop != null ? w.pop + "%" : "—") + "</td>" +
        "<td>" + (w.tmin != null ? w.tmin + "℃" : "—") + "</td>" +
        "<td>" + (w.tmax != null ? w.tmax + "℃" : "—") + "</td></tr>";
    }).join("");
    box.innerHTML = '<table class="wx-tbl"><thead><tr><th scope="col">日付</th><th scope="col">天気</th><th scope="col">予報</th><th scope="col">降水確率</th><th scope="col">最低</th><th scope="col">最高</th></tr></thead><tbody>' + rows + "</tbody></table>";
  }
  function renderAll(data) {
    renderCards(data);
    renderWeek(data);
    var h = $("wx-place");
    if (h) h.textContent = regionByCode(current).label;
  }
  function setMeta(data, fromCache, savedAt) {
    var rep = $("wx-report"), fet = $("wx-fetched"), cch = $("wx-cache");
    if (rep) rep.textContent = data ? "気象庁発表 " + fmtDateTime(data.report || data.reportW || "") : "—";
    if (fet) fet.textContent = savedAt ? "取得 " + fmtClock(savedAt) : "";
    if (cch) cch.hidden = !fromCache;
  }
  function setNote(msg) {
    var n = $("wx-note");
    if (n) n.textContent = msg || "";
  }

  /* ---------- 取得 ---------- */
  function fetchRegion(code) {
    var region = regionByCode(code);
    return fetch(API + code + ".json", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (json) {
      var data = parseForecast(region, json);
      saveCache(code, data);
      lastFetchAt = Date.now();
      if (code === current) {
        renderAll(data);
        setMeta(data, false, lastFetchAt);
        setNote("");
      }
      return data;
    }).catch(function (err) {
      if (code !== current) return null;
      var cached = loadCache(code);
      if (cached) {
        renderAll(cached.data);
        setMeta(cached.data, true, cached.savedAt);
        setNote("最新の予報を取得できませんでした。保存済みの予報を表示しています。");
      } else {
        renderCards(null);
        renderWeek(null);
        setMeta(null, false, 0);
        setNote("天気予報を取得できませんでした。時間をおいて「更新する」を押してください。");
      }
      return null;
    });
  }
  function selectRegion(code, userInitiated) {
    current = code;
    try { localStorage.setItem(REGION_KEY, code); } catch (e) {}
    var box = $("wx-regions");
    if (box) box.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-selected", String(b.dataset.code === code)); });
    var h = $("wx-place");
    if (h) h.textContent = regionByCode(code).label;
    var cached = loadCache(code);
    if (cached) {
      renderAll(cached.data);
      setMeta(cached.data, true, cached.savedAt);
      setNote("");
    } else if (userInitiated) {
      var cards = $("wx-cards");
      if (cards) cards.innerHTML = '<p class="empty">天気予報を読み込んでいます…</p>';
    }
    fetchRegion(code);
  }

  /* ---------- ビュー切替（#weather ⇔ ニュース一覧） ---------- */
  function isWeatherView() { return location.hash === "#weather"; }
  function applyView() {
    var main = $("main"), sec = $("weather"), btn = $("wxbtn");
    var w = isWeatherView();
    if (main) main.hidden = w;
    if (sec) sec.hidden = !w;
    if (btn) {
      btn.setAttribute("aria-pressed", String(w));
      btn.classList.toggle("on", w);
    }
    if (w) {
      /* カテゴリタブの現在位置表示を外す（renderTabs() の後で） */
      setTimeout(function () {
        document.querySelectorAll("#tabs a[aria-current=true]").forEach(function (a) { a.setAttribute("aria-current", "false"); });
      }, 0);
      if (!started) {
        started = true;
        selectRegion(current, false);
        startAutoRefresh();
      }
    }
  }
  function startAutoRefresh() {
    setInterval(function () {
      if (!document.hidden && isWeatherView()) fetchRegion(current);
    }, REFRESH_MS);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && isWeatherView() && Date.now() - lastFetchAt > STALE_MS) fetchRegion(current);
    });
  }

  /* ---------- 初期化 ---------- */
  function init() {
    try {
      var saved = localStorage.getItem(REGION_KEY);
      if (saved && regionByCode(saved).code === saved) current = saved;
    } catch (e) {}
    renderRegions();
    var btn = $("wxbtn");
    if (btn) btn.addEventListener("click", function () {
      if (isWeatherView()) { fetchRegion(current); window.scrollTo({ top: 0 }); }
      else location.hash = "#weather";
    });
    var ref = $("wx-refresh");
    if (ref) ref.addEventListener("click", function () {
      ref.disabled = true;
      ref.textContent = "更新中…";
      fetchRegion(current).finally(function () {
        ref.disabled = false;
        ref.textContent = "更新する";
      });
    });
    var q = $("q");
    if (q) q.addEventListener("input", function () {
      if (isWeatherView()) location.hash = "#all";
    });
    window.addEventListener("hashchange", applyView);
    applyView();
  }

  /* ページ読込直後に #weather なら、ニュース一覧を隠して天気ビューにする（ちらつき防止） */
  if (typeof location !== "undefined" && location.hash === "#weather") {
    var m0 = document.getElementById("main");
    var w0 = document.getElementById("weather");
    if (m0) m0.hidden = true;
    if (w0) w0.hidden = false;
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();

  /* 検証用の公開（表示には影響しません） */
  window.DWA_WEATHER = { parseForecast: parseForecast, codeText: codeText, iconFor: iconFor, REGIONS: REGIONS, fetchRegion: fetchRegion, selectRegion: selectRegion, renderCards: renderCards, renderWeek: renderWeek, renderAll: renderAll };
})();
