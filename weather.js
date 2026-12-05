/* DWAニュースデスク 天気予報
   気象庁の予報API（https://www.jma.go.jp/bosai/forecast/data/forecast/{予報区コード}.json）を
   閲覧者のブラウザから直接取得して表示します。APIキー不要・無料。
   取得した予報は端末内（localStorage）に時刻付きで保存し、取得に失敗したときは
   保存済みの予報を表示します。30分ごとに自動で再取得します。
   タブ：地域の天気（10地域）／全国（16都市）／登録地点（最大3か所・localStorage）／
   世界（Open-Meteo 10都市）／警報・注意報（気象庁の警報API）。 */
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

  /* ---------- 全国グリッド用の追加都市（既存10地域＋6都市＝16都市） ---------- */
  var NAT_EXTRA = [
    { code: "150000", name: "新潟", wx: "下越", tmp: "新潟" },
    { code: "170000", name: "金沢", wx: "加賀", tmp: "金沢" },
    { code: "220000", name: "静岡", wx: "中部", tmp: "静岡" },
    { code: "330000", name: "岡山", wx: "南部", tmp: "岡山" },
    { code: "370000", name: "高松", wx: "香川県", tmp: "高松" },
    { code: "460100", name: "鹿児島", wx: "薩摩地方", tmp: "鹿児島" }
  ];
  var NATIONAL = REGIONS.concat(NAT_EXTRA);
  /* ---------- 地点登録（area.json） ---------- */
  var AREA_API = "https://www.jma.go.jp/bosai/common/const/area.json";
  var AREA_KEY = "dwa-weather-area";
  var PLACES_KEY = "dwa-weather-places";
  var MAX_PLACES = 3;
  /* ---------- 警報・注意報 ---------- */
  var WARN_API = "https://www.jma.go.jp/bosai/warning/data/warning/";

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

  /* ---------- 世界の天気（Open-Meteo。無料・キー不要・CORS許可） ---------- */
  var WORLD_CITIES = [
    { id: "london", name: "ロンドン", lat: 51.5074, lon: -0.1278, tz: "Europe/London" },
    { id: "paris", name: "パリ", lat: 48.8566, lon: 2.3522, tz: "Europe/Paris" },
    { id: "newyork", name: "ニューヨーク", lat: 40.7128, lon: -74.0060, tz: "America/New_York" },
    { id: "losangeles", name: "ロサンゼルス", lat: 34.0522, lon: -118.2437, tz: "America/Los_Angeles" },
    { id: "beijing", name: "北京", lat: 39.9042, lon: 116.4074, tz: "Asia/Shanghai" },
    { id: "shanghai", name: "上海", lat: 31.2304, lon: 121.4737, tz: "Asia/Shanghai" },
    { id: "seoul", name: "ソウル", lat: 37.5665, lon: 126.9780, tz: "Asia/Seoul" },
    { id: "singapore", name: "シンガポール", lat: 1.3521, lon: 103.8198, tz: "Asia/Singapore" },
    { id: "sydney", name: "シドニー", lat: -33.8688, lon: 151.2093, tz: "Australia/Sydney" },
    { id: "honolulu", name: "ホノルル", lat: 21.3069, lon: -157.8583, tz: "Pacific/Honolulu" }
  ];
  var WORLD_CACHE_PREFIX = "dwa-world-";
  var WORLD_TTL = 30 * 60 * 1000; /* 30分キャッシュ */
  /* WMO天気コード → [日本語, 代表天気]（代表天気は既存の考え方と同じ：100晴・200曇・300雨・400雪） */
  var WMO = {
    "0": ["快晴", "100"], "1": ["晴れ", "100"], "2": ["部分的に曇り", "200"], "3": ["曇り", "200"],
    "45": ["霧", "200"], "48": ["霧", "200"],
    "51": ["霧雨", "300"], "53": ["霧雨", "300"], "55": ["霧雨", "300"],
    "56": ["凍結霧雨", "300"], "57": ["凍結霧雨", "300"],
    "61": ["雨", "300"], "63": ["雨", "300"], "65": ["雨", "300"],
    "66": ["凍雨", "300"], "67": ["凍雨", "300"],
    "71": ["雪", "400"], "73": ["雪", "400"], "75": ["雪", "400"],
    "77": ["雪粒", "400"],
    "80": ["にわか雨", "300"], "81": ["にわか雨", "300"], "82": ["にわか雨", "300"],
    "85": ["にわか雪", "400"], "86": ["にわか雪", "400"],
    "95": ["雷雨", "300"], "96": ["雹を伴う雷雨", "300"], "99": ["雹を伴う雷雨", "300"]
  };
  /* ---------- 警報・注意報の種別コード表（気象庁マニュアル別表3。特別警報と注意報の取り違え厳禁） ---------- */
  var WARN_INFO = {
    /* 特別警報（赤で強調） */
    "32": { name: "暴風雪特別警報", level: "special" },
    "33": { name: "大雨特別警報", level: "special" },
    "35": { name: "暴風特別警報", level: "special" },
    "36": { name: "大雪特別警報", level: "special" },
    "37": { name: "波浪特別警報", level: "special" },
    "38": { name: "高潮特別警報", level: "special" },
    "39": { name: "土砂災害特別警報", level: "special" },
    /* 危険警報（レベル4） */
    "43": { name: "大雨危険警報", level: "danger" },
    "48": { name: "高潮危険警報", level: "danger" },
    "49": { name: "土砂災害危険警報", level: "danger" },
    /* 警報（レベル3） */
    "02": { name: "暴風雪警報", level: "warning" },
    "03": { name: "大雨警報", level: "warning" },
    "04": { name: "洪水警報", level: "warning" },
    "05": { name: "暴風警報", level: "warning" },
    "06": { name: "大雪警報", level: "warning" },
    "07": { name: "波浪警報", level: "warning" },
    "08": { name: "高潮警報", level: "warning" },
    "09": { name: "土砂災害警報", level: "warning" },
    /* 注意報（レベル2） */
    "10": { name: "大雨注意報", level: "advisory" },
    "12": { name: "大雪注意報", level: "advisory" },
    "13": { name: "風雪注意報", level: "advisory" },
    "14": { name: "雷注意報", level: "advisory" },
    "15": { name: "強風注意報", level: "advisory" },
    "16": { name: "波浪注意報", level: "advisory" },
    "17": { name: "融雪注意報", level: "advisory" },
    "18": { name: "洪水注意報", level: "advisory" },
    "19": { name: "高潮注意報", level: "advisory" },
    "20": { name: "濃霧注意報", level: "advisory" },
    "21": { name: "乾燥注意報", level: "advisory" },
    "22": { name: "なだれ注意報", level: "advisory" },
    "23": { name: "低温注意報", level: "advisory" },
    "24": { name: "霜注意報", level: "advisory" },
    "25": { name: "着氷注意報", level: "advisory" },
    "26": { name: "着雪注意報", level: "advisory" },
    "27": { name: "その他の注意報", level: "advisory" },
    "29": { name: "土砂災害注意報", level: "advisory" }
  };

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
    /* ラベルは位置ではなく実際の日付で決める（深夜〜早朝は前日夕方の予報が最新のため、位置だけだと「今日」が前日になる） */
    var _now = new Date();
    var _today = _now.getFullYear() + "-" + String(_now.getMonth() + 1).padStart(2, "0") + "-" + String(_now.getDate()).padStart(2, "0");
    var _todayD = dayOf(_today);
    function dayLabel(d) {
      var dd = dayOf(d);
      if (!dd || !_todayD) return "";
      var diff = Math.round((dd - _todayD) / 86400000);
      return diff === 0 ? "今日" : diff === 1 ? "明日" : diff === 2 ? "明後日" : "";
    }
    defs.forEach(function (td, i) {
      var d = String(td).slice(0, 10);
      var wk = weekByDate[d] || {};
      var tp = tempsByDate[d] || {};
      days.push({
        date: d,
        label: dayLabel(d),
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

  /* ---------- 汎用取得（全国・登録地点用。地域ビューには触れない） ---------- */
  function getForecast(code, region) {
    return fetch(API + code + ".json", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (json) {
      var data = parseForecast(region, json);
      saveCache(code, data);
      return data;
    }).catch(function () {
      var cached = loadCache(code);
      return cached ? cached.data : null;
    });
  }
  /* 3日予報のうち「今日」の1日分（日付ベースのラベルが「今日」のもの。無ければ先頭） */
  function todayDay(data) {
    if (!data || !data.days || !data.days.length) return null;
    for (var i = 0; i < data.days.length; i++) if (data.days[i].label === "今日") return data.days[i];
    return data.days[0];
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


  /* ---------- タブ（地域の天気／全国／登録地点／世界／警報・注意報） ---------- */
  var TABS = ["region", "national", "places", "world", "warning"];
  var currentTab = "region";
  var tabLoadedAt = {};
  var TAB_STALE_MS = 10 * 60 * 1000; /* タブ再表示時は10分以上経っていたら再取得 */

  function switchTab(name, force) {
    if (TABS.indexOf(name) < 0) name = "region";
    currentTab = name;
    var bar = $("wx-tabs");
    if (bar) bar.querySelectorAll("button").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.tab === name));
    });
    TABS.forEach(function (t) {
      var p = $("wx-panel-" + t);
      if (p) p.hidden = (t !== name);
    });
    if (force || !tabLoadedAt[name] || Date.now() - tabLoadedAt[name] > TAB_STALE_MS) {
      tabLoadedAt[name] = Date.now();
      if (name === "national") renderNational();
      else if (name === "places") renderPlaces();
      else if (name === "world") renderWorld();
      else if (name === "warning") renderWarnings();
    }
  }
  function refreshCurrentTab() {
    if (!isWeatherView()) return;
    if (currentTab === "region") { fetchRegion(current); return; }
    tabLoadedAt[currentTab] = Date.now();
    if (currentTab === "national") renderNational();
    else if (currentTab === "places") renderPlaces();
    else if (currentTab === "world") renderWorld();
    else if (currentTab === "warning") renderWarnings();
  }

  /* ---------- 全国（16都市の今日の天気） ---------- */
  function renderNational() {
    var box = $("wx-nat-grid");
    if (!box) return;
    box.innerHTML = NATIONAL.map(function (r) {
      return '<article class="wx-nat-cell" data-code="' + r.code + '"><h3>' + esc(r.name) + '</h3><p class="empty">読み込み中…</p></article>';
    }).join("");
    NATIONAL.forEach(function (r) {
      var cached = loadCache(r.code);
      if (cached) updateNatCell(r, cached.data);
      getForecast(r.code, r).then(function (data) {
        if (data) updateNatCell(r, data);
        else if (!cached) natCellError(r);
      });
    });
  }
  function updateNatCell(r, data) {
    var cell = document.querySelector('.wx-nat-cell[data-code="' + r.code + '"]');
    if (!cell) return;
    var d = todayDay(data);
    if (!d) { natCellError(r); return; }
    var tmin = d.tmin != null ? d.tmin + "℃" : "—";
    var tmax = d.tmax != null ? d.tmax + "℃" : "—";
    var pop = d.pop != null ? d.pop + "%" : "—";
    cell.innerHTML = "<h3>" + esc(r.name) + "</h3>" +
      '<p class="wx-ico" aria-hidden="true">' + iconFor(d.code) + "</p>" +
      '<p class="wx-w">' + esc(d.weather || codeText(d.code)) + "</p>" +
      "<p class=\"wx-t\">最低 " + tmin + " ／ 最高 " + tmax + "</p>" +
      '<p class="wx-p">降水確率 ' + pop + "</p>" +
      '<p class="wx-nat-date">' + fmtDay(d.date) + "</p>";
  }
  function natCellError(r) {
    var cell = document.querySelector('.wx-nat-cell[data-code="' + r.code + '"]');
    if (cell) cell.innerHTML = "<h3>" + esc(r.name) + "</h3><p class=\"empty\">取得できませんでした</p>";
  }

  /* ---------- area.json（都道府県・市区町村の親子関係） ---------- */
  var areaData = null;
  var areaPromise = null;
  function loadArea() {
    if (areaData) return Promise.resolve(areaData);
    if (areaPromise) return areaPromise;
    try {
      var raw = localStorage.getItem(AREA_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && o.data && o.data.offices && o.data.class20s) { areaData = o.data; return Promise.resolve(areaData); }
      }
    } catch (e) {}
    areaPromise = fetch(AREA_API, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (json) {
      areaData = json;
      try { localStorage.setItem(AREA_KEY, JSON.stringify({ savedAt: Date.now(), data: json })); } catch (e) {}
      return json;
    }).catch(function (err) {
      areaPromise = null;
      throw err;
    });
    return areaPromise;
  }
  function municipalitiesOf(officeCode, area) {
    var off = area.offices[officeCode];
    if (!off) return [];
    var list = [];
    (off.children || []).forEach(function (c10) {
      var c10v = area.class10s[c10]; if (!c10v) return;
      (c10v.children || []).forEach(function (c15) {
        var c15v = area.class15s[c15]; if (!c15v) return;
        (c15v.children || []).forEach(function (c20) {
          var c20v = area.class20s[c20];
          if (c20v) list.push({ code: c20, name: c20v.name });
        });
      });
    });
    list.sort(function (a, b) { return a.name.localeCompare(b.name, "ja"); });
    return list;
  }
  /* class20 → 予報の解決（class20→class15→class10→office） */
  function resolvePlace(c20, area) {
    var c20v = area.class20s[c20]; if (!c20v) return null;
    var c15v = area.class15s[c20v.parent]; if (!c15v) return null;
    var c10v = area.class10s[c15v.parent]; if (!c10v) return null;
    var office = c10v.parent;
    var offName = (area.offices[office] || {}).name || "";
    return {
      c20: c20, name: c20v.name, office: office, officeName: offName,
      code: office, wx: c10v.name, tmp: c20v.name, wk: c10v.name, wkTmp: c20v.name
    };
  }

  /* ---------- 登録地点（localStorage に常に記録。最大3か所） ---------- */
  function loadPlaces() {
    try {
      var raw = localStorage.getItem(PLACES_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function savePlaces(list) {
    try { localStorage.setItem(PLACES_KEY, JSON.stringify(list)); } catch (e) {}
  }
  var placeFormInit = false;
  function renderPlaces() {
    var listBox = $("wx-places-list");
    var places = loadPlaces();
    var count = $("wx-place-count");
    if (count) count.textContent = "登録済み " + places.length + " / " + MAX_PLACES + "か所";
    var atLimit = places.length >= MAX_PLACES;
    var pref = $("wx-pref"), city = $("wx-city"), add = $("wx-add-place");
    if (pref) pref.disabled = atLimit;
    if (city) city.disabled = atLimit;
    if (add) add.disabled = atLimit;
    var note = $("wx-place-note");
    if (note && atLimit) note.textContent = "3か所まで登録できます。登録済みの地点を削除すると新たに登録できます。";
    if (!atLimit) {
      if (areaData) fillPlaceForm();
      else {
        if (pref) { pref.innerHTML = "<option>地域データを読み込んでいます…</option>"; pref.disabled = true; }
        loadArea().then(function () {
          fillPlaceForm();
          if (pref) pref.disabled = false;
        }).catch(function () {
          if (note) note.textContent = "地域データを取得できませんでした。上の「地域の天気」のボタンから選んでください。";
        });
      }
    }
    if (!listBox) return;
    if (!places.length) {
      listBox.innerHTML = '<p class="empty">まだ地点が登録されていません。上のフォームから自分の市区町村を登録してください。</p>';
      return;
    }
    listBox.innerHTML = places.map(function (p) {
      return '<article class="wx-place-card" data-c20="' + esc(p.c20) + '">' +
        "<h3>" + esc(p.name) + ' <span>' + esc(p.officeName) + "</span></h3>" +
        '<div class="wx-place-body"><p class="empty">天気予報を読み込んでいます…</p></div>' +
        '<button type="button" class="wx-del" data-c20="' + esc(p.c20) + '">削除</button>' +
        "</article>";
    }).join("");
    listBox.querySelectorAll(".wx-del").forEach(function (b) {
      b.addEventListener("click", function () { removePlace(b.dataset.c20); });
    });
    places.forEach(function (p) {
      getForecast(p.code, p).then(function (data) {
        var card = listBox.querySelector('.wx-place-card[data-c20="' + p.c20 + '"]');
        if (!card) return;
        var body = card.querySelector(".wx-place-body");
        if (!body) return;
        if (!data) { body.innerHTML = '<p class="empty">予報を取得できませんでした。</p>'; return; }
        body.innerHTML = miniCardsHTML(data) + weekMiniHTML(data);
      });
    });
  }
  function fillPlaceForm() {
    var pref = $("wx-pref");
    if (!pref || !areaData) return;
    if (!placeFormInit) {
      placeFormInit = true;
      var codes = Object.keys(areaData.offices).sort();
      pref.innerHTML = codes.map(function (c) {
        return '<option value="' + c + '"' + (c === "260000" ? " selected" : "") + ">" + esc(areaData.offices[c].name) + "</option>";
      }).join("");
      fillCitySelect(true);
    }
  }
  function fillCitySelect(isInit) {
    var pref = $("wx-pref"), city = $("wx-city");
    if (!pref || !city || !areaData) return;
    var list = municipalitiesOf(pref.value, areaData);
    city.innerHTML = list.map(function (m) {
      var sel = (isInit && pref.value === "260000" && m.code === "2620900") ? " selected" : "";
      return '<option value="' + m.code + '"' + sel + ">" + esc(m.name) + "</option>";
    }).join("");
  }
  function addPlace() {
    var city = $("wx-city");
    var note = $("wx-place-note");
    if (!city || !city.value || !areaData) return;
    var places = loadPlaces();
    if (places.length >= MAX_PLACES) { if (note) note.textContent = "3か所まで登録できます。"; return; }
    if (places.some(function (p) { return p.c20 === city.value; })) {
      if (note) note.textContent = "その地点はすでに登録されています。";
      return;
    }
    var place = resolvePlace(city.value, areaData);
    if (!place) { if (note) note.textContent = "その地点の予報を解決できませんでした。"; return; }
    places.push(place);
    savePlaces(places);
    if (note) note.textContent = esc(place.name) + "を登録しました。";
    renderPlaces();
  }
  function removePlace(c20) {
    var places = loadPlaces().filter(function (p) { return p.c20 !== c20; });
    savePlaces(places);
    renderPlaces();
  }
  function miniCardsHTML(data) {
    if (!data || !data.days || !data.days.length) return '<p class="empty">予報を取得できませんでした。</p>';
    return '<div class="wx-mini-cards">' + data.days.map(function (d) {
      var tmin = d.tmin != null ? d.tmin + "℃" : "—";
      var tmax = d.tmax != null ? d.tmax + "℃" : "—";
      var pop = d.pop != null ? d.pop + "%" : "—";
      var lbl = d.label ? esc(d.label) + " " : "";
      return '<article class="wx-mini">' +
        "<h4>" + lbl + "<span>" + fmtDay(d.date) + "</span></h4>" +
        '<p class="wx-ico" aria-hidden="true">' + iconFor(d.code) + "</p>" +
        '<p class="wx-w">' + esc(d.weather || codeText(d.code)) + "</p>" +
        "<p class=\"wx-t\">最低 " + tmin + " ／ 最高 " + tmax + "</p>" +
        '<p class="wx-p">降水確率 ' + pop + "</p>" +
        "</article>";
    }).join("") + "</div>";
  }
  function weekMiniHTML(data) {
    if (!data || !data.week || !data.week.length) return "";
    var rows = data.week.map(function (w) {
      return "<tr><th scope=\"row\">" + fmtDay(w.date) + "</th>" +
        '<td class="wx-ico" aria-hidden="true">' + iconFor(w.code) + "</td>" +
        "<td>" + esc(codeText(w.code)) + "</td>" +
        "<td>" + (w.pop != null ? w.pop + "%" : "—") + "</td>" +
        "<td>" + (w.tmin != null ? w.tmin + "℃" : "—") + "</td>" +
        "<td>" + (w.tmax != null ? w.tmax + "℃" : "—") + "</td></tr>";
    }).join("");
    return '<details class="wx-week-det"><summary>週間予報</summary><div class="wx-weekwrap"><table class="wx-tbl wx-tbl-mini"><thead><tr><th scope="col">日付</th><th scope="col">天気</th><th scope="col">予報</th><th scope="col">降水確率</th><th scope="col">最低</th><th scope="col">最高</th></tr></thead><tbody>' + rows + "</tbody></table></div></details>";
  }

  /* ---------- 世界の天気（Open-Meteo） ---------- */
  function wmoText(code) { var e = WMO[String(code)]; return e ? e[0] : ""; }
  function wmoIcon(code) {
    var t = wmoText(code);
    if (t.indexOf("雷") >= 0) return "⛈";
    if (t.indexOf("霧") >= 0) return "🌫";
    var e = WMO[String(code)];
    var r = e ? e[1] : "200";
    if (r === "100") return "☀";
    if (r === "300") return "☂";
    if (r === "400") return "❄";
    return "☁";
  }
  function omURL(city) {
    return "https://api.open-meteo.com/v1/forecast?latitude=" + city.lat + "&longitude=" + city.lon +
      "&timezone=" + encodeURIComponent(city.tz) +
      "&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3";
  }
  function loadWorldCache(city) {
    try {
      var raw = localStorage.getItem(WORLD_CACHE_PREFIX + city.name);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (!o || !o.data || !o.savedAt) return null;
      if (Date.now() - o.savedAt > WORLD_TTL) return null;
      return o.data;
    } catch (e) { return null; }
  }
  function saveWorldCache(city, data) {
    try { localStorage.setItem(WORLD_CACHE_PREFIX + city.name, JSON.stringify({ savedAt: Date.now(), data: data })); } catch (e) {}
  }
  function fetchWorldCity(city) {
    return fetch(omURL(city), { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (json) {
      var cur = json.current || {};
      var dy = json.daily || {};
      var data = {
        name: city.name, tz: city.tz,
        current: {
          time: cur.time || "",
          temp: cur.temperature_2m != null ? Math.round(cur.temperature_2m) : null,
          humidity: cur.relative_humidity_2m != null ? Math.round(cur.relative_humidity_2m) : null,
          code: cur.weather_code != null ? String(cur.weather_code) : "",
          wind: cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : null
        },
        daily: (dy.time || []).map(function (t, i) {
          return {
            date: t,
            code: dy.weather_code ? String(dy.weather_code[i]) : "",
            tmax: dy.temperature_2m_max ? Math.round(dy.temperature_2m_max[i]) : null,
            tmin: dy.temperature_2m_min ? Math.round(dy.temperature_2m_min[i]) : null,
            pop: dy.precipitation_probability_max ? num(dy.precipitation_probability_max[i]) : null
          };
        })
      };
      saveWorldCache(city, data);
      return data;
    }).catch(function () { return loadWorldCache(city); });
  }
  function renderWorld() {
    var box = $("wx-world-grid");
    if (!box) return;
    box.innerHTML = WORLD_CITIES.map(function (c) {
      return '<article class="wx-world-card" data-id="' + c.id + '"><h3>' + esc(c.name) + '</h3><p class="empty">読み込み中…</p></article>';
    }).join("");
    WORLD_CITIES.forEach(function (c) {
      var cached = loadWorldCache(c);
      if (cached) updateWorldCard(c, cached);
      fetchWorldCity(c).then(function (data) {
        if (data) updateWorldCard(c, data);
        else if (!cached) worldCardError(c);
      });
    });
  }
  function updateWorldCard(c, data) {
    var card = document.querySelector('.wx-world-card[data-id="' + c.id + '"]');
    if (!card) return;
    var cur = data.current || {};
    var d0 = (data.daily || [])[0] || {};
    var d1 = (data.daily || [])[1] || {};
    function dayLine(d, lbl) {
      if (!d || !d.date) return "";
      var tmax = d.tmax != null ? d.tmax + "℃" : "—";
      var tmin = d.tmin != null ? d.tmin + "℃" : "—";
      var pop = d.pop != null ? d.pop + "%" : "—";
      return "<p class=\"wx-t\">" + lbl + " " + fmtDay(d.date) + " " + wmoIcon(d.code) + " " + esc(wmoText(d.code)) + "　最高 " + tmax + " ／ 最低 " + tmin + "　降水確率 " + pop + "</p>";
    }
    card.innerHTML = "<h3>" + esc(c.name) + "</h3>" +
      '<p class="wx-ico" aria-hidden="true">' + wmoIcon(cur.code) + "</p>" +
      '<p class="wx-w">' + esc(wmoText(cur.code) || "—") + "</p>" +
      "<p class=\"wx-t\">現在 " + (cur.temp != null ? cur.temp + "℃" : "—") +
      (cur.humidity != null ? " ／ 湿度 " + cur.humidity + "%" : "") +
      (cur.wind != null ? " ／ 風 " + cur.wind + "km/h" : "") + "</p>" +
      dayLine(d0, "今日") + dayLine(d1, "明日");
  }
  function worldCardError(c) {
    var card = document.querySelector('.wx-world-card[data-id="' + c.id + '"]');
    if (card) card.innerHTML = "<h3>" + esc(c.name) + "</h3><p class=\"empty\">取得できませんでした</p>";
  }

  /* ---------- 警報・注意報（気象庁の警報API） ---------- */
  function resolveAreaName(ti, code, area) {
    if (!area) return code;
    if (ti === 0) { var c10 = area.class10s[code]; return c10 ? c10.name : code; }
    var c20 = area.class20s[code]; return c20 ? c20.name : code;
  }
  function parseWarnings(officeCode, json, area) {
    var items = [];
    (json.areaTypes || []).forEach(function (at, ti) {
      (at.areas || []).forEach(function (ar) {
        (ar.warnings || []).forEach(function (w) {
          if (w.status === "解除") return;
          if (!w.code) return; /* 「発表警報・注意報はなし」にはコードが無い */
          var info = WARN_INFO[w.code];
          if (!info) return;
          items.push({
            areaCode: ar.code,
            areaName: resolveAreaName(ti, ar.code, area),
            areaType: ti,
            code: w.code, name: info.name, level: info.level, status: w.status
          });
        });
      });
    });
    return {
      office: officeCode,
      report: json.reportDatetime || "",
      officeName: json.publishingOffice || "",
      headline: json.headlineText || "",
      items: items
    };
  }
  function fetchWarnings(officeCode) {
    return fetch(WARN_API + officeCode + ".json", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }
  function renderWarnings() {
    var box = $("wx-warnings");
    if (!box) return;
    var places = loadPlaces();
    var names = {};
    names[DEFAULT_CODE] = "京都府";
    var targets = [DEFAULT_CODE];
    places.forEach(function (p) {
      names[p.office] = p.officeName || p.office;
      if (targets.indexOf(p.office) < 0) targets.push(p.office);
    });
    box.innerHTML = targets.map(function (code) {
      return '<section class="wx-warn-pref" data-office="' + code + '"><h3>' + esc(names[code]) + '</h3><p class="empty">読み込み中…</p></section>';
    }).join("");
    /* エリア名の解決には area.json が要る（無ければコード表示） */
    var areaP = areaData ? Promise.resolve(areaData) : loadArea().catch(function () { return null; });
    areaP.then(function (area) {
      targets.forEach(function (code) {
        fetchWarnings(code).then(function (json) {
          var parsed = parseWarnings(code, json, area);
          var sec = box.querySelector('.wx-warn-pref[data-office="' + code + '"]');
          if (sec) sec.innerHTML = warnPrefHTML(parsed, names[code]);
        }).catch(function () {
          var sec = box.querySelector('.wx-warn-pref[data-office="' + code + '"]');
          if (sec) sec.innerHTML = "<h3>" + esc(names[code]) + "</h3><p class=\"empty\">警報・注意報を取得できませんでした。</p>";
        });
      });
    });
  }
  function warnPrefHTML(p, displayName) {
    var html = "<h3>" + esc(displayName) + "</h3>";
    html += '<p class="wx-meta">' + (p.report ? "気象庁発表 " + fmtDateTime(p.report) : "") + (p.officeName ? " ・ " + esc(p.officeName) : "") + "</p>";
    if (p.headline) html += '<p class="wx-warn-head">' + esc(p.headline) + "</p>";
    if (!p.items.length) {
      html += '<p class="wx-warn-none">現在、発表中の警報・注意報はありません</p>';
      return html;
    }
    var byArea = {};
    var order = [];
    p.items.forEach(function (it) {
      var key = it.areaType + ":" + it.areaCode;
      if (!byArea[key]) { byArea[key] = { name: it.areaName, type: it.areaType, items: [] }; order.push(key); }
      byArea[key].items.push(it);
    });
    order.sort(function (a, b) {
      var ta = byArea[a].type, tb = byArea[b].type;
      if (ta !== tb) return ta - tb;
      return byArea[a].name.localeCompare(byArea[b].name, "ja");
    });
    html += '<ul class="wx-warn-list">' + order.map(function (k) {
      var a = byArea[k];
      var badges = a.items.map(function (it) {
        return '<span class="wx-badge wx-warn-' + it.level + '">' + esc(it.name) + "</span>";
      }).join(" ");
      return "<li><b>" + esc(a.name) + "</b> " + badges + "</li>";
    }).join("") + "</ul>";
    return html;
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
      if (!document.hidden && isWeatherView()) refreshCurrentTab();
    }, REFRESH_MS);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && isWeatherView() && Date.now() - lastFetchAt > STALE_MS) refreshCurrentTab();
    });
  }

  /* ---------- 初期化 ---------- */
  function init() {
    try {
      var saved = localStorage.getItem(REGION_KEY);
      if (saved && regionByCode(saved).code === saved) current = saved;
    } catch (e) {}
    renderRegions();
    var bar = $("wx-tabs");
    if (bar) bar.querySelectorAll("button").forEach(function (b) {
      b.addEventListener("click", function () { switchTab(b.dataset.tab); });
    });
    var pref = $("wx-pref");
    if (pref) pref.addEventListener("change", function () { fillCitySelect(false); });
    var addBtn = $("wx-add-place");
    if (addBtn) addBtn.addEventListener("click", addPlace);
    var wref = $("wx-warn-refresh");
    if (wref) wref.addEventListener("click", function () { renderWarnings(); });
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
  window.DWA_WEATHER = { parseForecast: parseForecast, codeText: codeText, iconFor: iconFor, REGIONS: REGIONS, NATIONAL: NATIONAL, fetchRegion: fetchRegion, selectRegion: selectRegion, renderCards: renderCards, renderWeek: renderWeek, renderAll: renderAll, switchTab: switchTab, renderNational: renderNational, renderPlaces: renderPlaces, renderWorld: renderWorld, renderWarnings: renderWarnings, loadPlaces: loadPlaces, savePlaces: savePlaces, resolvePlace: resolvePlace, loadArea: loadArea, municipalitiesOf: municipalitiesOf, wmoText: wmoText, wmoIcon: wmoIcon, parseWarnings: parseWarnings, WARN_INFO: WARN_INFO, getForecast: getForecast, todayDay: todayDay };
})();
