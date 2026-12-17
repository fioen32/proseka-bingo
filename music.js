(() => {
"use strict";
const UNITS = [
    {
        name: "バーチャル・シンガー",
        color: "#33bbaa",
        background: "#eaf9f6"
    },
    {
        name: "Leo/need",
        color: "#4455dd",
        background: "#eef0ff"
    },
    {
        name: "MORE MORE JUMP！",
        color: "#88bb44",
        background: "#f3fae9"
    },
    {
        name: "Vivid BAD SQUAD",
        color: "#ee1166",
        background: "#fff0f5"
    },
    {
        name: "ワンダーランズ×ショウタイム",
        color: "#ff9900",
        background: "#fff5e5"
    },
    {
        name: "25時、ナイトコードで。",
        color: "#884499",
        background: "#f6eef9"
    },
    {
        name: "その他",
        color: "#999999",
        background: "#f5f5f5"
    }
];


const collator = new Intl.Collator("ja", {numeric:true});
const normalize = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0)-96));
async function load({includeUnavailable=false} = {}) {
    const response = await fetch("./data/musics.json", {cache:"no-store"});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data) || !data.length) throw new Error("楽曲データが不正です");
    return includeUnavailable ? data : data.filter(m => m.isAvailable !== false);
}
function eligibilityMode(){const mode=window.BingoConfig?.eligibility;return ["confirmed","provisional"].includes(mode)?mode:"development";}
function eligible(m, mode=eligibilityMode()){return !!m && m.isAvailable!==false && (mode==="confirmed"?m.isCheerfulEligible===true:m.isCheerfulEligible!==false);}
function filter(musics, {units = UNITS.map(u=>u.name), musicType="all", query="", years=null, eligibility=eligibilityMode()} = {}) {
    const q = normalize(query).trim();
    return musics.filter(m => eligible(m,eligibility) && (!years || years.map(String).includes(String(m.publishedDate).slice(0,4))) && units.includes(m.unit) && (musicType === "all" || (musicType === "original" && m.isOriginal === true) || (musicType === "cover" && m.isOriginal === false)) && (!q || [m.title,m.reading,m.lyricist,m.composer].some(v=>normalize(v).includes(q))));
}
function sort(musics, order="reading") {
    return [...musics].sort((a,b)=> (order === "date" ? String(a.publishedDate).localeCompare(String(b.publishedDate)) : order === "unit" ? UNITS.findIndex(u=>u.name===a.unit)-UNITS.findIndex(u=>u.name===b.unit) : collator.compare(a.reading || a.title,b.reading || b.title)) || a.id-b.id);
}
window.MusicData = Object.freeze({UNITS,load,filter,sort,eligible,eligibilityMode,jacketUrl:m=>`./jackets/${encodeURIComponent(m.jacket)}.png`});
})();
