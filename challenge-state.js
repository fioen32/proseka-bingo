(() => {
"use strict";
// Pure domain functions. Do not touch the DOM, storage or the network.
const LIMIT = 50, VERSION = 1, MAX_NAME = 80;
const MODES = ["development", "provisional", "confirmed"];
const fail = message => { throw new Error(message); };
const now = () => new Date().toISOString();
const uid = () => globalThis.crypto?.randomUUID?.() ||
    Date.now().toString(36) + "-" + Math.random().toString(36).slice(2) + "-" + Math.random().toString(36).slice(2);
const validId = n => Number.isSafeInteger(n) && n > 0;
const validKey = s => typeof s === "string" && /^[a-zA-Z0-9_-]{1,160}$/.test(s);
const validDate = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10) === s;
const jstDay = (d = new Date()) => new Date(new Date(d).getTime() + 9 * 3600000).toISOString().slice(0,10);
const normalize = s => String(s ?? "").normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0)-96));
function name(value) {
    if (typeof value !== "string") fail("チャレンジ名が不正です。");
    const s = value.trim();
    if (!s || Array.from(s).length > MAX_NAME || /[\x00-\x1f\x7f]/.test(s)) fail("チャレンジ名は1〜80文字で入力してください。");
    return s;
}
function automaticName(value, rows, prefix) {
    if(typeof value !== "string" || value.trim()) return name(value);
    const used=new Set(rows.map(r=>String(r.name||"").trim()));
    let i=1;while(used.has(prefix+i))i++;
    return prefix+i;
}
function derivedName(base, suffix) {
    return name(Array.from(base).slice(0, MAX_NAME - Array.from(suffix).length).join("") + suffix);
}
function requireCapacity(count) {
    if (!Number.isInteger(count) || count < 0) fail("保存件数が不正です。");
    if (count >= LIMIT) fail("保存上限50件に達しました。不要なチャレンジを削除してください。");
}
function snapshot(rows, mode, at = now()) {
    if (!MODES.includes(mode)) fail("選曲対象モードが不正です。");
    if (!Array.isArray(rows) || !rows.length) fail("楽曲データがありません。");
    const seen = new Set();
    const targets = [];
    for (const m of rows) {
        if (!m || !validId(m.id) || seen.has(m.id)) fail("楽曲IDに欠損・重複があります。");
        seen.add(m.id);
        if (typeof m.isAvailable !== "boolean" || ![true, false, null].includes(m.isCheerfulEligible)) fail("選曲対象データが不正です。");
        if (!MusicData.eligible(m,mode)) continue;
        if (typeof m.title !== "string" || !m.title.trim() || typeof m.reading !== "string" ||
            !MusicData.UNITS.some(u => u.name === m.unit) || typeof m.isOriginal !== "boolean" ||
            !validDate(m.publishedDate) || typeof m.jacket !== "string" || !/^[a-zA-Z0-9_-]+$/.test(m.jacket)) {
            fail("対象曲の情報が不正です（ID " + m.id + "）。");
        }
        if (m.publishedDate > jstDay(at)) continue;
        targets.push({
            id:m.id, title:m.title, reading:m.reading, unit:m.unit,
            lyricist:String(m.lyricist ?? ""), composer:String(m.composer ?? ""),
            isOriginal:m.isOriginal, publishedDate:m.publishedDate, jacket:m.jacket,
            eligibility:m.isCheerfulEligible, addedAt:at, removedAt:null
        });
    }
    if (!targets.length) fail("現在の選曲対象に楽曲がありません。");
    return targets.sort((a,b)=>a.id-b.id);
}
function blank(targets) {
    return { targetCount:targets.filter(t=>!t.removedAt).length, marks:{}, appearances:{}, plays:0, firstCompletedAt:null, recent:[], undoHead:null, archivedMarks:{}, badges:{}, countsResetSeq:0, marksResetSeq:0 };
}
function counts(summary) {
    const total=summary.targetCount, achieved=Object.keys(summary.marks).length;
    if (!Number.isSafeInteger(total) || total < 0 || achieved > total || !Number.isSafeInteger(summary.plays) || summary.plays < 0) fail("集計が不正です。");
    return {total, achieved, remaining:total-achieved, plays:summary.plays, rate:total?achieved/total:0};
}
function newRecord({id=uid(), name:label, targets, mode, metadata={}, at=now(), originId=null}) {
    if (!validKey(id) || !MODES.includes(mode) || !Array.isArray(targets) || !targets.some(t=>!t.removedAt)) fail("チャレンジの初期情報が不正です。");
    const summary=blank(targets);
    const record = {id, schemaVersion:VERSION, name:name(label), favorite:false, createdAt:at, updatedAt:at,
        startedAt:at, endedAt:null, lastOpenedAt:null, firstCompletedAt:null, revision:uid(),
        eligibilityMode:mode, sourceMetadata:{updatedAt:metadata.updatedAt||null,sha256:metadata.sha256||null},
        originId, preferences:{}, imageSettings:{}, nextSeq:1, counts:counts(summary)};
    return {record,targets:structuredClone(targets),summary};
}
function status(record) {
    if (record.counts.total > 0 && record.counts.achieved === record.counts.total) return "complete";
    return record.endedAt ? "ended" : "playing";
}
function revise(record, expected) {
    if (!record) fail("チャレンジが見つかりません。");
    if (record.schemaVersion !== VERSION) fail("保存データのバージョンに対応していません。");
    if (record.revision !== expected) fail("別の画面で更新されています。最新の内容を確認して、操作し直してください。");
}
function ordered(records, {query="",filter="all",sort="updatedAt",favoriteOnly=false}={}) {
    const q=normalize(query).trim();
    return records.filter(r=>(!q||normalize(r.name).includes(q)) &&
        (filter==="all"||status(r)===filter) && (!favoriteOnly||r.favorite))
        .sort((a,b)=>(sort==="rate"?b.counts.rate-a.counts.rate:
            String(b[sort==="createdAt"?"createdAt":"updatedAt"]).localeCompare(String(a[sort==="createdAt"?"createdAt":"updatedAt"]))) ||
            String(a.id).localeCompare(String(b.id)));
}
function mostRecent(records) {
    return records.filter(r=>!r.endedAt).sort((a,b)=>
        String(b.lastOpenedAt||b.createdAt).localeCompare(String(a.lastOpenedAt||a.createdAt)) ||
        String(b.createdAt).localeCompare(String(a.createdAt)) || String(a.id).localeCompare(String(b.id)))[0] || null;
}
// Play events are immutable. Cancellation excludes a previous event from replay,
// rather than guessing which aggregate values should be decremented.
const PLAY_KINDS = ["play","clearMark"];
const activeIds=targets=>new Set(targets.filter(t=>!t.removedAt).map(t=>t.id));
function playInto(s, ids, musicId, at) {
    if (musicId !== null && !ids.has(musicId)) fail("チャレンジの対象曲ではありません。");
    if (!Number.isSafeInteger(s.plays+1)) fail("プレイ回数の上限に達しました。");
    s.plays++;
    if (musicId !== null) {
        const k=String(musicId);
        s.appearances[k]=(s.appearances[k]||0)+1;
        if (!Object.hasOwn(s.marks,k)) {
            s.marks[k]=at;
            if(s.targetCount && Object.keys(s.marks).length===s.targetCount && !s.firstCompletedAt)s.firstCompletedAt=at;
        }
    }
    return s;
}
function applyPlay(summary, targets, musicId, at) {
    const next=playInto(structuredClone(summary),activeIds(targets),musicId,at);
    if(musicId!==null&&!Object.hasOwn(summary.marks,String(musicId)))award(next,targets.filter(t=>!t.removedAt),at);
    return next;
}
function clearInto(s,musicId,strict=true) {
    if (!validId(musicId) || !Object.hasOwn(s.marks,String(musicId))) {
        if(strict) fail("達成済みの楽曲ではありません。");
        return s;
    }
    delete s.marks[String(musicId)];return s;
}
function clearMark(summary,musicId) {
    return clearInto(structuredClone(summary),musicId);
}
function track(summary,e) {
    if(!PLAY_KINDS.includes(e.kind))return summary;
    const info={id:e.id,seq:e.seq,kind:e.kind,musicId:e.musicId,at:e.at};
    summary.undoHead=info;
    if(e.kind==="play")summary.recent=[info,...(summary.recent||[])].slice(0,8);
    return summary;
}
// Permanent milestone IDs are independent of the current denominator. Corrections
// replay the effective log, while legitimate resets/catalog updates keep earned awards.
function groups(targets,summary,key){
    const map=new Map();
    for(const row of targets){
        const label=key(row);
        if(!map.has(label))map.set(label,{label,total:0,achieved:0});
        const g=map.get(label);g.total++;if(Object.hasOwn(summary.marks,String(row.id)))g.achieved++;
    }
    return [...map.values()].map(g=>({...g,rate:g.total?g.achieved/g.total:0}));
}
function badgeCandidates(summary,targets){
    const c=counts(summary),result=[];
    if(!c.total)return result;
    for(let pct=10;pct<=100;pct+=10)if(c.achieved*100>=c.total*pct)result.push({key:"percent:"+pct,label:"達成率 "+pct+"％"});
    for(let n=100;n<=c.achieved;n+=100)result.push({key:"count:"+n,label:n+"曲達成"});
    for(const [type,key] of [["unit",t=>t.unit],["year",t=>t.publishedDate.slice(0,4)]]){
        for(const g of groups(targets,summary,key))if(g.achieved===g.total)result.push({key:type+":"+g.label,label:g.label+" 全曲達成"});
    }
    if(c.achieved===c.total)result.push({key:"full",label:"全曲達成"});
    return result;
}
function award(summary,targets,at){
    summary.badges??={};
    for(const badge of badgeCandidates(summary,targets))if(!Object.hasOwn(summary.badges,badge.key))summary.badges[badge.key]={...badge,at};
    if(summary.targetCount&&counts(summary).achieved===summary.targetCount&&!summary.firstCompletedAt)summary.firstCompletedAt=at;
    return summary;
}
function nextMilestone(summary){
    const c=counts(summary),b=summary.badges||{},remaining=[];
    if(!c.total||!c.remaining)return null;
    for(let pct=10;pct<=100;pct+=10)if(!b["percent:"+pct])remaining.push({label:"達成率 "+pct+"％",count:Math.max(0,Math.ceil(c.total*pct/100)-c.achieved)});
    for(let n=100;n<=c.total;n+=100)if(!b["count:"+n])remaining.push({label:n+"曲達成",count:Math.max(0,n-c.achieved)});
    remaining.push({label:"全曲達成",count:c.remaining});
    return remaining.filter(x=>x.count>0).sort((a,b)=>a.count-b.count)[0]||null;
}
function catalogPlan(targets,songs,mode,at=now()){
    const current=snapshot(songs,mode,at),old=new Map(targets.map(t=>[t.id,t])),ids=new Set(current.map(t=>t.id));
    return {add:current.filter(t=>!old.has(t.id)||old.get(t.id).removedAt),
        remove:targets.filter(t=>!t.removedAt&&!ids.has(t.id))};
}
function applyCatalog(summary,targets,addIds,removeIds,at){
    summary.archivedMarks??={};
    for(const id of removeIds){
        const k=String(id);if(Object.hasOwn(summary.marks,k)){summary.archivedMarks[k]=summary.marks[k];delete summary.marks[k];}
    }
    for(const id of addIds){
        const k=String(id);if(Object.hasOwn(summary.archivedMarks,k)){summary.marks[k]=summary.archivedMarks[k];delete summary.archivedMarks[k];}
    }
    summary.targetCount=targets.length;summary.undoHead=null;
    // Recent entries for excluded tracks are kept in history, not as active quick buttons.
    summary.recent=(summary.recent||[]).filter(x=>x.musicId===null||targets.some(t=>t.id===x.musicId));
    award(summary,targets,at);
    return summary;
}
function applyReset(summary,e){
    if(e.kind==="resetMarks"){
        summary.marks={};summary.archivedMarks={};summary.marksResetSeq=e.seq;
    }else{
        summary.plays=0;summary.appearances={};summary.recent=[];summary.countsResetSeq=e.seq;
    }
    summary.undoHead=null;return summary;
}
// A shared snapshot starts a new history. It never fabricates individual plays.
function checkpointSummary(targets,c){
    const s=blank(targets),rows=new Map(targets.map(t=>[String(t.id),t]));
    const date=v=>typeof v==="string"&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
    if(!c||typeof c!=="object"||!Number.isSafeInteger(c.plays)||c.plays<0||!(c.firstCompletedAt===null||date(c.firstCompletedAt)))fail("共有進捗が不正です。");
    for(const field of ["marks","archivedMarks","appearances"]){
        const map=c[field];if(!map||typeof map!=="object"||Array.isArray(map))fail("共有集計が不正です。");
        for(const [k,v] of Object.entries(map)){
            const row=rows.get(k);
            if(!row||(field==="marks"&&(row.removedAt||!date(v)))||(field==="archivedMarks"&&(!row.removedAt||!date(v)))||
            (field==="appearances"&&(!Number.isSafeInteger(v)||v<=0)))fail("共有集計が不正です。");
            s[field][k]=v;
        }
    }
    if(Object.values(s.appearances).reduce((a,b)=>a+b,0)>c.plays)fail("出現回数が総プレイ回数を超えています。");
    s.plays=c.plays;s.firstCompletedAt=c.firstCompletedAt;
    if(!c.badges||typeof c.badges!=="object"||Array.isArray(c.badges)||Object.keys(c.badges).length>1000)fail("バッジ情報が不正です。");
    for(const [k,b] of Object.entries(c.badges)){
        let label=null;
        if(k==="full")label="全曲達成";
        else if(/^percent:(10|20|30|40|50|60|70|80|90|100)$/.test(k))label="達成率 "+k.slice(8)+"％";
        else if(/^count:[1-9][0-9]{0,5}00$/.test(k))label=k.slice(6)+"曲達成";
        else if(k.startsWith("unit:")&&MusicData.UNITS.some(u=>u.name===k.slice(5)))label=k.slice(5)+" 全曲達成";
        else if(/^year:[0-9]{4}$/.test(k))label=k.slice(5)+" 全曲達成";
        if(!label||!b||b.key!==k||!date(b.at))fail("バッジ情報が不正です。");
        s.badges[k]={key:k,label,at:b.at};
    }
    if(counts(s).achieved===s.targetCount&&s.targetCount&&!s.firstCompletedAt)fail("全曲達成日時がありません。");
    counts(s);return s;
}
function effectiveLog(events){
    const ordered=[...events].sort((a,b)=>a.seq-b.seq),byId=new Map(),cancelled=new Set();
    let lastSeq=0;
    for(const e of ordered){
        if(!validKey(e.id)||byId.has(e.id)||!Number.isSafeInteger(e.seq)||e.seq<=lastSeq||
            typeof e.at!=="string"||!Number.isFinite(Date.parse(e.at)))fail("イベント履歴が不正です。");
        lastSeq=e.seq;
        if(e.kind==="cancel"||e.kind==="deletePlay"){
            const ref=byId.get(e.refEventId);
            if(!ref||!PLAY_KINDS.includes(ref.kind)||(e.kind==="deletePlay"&&ref.kind!=="play")||cancelled.has(ref.id))fail("取り消し履歴が不正です。");
            cancelled.add(ref.id);
        }else if(e.kind==="checkpoint"){if(byId.size||e.seq!==1)fail("共有開始記録が不正です。");}
        else if(![...PLAY_KINDS,"finish","resume","resetMarks","resetCounts","catalog"].includes(e.kind))fail("未知のイベント形式です。");
        byId.set(e.id,e);
    }
    return {ordered,cancelled};
}
function replay(targets,events,observe=null){
    const {ordered,cancelled}=effectiveLog(events),byTarget=new Map(targets.map(t=>[t.id,t]));
    // The retained target rows give titles for past records. Catalog events define
    // which rows were active at each historical step, including re-activation.
    const firstChange=new Map(),introduced=new Set();
    for(const e of ordered.filter(e=>e.kind==="catalog")){
        if(!Array.isArray(e.addIds)||!Array.isArray(e.removeIds)||!Array.isArray(e.newIds))fail("対象変更履歴が不正です。");
        const all=[...e.addIds,...e.removeIds];
        if(new Set(all).size!==all.length||!all.every(id=>byTarget.has(id))||
            new Set(e.newIds).size!==e.newIds.length||!e.newIds.every(id=>e.addIds.includes(id)&&!introduced.has(id)&&!firstChange.has(id)))fail("対象変更履歴が不正です。");
        for(const id of e.newIds)introduced.add(id);
        for(const id of e.addIds)if(!firstChange.has(id))firstChange.set(id,"add");
        for(const id of e.removeIds)if(!firstChange.has(id))firstChange.set(id,"remove");
    }
    const ids=new Set(targets.filter(t=>firstChange.has(t.id)?firstChange.get(t.id)==="remove":!t.removedAt).map(t=>t.id));
    const active=()=>[...ids].map(id=>byTarget.get(id));
    let s=blank(active().map(t=>({...t,removedAt:null})));
    for(const e of ordered){
        if(cancelled.has(e.id))continue;
        let newAchievement=false;
        if(e.kind==="checkpoint"){
            s=checkpointSummary(targets.filter(t=>!introduced.has(t.id)).map(t=>({...t,removedAt:ids.has(t.id)?null:(t.removedAt||e.at)})),e.checkpoint);
        }else if(e.kind==="play"){
            const fresh=e.musicId!==null&&!Object.hasOwn(s.marks,String(e.musicId));
            playInto(s,ids,e.musicId,e.at);
            if(fresh){award(s,active(),e.at);newAchievement=true;}
        }else if(e.kind==="clearMark")clearInto(s,e.musicId,false);
        else if(e.kind==="resetMarks"||e.kind==="resetCounts")applyReset(s,e);
        else if(e.kind==="catalog"){
            if(e.removeIds.some(id=>!ids.has(id))||e.addIds.some(id=>ids.has(id)))fail("対象変更履歴が不正です。");
            for(const id of e.removeIds)ids.delete(id);
            for(const id of e.addIds)ids.add(id);
            applyCatalog(s,active(),e.addIds,e.removeIds,e.at);
        }
        track(s,e);
        if(observe)observe(e,s,{newAchievement});
    }
    const final=activeIds(targets);
    if(final.size!==ids.size||[...ids].some(id=>!final.has(id)))fail("対象変更履歴と現在の対象が一致しません。");
    counts(s);
    return s;
}
function todayCount(summary,at=now()){
    const day=jstDay(at);
    return Object.values(summary.marks).filter(value=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&jstDay(value)===day).length;
}
function elapsed(record,at=now()){
    const start=Date.parse(record.startedAt),end=Date.parse(record.endedAt||at);
    return Number.isFinite(start)&&Number.isFinite(end)?Math.max(0,Math.floor((end-start)/1000)):0;
}
const PLAY_DEFAULTS=Object.freeze({query:"",unit:"all",type:"all",year:"all",achievement:"all",order:"date",view:"grid",unplayedFirst:false,locked:false,celebrate:true,searchHistory:[]});
function playPreferences(p={}){
    p=p&&typeof p==="object"?p:{};
    const allowed=(value,list,otherwise)=>list.includes(value)?value:otherwise;
    const history=Array.isArray(p.searchHistory)?p.searchHistory.filter(s=>typeof s==="string").map(s=>s.trim().slice(0,120)).filter(Boolean):[];
    const seen=new Set(),uniqueHistory=history.filter(s=>{const k=normalize(s);if(seen.has(k))return false;seen.add(k);return true;}).slice(0,20);
    return {query:typeof p.query==="string"?p.query.slice(0,120):"",
        unit:allowed(p.unit,["all",...MusicData.UNITS.map(u=>u.name)],"all"),
        type:allowed(p.type,["all","original","cover"],"all"),
        year:typeof p.year==="string"&&/^\d{4}$/.test(p.year)?p.year:"all",
        achievement:allowed(p.achievement,["all","achieved","unachieved"],"all"),
        order:allowed(p.order,["date","reading","unit","achievement"],"date"),
        view:allowed(p.view,["grid","list"],"grid"),
        unplayedFirst:p.unplayedFirst===true,locked:p.locked===true,celebrate:p.celebrate!==false,searchHistory:uniqueHistory,...(validKey(p.selectionId)?{selectionId:p.selectionId,selectionOnly:p.selectionOnly===true}:{})};
}
function rememberSearch(p,term){
    const value=String(term??"").trim().slice(0,120),prefs=playPreferences(p);
    if(value)prefs.searchHistory=[value,...prefs.searchHistory.filter(s=>normalize(s)!==normalize(value))].slice(0,20);
    return prefs;
}
const collator=new Intl.Collator("ja",{numeric:true});
function filterTargets(targets,summary,prefs={}){
    const p=playPreferences(prefs),terms=normalize(p.query).trim().split(/\s+/).filter(Boolean);
    const achieved=id=>Object.hasOwn(summary.marks,String(id));
    const readings=(a,b)=>collator.compare(a.reading||a.title,b.reading||b.title);
    const unitIndex=u=>MusicData.UNITS.findIndex(x=>x.name===u);
    const compare=(a,b)=>{
        if(p.unplayedFirst&&achieved(a.id)!==achieved(b.id))return Number(achieved(a.id))-Number(achieved(b.id));
        if(p.order==="reading")return readings(a,b)||a.id-b.id;
        if(p.order==="unit")return unitIndex(a.unit)-unitIndex(b.unit)||readings(a,b)||a.id-b.id;
        if(p.order==="achievement"){
            const aTime=Date.parse(summary.marks[String(a.id)]),bTime=Date.parse(summary.marks[String(b.id)]);
            if(Number.isFinite(aTime)!==Number.isFinite(bTime))return Number(Number.isFinite(bTime))-Number(Number.isFinite(aTime));
            if(Number.isFinite(aTime)&&aTime!==bTime)return bTime-aTime;
        }
        return String(a.publishedDate).localeCompare(String(b.publishedDate))||a.id-b.id;
    };
    return targets.filter(m=>!m.removedAt&&
        (p.unit==="all"||m.unit===p.unit)&&
        (p.type==="all"||(p.type==="original"?m.isOriginal===true:m.isOriginal===false))&&
        (p.year==="all"||String(m.publishedDate).slice(0,4)===p.year)&&
        (p.achievement==="all"||(p.achievement==="achieved"?achieved(m.id):!achieved(m.id)))&&
        terms.every(term=>[m.title,m.reading,m.lyricist,m.composer].some(v=>normalize(v).includes(term))))
        .sort(compare);
}
function labelMode(mode) {
    return mode==="confirmed"?"確認済み選曲対象":mode==="provisional"?"暫定選曲対象":"開発用選曲対象";
}
window.ChallengeState=Object.freeze({LIMIT,VERSION,MAX_NAME,now,uid,validKey,name,automaticName,derivedName,requireCapacity,snapshot,
    blank,counts,newRecord,status,revise,ordered,mostRecent,applyPlay,clearMark,track,replay,groups,award,nextMilestone,catalogPlan,applyReset,effectiveLog,checkpointSummary,jstDay,todayCount,elapsed,PLAY_DEFAULTS,playPreferences,rememberSearch,filterTargets,labelMode});
})();
