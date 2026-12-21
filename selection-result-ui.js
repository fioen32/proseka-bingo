(() => {
"use strict";
const U=MusicSelectionUI,{element:el}=U;
function songCard(t,eligible){
    const card=el("article",undefined,"ms-song ms-result-song"),art=el("div",undefined,"ms-result-art"),image=el("img");
    image.alt="";image.loading="lazy";image.decoding="async";image.src=MusicData.jacketUrl(t);
    const alternate=el("span","画像なし","ms-img-fallback");alternate.hidden=true;
    image.onerror=()=>{image.hidden=true;alternate.hidden=false;};art.append(image,alternate);
    card.append(art,el("strong",t.title),el("small",t.unit));
    const note=eligible?(eligible.has(t.id)?"":"現在対象外"):(t.removedAt?"保存時に対象外":"");
    if(note){card.classList.add("ms-archived");card.append(el("small",note,"ms-result-archived"));}
    return card;
}
function statEntries(stats,kind){
    if(kind==="units")return Object.entries(stats.units);
    if(kind==="types")return [["書き下ろし",stats.types.original],["既存曲",stats.types.cover]];
    return Object.entries(stats.years).sort(([a],[b])=>b.localeCompare(a)).map(([y,n])=>[y+"年",n]);
}
function statTable(root,stats,kind,total){
    const list=el("div",undefined,"ms-stat-list");
    for(const [label,n] of statEntries(stats,kind)){
        const row=el("div",undefined,"ms-stat-row"),p=el("progress");
        p.max=Math.max(1,total);p.value=n;p.setAttribute("aria-label",label+" "+n+"曲");
        row.append(el("span",label),el("strong",n+"曲"),p);list.append(row);
    }
    root.replaceChildren(list);
}
function compareStats(root,a,b,kind){
    const av=new Map(statEntries(a,kind)),bv=new Map(statEntries(b,kind));
    const labels=[...new Set([...av.keys(),...bv.keys()])];if(kind==="years")labels.sort((x,y)=>y.localeCompare(x));
    const table=el("table",undefined,"ms-compare-table"),head=el("thead"),tr=el("tr");
    for(const label of ["分類","A","B"]){const th=el("th",label);th.scope="col";tr.append(th);}head.append(tr);table.append(head);
    const body=el("tbody");
    for(const label of labels){const line=el("tr"),th=el("th",label);th.scope="row";line.append(th,el("td",(av.get(label)||0)+"曲"),el("td",(bv.get(label)||0)+"曲"));body.append(line);}
    table.append(body);root.replaceChildren(table);
}
async function copy(text,dialog,area){
    try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true;}}catch{}
    area.value=text;dialog.showModal();area.focus();area.select();return false;
}
window.MusicSelectionResultUI=Object.freeze({songCard,statTable,statEntries,compareStats,copy});
})();
