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
    el.innerHTML = `<b>📩 速報をメールで受け取る</b>
<p>大きな地震・災害や重大ニュースをメールでお知らせします。登録は無料、配信停止はメールのリンクからいつでもできます。</p>
<form novalidate><label for="${id}" class="hp">メールアドレス</label>
<input id="${id}" type="email" name="email" autocomplete="email" inputmode="email" placeholder="メールアドレス" required>
<input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
<button type="submit">登録する</button></form><p class="msg" aria-live="polite"></p>`;
    const f = el.querySelector("form"), m = el.querySelector(".msg"), b = f.querySelector("button");
    f.addEventListener("submit", async e => {
      e.preventDefault();
      const email = f.email.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { m.className = "msg ng"; m.textContent = "メールアドレスを正しく入力してください。"; f.email.focus(); return; }
      b.disabled = true; m.className = "msg"; m.textContent = "送信中…";
      try {
        const j = await post({ action: "subscribe", email, website: f.website.value });
        m.className = "msg ok"; m.textContent = j.message || "確認メールを送信しました。"; f.reset();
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

  window.DWA = { cfg: C, READY, IS_CLAUDE, NOT_READY, esc, get, post, mountSub, postCard, loadPosts, PCAT, fmt };
  const run = () => document.querySelectorAll("[data-dwa-sub]").forEach(mountSub);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
})();
