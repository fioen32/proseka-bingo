(() => {
"use strict";
const DB=ChallengeStorage,S=ChallengeState,I=ChallengeImage,T=ChallengeTransfer,U=ChallengeExportUI,{$,el,status}=U;
const id=new URLSearchParams(location.search).get("id");
let bundle=null,prefs=I.settings(),page=0,generation=0,saveChain=Promise.resolve(),blob=null,shareUrl="",rendering=false,codeBusy=false;
const canvas=$("canvas"),ctx=canvas.getContext("2d"),cache=new Map();
const opt=(select,value,label)=>select.append(new Option(label,value));
for(const [k,v] of Object.entries(I.TYPES))opt($("type"),k,v);
for(const [k,v] of Object.entries({white:"ホワイト",dark:"ダーク",pink:"ピンク",blue:"ブルー",purple:"パープル",mint:"ミント",custom:"自由指定"}))opt($("theme"),k,v);
for(const u of MusicData.UNITS)opt($("theme"),"unit:"+u.name,u.name);
for(const [k,v] of Object.entries(I.FLAGS)){const label=el("label"),input=el("input");input.type="checkbox";input.dataset.flag=k;label.className="ch-check";label.append(input,document.createTextNode(v));$("flags").append(label);}
const fields=["type","title","subtitle","theme","color","ratio"];
function controls(){for(const k of fields)$(k).value=prefs[k];for(const input of $("flags").querySelectorAll("input"))input.checked=prefs.flags[input.dataset.flag];}
function read(){const flags=Object.fromEntries([...$("flags").querySelectorAll("input")].map(x=>[x.dataset.flag,x.checked]));return I.settings({...Object.fromEntries(fields.map(k=>[k,$(k).value])),flags});}
function save(){const value=structuredClone(prefs);$("save-state").textContent="保存中…";saveChain=saveChain.catch(()=>{}).then(()=>DB.saveImageSettings(id,value)).then(()=>{$("save-state").textContent="画像設定を保存しました。";},e=>{$("save-state").textContent="設定を保存できません："+e.message;});}
function image(row){
    const key=row.jacket;
    if(cache.has(key))return cache.get(key);
    const promise=new Promise(resolve=>{const img=new Image();let done=false;const finish=v=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;resolve(v);};const timer=setTimeout(()=>finish(null),7000);img.onload=()=>finish(img);img.onerror=()=>finish(null);img.src=MusicData.jacketUrl(row);});
    cache.set(key,promise);if(cache.size>96)cache.delete(cache.keys().next().value);return promise;
}
const pct=v=>(v*100).toFixed(1)+"%";
function palette(bg){const rgb=bg.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);const dark=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722<.34;return dark?{fg:"#ffffff",sub:"#e3ebec",panel:"#ffffff22",accent:"#64e6cb",track:"#ffffff33"}:{fg:"#203c40",sub:"#41575d",panel:"#ffffffb8",accent:"#087f71",track:"#bddbd7"};}
function box(x,y,w,h,color,r=16){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function cut(t,w){const chars=Array.from(String(t));if(ctx.measureText(chars.join("")).width<=w)return chars.join("");while(chars.length&&ctx.measureText(chars.join("")+"…").width>w)chars.pop();return chars.join("")+"…";}
let pal=null;
function txt(t,x,y,size=30,weight=500,w=1400,color=pal.fg,align="left"){
    ctx.font=weight+" "+size+"px 'Noto Sans JP','Yu Gothic',Meiryo,sans-serif";ctx.textBaseline="top";ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(cut(t,w),x,y);
}
function progress(x,y,w,h,rate){box(x,y,w,h,pal.track,h/2);if(rate>0)box(x,y,w*Math.min(1,rate),h,pal.accent,h/2);}
function draw(plan,items,images){
    const f=prefs.flags,r=bundle.record,c=r.counts,s=bundle.summary,W=plan.width,H=plan.height,bg=I.color(prefs);
    canvas.width=W;canvas.height=H;pal=palette(bg);ctx.fillStyle=bg;ctx.fillRect(0,0,W,H);
    const margin=60,inner=W-2*margin;
    txt(I.TYPES[prefs.type],margin,42,27,700,inner,pal.accent);
    txt(prefs.title||r.name,margin,82,52,800,inner);
    if(prefs.subtitle)txt(prefs.subtitle,margin,149,30,500,inner,pal.sub);
    let y=prefs.subtitle?195:155;
    if(f.progress||f.plays){
        const parts=[];if(f.progress)parts.push(c.achieved+" / "+c.total+"曲  "+pct(c.rate));if(f.plays)parts.push("総プレイ "+c.plays+"回");
        txt(parts.join("   |   "),margin,y,33,700,inner);y+=47;
        if(f.progress){progress(margin,y,inner,12,c.rate);y+=27;}
    }
    const footer=[];if(f.dates)footer.push("開始 "+U.stamp(r.startedAt)+(r.endedAt?"　終了 "+U.stamp(r.endedAt):""));if(f.elapsed)footer.push("経過 "+U.elapsed(S.elapsed(r)));if(f.badges&&prefs.type!=="memory")footer.push("記念バッジ "+Object.keys(s.badges||{}).length+"個");if(f.site)footer.push("楽曲ビンゴ feat. プロセカ");
    const bottom=H-42-footer.length*32-44;
    if(["all","achieved","remaining"].includes(prefs.type)){
        const cols=8,rows=Math.ceil(plan.size/cols),gap=12,cellW=(inner-gap*(cols-1))/cols,cellH=(bottom-y-gap*(rows-1))/rows;
        if(!items.length)txt("該当楽曲はありません",W/2,y+50,34,600,inner,pal.sub,"center");
        items.forEach((row,i)=>{
            const x=margin+(i%cols)*(cellW+gap),top=y+Math.floor(i/cols)*(cellH+gap),marked=Object.hasOwn(s.marks,String(row.id));
            const lines=Number(f.title)+Number(f.unit)+Number(f.appearances),side=Math.max(36,Math.min(cellW-8,cellH-lines*20-7)),ix=x+(cellW-side)/2,iy=top+3;
            box(x,top,cellW,cellH,pal.panel,10);
            if(images?.[i]){ctx.drawImage(images[i],ix,iy,side,side);}else{box(ix,iy,side,side,pal.track,5);txt("♪",ix+side/2,iy+side*.30,32,700,side,pal.sub,"center");}
            if(f.dim&&!marked){ctx.fillStyle="#00000066";ctx.fillRect(ix,iy,side,side);}
            if(f.check&&marked){box(ix+side-35,iy+4,31,31,"#087f71",15);txt("✓",ix+side-19,iy+7,24,800,31,"#ffffff","center");}
            let ty=iy+side+3;
            if(f.title){txt(row.title,x+cellW/2,ty,17,700,cellW-8,pal.fg,"center");ty+=20;}
            if(f.unit){txt(row.unit,x+cellW/2,ty,16,500,cellW-8,pal.sub,"center");ty+=20;}
            if(f.appearances)txt((s.appearances[row.id]||0)+"回",x+cellW/2,ty,16,600,cellW-8,pal.sub,"center");
        });
    }else if(prefs.type==="ranking"||prefs.type==="memory"){
        const isRank=prefs.type==="ranking",rowH=Math.min(65,(bottom-y)/plan.size);
        if(!items.length||(!isRank&&!f.badges))txt("表示する記録はありません",margin,y+20,30,600,inner,pal.sub);
        else items.forEach((row,i)=>{
            const yy=y+i*rowH;box(margin,yy,inner,rowH-4,pal.panel,8);
            if(isRank){
                txt(String(page*plan.size+i+1),margin+20,yy+10,26,800,75,pal.accent);
                const songX=margin+100;let label=f.title?row.title:"楽曲 ID "+row.id;
                if(f.unit)label+=" / "+row.unit;
                txt(label,songX,yy+10,25,600,inner-290);
                if(f.appearances)txt(s.appearances[row.id]+"回",W-margin-20,yy+10,27,800,170,pal.accent,"right");
            }else{txt(row.label,margin+20,yy+10,26,700,inner-540);if(f.dates)txt(U.stamp(row.at),W-margin-20,yy+10,22,500,450,pal.sub,"right");}
        });
    }else{
        if(prefs.type==="summary"&&f.progress){
            box(margin,y,inner,190,pal.panel,22);txt("達成率",margin+32,y+20,32,700,inner);txt(pct(c.rate),margin+32,y+60,78,800,inner,pal.accent);txt("残り "+c.remaining+"曲",W-margin-30,y+78,35,600,450,pal.sub,"right");y+=215;
        }
        if(f.unitRate){
            const groups=S.groups(bundle.targets.filter(t=>!t.removedAt),s,t=>t.unit).sort((a,b)=>MusicData.UNITS.findIndex(u=>u.name===a.label)-MusicData.UNITS.findIndex(u=>u.name===b.label));
            const height=Math.min(128,(bottom-y-20)/Math.max(1,groups.length));
            for(const g of groups){box(margin,y,inner,height-8,pal.panel,12);txt(g.label,margin+24,y+11,29,700,inner-460);txt(g.achieved+"/"+g.total+"曲  "+pct(g.rate),W-margin-24,y+12,28,700,420,pal.accent,"right");progress(margin+24,y+height-32,inner-48,12,g.rate);y+=height;}
        }else if(prefs.type==="units")txt("ユニット別達成率は非表示です",margin,y+20,32,600,inner,pal.sub);
    }
    let fy=bottom+12;for(const line of footer){txt(line,margin,fy,22,500,inner,pal.sub);fy+=32;}
    if(plan.pages>1)txt((page+1)+" / "+plan.pages,W-margin,H-36,22,700,250,pal.sub,"right");
}
function readyButtons(){const ready=!rendering&&!!blob;$("download").disabled=!ready;$("native-share").disabled=!ready||typeof navigator.share!=="function";}
async function render(){
    const token=++generation,plan=I.layout(bundle,prefs);page=Math.min(page,plan.pages-1);const rows=plan.items.slice(page*plan.size,(page+1)*plan.size);
    $("page").textContent=(page+1)+" / "+plan.pages+"ページ";$("prev").disabled=page===0;$("next").disabled=page+1>=plan.pages;
    $("image-info").textContent=plan.width+" × "+plan.height+" px"+(plan.pages>1?" · 自動分割（ページごとに保存）":"");
    rendering=true;blob=null;readyButtons();draw(plan,rows,null);
    const images=["all","achieved","remaining"].includes(prefs.type)?await Promise.all(rows.map(image)):null;
    if(token!==generation)return;
    draw(plan,rows,images);
    const out=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    if(token!==generation)return;
    blob=out;rendering=false;readyButtons();if(!out)status("PNGの生成に失敗しました。",true);else if(images?.some(x=>!x))status("一部ジャケットを読み込めなかったため代替表示しています。",true);else status("");
}
function changed(e){prefs=read();if(e?.target?.id==="type"||e?.target?.id==="ratio")page=0;save();render().catch(error=>status(error.message,true));}
for(const k of fields)$(k).addEventListener("input",changed);
$("flags").addEventListener("change",changed);
$("prev").onclick=()=>{if(page>0){page--;render().catch(e=>status(e.message,true));}};$("next").onclick=()=>{if(page<I.layout(bundle,prefs).pages-1){page++;render().catch(e=>status(e.message,true));}};
const filename=()=>U.safeName(prefs.title||bundle.record.name)+"-"+prefs.type+"-"+(page+1)+".png";
$("download").onclick=()=>{if(blob)U.download(blob,filename());};
$("native-share").onclick=async()=>{if(!blob)return;try{const file=new File([blob],filename(),{type:"image/png"});if(!navigator.canShare?.({files:[file]}))throw Error("画像ファイル共有に対応していません。PNG保存を利用してください。");await navigator.share({files:[file],title:prefs.title||bundle.record.name});}catch(e){if(e.name!=="AbortError")status(e.message,true);}};
$("generate").onclick=async()=>{
    if(codeBusy)return;codeBusy=true;$("generate").disabled=true;$("share-info").textContent="共有コードを作成中…";
    try{const songs=await MusicData.load({includeUnavailable:true});const code=await T.encode(T.payload(bundle,songs));$("code").value=code;$("copy-code").disabled=false;
        const url=new URL("challenge-share.html",location.href);url.hash=code;shareUrl=url.href.length<=8000?url.href:"";$("url").value=shareUrl;$("copy-url").disabled=!shareUrl;
        $("share-info").textContent=shareUrl?"共有URLとコードを作成しました。送信先で現在の進捗を閲覧・引き継ぎできます。":"共有データが長いためURLは発行しません。共有コードを使用してください。";
    }catch(e){$("share-info").textContent=e.message;}finally{codeBusy=false;$("generate").disabled=false;}
};
const siteUrl=()=>new URL("index.html",location.href).href;
const shareText=()=>T.shareText(bundle,shareUrl||siteUrl());
const copy=async v=>{try{await U.copy(v);$("share-info").textContent="コピーしました。";}catch(e){$("share-info").textContent=e.message;}};
$("copy-code").onclick=()=>copy($("code").value);$("copy-url").onclick=()=>copy(shareUrl);$("copy-text").onclick=()=>copy(shareText());
$("share-x").onclick=()=>{const url=new URL("https://twitter.com/intent/tweet");url.searchParams.set("text",T.shareText(bundle,siteUrl()));window.open(url.href,"_blank","noopener,noreferrer");};
$("share-text").onclick=async()=>{if(typeof navigator.share!=="function"){copy(shareText());return;}try{await navigator.share({text:shareText()});}catch(e){if(e.name!=="AbortError")$("share-info").textContent=e.message;}};
(async()=>{try{bundle=await DB.get(id);$("back").href="challenge-play.html?id="+encodeURIComponent(id);prefs=I.settings(bundle.record.imageSettings);controls();$("body").hidden=false;await render();}catch(e){status(e.message,true);}})();
})();
