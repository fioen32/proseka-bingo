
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
    nav.className="mobile-nav";
    nav.setAttribute("aria-label","メインナビゲーション");
    const current=location.pathname.split("/").pop();
    for(const [text,url,page] of [["ホーム","index.html","index.html"],["作成","create.html?new=1","create.html"],["マイビンゴ","history.html","history.html"],["共有","index.html#share","share.html"]]){
        const a=document.createElement("a");a.href=url;a.textContent=text;if(current===page)a.setAttribute("aria-current","page");nav.append(a);
    }
    document.body.append(nav);
}
