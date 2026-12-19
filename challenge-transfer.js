(() => {
"use strict";
const S=ChallengeState,I=ChallengeImage,FORMAT="proseka-challenge-backup",MAX_BYTES=32*1024*1024,MAX_CODE=180000,MAX_JSON=2*1024*1024;
const fail=msg=>{throw Error(msg||"チャレンジデータの形式が不正です。");};
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const date=x=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const nullable=x=>x===null||date(x);
const metaDate=x=>typeof x==="string"&&x.length<=64&&Number.isFinite(Date.parse(x))?x:null;
const id=x=>Number.isSafeInteger(x)&&x>0;
const str=(x,n=500)=>typeof x==="string"&&x.length<=n;
const mode=x=>["development","provisional","confirmed"].includes(x);
function target(t){
    if(!obj(t)||!id(t.id)||!str(t.title)||!t.title.trim()||!str(t.reading)||!str(t.lyricist,1000)||!str(t.composer,1000)||
    !MusicData.UNITS.some(u=>u.name===t.unit)||typeof t.isOriginal!=="boolean"||
    !/^\d{4}-\d\d-\d\d$/.test(t.publishedDate)||!date(t.publishedDate+"T00:00:00.000Z")||!str(t.jacket,160)||!S.validKey(t.jacket)||
    ![true,false,null].includes(t.eligibility)||!date(t.addedAt)||!nullable(t.removedAt))fail("楽曲情報が不正です。");
    return Object.fromEntries(["id","title","reading","unit","lyricist","composer","isOriginal","publishedDate","jacket","eligibility","addedAt","removedAt"].map(k=>[k,t[k]]));
}
function validate(bundle){
    const r=bundle?.record;
    if(!obj(r)||r.schemaVersion!==1||!S.validKey(r.id)||!mode(r.eligibilityMode)||typeof r.favorite!=="boolean"||
    ![r.createdAt,r.updatedAt,r.startedAt].every(date)||![r.endedAt,r.lastOpenedAt,r.firstCompletedAt].every(nullable)||
    !Array.isArray(bundle.targets)||!bundle.targets.length||bundle.targets.length>5000||!Array.isArray(bundle.events)||bundle.events.length>100000)fail();
    const targets=bundle.targets.map(target),ids=new Set(targets.map(t=>t.id));
    if(ids.size!==targets.length||!targets.some(t=>!t.removedAt))fail("対象曲に重複・欠損があります。");
    const events=[];let ended=null;
    for(const e of [...bundle.events].sort((a,b)=>a?.seq-b?.seq)){
        if(!obj(e)||!S.validKey(e.id)||e.challengeId!==r.id||!date(e.at)||e.seq!==events.length+1)fail("イベント履歴が不正です。");
        const clean={id:e.id,challengeId:r.id,seq:e.seq,at:e.at,kind:e.kind,musicId:e.musicId};
        if(e.kind==="checkpoint"){if(events.length||e.musicId!==null||!nullable(e.endedAt))fail();clean.checkpoint=structuredClone(e.checkpoint);clean.endedAt=e.endedAt;ended=e.endedAt;}
        else{
            if(ended&&e.kind!=="resume")fail("終了済みの操作履歴が不正です。");
            if(e.kind==="play"){if(e.musicId!==null&&!ids.has(e.musicId))fail();}
            else if(e.kind==="clearMark"){if(!ids.has(e.musicId))fail();}
            else{
                if(e.musicId!==null)fail();
                if(e.kind==="finish")ended=e.at;
                else if(e.kind==="resume"){if(!ended)fail();ended=null;}
                else if(["cancel","deletePlay"].includes(e.kind)){if(!S.validKey(e.refEventId))fail();clean.refEventId=e.refEventId;}
                else if(e.kind==="catalog"){for(const k of ["addIds","removeIds","newIds"]){if(!Array.isArray(e[k])||e[k].length>5000||!e[k].every(x=>ids.has(x)))fail();clean[k]=e[k].slice();}}
                else if(!["resetMarks","resetCounts"].includes(e.kind))fail();
            }
        }
        events.push(clean);
    }
    if(r.nextSeq!==events.length+1||ended!==r.endedAt)fail("履歴と終了状態が一致しません。");
    const summary=S.replay(targets,events),counts=S.counts(summary);
    if(!obj(r.counts)||Object.keys(counts).some(k=>counts[k]!==r.counts[k])||summary.firstCompletedAt!==r.firstCompletedAt)fail("履歴と集計が一致しません。");
    const metadata={updatedAt:metaDate(r.sourceMetadata?.updatedAt),sha256:typeof r.sourceMetadata?.sha256==="string"&&/^[a-f0-9]{64}$/i.test(r.sourceMetadata.sha256)?r.sourceMetadata.sha256:null};
    const record={id:r.id,schemaVersion:1,name:S.name(r.name),favorite:r.favorite,createdAt:r.createdAt,updatedAt:r.updatedAt,startedAt:r.startedAt,endedAt:r.endedAt,lastOpenedAt:r.lastOpenedAt,firstCompletedAt:summary.firstCompletedAt,revision:S.uid(),eligibilityMode:r.eligibilityMode,sourceMetadata:metadata,originId:S.validKey(r.originId)?r.originId:null,preferences:{play:S.playPreferences(r.preferences?.play)},imageSettings:I.settings(r.imageSettings),nextSeq:r.nextSeq,counts};
    if(obj(r.lastCatalogReview)&&date(r.lastCatalogReview.at)&&mode(r.lastCatalogReview.mode))record.lastCatalogReview={at:r.lastCatalogReview.at,mode:r.lastCatalogReview.mode,updatedAt:metaDate(r.lastCatalogReview.updatedAt)};
    return {record,targets,events,summary};
}
function pack(bundles){if(!Array.isArray(bundles)||!bundles.length||bundles.length>S.LIMIT||bundles.some(b=>b.events.length>100000)||bundles.reduce((n,b)=>n+b.events.length,0)>250000)fail("バックアップの履歴件数上限を超えています。");return {format:FORMAT,version:1,createdAt:S.now(),records:bundles.map(({record,targets,events})=>({record,targets,events}))};}
function unpack(p){
    if(!obj(p)||p.format!==FORMAT||p.version!==1||!date(p.createdAt)||!Array.isArray(p.records)||!p.records.length||p.records.length>S.LIMIT||p.records.reduce((n,b)=>n+(Array.isArray(b?.events)?b.events.length:0),0)>250000)fail("バックアップ形式・件数が不正です。");
    const result=p.records.map(validate);if(new Set(result.map(b=>b.record.id)).size!==result.length)fail("チャレンジIDが重複しています。");return result;
}
const fields=["id","title","reading","unit","lyricist","composer","isOriginal","publishedDate","jacket","eligibility"];
function catalogRow(m){return {...m,eligibility:m.isCheerfulEligible,lyricist:String(m.lyricist??""),composer:String(m.composer??"")};}
function payload(b,songs){
    const map=new Map(songs.map(m=>[m.id,catalogRow(m)])),r=b.record,s=b.summary;
    const rows=b.targets.map(t=>[t.id,t.addedAt,t.removedAt,fields.every(k=>map.get(t.id)?.[k]===t[k])?null:fields.slice(1).map(k=>t[k])]);
    return {v:1,name:r.name,startedAt:r.startedAt,endedAt:r.endedAt,at:S.now(),mode:r.eligibilityMode,imageSettings:I.settings(r.imageSettings),rows,checkpoint:{marks:s.marks,archivedMarks:s.archivedMarks,appearances:s.appearances,plays:s.plays,badges:s.badges,firstCompletedAt:s.firstCompletedAt}};
}
function fromPayload(p,songs){
    if(!obj(p)||p.v!==1||!date(p.startedAt)||!nullable(p.endedAt)||!date(p.at)||!mode(p.mode)||!Array.isArray(p.rows)||!p.rows.length||p.rows.length>5000)fail("共有データの形式が不正です。");
    const map=new Map(songs.map(m=>[m.id,catalogRow(m)]));
    const targets=p.rows.map(row=>{
        if(!Array.isArray(row)||row.length!==4||!id(row[0]))fail();
        let m;
        if(row[3]===null){m=map.get(row[0]);if(!m)fail("共有曲が現在の楽曲データにありません。最新データまたはJSONバックアップを使用してください。");}
        else{if(!Array.isArray(row[3])||row[3].length!==fields.length-1)fail();m=Object.fromEntries(fields.slice(1).map((k,i)=>[k,row[3][i]]));}
        return target({...m,id:row[0],addedAt:row[1],removedAt:row[2]});
    });
    if(new Set(targets.map(t=>t.id)).size!==targets.length)fail("楽曲IDが重複しています。");
    const b=S.newRecord({name:p.name,targets,mode:p.mode,at:p.at});
    const summary=S.checkpointSummary(targets,p.checkpoint);
    b.record={...b.record,startedAt:p.startedAt,endedAt:p.endedAt,firstCompletedAt:summary.firstCompletedAt,counts:S.counts(summary),nextSeq:2,imageSettings:I.settings(p.imageSettings)};
    b.events=[{id:S.uid(),challengeId:b.record.id,seq:1,at:p.at,kind:"checkpoint",musicId:null,endedAt:p.endedAt,checkpoint:p.checkpoint}];
    b.summary=summary;return validate(b);
}
function extract(input){
    let code=String(input).trim();
    if(/^https?:\/\//i.test(code)){const u=new URL(code);if(!u.pathname.endsWith("/challenge-share.html"))fail("チャレンジ共有URLではありません。");code=u.hash.slice(1);}
    if(code.length>MAX_CODE||!/^PC1\.[zj][A-Za-z0-9_-]+$/.test(code))fail("チャレンジ共有コードが不正です。");
    return code;
}
const b64=bytes=>{let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");};
async function stream(bytes,transform,limit){
    const reader=new Blob([bytes]).stream().pipeThrough(transform).getReader(),chunks=[];let n=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();fail("共有データが大きすぎます。");}chunks.push(value);}}finally{reader.releaseLock();}
    const result=new Uint8Array(n);let offset=0;for(const c of chunks){result.set(c,offset);offset+=c.length;}return result;
}
async function encode(p){
    let bytes=new TextEncoder().encode(JSON.stringify(p));if(bytes.length>MAX_JSON)fail("共有データが大きすぎます。JSONバックアップを利用してください。");
    let kind="j";if(typeof CompressionStream==="function"){bytes=await stream(bytes,new CompressionStream("gzip"),MAX_JSON);kind="z";}
    const code="PC1."+kind+b64(bytes);if(code.length>MAX_CODE)fail("共有コードが長すぎます。JSONバックアップを利用してください。");return code;
}
async function decode(input){
    const c=extract(input);let bytes=Uint8Array.from(atob(c.slice(5).replace(/-/g,"+").replace(/_/g,"/")),ch=>ch.charCodeAt(0));
    if(c[4]==="z"){if(typeof DecompressionStream!=="function")fail("このブラウザでは圧縮コードを開けません。");bytes=await stream(bytes,new DecompressionStream("gzip"),MAX_JSON);}
    if(bytes.length>MAX_JSON)fail();return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
function shareText(b,url=""){
    const c=b.record.counts;return [b.record.name+"｜全曲チャレンジ","達成 "+c.achieved+" / "+c.total+"曲（"+(c.rate*100).toFixed(1)+"%）","総プレイ "+c.plays+"回",url,"#プロセカ #全曲チャレンジ"].filter(Boolean).join("\n");
}
window.ChallengeTransfer=Object.freeze({MAX_BYTES,MAX_CODE,pack,unpack,validate,payload,fromPayload,extract,encode,decode,shareText});
})();
