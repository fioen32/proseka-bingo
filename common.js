
// =========================
// 共通ヘッダー
// =========================

function setupCommonHeader() {

    const logo =
        document.querySelector(".site-logo");

    if (logo && logo.tagName === "A") {
        logo.textContent = "楽曲ビンゴ feat. プロセカ";
        return;
    }
    if (!logo) {
        return;
    }

    const link =
        document.createElement("a");

    link.className = logo.className;

    link.textContent = "楽曲ビンゴ feat. プロセカ";

    link.href = "./index.html";

    logo.replaceWith(link);

}


// =========================
// 共通フッター
// =========================

function setupCommonFooter() {

    if (document.querySelector(".site-footer")) {
        return;
    }

    const footer =
        document.createElement("footer");

    footer.className = "site-footer";

    footer.innerHTML = `
        <p>
            楽曲ビンゴ feat. プロセカ
        </p>

        <p>
            本サイトは非公式ファンサイトです。<br>
            ゲーム運営会社および権利者とは
            関係ありません。
        </p>

        <p>
            <a href="./index.html">
                トップページ
            </a>
        </p>
    `;

    const existing = document.querySelector("body > footer");
    if (existing) existing.replaceWith(footer);
    else document.body.appendChild(footer);

}


// =========================
// 初期化
// =========================

function initializeCommon() {

    setupTheme();
    setupConfiguredLinks();
    setupReleaseNotes();
    setupCommonHeader();

    setupCommonFooter();
    setupMobileNav();

}

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        initializeCommon
    );

} else {

    initializeCommon();

}

function setupTheme() {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const key = "prosekaBingoV1:theme";
    let mode = "system";
    try { mode = localStorage.getItem(key) || "system"; } catch {}
    if (!["system","light","dark"].includes(mode)) mode="system";
    const select = document.querySelector("[data-theme-select]");
    function apply(){ document.documentElement.dataset.theme = mode === "system" ? (media.matches ? "dark" : "light") : mode; if(select) select.value=mode; }
    if(select) select.addEventListener("change",()=>{ mode=select.value; try{localStorage.setItem(key,mode);}catch{} apply(); });
    function reloadTheme(){try{mode=localStorage.getItem(key)||"system";}catch{mode="system";}if(!["system","light","dark"].includes(mode))mode="system";apply();}
    window.addEventListener("bingo-settings-restored",reloadTheme);
    window.addEventListener("storage",e=>{if(e.key===key||e.key===null)reloadTheme();});
    if(media.addEventListener)media.addEventListener("change",apply);else media.addListener(apply);
    apply();
}

function setupConfiguredLinks() {
    document.querySelectorAll("[data-config-link]").forEach(a => {
        const key=a.dataset.configLink;
        try {
            const u=new URL(window.BingoConfig?.[key] || "");
            if(u.protocol!=="https:" || u.username || u.password) return;
            if(key==="contactUrl" && !(u.hostname==="forms.gle" || (u.hostname==="docs.google.com" && u.pathname.startsWith("/forms/") && u.pathname.endsWith("/viewform")))) return;
            a.href=u.href; a.target="_blank"; a.rel="noopener noreferrer"; a.hidden=false;
            document.querySelectorAll("[data-config-placeholder]").forEach(e=>{if(e.dataset.configPlaceholder===key)e.hidden=true;});
        } catch {}
    });
}

function setupMobileNav(){
    if(document.querySelector(".mobile-nav"))return;
    const nav=document.createElement("nav");
    nav.className="mobile-nav mobile-nav-wide";
    nav.setAttribute("aria-label","メインナビゲーション");
    const current=location.pathname.split("/").pop();
    for(const [text,url,page] of [["ホーム","index.html","index.html"],["作成","create.html?new=1","create.html"],["マイビンゴ","history.html","history.html"],["共有","index.html#share","share.html"],["チャレンジ","challenge.html","challenge.html"]]){
        const a=document.createElement("a");a.href=url;a.textContent=text;if(current===page)a.setAttribute("aria-current","page");nav.append(a);
    }
    document.body.append(nav);
}

function setupReleaseNotes(){
    const mode=window.BingoConfig?.eligibility;
    const provisional=mode==="provisional";
    const confirmed=mode==="confirmed";
    const messages={
        hero: provisional?"先行公開版・選曲対象は暫定":confirmed?"確認済み楽曲からカードを作成":"開発版・カード作成とプレイに対応",
        announcement: provisional?"先行公開中です。チアフルライブの正式な抽選範囲は未確認のため、管理者の判断で対象外曲を除いた暫定候補を使用しています。今後、確認結果に応じて更新します。":confirmed?"確認済み楽曲のみ抽選します。新曲等の未確認楽曲は順次確認します。":"チアフルライブの正式な選曲対象は確認中です。",
        faq: provisional?"先行公開版は管理者が対象外と判断した曲を除いた暫定候補を使います。実際のチアフルライブで選曲されない楽曲が含まれる可能性があります。確認結果に応じて更新します。":confirmed?"選曲対象と確認した楽曲のみ抽選します。未確認楽曲は抽選対象外です。":"開発版では対象未確認の楽曲も抽選されます。",
        challenge: provisional?"選曲対象は暫定です。実際のチアフルライブで選曲されない曲が含まれる可能性があります。":confirmed?"新規チャレンジは確認済みの選曲対象から開始します。":"開発用の選曲対象を使用しています。",
        version: provisional?"0.9.0 先行公開版":confirmed?"0.9.0 確認済みモード":"0.9.0 公開準備"
    };
    document.querySelectorAll("[data-release-note]").forEach(el=>{const msg=messages[el.dataset.releaseNote];if(msg)el.textContent=msg;});
    document.querySelectorAll(".support-footer p").forEach(el=>{if(el.textContent.trim()==="非公式ファン制作・開発版")el.textContent="非公式ファン制作";});
}
