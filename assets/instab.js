/* DWAニュースデスク 寒気・大気の状態の監視（DWA判定の目安）
   データ：
   - 地上の気温：気象庁アメダスの最新観測（https://www.jma.go.jp/bosai/amedas/data/map/...json）
   - 上空の気温・露点：気象庁の数値予報モデル（Open-Meteo 経由、models=jma_seamless）
   判定（気象庁の発表ではなく、DWAが数値から判断した目安）：
   - 上空の寒気：上空約5500m（500hPa）の気温が季節ごとの目安以下
   - 地上の高温：地上の気温が18℃以上（20℃近く）
   - 大気不安定：地上と500hPaの気温差が40℃以上、またはショワルター安定指数（SSI）が0以下
     （気温差45℃以上またはSSIが-3以下で「非常に不安定」）
   ページを開いている間、1時間ごとに再判定する。結果は端末内に60分保存する。 */
(function () {
  "use strict";
  var PTS = [
    ["札幌", "14163", 43.06, 141.33], ["仙台", "34392", 38.26, 140.90], ["新潟", "54232", 37.91, 139.05],
    ["東京", "44132", 35.69, 139.75], ["静岡", "50331", 34.98, 138.40], ["名古屋", "51106", 35.17, 136.97],
    ["金沢", "56227", 36.59, 136.63], ["京都", "61286", 35.01, 135.73], ["大阪", "62078", 34.68, 135.52],
    ["岡山", "66408", 34.66, 133.92], ["広島", "67437", 34.40, 132.46], ["高松", "72086", 34.32, 134.05],
    ["福岡", "82182", 33.58, 130.38], ["熊本", "86141", 32.81, 130.71], ["鹿児島", "88317", 31.55, 130.55],
    ["那覇", "91197", 26.21, 127.69]
  ];
  var KEY = "dwa-instab", TTL = 60 * 60 * 1000;
  var OM = "https://api.open-meteo.com/v1/forecast?models=jma_seamless&timezone=Asia%2FTokyo&forecast_days=2" +
    "&hourly=temperature_2m,temperature_850hPa,dew_point_850hPa,temperature_700hPa,dew_point_700hPa,temperature_500hPa" +
    "&latitude=" + PTS.map(function (p) { return p[2]; }).join(",") + "&longitude=" + PTS.map(function (p) { return p[3]; }).join(",");
  var AM = "https://www.jma.go.jp/bosai/amedas/data/";

  /* 季節ごとの「上空の寒気」の目安（500hPa、℃）。月→しきい値 */
  var COLD = { 1: -30, 2: -30, 3: -27, 4: -21, 5: -15, 6: -9, 7: -6, 8: -6, 9: -9, 10: -15, 11: -24, 12: -27 };

  /* ショワルター安定指数：850hPaの空気を持ち上げたときの500hPaでの気温差 */
  function ssi(t850, td850, t500) {
    if (t850 == null || td850 == null || t500 == null) return null;
    var Rd = 287.04, cp = 1005.7, Lv = 2.501e6, eps = 0.622;
    var T = t850 + 273.15, Td = Math.min(td850, t850) + 273.15;
    var Tl = 1 / (1 / (Td - 56) + Math.log(T / Td) / 800) + 56;
    var pl = 850 * Math.pow(Tl / T, cp / Rd);
    var Tp;
    if (pl <= 500) Tp = T * Math.pow(500 / 850, Rd / cp);
    else {
      Tp = Tl;
      for (var p = pl; p > 500; p -= 2) {
        var dp = Math.min(2, p - 500);
        var es = 6.112 * Math.exp(17.67 * (Tp - 273.15) / (Tp - 29.65));
        var rs = eps * es / (p - es);
        var dTdp = (Rd * Tp + Lv * rs) / (cp + (Lv * Lv * rs * eps) / (Rd * Tp * Tp)) / p;
        Tp -= dTdp * dp;
      }
    }
    return Math.round((t500 - (Tp - 273.15)) * 10) / 10;
  }
  function judge(sfc, t850, td850, t500, month) {
    var s = ssi(t850, td850, t500);
    var diff = (sfc != null && t500 != null) ? Math.round((sfc - t500) * 10) / 10 : null;
    var cold = t500 != null && t500 <= COLD[month];
    var warm = sfc != null && sfc >= 18;
    var lv = 0;
    if ((diff != null && diff >= 45) || (s != null && s <= -3)) lv = 2;
    else if ((diff != null && diff >= 40) || (s != null && s <= 0)) lv = 1;
    return { ssi: s, diff: diff, cold: cold, warm: warm, lv: lv };
  }
  window.DWA_INSTAB_JUDGE = judge; window.DWA_INSTAB_SSI = ssi;

  function pad(n) { return String(n).padStart(2, "0"); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function f1(v) { return v == null ? "—" : (Math.round(v * 10) / 10).toFixed(1); }

  function fetchAll() {
    var om = fetch(OM, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("om " + r.status); return r.json(); });
    var am = fetch(AM + "latest_time.txt", { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
      var m = t.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      if (!m) throw new Error("amedas time");
      return fetch(AM + "map/" + m[1] + m[2] + m[3] + m[4] + m[5] + "00.json", { cache: "no-store" }).then(function (r) { return r.json(); })
        .then(function (j) { return { time: m[4] + ":" + m[5], data: j }; });
    }).catch(function () { return null; });
    return Promise.all([om, am]).then(function (res) {
      var om = Array.isArray(res[0]) ? res[0] : [res[0]], am = res[1];
      var now = new Date(), month = now.getMonth() + 1;
      var hourKey = now.getFullYear() + "-" + pad(month) + "-" + pad(now.getDate()) + "T" + pad(now.getHours()) + ":00";
      var rows = PTS.map(function (p, i) {
        var h = (om[i] || {}).hourly || {}, t = h.time || [];
        var k = t.indexOf(hourKey); if (k < 0) k = 0;
        var obs = am && am.data[p[1]] && am.data[p[1]].temp ? am.data[p[1]].temp[0] : null;
        var model = h.temperature_2m ? h.temperature_2m[k] : null;
        var sfc = obs != null ? obs : model;
        var j = judge(sfc, h.temperature_850hPa && h.temperature_850hPa[k], h.dew_point_850hPa && h.dew_point_850hPa[k], h.temperature_500hPa && h.temperature_500hPa[k], month);
        /* 今後12時間で最も不安定になる時刻（モデルの地上気温で判定） */
        var peak = { lv: 0, diff: null, at: "" };
        for (var x = k + 1; x <= k + 12 && x < t.length; x++) {
          var jj = judge(h.temperature_2m[x], h.temperature_850hPa[x], h.dew_point_850hPa[x], h.temperature_500hPa[x], month);
          if (jj.lv > peak.lv || (jj.lv === peak.lv && jj.diff > (peak.diff || -99))) peak = { lv: jj.lv, diff: jj.diff, at: t[x].slice(11, 16) };
        }
        return { name: p[0], sfc: sfc, obs: obs != null, t850: h.temperature_850hPa ? h.temperature_850hPa[k] : null,
          t500: h.temperature_500hPa ? h.temperature_500hPa[k] : null, ssi: j.ssi, diff: j.diff, cold: j.cold, warm: j.warm, lv: j.lv, peak: peak };
      });
      return { at: Date.now(), amedas: am ? am.time : null, month: month, rows: rows };
    });
  }
  function load() {
    try { var c = JSON.parse(localStorage.getItem(KEY) || "null"); if (c && Date.now() - c.at < TTL) return Promise.resolve(c); } catch (e) {}
    return fetchAll().then(function (d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} return d; });
  }

  function names(rows, f) { return rows.filter(f).map(function (r) { return r.name; }); }
  function list(a) { return a.length <= 4 ? a.join("・") : a.slice(0, 4).join("・") + "ほか" + (a.length - 4) + "地点"; }
  function summary(d) {
    var r = d.rows, v = names(r, function (x) { return x.lv >= 2; }), u = names(r, function (x) { return x.lv === 1; });
    var c = names(r, function (x) { return x.cold; }), w = names(r, function (x) { return x.warm; });
    var cw = names(r, function (x) { return x.cold && x.warm; });
    var pk = names(r, function (x) { return x.lv === 0 && x.peak.lv >= 1; });
    if (v.length) return { cls: "lv2", text: "⚡ 大気の状態が非常に不安定（目安）　" + list(v) + (u.length ? "／不安定：" + list(u) : "") };
    if (u.length) return { cls: "lv1", text: "⚡ 大気の状態が不安定（目安）　" + list(u) };
    if (cw.length) return { cls: "lv1", text: "❄ 上空に寒気・地上は高温　" + list(cw) + "（急な雷雨に注意）" };
    if (pk.length) return { cls: "cold", text: "⏱ 今後12時間で不安定になる見込み（目安）　" + list(pk) };
    if (c.length) return { cls: "cold", text: "❄ 上空に寒気が流れ込んでいます（目安）　" + list(c) };
    return { cls: "none", text: "大気の状態：主な地点で大きな不安定は見られません（目安）" };
  }

  function renderChip(d) {
    var ws = document.getElementById("warn-status"); if (!ws) return;
    var el = document.getElementById("instab-status");
    if (!el) {
      el = document.createElement("button"); el.type = "button"; el.id = "instab-status";
      ws.insertAdjacentElement("afterend", el);
      el.addEventListener("click", openPanel);
    }
    if (!d) { el.className = "wx-warn-status is-chip is-none"; el.textContent = "大気の状態（寒気・不安定）の確認ができません"; return; }
    var s = summary(d);
    el.className = "wx-warn-status is-chip is-" + s.cls;
    el.textContent = s.text;
    el.title = "DWAが気象庁のアメダスと数値予報から判断した目安です。タップで詳しく";
  }
  function renderPanel(d) {
    var sec = document.getElementById("weather"); if (!sec) return;
    var box = document.getElementById("instab-panel");
    if (!box) {
      box = document.createElement("div"); box.id = "instab-panel"; box.className = "is-panel";
      var hd = sec.querySelector(".wx-hd"); if (hd) hd.insertAdjacentElement("afterend", box); else sec.prepend(box);
    }
    if (!d) { box.innerHTML = '<h3>寒気・大気の状態の監視</h3><p class="is-note">データを取得できませんでした。しばらくしてから再読み込みしてください。</p>'; return; }
    var s = summary(d), th = COLD[d.month];
    var rows = d.rows.map(function (r) {
      var tags = [];
      if (r.lv >= 2) tags.push('<span class="is-tag is-t2">非常に不安定</span>');
      else if (r.lv === 1) tags.push('<span class="is-tag is-t1">不安定</span>');
      if (r.cold) tags.push('<span class="is-tag is-tc">寒気</span>');
      if (r.warm) tags.push('<span class="is-tag is-tw">地上高温</span>');
      if (r.lv === 0 && r.peak.lv >= 1) tags.push('<span class="is-tag is-tp">' + esc(r.peak.at) + 'ごろ' + (r.peak.lv >= 2 ? "非常に不安定" : "不安定") + '</span>');
      if (!tags.length) tags.push('<span class="is-tag">—</span>');
      return "<tr><th>" + esc(r.name) + "</th><td>" + f1(r.sfc) + (r.obs ? "" : "<small>*</small>") + "</td><td>" + f1(r.t850) + "</td><td" + (r.cold ? ' class="is-c"' : "") + ">" + f1(r.t500) +
        "</td><td" + (r.diff >= 40 ? ' class="is-u"' : "") + ">" + f1(r.diff) + "</td><td" + (r.ssi != null && r.ssi <= 0 ? ' class="is-u"' : "") + ">" + f1(r.ssi) + "</td><td>" + tags.join(" ") + "</td></tr>";
    }).join("");
    var t = new Date(d.at);
    box.innerHTML = '<h3>寒気・大気の状態の監視 <small>DWA判定の目安</small></h3>' +
      '<p class="is-sum is-' + s.cls + '">' + esc(s.text) + '</p>' +
      '<div class="is-scroll"><table class="is-tbl"><thead><tr><th>地点</th><th>地上(℃)</th><th>上空1500m<br><small>850hPa</small></th><th>上空5500m<br><small>500hPa</small></th><th>気温差</th><th>SSI</th><th>判定</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="is-note">判定時刻 ' + t.getHours() + ":" + pad(t.getMinutes()) + '（1時間ごとに更新）。地上はアメダス' + (d.amedas ? d.amedas + "時点" : "") + 'の観測値（*はモデル値）、上空は気象庁の数値予報モデル（Open-Meteo経由）。' +
      '目安：上空5500mが' + th + '℃以下で「寒気」、地上18℃以上で「地上高温」、地上と上空5500mの気温差40℃以上またはSSIが0以下で「不安定」（45℃以上・-3以下で「非常に不安定」）。' +
      '気象庁の発表ではありません。雷注意報・気象情報は<a href="#weather" data-goto-warn>警報・注意報</a>と<a href="https://www.jma.go.jp/bosai/nowc/" target="_blank" rel="noopener">雷ナウキャスト</a>で確認してください。</p>';
    var g = box.querySelector("[data-goto-warn]");
    if (g) g.addEventListener("click", function (e) { e.preventDefault(); var b = document.querySelector('#wx-tabs [data-tab="warning"]'); if (b) b.click(); });
  }
  function openPanel() {
    location.hash = "#weather";
    var sec = document.getElementById("weather"); if (sec) sec.hidden = false;
    setTimeout(function () { var p = document.getElementById("instab-panel"); if (p) p.scrollIntoView({ block: "start" }); }, 150);
  }
  function run() {
    load().then(function (d) { renderChip(d); renderPanel(d); }).catch(function () { renderChip(null); renderPanel(null); });
  }
  function start() { run(); setInterval(function () { try { localStorage.removeItem(KEY); } catch (e) {} run(); }, TTL); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
