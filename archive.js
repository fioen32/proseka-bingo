(()=>{
"use strict";
const prefix="prosekaBingoV1:", keys={cards:prefix+"cards",draft:prefix+"draft",theme:prefix+"theme",preferences:prefix+"preferences"};
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const str=(x,n=500)=>typeof x==="string"&&x.length<=n;
const date=x=>str(x)&&Number.isFinite(Date.parse(x));
const fail=()=>{throw Error("保存データの形式が不正です。");};
function songData(c,draft=false){
    const ids=c.cells.filter(Number.isInteger);
    if(!draft||c.songs!==undefined){
        if(!Array.isArray(c.songs)||(!draft&&c.songs.length!==ids.length)||new Set(c.songs.map(m=>m?.id)).size!==c.songs.length||!c.songs.every(m=>obj(m)&&ids.includes(m.id)&&str(m.title)&&str(m.unit)&&str(m.jacket,200)&&/^[\w-]+$/.test(m.jacket)))fail();
    }
    return ids;
}
function validate(c,draft=false){
    if(!obj(c)||!Session.validBoard(c,draft)||!str(c.id,200)||!c.id||!str(c.name)||!Array.isArray(c.locked)||new Set(c.locked).size!==c.locked.length||!c.locked.every(i=>Number.isInteger(i)&&Number.isInteger(c.cells[i])))fail();
    const ids=songData(c,draft);
    if(c.selectionScope!=null){
        const s=c.selectionScope;
        if(!obj(s)||!["achieved","remaining","selection","combined"].includes(s.kind)||!str(s.name,160)||Array.from(s.name).length>80||!Array.isArray(s.ids)||s.ids.length>5000||
        !s.ids.every(i=>Number.isSafeInteger(i)&&i>0)||new Set(s.ids).size!==s.ids.length||!ids.every(id=>s.ids.includes(id)))fail();
    }
    if(c.filters!==undefined){
        const f=c.filters;
        if(!obj(f)||(f.units!==undefined&&(!Array.isArray(f.units)||f.units.length>7||!f.units.every(u=>str(u,100))))||(f.musicType!==undefined&&!["all","original","cover"].includes(f.musicType))||(f.years!=null&&(!Array.isArray(f.years)||f.years.length>100||!f.years.every(y=>/^\d{4}$/.test(String(y)))))||(f.query!==undefined&&!str(f.query,500)))fail();
    }
    if(c.sort!==undefined&&!["reading","date","unit"].includes(c.sort))fail();
    if(c.imageSettings!==undefined){
        const p=c.imageSettings;
        if(!obj(p)||Object.entries(p).some(([k,v])=>typeof v!=="boolean"&&!str(v))||(p.custom!==undefined&&!/^#[0-9a-f]{6}$/i.test(p.custom)))fail();
    }
    if(draft){
        if(c.editOf!==undefined&&(!str(c.editOf,200)||!c.editOf||c.editOf===c.id))fail();
        return c;
    }
    function attempt(a, validIds){
        const validMarked=m=>Array.isArray(m)&&new Set(m).size===m.length&&m.every(i=>validIds.includes(i));
        const validEvents=e=>Array.isArray(e)&&e.every(e=>obj(e)&&validIds.includes(e.id)&&typeof e.hit==="boolean"&&date(e.at));
        if(!obj(a)||!str(a.id,200)||!date(a.startedAt)||!(a.completedAt===null||date(a.completedAt))||!validMarked(a.marked)||!validEvents(a.events)||!Array.isArray(a.undo)||!a.undo.every(u=>obj(u)&&validMarked(u.marked)&&(validEvents(u.events)||(Number.isInteger(u.eventCount)&&u.eventCount>=0&&u.eventCount<=a.events.length))&&(u.completedAt===null||date(u.completedAt))))fail();
    }
    attempt(c.attempt,ids);if(!Array.isArray(c.history))fail();
    for(const h of c.history){
        if(!obj(h))fail();
        if(h.board!==undefined){
            if(!Session.validBoard(h.board))fail();
            attempt(h,songData(h.board));
        }else attempt(h,ids);
    }
    return c;
}
function settings(){
    let theme=localStorage.getItem(keys.theme)||"system";
    if(!["system","light","dark"].includes(theme))theme="system";
    const prefs=BingoStorage.getPreferences();
    return {theme,preferences:{...Object.fromEntries(["playTitles","playUnits"].filter(k=>typeof prefs[k]==="boolean").map(k=>[k,prefs[k]]))}};
}
function cleanSettings(s){
    if(!obj(s)||!["system","light","dark"].includes(s.theme)||!obj(s.preferences))fail();
    const preferences={};
    for(const k of ["playTitles","playUnits"]){
        if(Object.hasOwn(s.preferences,k)){if(typeof s.preferences[k]!=="boolean")fail();preferences[k]=s.preferences[k];}
    }
    return {theme:s.theme,preferences};
}
function detached(card){
    const c=structuredClone(card);
    const detach=a=>{if(!a)return;delete a.challengeLink;for(const step of a.undo||[])delete step.linked;};
    detach(c.attempt);for(const a of c.history||[])detach(a);
    // Old or crafted backups cannot transplant an outbox or local-only association.
    delete c.challengeLink;return c;
}
function backup(){return {format:"proseka-bingo-backup",version:2,cards:BingoStorage.getCards().map(detached),drafts:Session.getDrafts().map(detached),settings:settings()};}
function parse(data){
    if(!obj(data)||![1,2].includes(data.version))fail();
    if(data.format==="proseka-bingo-card")return {cards:[detached(validate(data.card))],drafts:[]};
    if(data.format==="proseka-bingo-draft"){
        const d=detached(validate(data.draft,true));delete d.editOf;
        return {cards:[],drafts:[d]};
    }
    if(data.format!=="proseka-bingo-backup"||!Array.isArray(data.cards))fail();
    const cards=data.cards.map(c=>detached(validate(c)));
    const drafts=data.version===1?(data.draft==null?[]:[validate(data.draft,true)]):data.drafts;
    if(!Array.isArray(drafts)||cards.length+drafts.length>101)fail();
    drafts.forEach(d=>validate(d,true));
    const ids=[...cards,...drafts].map(c=>c.id);
    if(new Set(ids).size!==ids.length)fail();
    const cardIds=new Set(cards.map(c=>c.id)),edits=drafts.filter(d=>d.editOf);
    if(edits.some(d=>!cardIds.has(d.editOf))||new Set(edits.map(d=>d.editOf)).size!==edits.length)fail();
    return {cards,drafts:drafts.map(detached),...(data.settings!==undefined?{settings:cleanSettings(data.settings)}:{})};
}
function restore(data,{restoreSettings=false}={}){
    const incoming=parse(data),used=new Set([...BingoStorage.getCards(),...Session.getDrafts()].map(c=>c.id)),idMap=new Map();
    const fresh=c=>{let id=c.id;while(used.has(id))id=Session.id();used.add(id);idMap.set(c.id,id);return {...c,id,revision:Session.id()};};
    const cards=incoming.cards.map(fresh),drafts=incoming.drafts.map(d=>{const n=fresh(d);if(d.editOf)n.editOf=idMap.get(d.editOf);return n;});
    const changes=new Map();
    if(restoreSettings&&incoming.settings){changes.set(keys.theme,incoming.settings.theme);changes.set(keys.preferences,JSON.stringify(incoming.settings.preferences));}
    const old=new Map([...changes.keys()].map(k=>[k,localStorage.getItem(k)])),written=[];
    try{
        for(const [k,v] of changes){localStorage.setItem(k,v);written.push(k);}
        BingoStorage.importWorkspace(cards,drafts);
    }catch(e){
        for(const k of written.reverse())try{const v=old.get(k);v===null?localStorage.removeItem(k):localStorage.setItem(k,v);}catch{}
        throw e;
    }
    return cards.length;
}
window.BingoArchive={validate,backup,parse,restore,detached};
})();
