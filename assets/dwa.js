/* DWAニュースデスク 共通スクリプト（API接続・速報メール登録・読者投稿の表示） */
(function () {
  const C = window.DWA_CONFIG || {};
  const IS_CLAUDE = !/^https?:$/.test(location.protocol) || /(^|\.)claude(usercontent)?\.(ai|com)$/.test(location.hostname);
  const READY = !IS_CLAUDE && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(C.API_URL || "");
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";
  const NOT_READY = IS_CLAUDE
    ? "このプレビュー（claude.ai）からは送信できません。公開サイト（news.bousai0111.online）からご利用ください。"
    : "この機能は現在準備中です。公開までしばらくお待ちください。";

  async function get(action) {
    if (!READY) throw new Error(NOT_READY);
    const r = await fetch(C.API_URL + "?action=" + encodeURIComponent(action), { cache: "no-store" });
    if (!r.ok) throw new Error("通信に失敗しました（" + r.status + "）");
    return r.json();
  }
  async function post(obj) {
    if (!READY) throw new Error(NOT_READY);
    // text/plain で送ると Apps Script でも事前確認（CORS）なしで受け付けられる
    const r = await fetch(C.API_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(obj) });
    if (!r.ok) throw new Error("通信に失敗しました（" + r.status + "）");
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || "送信できませんでした。");
    return j;
  }

  /* 速報メール登録フォーム：<div data-dwa-sub></div> に差し込む */
  function mountSub(el) {
    const id = "sub" + Math.random().toString(36).slice(2, 7);
    el.classList.add("subw");
    el.innerHTML = `<b>🔔 速報の通知をメールで受け取る</b>
<p>大きな地震・災害や重大ニュースを、メールでお知らせします（無料）。</p>
<ol class="subs"><li>メールアドレスを入れて「登録する」を押す</li><li>届いた確認メールのリンクを押すと、登録完了</li></ol>
<form novalidate><label for="${id}" class="hp">メールアドレス</label>
<input id="${id}" type="email" name="email" autocomplete="email" inputmode="email" placeholder="例：taro@example.com" required>
<input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
<button type="submit">登録する</button></form><p class="msg" aria-live="polite"></p>
<p class="subn">配信の停止は、届くメールの末尾のリンクからいつでもできます。</p>`;
    const f = el.querySelector("form"), m = el.querySelector(".msg"), b = f.querySelector("button");
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const email = f.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { m.className = "msg ng"; m.textContent = "メールアドレスを正しく入力してください。"; f.email.focus(); return; }
      b.disabled = true; m.className = "msg"; m.textContent = "送信中…";
      try {
        const j = await post({ action: "subscribe", email, website: f.website.value });
        m.className = "msg ok"; m.textContent = (j.message || "確認メールを送信しました。") + (/確認メール/.test(j.message || "確認メール") ? "（届かない場合は迷惑メールフォルダもご確認ください）" : ""); f.reset();
      } catch (err) { m.className = "msg ng"; m.textContent = err.message; }
      b.disabled = false;
    });
  }

  /* 読者投稿 */
  const PCAT = { "防犯の取り組み": "crime", "地域の防災・気象": "disaster", "活動レポート": "sports", "意見・提言": "politics", "その他": "intl" };
  const fmt = d => { const m = String(d || "").match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/); return m ? `${+m[2]}月${+m[3]}日${m[4] ? ` ${m[4]}:${m[5]}` : ""}` : ""; };
  function postCard(p) {
    const img = safeUrl(p.image), ref = safeUrl(p.ref), long = String(p.body || "").length > 160;
    const body = esc(p.body);
    return `<article class="pc" style="--c:var(--${PCAT[p.cat] || "intl"})">
${img ? `<a class="im" href="${esc(img)}" target="_blank" rel="noopener noreferrer"><img src="${esc(img)}" alt="${esc(p.title)}の写真（投稿者提供）" loading="lazy" referrerpolicy="no-referrer"></a>` : ""}
<div class="bd"><div class="mt"><span class="tg">${esc(p.cat)}</span><time>${fmt(p.date)}</time>${p.place ? `<span>📍${esc(p.place)}</span>` : ""}</div>
<h3>${esc(p.title)}</h3>
${long ? `<p class="pv">${esc(String(p.body).slice(0, 150))}…</p><details><summary>続きを読む</summary><p>${body}</p></details>` : `<p>${body}</p>`}
<div class="mt"><span>投稿：${esc(p.name || "読者")}</span>${ref ? `<a href="${esc(ref)}" target="_blank" rel="noopener noreferrer">参考リンク ↗</a>` : ""}</div></div></article>`;
  }
  async function loadPosts(filter) {
    const j = await get("posts");
    let l = (j && j.posts) || [];
    if (filter) l = l.filter(filter);
    return l;
  }


  /* アクセス集計（ページ表示とボタン・リンクのクリック回数。個人を特定する情報は送りません） */
  const PAGE = (() => { const f = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, ""); return { index: "top", project: "project", post: "post", contact: "contact", admin: "admin" }[f] || "other"; })();
  let TRK = READY && PAGE !== "admin" && navigator.doNotTrack !== "1";
  try { if (localStorage.getItem("dwa-notrack") === "1") TRK = false; } catch (e) {}
  function beacon(o) {
    if (!TRK) return;
    o.action = "hit"; o.p = PAGE;
    const body = JSON.stringify(o);
    try { if (navigator.sendBeacon && navigator.sendBeacon(C.API_URL, new Blob([body], { type: "text/plain;charset=UTF-8" }))) return; } catch (e) {}
    try { fetch(C.API_URL, { method: "POST", mode: "no-cors", keepalive: true, headers: { "Content-Type": "text/plain;charset=UTF-8" }, body }); } catch (e) {}
  }
  const T = s => String(s || "").replace(/\s+/g, " ").replace(/\s*↗\s*$/, "").trim();
  function label(el) {
    if (el.dataset && el.dataset.trk) return el.dataset.trk;
    const c = sel => el.closest(sel);
    if (c("#tr")) return "速報テロップ";
    if (c(".tabs")) return "タブ:" + T(el.textContent).replace(/\s*\d+$/, "");
    if (el.classList.contains("shr")) return "共有ボタン";
    if (c("#shp")) return "共有:" + T(el.textContent);
    if (el.matches("a.src,a.more")) { const tg = el.closest("article,section") && el.closest("article,section").querySelector(".tag"); return "元記事リンク:" + T(tg ? tg.textContent : "記事"); }
    if (c("#tools")) return "メニュー:" + T((el.querySelector("b") || el).textContent);
    if (c(".dwal")) return "公式リンク:" + T((el.querySelector("small") || el).textContent);
    if (c(".links")) return "防災リンク:" + T(el.textContent);
    if (c(".pjl")) return "犯罪抑止プロジェクト（トップの案内）";
    if (c(".subw")) return c(".drw") ? "速報メール登録（サイト設定）" : c(".heads") ? "速報メール登録（トップ）" : "速報メール登録（" + ({ project: "特設ページ" }[PAGE] || "その他") + "）";
    if (c(".heads li")) return "各分野の主なニュース";
    if (c(".mtabs")) return "メニュー切替:" + T(el.textContent);
    if (c(".snav")) return "ナビ:" + T(el.textContent);
    if (c(".arcl")) return "アーカイブ記事リンク";
    if (c(".pc")) return "読者投稿内リンク";
    if (c(".nl")) return "特設ページ:犯罪ニュース";
    if (c(".tel")) return "相談先:" + T((el.querySelector("b") || el).textContent);
    if (c(".join")) return "参加:" + T((el.querySelector("b") || el).textContent).replace(/^\W+/, "");
    return T(el.getAttribute("aria-label") || el.textContent).slice(0, 30) || "（名前なし）";
  }
  if (TRK) {
    try {
      const now = new Date(), d = now.toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" }), m = d.slice(0, 7);
      let u = 0, mo = 0;
      try { if (localStorage.getItem("dwa-v-d") !== d) { u = 1; localStorage.setItem("dwa-v-d", d); } if (localStorage.getItem("dwa-v-m") !== m) { mo = 1; localStorage.setItem("dwa-v-m", m); } } catch (e) {}
      beacon({ t: "pv", u, m: mo });
    } catch (e) {}
    document.addEventListener("click", e => {
      const el = e.target.closest && e.target.closest("a,button,summary,[role=tab]");
      if (!el || el.closest("[data-notrk]")) return;
      beacon({ t: "c", k: label(el) });
    }, true);
  }
  window.DWA = { cfg: C, READY, PAGE, beacon, IS_CLAUDE, NOT_READY, esc, get, post, mountSub, postCard, loadPosts, PCAT, fmt };
  const run = () => document.querySelectorAll("[data-dwa-sub]").forEach(mountSub);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
