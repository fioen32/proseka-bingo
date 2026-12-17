(()=>{
"use strict";
const $=id=>document.getElementById(id),status=t=>$("status").textContent=t;
let card,p,songs,canStart=false;
function button(t,fn,disabled=false){const b=document.createElement("button");b.className="btn";b.textContent=t;b.disabled=disabled;b.onclick=async()=>{try{await fn();}catch(e){status(e.message);}};$("actions").append(b);}
function copy(t){$("output").value=t;$("output").focus();$("output").select();const note=t.length>2000?" 長い場合はカードコード・JSON保存をご利用ください。":"";return navigator.clipboard?.writeText(t).then(()=>status("コピーしました。"+note),()=>status("選択した内容を手動でコピーしてください。"+note))||status("選択した内容を手動でコピーしてください。"+note);}
function save(progress,edit=false){
    const id=Session.id(),base={id,name:p.name,size:p.size,cells:p.cells,locked:p.locked,filters:p.filters,imageSettings:p.imageSettings};
    if(edit){const d=Session.saveDraft({...base,songs});location.href="create.html?id="+encodeURIComponent(d.id);return;}
    if(!progress&&!canStart)throw Error("現在の抽選対象外の曲があります。編集してから開始してください。");
    const attempt=Session.attempt();
    if(progress)Object.assign(attempt,{marked:p.marked,startedAt:p.startedAt,completedAt:p.completedAt});
    BingoStorage.saveCard({...base,songs,attempt,history:[],createdAt:new Date().toISOString()});
    location.href="play.html?id="+encodeURIComponent(id);
}
async function init(){
    const id=new URLSearchParams(location.search).get("id");
    if(id){
        card=BingoStorage.getCard(id);if(!card)throw Error("カードが見つかりません。");$("name").textContent=card.name;
        for(const [label,progress] of [["カード",false],["進捗",true]]){
            button(label+"共有URLをコピー",()=>copy(BingoShare.url(BingoShare.encode(BingoShare.payload(card,progress)))));
            button(label+"コードをコピー（曲名情報付き）",()=>copy(BingoShare.encode(BingoShare.payload(card,progress,true))));
        }
        button("進捗テキストをコピー",()=>copy(BingoShare.text(card)));
        button("Xに投稿",()=>window.open("https://twitter.com/intent/tweet?text="+encodeURIComponent(BingoShare.text(card)),"_blank","noopener,noreferrer"));
        button("端末の共有メニュー",async()=>{if(!navigator.share)return copy(BingoShare.text(card));await navigator.share({title:card.name,text:BingoShare.text(card),url:BingoShare.url(BingoShare.encode(BingoShare.payload(card,true)))});});
        status("URLは短い形式です。配信状況が変わった場合に備えるなら、曲名情報付きコードまたはマイビンゴのJSON保存をご利用ください。");
        return;
    }
    p=BingoShare.decode(location.hash.slice(1));$("name").textContent=p.name;
    const all=await MusicData.load({includeUnavailable:true});
    songs=BingoShare.resolveSongs(p,all);const map=new Map(songs.map(m=>[m.id,m]));
    canStart=songs.every(m=>MusicData.eligible(m));
    const marked=p.kind==="progress"?p.marked:[],s=Bingo.analyze(p.size,p.cells,marked);
    $("summary").textContent=`${p.size}×${p.size}・達成 ${s.achieved}/${s.total}曲・ビンゴ ${s.completed.length}`;
    $("board").style.gridTemplateColumns=`repeat(${p.size},minmax(0,1fr))`;
    for(const mid of p.cells){
        const div=document.createElement("div");div.className="panel";
        if(mid==="FREE")div.textContent="FREE ✓";
        else{
            const m=map.get(mid),im=document.createElement("img");im.src=MusicData.jacketUrl(m);im.alt="";im.loading="lazy";im.onerror=()=>im.remove();
            div.append(im,document.createTextNode((marked.includes(mid)?"✓ ":"")+m.title));
            if(!MusicData.eligible(m)){const info=document.createElement("small");info.textContent="対象外・未確認";div.append(info);}
        }
        $("board").append(div);
    }
    button("最初から開始",()=>save(false),!canStart);
    button("編集して開始",()=>save(false,true));
    if(p.kind==="progress")button("進捗を引き継ぐ",()=>save(true));
    status(canStart?"閲覧だけでは保存されません。":"対象外・未確認の曲を含みます。新規開始する場合は編集してください。過去の進捗はそのまま引き継げます。");
}
init().catch(e=>status(e.message));
})();
