/* =========================================================
   DWA 災害特設ページ（3サイト共通の本体）
   ・このフォルダ（tokusetsu/）は3サイトとも同じファイルを置く
   ・内容はスプシ「災害特設サイト」から API を通して読む
   ・スプシにつながらないときは、前回読んだ内容と、3サイトの data.json（予備）の
     うち、rev（作成時刻）がいちばん新しいものを表示する
   ・events に status:"open" の災害があると、
     各サイトのトップに自動で赤い帯が出る。"closed" で消える
   ========================================================= */
(function(){
"use strict";
var SITES={
  center:{name:"DWA防災情報センター",base:"https://bousai0111.info/"},
  nagaoka:{name:"DWA防災情報センター 長岡京版",base:"https://mkms0822-ops.github.io/nagaokakyoushi_bousai_site/"},
  news:{name:"DWAニュースデスク",base:"https://news.bousai0111.online/"}
};
/* スプシの Apps Script を「ウェブアプリ」として公開したときのURL */
var API="https://script.google.com/macros/s/AKfycbwauvsV9LOL174wDQU9nzT5EJjW0wgz_9BgTVaA5j9nPGjAWeLQOXncUBfhr16lqfut/exec";
/* 被災者の声の投稿は、Googleログインを登録ずみのニュースデスクのページで受け付ける */
var CLIENT_ID="1071548387829-ufegud74sermcvu3q77u71rie446t0g4.apps.googleusercontent.com",POST_SITE="news";
var DIR="tokusetsu/",KEY="dwa-tokusetsu-data";
var Q=new URLSearchParams(location.search),PK=Q.get("preview")||"";
function siteId(){
  var s=Q.get("site");if(SITES[s])return s;
  var u=location.hostname+location.pathname;
  return /nagaokakyoushi_bousai_site/i.test(u)?"nagaoka":/^news\.|DWANews-desk/i.test(u)?"news":"center";
}
var SID=siteId();
/* 自分のフォルダの場所（トップからも特設ページからも使う） */
var HERE=(document.currentScript&&document.currentScript.src||"").replace(/[^\/]*$/,"");

/* ---------- 災害の種類ごとのひな形 ---------- */
var L={
  warn:["気象庁 警報・注意報","https://www.jma.go.jp/bosai/warning/","市町村ごとの警報・注意報"],
  quake:["気象庁 地震情報","https://www.jma.go.jp/bosai/map.html#contents=earthquake_map","震度と震源"],
  tsunami:["気象庁 津波情報","https://www.jma.go.jp/bosai/map.html#contents=tsunami","津波警報・注意報"],
  nowc:["気象庁 雨雲の動き","https://www.jma.go.jp/bosai/nowc/","これからの雨と雷"],
  risk:["気象庁 キキクル","https://www.jma.go.jp/bosai/risk/","土砂・浸水・洪水の危険度"],
  ty:["気象庁 台風情報","https://www.jma.go.jp/bosai/typhoon/","進路と強さ"],
  vol:["気象庁 火山情報","https://www.jma.go.jp/bosai/map.html#contents=volcano","噴火警報と警戒レベル"],
  river:["川の防災情報（国土交通省）","https://www.river.go.jp/","川の水位とカメラ"],
  haz:["ハザードマップポータル","https://disaportal.gsi.go.jp/","住所から災害の危険を確認"],
  fdma:["消防庁 災害情報","https://www.fdma.go.jp/disaster/","被害と消防の対応状況"],
  cao:["内閣府 防災情報","https://www.bousai.go.jp/","国の対応と支援制度"]
};
var TYPES={
  "地震":{act:["海の近くで強い揺れや長い揺れを感じたら、警報を待たずに高い所へ避難してください。","傾いた建物、ブロック塀、崖には近づかないでください。","避難するときはブレーカーを落とし、ガスの元栓を閉めてください。","揺れの強かった地域では、1週間ほどは同じくらいの揺れに注意してください。"],off:["quake","tsunami","warn","fdma","cao"]},
  "津波":{act:["いますぐ海岸と川から離れ、高台や津波避難ビルへ避難してください。","津波はくり返し来ます。警報・注意報が解除されるまで戻らないでください。","ここなら大丈夫と思わず、より高い所を目指してください。"],off:["tsunami","quake","haz","fdma","cao"]},
  "大雨・洪水":{act:["警戒レベル4までに、危険な場所から全員避難してください。","高齢の方や避難に時間がかかる方は、警戒レベル3で避難を始めてください。","冠水した道路には、歩きでも車でも入らないでください。","外へ出るほうが危険なときは、建物の上の階の、崖から離れた部屋へ移ってください。"],off:["risk","warn","nowc","river","haz","fdma"]},
  "台風":{act:["風が強まる前、暗くなる前に避難を終えてください。","警戒レベル4までに、危険な場所から全員避難してください。","海岸、川、用水路、田畑の様子を見に行かないでください。","停電に備えて、スマートフォンの充電と飲み水の用意をしてください。"],off:["ty","risk","warn","river","haz","fdma"]},
  "大雪":{act:["不要不急の外出を控えてください。","車が雪で動けなくなったら、エンジンを切ってください。暖房が必要なときは、一酸化炭素中毒を防ぐため、マフラーのまわりをこまめに除雪してください。","除雪は2人以上で行い、屋根の下では落雪に注意してください。"],off:["warn","nowc","fdma","cao"]},
  "火山":{act:["立ち入りが規制された区域には入らないでください。","噴石のおそれがあるときは、頑丈な建物の中へ入ってください。","灰が降るときは、マスクとゴーグルで目とのどを守ってください。"],off:["vol","warn","haz","fdma"]},
  "大規模火災":{act:["煙が見えたら、火元から離れる方向へ早めに避難してください。","煙の中では、口と鼻をおおい、低い姿勢で移動してください。","消防・自治体の避難指示に従ってください。"],off:["fdma","warn","cao"]},
  "停電・断水":{act:["ろうそくは火災のおそれがあります。明かりには懐中電灯を使ってください。","発電機や炭火は、屋内で使わないでください。","医療機器を使っている方は、早めに医療機関や電力会社へ連絡してください。"],off:["warn","fdma","cao"]},
  "土砂災害":{act:["崖や急な斜面、沢から離れてください。","警戒レベル4までに、危険な場所から全員避難してください。","外へ出るほうが危険なときは、2階以上の、崖から離れた部屋へ移ってください。","小石が落ちる、水がにごるなどの前ぶれに気づいたら、すぐに離れて市町村か消防へ知らせてください。"],off:["risk","warn","haz","fdma"]},
  "高潮・高波":{act:["海岸や河口に近づかないでください。","警戒レベル4までに、危険な場所から全員避難してください。","地下や低い土地にいる方は、早めに高い所へ移ってください。"],off:["risk","warn","ty","haz"]},
  "竜巻・突風":{act:["頑丈な建物の中へ入り、窓から離れてください。","物置や車庫、プレハブには逃げ込まないでください。","割れたガラスや、垂れ下がった電線に触れないでください。"],off:["nowc","warn","fdma"]},
  "雪崩":{act:["急な斜面や、雪がせり出した場所に近づかないでください。","通行止めの区間に入らないでください。","次の雪崩のおそれがあります。救助は消防・警察に任せてください。"],off:["warn","fdma"]},
  "林野火災":{act:["煙が見えたら、風下を避けて早めに避難してください。","消防・自治体の避難指示に従ってください。","火の使用を控え、たばこの投げ捨てをしないでください。"],off:["fdma","warn","cao"]},
  "猛暑":{act:["冷房を使い、日中の外出や運動を控えてください。","のどがかわく前に、こまめに水分をとってください。","呼びかけに答えない、自分で水が飲めないときは、すぐに119番へ連絡してください。"],off:["warn","fdma"]},
  "通信障害":{act:["110番・119番がつながらないときは、別の会社の電話、固定電話、公衆電話を試してください。","使える場合は、Wi-Fiにつないで連絡してください。","家族との連絡に、災害用伝言ダイヤル171を使ってください。"],off:["fdma","cao"]},
  "感染症":{act:["せきや熱があるときは、人との接触を避けてください。","手洗いと換気をこまめに行ってください。","受診の前に、医療機関や自治体の窓口へ電話で相談してください。"],off:["cao","fdma"]},
  "原子力災害":{act:["屋内に入り、窓や扉を閉め、換気を止めてください。","国や自治体の指示があるまで、自分の判断で外へ出たり移動したりしないでください。","安定ヨウ素剤は、指示があったときだけ飲んでください。"],off:["cao","fdma"]},
  "大規模事故":{act:["現場に近づかないでください。","緊急車両の通り道をあけてください。","警察・消防・自治体の指示に従ってください。"],off:["fdma","cao"]},
  "その他":{act:["お住まいの市町村の避難情報に従ってください。"],off:["warn","fdma","cao"]}
};
var TOOLS=[
  ["🆘 緊急SOSビーコン","https://bousai0111.net/sos-beacon.html","音と光で居場所を知らせる"],
  ["📍 近くの避難所を探す","https://mkms0822-ops.github.io/nagaokakyoushi_bousai_site/near.html","現在地から探せます"],
  ["📨 災害用伝言板（DWA）","https://mkms0822-ops.github.io/saigaidengonban/","安否や連絡を書き残す"],
  ["📖 緊急対応マニュアル","https://bousai0111.info/Manual.html","いざというときの手順"],
  ["🔌 停電のときの工夫","https://bousai0111.info/teiden-tips.html","停電を乗り切るヒント"],
  ["🏠 生活再建ガイド","https://bousai0111.info/saiken-guide.html","支援制度と相談先がわかる"]
];

/* ---------- 小さな道具 ---------- */
function esc(s){return String(s==null?"":s).replace(/[&<>"']/g,function(c){return{"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function url(u){u=String(u||"").trim();return /^(https?:\/\/|tel:)/i.test(u)?u:""}
function arr(a){return Array.isArray(a)?a:[]}
function para(t){return String(t||"").split(/\n\s*\n/).filter(function(x){return x.trim()}).map(function(x){return"<p>"+esc(x.trim()).replace(/\n/g,"<br>")+"</p>"}).join("")}
function when(s,year){ /* 日本時間で表示 */
  var d=new Date(s);if(!s||isNaN(d))return"";
  var o={timeZone:"Asia/Tokyo",month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit",hour12:false,hourCycle:"h23"};if(year)o.year="numeric";
  return new Intl.DateTimeFormat("ja-JP",o).format(d);
}
function newestFirst(k){return function(a,b){return new Date(b[k]||0)-new Date(a[k]||0)}}
function valid(d){return d&&typeof d==="object"&&Number.isFinite(d.rev)&&Array.isArray(d.events)}
function opens(d){return d.events.filter(function(e){return e&&(e.status==="open"||(PK&&e.status==="draft"))}).sort(newestFirst("startedAt"))}
function closeds(d){return d.events.filter(function(e){return e&&e.status==="closed"}).sort(newestFirst("startedAt"))}

/* ---------- データの読み込み ---------- */
function get(u,ms){
  var c=new AbortController(),t=setTimeout(function(){c.abort()},ms);
  return fetch(u,{cache:"no-store",signal:c.signal}).then(function(r){if(!r.ok)throw 0;return r.json()})
    .then(function(d){if(!valid(d))throw 0;return d}).finally(function(){clearTimeout(t)});
}
function getArchive(no){
  var c=new AbortController(),t=setTimeout(function(){c.abort()},15000);
  return fetch(API+"?archive="+encodeURIComponent(no)+(PK?"&key="+encodeURIComponent(PK):""),{cache:"no-store",signal:c.signal}).then(function(r){return r.json()}).then(function(d){if(!d||!d.old)throw 0;return d.old}).finally(function(){clearTimeout(t)});
}
function saved(){try{var s=JSON.parse(localStorage.getItem(KEY));return s&&valid(s.d)?s:null}catch(e){return null}}
/* draw(データ, スプシの最新か) は、表示できる内容が決まるたびに呼ばれる。戻り値は {data, ok:スプシの最新を確認できたか}
   fresh 秒以内に読んだものがあれば、それを使って通信を減らす */
function load(draw,fresh){
  if(PK)return get(API+"?key="+encodeURIComponent(PK),15000).then(function(d){draw(d,true);return{data:d,ok:true}},function(){return{data:null,ok:false}});
  var s=saved(),best=s&&s.d,done=false,shown=false;
  if(s&&fresh&&Date.now()-s.t<fresh*1000&&Date.now()>=s.t){draw(s.d,true);return Promise.resolve({data:s.d,ok:true})}
  if(best){draw(best);shown=true}
  var list=[HERE+"data.json"];
  Object.keys(SITES).forEach(function(k){var u=SITES[k].base+DIR+"data.json";if(list.indexOf(u)<0)list.push(u)});
  var spare=Promise.all(list.map(function(u){return get(u,6000).then(function(d){if(!best||d.rev>best.rev)best=d},function(){})}));
  var main=API?get(API,12000):Promise.reject();
  /* スプシの返事が遅いときは、先に予備を出しておく（開設中のものがあるときだけ） */
  setTimeout(function(){if(!done&&!shown&&best&&opens(best).length)draw(best)},3000);
  return main.then(function(d){
    done=true;draw(d,true);try{localStorage.setItem(KEY,JSON.stringify({t:Date.now(),d:d}))}catch(e){}
    return{data:d,ok:true};
  },function(){return spare.then(function(){done=true;if(best)draw(best);return{data:best,ok:false}})});
}

/* ---------- トップページの帯 ---------- */
function banner(){
  var host=document.getElementById("dwa-tokusetsu");if(!host)return;
  var root=host.attachShadow?(host.shadowRoot||host.attachShadow({mode:"open"})):host;
  function draw(d){
    var o=opens(d);
    root.innerHTML=!o.length?"":"<style>:host{display:block}a{display:flex;align-items:center;gap:6px 14px;background:#b3161c;color:#fff;text-decoration:none;padding:12px 16px;font-family:'BIZ UDPGothic','Hiragino Sans','Noto Sans JP','Noto Sans CJK JP',Meiryo,sans-serif;line-height:1.45;border-bottom:1px solid #7d0d12}a+a{border-top:1px solid #d9686c}.t{flex:1;min-width:0}b{display:block;font-size:17px}small{display:block;font-size:13px}.g{flex:none;background:#fff;color:#8f0f14;font-weight:700;font-size:14px;border-radius:6px;padding:8px 12px}a:focus-visible{outline:3px solid #ffd166;outline-offset:-4px}@media(min-width:900px){a{justify-content:center}.t{flex:0 1 auto}}</style>"+
      o.map(function(e){return'<a href="'+esc(HERE+"#"+encodeURIComponent(e.id))+'"><span class="t"><b>災害特設ページを開設中：'+esc(e.title)+"</b><small>"+(e.area?esc(e.area)+"　":"")+"更新 "+esc(when(e.updatedAt||e.startedAt))+'</small></span><span class="g">ひらく</span></a>'}).join("");
  }
  load(draw,60);
}

/* ---------- 特設ページ ---------- */
function links(a){return'<ul class="links">'+a.map(function(x){var u=url(x[1]);if(!u)return"";return'<li><a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer"><b>'+esc(x[0])+"</b>"+(x[2]?"<span>"+esc(x[2])+"</span>":"")+"</a></li>"}).join("")+"</ul>"}
function objLinks(a){return links(arr(a).map(function(x){return[x.label,x.url,x.note]}))}
function src(x){var u=url(x.url),n=x.source||(u?"情報元":"");if(!n&&!x.asof)return"";
  return'<span class="src">'+(x.asof?esc(x.asof)+"　":"")+(n?"出典："+(u?'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer">'+esc(n)+"</a>":esc(n)):"")+"</span>"}
function rows(a){return'<dl class="rows">'+a.map(function(x){return"<div><dt>"+esc(x.label)+"</dt><dd>"+esc(x.value)+src(x)+"</dd></div>"}).join("")+"</dl>"}
function shareBox(){return'<section><h2>この情報を知らせる</h2><div class="share"><button type="button" data-share>共有する</button><button type="button" data-copy>リンクをコピー</button><span id="cp" role="status"></span></div></section>'}
function records(d,cur){
  var c=closeds(d).filter(function(e){return e.id!==cur});
  return c.length?'<section><h2>過去の災害特設ページ</h2><ul class="rec">'+c.map(function(e){return'<li><a href="#'+esc(encodeURIComponent(e.id))+'">'+esc(e.title)+'</a><span class="src">'+esc(when(e.startedAt,1))+" 開設"+(e.closedAt?" ／ "+esc(when(e.closedAt,1))+" 終了":"")+"</span></li>"}).join("")+"</ul></section>":"";
}
function ph(a,t){a=arr(a).filter(function(u){return /^https:\/\//i.test(u)}).slice(0,2);return a.length?'<div class="ph n'+a.length+'">'+a.map(function(u,i){return'<a href="'+esc(u)+'" target="_blank" rel="noopener noreferrer"><img src="'+esc(u)+'" alt="'+esc(t)+'の写真'+(a.length>1?i+1:"")+'" loading="lazy" referrerpolicy="no-referrer"></a>'}).join("")+"</div>":""}
var none='<p class="none">いま掲載中の情報はありません。</p>';
function arts(a,cs,tag){return arr(a).filter(function(x){return cs.indexOf(x.corner)>=0}).sort(newestFirst("at")).map(function(x){
  return'<article><p class="am"><time>'+esc(when(x.at,1))+"</time>"+(tag?'<span class="tag">'+esc(x.corner)+"</span>":"")+(x.cat?'<span class="tag">'+esc(x.cat)+"</span>":"")+"</p><h3>"+esc(x.title)+"</h3>"+para(x.body)+ph(x.photos,x.title)+src(x)+"</article>"}).join("")}
function tline(a){return arr(a).length?'<ol class="tl">'+arr(a).slice().sort(newestFirst("at")).map(function(x){return"<li><time>"+esc(when(x.at))+"</time><div>"+esc(x.text)+src(x)+"</div></li>"}).join("")+"</ol>":""}
var LV={"不足":"a","やや不足":"b","足りている":"c","余っている":"d"};
function goods(a){
  var o=["不足","やや不足","余っている","足りている"];a=arr(a).slice().sort(function(x,y){return o.indexOf(x.level)-o.indexOf(y.level)||new Date(y.at)-new Date(x.at)});
  return a.length?'<ul class="gd">'+a.map(function(x){return'<li><span class="lv '+(LV[x.level]||"")+'">'+esc(x.level)+"</span><div><b>"+esc(x.item)+(x.need?"　"+esc(x.need):"")+"</b>"+(x.place?"<span>"+esc(x.place)+"</span>":"")+(x.note?"<span>"+esc(x.note)+"</span>":"")+"<small>"+esc(when(x.at))+" 時点</small></div></li>"}).join("")+"</ul>":"";
}
function voices(a){return arr(a).slice().sort(newestFirst("at")).map(function(x){return'<figure class="vo"><blockquote>'+para(x.text)+"</blockquote>"+ph(x.photos,x.name+"さんから届いた声")+"<figcaption>"+esc(x.name)+"さん"+(x.area?"（"+esc(x.area)+"）":"")+"　<time>"+esc(when(x.at))+"</time></figcaption></figure>"}).join("")}
var SHAKYO=[["長岡京市社会福祉協議会","https://nagaokakyo-shakyo.jp/","公式ページ"],["ボランティアについて（長岡京市社協）","https://nagaokakyo-shakyo.jp/volunteer/","登録や相談の案内"],["災害ボランティアについて（長岡京市社協）","https://nagaokakyo-shakyo.jp/disaster/","災害のときの案内"]];
/* 並び順と、入口のボタンの名前・印 */
function sections(e){
  var T=TYPES[e.type]||TYPES["その他"],end=e.status==="closed",A=e.articles,J=["職員レポート","活動報告"];
  var post=end?"":'<p class="post"><a class="btn" href="'+esc(voiceUrl(e))+'">声を投稿する</a></p><p class="note">Googleアカウントでログインして投稿します。写真は2枚までです。運営が確認してから掲載します。</p>';
  return[
    ["about","解説","📝","この災害の解説",para(e.about),"",1],
    ["news","更新情報","🕐","更新情報",tline(e.timeline)],
    ["damage","被害状況","🏚","災害被害状況",(arr(e.damage).length?rows(e.damage):"")+arts(A,["災害被害状況"]),"人数や件数は、発表のたびに変わることがあります。"],
    ["life","ライフライン","💧","ライフライン・交通",arr(e.lifeline).length?rows(e.lifeline):""],
    ["aid","支援状況","🤝","支援状況",arts(A,["支援状況"])],
    ["goods","物資","📦","物資の過不足",goods(e.goods),"状況は変わります。物資を送る前に、受け入れ先へ必ず確認してください。"],
    ["shelter","避難所","🏫","避難所・給水",arr(e.shelter).length?objLinks(e.shelter):"","開設状況は変わります。行く前に、市町村の最新の発表を確認してください。"],
    ["voice","被災者の声","💬","被災者の声",(voices(e.voices)||none)+post,"投稿は個人の体験や感想です。救助が必要なときは、投稿せずに119番へ連絡してください。"],
    ["field","現地の状況","📷","被災地の状況報告",arts(A,["被災地の状況報告"])],
    ["report","職員レポート","🗒","職員レポート・活動報告",arts(A,J,1)],
    ["support","ボランティア","🙋","ボランティア受付窓口・寄付",(arr(e.support).length?objLinks(e.support):none),"現地へ行く前に、受け入れ先の募集状況を必ず確認してください。"],
    ["shakyo","長岡京市社協","🏢","長岡京市社会福祉協議会",links(SHAKYO)],
    ["free","お知らせ・記事","📰","お知らせ・記事",arts(A,["自由記載"])],
    ["official","公式の情報","📡","公式の情報",links(T.off.map(function(k){return L[k]}))],
    ["tools","役立つツール","🧰","役立つツール",links(TOOLS)]
  ].filter(function(x){return x[4]||!x[6]});
}
function voiceUrl(e){return(PK||SID===POST_SITE?"":SITES[POST_SITE].base+DIR)+"#"+encodeURIComponent(e.id)+"/voice"}
function headHtml(e,label,cls,h1){return'<div class="top"><span class="st'+(cls||"")+'">'+label+"</span><h1>"+esc(h1||e.title)+"</h1>"}
function eventHtml(d,e){
  var end=e.status==="closed",o=opens(d),act=arr(e.actions).length?e.actions:(TYPES[e.type]||TYPES["その他"]).act,S=sections(e);
  var arcs='<a class="btn w2" href="#'+esc(encodeURIComponent(e.id))+'/archive">Archive（1週間を過ぎた記事）'+(e.archived?"　"+e.archived+"件":"")+"</a>";
  return(o.length>1&&!end?'<nav class="sw" aria-label="開設中の特設ページ">'+o.map(function(x){return'<a href="#'+esc(encodeURIComponent(x.id))+'"'+(x.id===e.id?' aria-current="page"':"")+">"+esc(x.title)+"</a>"}).join("")+"</nav>":"")+
    headHtml(e,end?"対応終了（記録）":"災害特設ページ 開設中",end?" end":"")+(e.lead?'<p class="lead">'+esc(e.lead)+"</p>":"")+
    '<dl class="meta">'+(e.area?"<dt>対象の地域</dt><dd>"+esc(e.area)+"</dd>":"")+"<dt>開設</dt><dd>"+esc(when(e.startedAt,1))+"</dd>"+
    (end?"<dt>終了</dt><dd>"+esc(when(e.closedAt||e.updatedAt,1))+"</dd>":"<dt>最終更新</dt><dd>"+esc(when(e.updatedAt||e.startedAt,1))+"</dd>")+"</dl></div>"+
    (end?'<p>この災害への対応は終了しました。掲載していた記事は、Archiveで読めます。</p><p class="post">'+arcs+"</p>":'<div class="act"><h2>いま取ってほしい行動</h2><ul>'+act.map(function(x){return"<li>"+esc(x)+"</li>"}).join("")+"</ul></div>"+calls())+
    '<nav class="grid" aria-label="このページの項目">'+S.map(function(s){return'<a href="#s-'+s[0]+'" data-jump="s-'+s[0]+'"><i aria-hidden="true">'+s[2]+"</i>"+s[1]+"</a>"}).join("")+'<a href="#'+esc(encodeURIComponent(e.id))+'/archive"><i aria-hidden="true">🗂</i>Archive</a></nav>'+
    S.map(function(s){return'<section id="s-'+s[0]+'"><h2>'+s[3]+"</h2>"+(s[4]||none)+(s[5]?'<p class="note">'+s[5]+"</p>":"")+"</section>"}).join("")+
    (end?"":'<section><h2>Archive</h2><p>記事や声は1週間掲載し、過ぎたものはArchiveに移ります。</p><p class="post">'+arcs+"</p></section>"+shareBox())+records(d,e.id);
}
/* 1週間を過ぎた記事 */
function archiveHtml(e,O){
  var g=O&&[["更新情報",tline(O.timeline),O.timeline],["被害の数字",arr(O.damage).length?rows(O.damage):"",O.damage],["ライフライン・交通",arr(O.lifeline).length?rows(O.lifeline):"",O.lifeline],["物資の過不足",goods(O.goods),O.goods],["被災者の声",voices(O.voices),O.voices]];
  if(g){var c=["災害被害状況","支援状況","被災地の状況報告","職員レポート","活動報告","自由記載"].map(function(k){return[k==="自由記載"?"お知らせ・記事":k,arts(O.articles,[k]),arr(O.articles).filter(function(x){return x.corner===k})]});g=c.concat(g).filter(function(x){return x[1]})}
  return headHtml(e,"Archive"," end")+'<p class="lead">掲載から1週間を過ぎた記事です。当時の内容のため、いまの状況とは異なります。</p></div><p class="post"><a class="btn" href="#'+esc(encodeURIComponent(e.id))+'">特設ページへ戻る</a></p>'+
    (!O?'<p class="load">'+(O===null?"Archiveを読み込めませんでした。通信できる場所で「最新に更新」を押してください。":"Archiveを読み込んでいます…")+"</p>":!g.length?"<p class=\"load\">Archiveに入っている記事は、まだありません。</p>":
    g.map(function(x,i){return'<details class="ar"'+(i<2?" open":"")+"><summary>"+x[0]+"<span>"+x[2].length+"件</span></summary>"+x[1]+"</details>"}).join(""));
}
/* 被災者の声の投稿 */
function voiceHtml(e){
  return headHtml(e,"被災者の声","","声を投稿する")+'<p class="lead">'+esc(e.title)+'</p></div><div class="act"><h2>救助が必要なときは</h2><p>この投稿では、救助を呼べません。すぐに119番（警察は110番）へ連絡してください。</p></div>'+
    '<section><h2>1. ログインする</h2><p>Googleアカウントでログインしてください。メールアドレスはサイトに出ません。</p><div id="gb"></div><p id="gw" class="who" hidden></p></section>'+
    '<form id="vf" novalidate><fieldset disabled><legend>2. 書く</legend>'+
    '<label>表示名<small>本名でなくてもかまいません</small><input name="name" maxlength="30" autocomplete="off"></label>'+
    '<label>地域<small>市町村や地区まで。番地は書かないでください</small><input name="area" maxlength="60" autocomplete="off"></label>'+
    '<label>伝えたいこと<small>1000文字まで</small><textarea name="text" maxlength="1000" rows="7"></textarea></label>'+
    '<div class="lb">写真<small>2枚まで。撮影場所の記録は送る前に消します</small></div><div class="up"><label class="pk"><span>写真1を選ぶ</span><input type="file" accept="image/*" data-p="0"></label><label class="pk"><span>写真2を選ぶ</span><input type="file" accept="image/*" data-p="1"></label></div>'+
    '<label class="ck"><input type="checkbox" name="agree"><span>ほかの人の顔や名前、車のナンバーなどが、本人の了解なく写っていたり書かれていたりしないことを確認しました。運営が確認したうえで3つのサイトに掲載され、1週間後にArchiveへ移ることに同意します。</span></label>'+
    '<input name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">'+
    '<button type="submit" class="btn">投稿する</button></fieldset><p id="vm" role="status"></p></form>'+
    '<p class="note">18歳未満の方は、保護者の方といっしょに投稿してください。掲載をやめたいときは、受付番号を添えて<a href="https://bousai0111.info/contact.html">お問い合わせ</a>からご連絡ください。</p><p class="post"><a class="btn w2" href="#'+esc(encodeURIComponent(e.id))+'">特設ページへ戻る</a></p>';
}
function voiceInit(e){
  var tok="",exp=0,ph=["",""],f=document.getElementById("vf"),m=document.getElementById("vm"),gw=document.getElementById("gw"),fs=f.querySelector("fieldset");
  function say(t,k){m.textContent=t;m.className=k||""}
  function cred(r){tok=r.credential;var p={};try{p=JSON.parse(decodeURIComponent(escape(atob(tok.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")))))}catch(x){}exp=(p.exp||0)*1000;gw.hidden=false;gw.textContent="ログインしました："+(p.email||"");fs.disabled=false}
  function ready(){google.accounts.id.initialize({client_id:CLIENT_ID,callback:cred,ux_mode:"popup",itp_support:true});google.accounts.id.renderButton(document.getElementById("gb"),{theme:"filled_blue",size:"large",text:"signin_with",locale:"ja"})}
  if(window.google&&google.accounts)ready();else{var s=document.createElement("script");s.src="https://accounts.google.com/gsi/client";s.async=true;s.onload=ready;s.onerror=function(){document.getElementById("gb").textContent="ログインの部品を読み込めませんでした。通信できる場所で開き直してください。"};document.head.appendChild(s)}
  f.addEventListener("change",function(ev){
    var t=ev.target;if(t.type!=="file"||!t.files[0])return;var i=+t.dataset.p,k=t.parentNode,u=URL.createObjectURL(t.files[0]),im=new Image();
    im.onload=function(){ /* 端末の中で縮小し、撮影場所などの記録を落とす */
      var q=Math.min(1,1400/Math.max(im.width,im.height)),c=document.createElement("canvas");c.width=Math.round(im.width*q);c.height=Math.round(im.height*q);var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);
      ph[i]=c.toDataURL("image/jpeg",.82);k.style.backgroundImage="url("+ph[i]+")";k.classList.add("on");k.querySelector("span").textContent="写真"+(i+1)+"を選び直す";
      if(!k.nextElementSibling||!k.nextElementSibling.matches(".rm")){var b=document.createElement("button");b.type="button";b.className="rm";b.textContent="写真"+(i+1)+"を外す";b.onclick=function(){ph[i]="";t.value="";k.style.backgroundImage="";k.classList.remove("on");k.querySelector("span").textContent="写真"+(i+1)+"を選ぶ";b.remove()};k.after(b)}
      say("");
    };im.onerror=function(){t.value="";say("この写真は読み込めませんでした。別の写真で試してください。","ng")};im.src=u;
  });
  f.addEventListener("submit",function(ev){
    ev.preventDefault();var v=f.elements,b=f.querySelector("[type=submit]");
    if(!v.name.value.trim())return say("表示名を入れてください。","ng");
    if(v.text.value.trim().length<5)return say("伝えたいことを書いてください。","ng");
    if(!v.agree.checked)return say("確認事項を読んで、チェックを入れてください。","ng");
    if(Date.now()>exp-3e4)return say("ログインの期限が切れました。もう一度ログインしてください。書いた内容は残っています。","ng");
    b.disabled=true;say("送信しています…");
    fetch(API,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({token:tok,no:e.id.slice(1),name:v.name.value,area:v.area.value,text:v.text.value,photos:ph.filter(String),agree:true,website:v.website.value})}).then(function(r){return r.json()}).then(function(d){
      if(!d.ok)throw new Error(d.message);
      f.reset();f.innerHTML='<div class="done"><h2>受け付けました</h2><p>運営が確認してから掲載します。</p>'+(d.id?"<p>受付番号：<b>"+esc(d.id)+"</b></p>":"")+"</div>";f.scrollIntoView({block:"center"});
    }).catch(function(x){b.disabled=false;say(x instanceof TypeError||x instanceof SyntaxError||!x.message?"送信できませんでした。書いた内容は残っています。通信を確かめて、もう一度押してください。":x.message,"ng")});
  });
}
function calls(){return'<div class="call"><a href="tel:119"><b>119</b><span>火事・救急・救助</span></a><a href="tel:110"><b>110</b><span>事件・事故</span></a><a href="tel:171"><b>171</b><span>伝言ダイヤル</span></a></div>'}
function idleHtml(d,off){
  return'<div class="top"><h1>災害特設ページ</h1><p class="lead">'+(off?"最新の情報につながりませんでした。開設中の特設ページがあるかどうかを確認できていません。少し待ってから「最新に更新」を押してください。":"現在、開設中の特設ページはありません。大きな災害が起きたときに、ここで情報をまとめてお知らせします。")+'</p></div>'+calls()+
    '<section><h2>公式の情報</h2>'+links(["warn","quake","tsunami","risk","river","haz"].map(function(k){return L[k]}))+"</section>"+
    '<section><h2>役立つツール</h2>'+links(TOOLS)+"</section>"+records(d);
}
function theme(){
  var t="";
  try{t=SID==="news"?localStorage.getItem("dwa-theme"):SID==="center"?localStorage.getItem("theme")||"light":"light"}catch(e){}
  var dark=t==="dark"||(t!=="light"&&SID==="news"&&matchMedia("(prefers-color-scheme:dark)").matches);
  document.documentElement.classList.toggle("dark",dark);
}
function page(){
  var box=document.getElementById("page"),nt=document.getElementById("notice"),me=SITES[SID],data=null,offline=false,shown="";
  theme();
  document.getElementById("home").textContent="← "+me.name;
  document.getElementById("sites").innerHTML="同じ内容を3つのサイトで公開しています：<br>"+Object.keys(SITES).map(function(k){return'<a href="'+SITES[k].base+DIR+'"'+(k===SID?' aria-current="page"':"")+">"+esc(SITES[k].name)+"</a>"}).join("");
  var view="",arc={};
  function pick(){
    var h=location.hash.slice(1).split("/"),id="";try{id=decodeURIComponent(h[0])}catch(e){}
    var f=data.events.filter(function(e){return e&&e.id===id&&(e.status!=="draft"||PK)})[0];
    view=f&&(h[1]==="archive"||(h[1]==="voice"&&f.status!=="closed"))?h[1]:"";
    return f||opens(data)[0]||null;
  }
  function body(e){
    if(!e)return idleHtml(data,offline);
    if(view==="voice")return voiceHtml(e);
    if(view==="archive")return archiveHtml(e,arc[e.id]);
    return eventHtml(data,e);
  }
  function loadArc(e){return getArchive(e.id.slice(1)).then(function(o){arc[e.id]=o},function(){if(!arc[e.id])arc[e.id]=null}).then(render)}
  function render(){
    if(!data)return;
    var e=pick(),n="";
    var h0=body(e);if(h0!==shown){box.innerHTML=h0;shown=h0;if(e&&view==="voice")voiceInit(e);if(e&&view==="archive"&&arc[e.id]===undefined)loadArc(e)} /* 内容が同じなら描き直さない（読んでいる位置を保つ） */
    document.title=(e?e.title+"｜":"")+"災害特設ページ｜"+me.name;
    if(PK)n+='<p class="pv">プレビュー：下書きも表示しています。このページのリンクは人に教えないでください</p>';
    if(offline&&e)n+="<p>最新の情報につながらないため、前に読み込んだ内容を表示しています。</p>";
    if(e&&e.status!=="closed"&&!view){
      var h=(Date.now()-new Date(e.updatedAt||e.startedAt))/36e5;
      if(h>=12)n+="<p>最後の更新から"+(h<48?Math.floor(h)+"時間":Math.floor(h/24)+"日")+"たっています。最新の状況は、下の「公式の情報」で確認してください。</p>";
    }
    nt.innerHTML=n;
  }
  function refresh(){
    return load(function(d,sure){data=d;if(sure||pick())render()}).then(function(r){
      offline=!r.ok;
      if(r.data){data=r.data;render()}
      else box.innerHTML='<div class="top"><h1>災害特設ページ</h1><p class="lead">情報を読み込めませんでした。通信できる場所で「最新に更新」を押してください。</p></div>'+calls()+"<section><h2>公式の情報</h2>"+links(["warn","quake","tsunami","risk"].map(function(k){return L[k]}))+"</section>";
    });
  }
  document.addEventListener("click",function(ev){
    var b=ev.target.closest("[data-jump],[data-reload],[data-fs],[data-share],[data-copy]");if(!b)return;
    var link=location.origin+location.pathname+location.hash;
    if(b.dataset.jump){ev.preventDefault();var t=document.getElementById(b.dataset.jump);if(t)t.scrollIntoView();}
    else if("reload" in b.dataset){b.disabled=true;b.textContent="更新中…";refresh().then(function(){var e=data&&pick();return e&&view==="archive"?loadArc(e):0}).then(function(){b.disabled=false;b.textContent="最新に更新"})}
    else if("fs" in b.dataset){var h=document.documentElement,n={"":"l",l:"xl",xl:""}[h.dataset.tfs||""];h.dataset.tfs=n;try{localStorage.setItem("dwa-toku-fs",n)}catch(e){}}
    else if("share" in b.dataset&&navigator.share)navigator.share({title:document.title,url:link}).catch(function(){});
    else copy(link).then(function(ok){document.getElementById("cp").textContent=ok?"リンクをコピーしました":"コピーできませんでした。アドレス欄からコピーしてください"});
  });
  try{document.documentElement.dataset.tfs=localStorage.getItem("dwa-toku-fs")||""}catch(e){}
  addEventListener("hashchange",function(){render();scrollTo(0,0)});
  addEventListener("online",refresh);
  document.addEventListener("visibilitychange",function(){if(!document.hidden)refresh()});
  setInterval(function(){if(!document.hidden)refresh()},18e4);
  refresh();
}
function copy(t){return navigator.clipboard?navigator.clipboard.writeText(t).then(function(){return true},function(){return false}):Promise.resolve(false)}

window.DWATokusetsu={page:page};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",banner);else banner();
})();
