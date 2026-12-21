(() => {
"use strict";
const S=MusicSelectionState,D=ChallengeState,I=MusicSelectionImage;
const FORMAT="proseka-selection-backup",MAX_BYTES=64*1024*1024,MAX_JSON=4*1024*1024,MAX_CODE=500000,MAX_URL=8000;
const fail=m=>{throw Error(m||"セレクションデータの形式が不正です。");};
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
const pick=(x,keys)=>{if(!object(x))fail();return Object.fromEntries(keys.filter(k=>Object.hasOwn(x,k)).map(k=>[k,x[k]]));};
const array=(x,max)=>{if(!Array.isArray(x)||x.length>max)fail("データの件数が不正です。");return x;};
const iso=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const mode=x=>["development","provisional","confirmed"].includes(x);
const ROW=["id","title","reading","unit","lyricist","composer","isOriginal","publishedDate","jacket","eligibility","addedAt","removedAt"];
const targets=x=>array(x,5000).map(t=>pick(t,ROW));
function metadata(x){return {updatedAt:typeof x?.updatedAt==="string"&&x.updatedAt.length<=64&&Number.isFinite(Date.parse(x.updatedAt))?x.updatedAt:null,sha256:typeof x?.sha256==="string"&&/^[a-f0-9]{64}$/i.test(x.sha256)?x.sha256:null};}
function review(x){if(!object(x)||!iso(x.at)||!mode(x.mode))fail("楽曲更新履歴が不正です。");return {at:x.at,mode:x.mode,metadata:metadata(x.metadata)};}
function round(x){
    if(x===null)return null;
    const r=pick(x,["number","order","phase","dirty","ids","initialCount","page","confirmed"]);
    array(r.ids,5000);array(r.confirmed,Math.ceil(5000/9));return r;
}
function history(x){return array(x,S.HISTORY_LIMIT).map(h=>{
    const v=pick(h,["selected","held","excluded","fixed","round"]);for(const k of ["selected","held","excluded","fixed"])array(v[k],5000);
    if(Object.hasOwn(v,"round"))v.round=round(v.round);return v;
});}
function workspace(x){
    const w=pick(x,["mode","order","goal","stage","states","fixed","selectedOrder","round","view","undo","redo"]);
    if(!object(w.states)||Object.keys(w.states).length>5000)fail();
    w.states=Object.fromEntries(Object.entries(w.states));
    w.goal=pick(w.goal,["kind","size","free","count"]);w.view=pick(w.view,["query","order","layout","status","unit","musicType","year","deepList"]);
    array(w.fixed,5000);array(w.selectedOrder,5000);w.round=round(w.round);w.undo=history(w.undo);w.redo=history(w.redo);return w;
}
function validate(raw){
    if(!object(raw))fail();
    const r=pick(raw.record,["id","revision","schemaVersion","status","name","favorite","createdAt","updatedAt","lastOpenedAt","mode","goalCount","eligibilityMode","creationFilters","sourceMetadata","sourceScope","counts","completedAt","editing","imageSettings","lastCatalogReview"]);
    if(!object(r.creationFilters))fail();
    r.creationFilters=S.filters(pick(r.creationFilters,["units","years","musicType"]));r.sourceMetadata=metadata(r.sourceMetadata);
    r.counts=pick(r.counts,["total","stored","selected","held","excluded","fixed"]);
    if(Object.hasOwn(r,"imageSettings"))r.imageSettings=I.settings(r.imageSettings);
    if(Object.hasOwn(r,"lastCatalogReview"))r.lastCatalogReview=review(r.lastCatalogReview);
    const b={record:r,targets:targets(raw.targets),workspace:workspace(raw.workspace)};
    if(raw.result!=null){
        const v=pick(raw.result,["completedAt","targets","workspace","lastCatalogReview"]);
        v.targets=targets(v.targets);v.workspace=workspace(v.workspace);if(Object.hasOwn(v,"lastCatalogReview"))v.lastCatalogReview=review(v.lastCatalogReview);b.result=v;
    }
    return S.validateBundle(b);
}
function pack(bundles){
    if(!Array.isArray(bundles)||!bundles.length||bundles.length>S.LIMIT)fail("保存対象がありません。");
    const p={format:FORMAT,version:1,createdAt:D.now(),records:bundles.map(validate)};
    if(new Set(p.records.map(b=>b.record.id)).size!==p.records.length)fail("IDが重複しています。");
    return p;
}
function unpack(raw){
    if(!object(raw)||raw.format!==FORMAT||raw.version!==1||!iso(raw.createdAt))fail("対応していないバックアップ形式です。");
    const rows=array(raw.records,S.LIMIT).map(validate);
    if(!rows.length||new Set(rows.map(b=>b.record.id)).size!==rows.length)fail("バックアップの件数・IDが不正です。");return rows;
}
function reidentify(b,at=D.now()){
    const clean=validate(b);clean.record={...clean.record,id:D.uid(),revision:D.uid(),updatedAt:at,lastOpenedAt:null};
    return S.validateBundle(clean);
}
// Shared snapshots include ONLY published selections, not unselected songs, edits or undo history.
function payload(b,raw=b.record.imageSettings){
    const r=b.record,rows=S.resultRows(b);
    return {v:1,name:r.name,createdAt:r.createdAt,completedAt:r.completedAt,mode:r.eligibilityMode,filters:r.creationFilters,imageSettings:I.settings(raw),rows:targets(rows)};
}
function fromPayload(p){
    if(!object(p)||p.v!==1||!iso(p.createdAt)||!iso(p.completedAt)||!mode(p.mode)||!object(p.filters))fail("共有データが不正です。");
    const t=targets(p.rows);if(!t.length)fail("共有楽曲がありません。");
    const selectedOrder=t.map(t=>t.id);
    const w={mode:"easy",order:"unit",goal:{kind:"custom",count:t.length},stage:"easy",states:Object.fromEntries(selectedOrder.map(id=>[id,"selected"])),fixed:[],selectedOrder,round:null,view:{query:"",order:"unit"},undo:[],redo:[]};
    const r={id:D.uid(),revision:D.uid(),schemaVersion:S.VERSION,status:"completed",editing:false,name:S.name(p.name),favorite:false,createdAt:p.createdAt,completedAt:p.completedAt,updatedAt:D.now(),lastOpenedAt:null,mode:"easy",goalCount:t.length,eligibilityMode:p.mode,creationFilters:S.filters(pick(p.filters,["units","years","musicType"])),sourceMetadata:metadata(),counts:S.counts(t,w),imageSettings:I.settings(p.imageSettings)};
    return validate({record:r,targets:t,workspace:w,result:{completedAt:p.completedAt,targets:structuredClone(t),workspace:structuredClone(w)}});
}
function extract(input){
    let c=String(input).trim();if(c.length>MAX_CODE+2048)fail("共有コードが長すぎます。");
    if(/^https?:\/\//i.test(c)){const u=new URL(c);if(!u.pathname.endsWith("/selection-share.html"))fail("セレクション共有URLではありません。");c=u.hash.slice(1);}
    if(c.length>MAX_CODE||!/^PS1\.[zj][A-Za-z0-9_-]+$/.test(c))fail("共有コードが不正です。");
    return c;
}
function b64(a){let s="";for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
async function stream(bytes,transform,limit){
    const reader=new Blob([bytes]).stream().pipeThrough(transform).getReader(),parts=[];let n=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();fail("共有データが大きすぎます。JSONを利用してください。");}parts.push(value);}}
    finally{reader.releaseLock();}
    const out=new Uint8Array(n);let at=0;for(const v of parts){out.set(v,at);at+=v.length;}return out;
}
async function encode(p,{compress=true}={}){
    fromPayload(p);
    let bytes=new TextEncoder().encode(JSON.stringify(p)),kind="j";
    if(bytes.length>MAX_JSON)fail("共有データが大きすぎます。JSONを利用してください。");
    if(compress&&typeof CompressionStream==="function"){bytes=await stream(bytes,new CompressionStream("gzip"),MAX_JSON);kind="z";}
    const code="PS1."+kind+b64(bytes);if(code.length>MAX_CODE)fail("共有コードが長すぎます。JSONを利用してください。");return code;
}
async function decode(input){
    const c=extract(input);
    let a=Uint8Array.from(atob(c.slice(5).replace(/-/g,"+").replace(/_/g,"/")),x=>x.charCodeAt(0));
    if(c[4]==="z"){if(typeof DecompressionStream!=="function")fail("圧縮コードに非対応です。JSONを利用してください。");a=await stream(a,new DecompressionStream("gzip"),MAX_JSON);}
    if(a.length>MAX_JSON)fail();return fromPayload(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(a)));
}
function url(code,base){const u=new URL("selection-share.html",base);u.hash=extract(code);return u.href.length<=MAX_URL?u.href:"";}
function shareText(b,link="",short=false){
    const rows=I.ordered(S.resultRows(b),I.settings(b.record.imageSettings));
    const header=b.record.name+"｜推し曲セレクション（"+rows.length+"曲）";
    return [header,...(short?[]:rows.map(t=>t.title)),link,"#プロセカ #推し曲セレクション"].filter(Boolean).join("\n");
}
window.MusicSelectionTransfer=Object.freeze({FORMAT,MAX_BYTES,MAX_CODE,MAX_URL,validate,pack,unpack,reidentify,payload,fromPayload,extract,encode,decode,url,shareText});
})();
