(() => {
"use strict";
const S=ChallengeState;
const dateOf=t=>S.jstDay(t);
const labelType=t=>t.isOriginal?"書き下ろし":"既存曲";
const active=rows=>rows.filter(t=>!t.removedAt);
const rate=(a,b)=>b?a/b:0;
function summarize(bundle,at=S.now()){
    const {record:r,targets,summary,events=[]}=bundle,rows=active(targets);
    const units=S.groups(rows,summary,t=>t.unit).sort((a,b)=>MusicData.UNITS.findIndex(x=>x.name===a.label)-MusicData.UNITS.findIndex(x=>x.name===b.label));
    const years=S.groups(rows,summary,t=>t.publishedDate.slice(0,4)).sort((a,b)=>a.label.localeCompare(b.label));
    const types=S.groups(rows,summary,labelType).sort((a,b)=>a.label==="書き下ろし"?-1:b.label==="書き下ろし"?1:0);
    const daily=new Map(),newByDay=new Map(),trend=new Map(),start=dateOf(events.find(e=>e.kind==="checkpoint")?.at||r.startedAt);
    const historical=new Map();
    // Separate daily historical new achievements (distinct IDs) from current flags.
    // Trend follows the effective event log, including resets and target changes.
    for(const value of Object.values(summary.marks)){const day=dateOf(value);daily.set(day,(daily.get(day)||0)+1);}
    trend.set(start,0);
    S.replay(targets,events,(event,state,info)=>{
        const day=dateOf(event.at);
        if(info.newAchievement){if(!newByDay.has(day))newByDay.set(day,new Set());newByDay.get(day).add(event.musicId);}
        trend.set(day,S.counts(state).achieved);
    });
    const end=dateOf(r.endedAt||at);trend.set(end,S.counts(summary).achieved);
    const dates=[...new Set([...trend.keys(),...Array.from(daily.keys()).filter(day=>day>=start)])].sort();
    let cumulative=0;
    const days=dates.map(day=>{if(trend.has(day))cumulative=trend.get(day);return {day,newCount:newByDay.get(day)?.size||0,currentCount:daily.get(day)||0,achieved:cumulative};});
    for(const row of targets){
        const n=summary.appearances[String(row.id)]||0;
        if(n>0)historical.set(row.id,{id:row.id,title:row.title,unit:row.unit,count:n,removed:!!row.removedAt,rate:rate(n,summary.plays)});
    }
    const ranking=[...historical.values()].sort((a,b)=>b.count-a.count||a.id-b.id);
    const targetHits=ranking.reduce((n,x)=>n+x.count,0);
    return {units,years,types,days,ranking,targetHits,outside:summary.plays-targetHits,
        hitRate:rate(targetHits,summary.plays),removed:targets.filter(x=>x.removedAt).map(t=>({...t,appeared:summary.appearances[String(t.id)]||0,marked:summary.archivedMarks?.[String(t.id)]||null})),
        badges:Object.values(summary.badges||{}).sort((a,b)=>b.at.localeCompare(a.at)||a.key.localeCompare(b.key))};
}
const kindLabels={checkpoint:"共有進捗の引き継ぎ",play:"プレイ登録",clearMark:"達成解除",finish:"終了",resume:"再開",cancel:"取り消し",deletePlay:"個別訂正",resetMarks:"達成リセット",resetCounts:"出現回数リセット",catalog:"対象曲の変更"};
function history(bundle,{query="",filter="all"}={}){
    const {ordered,cancelled}=S.effectiveLog(bundle.events),songs=new Map(bundle.targets.map(t=>[t.id,t]));
    const q=String(query).normalize("NFKC").toLowerCase().trim();
    const achieved=new Set();
    S.replay(bundle.targets,bundle.events,(e,s,info)=>{if(info.newAchievement)achieved.add(e.id);});
    const rows=ordered.slice().reverse().map(e=>{
        const song=songs.get(e.musicId);
        const title=e.kind==="play"?(e.musicId===null?"対象外楽曲":song?.title||"不明な楽曲"):e.kind==="clearMark"?(song?.title||"不明な楽曲"):e.kind==="catalog"?"追加 "+e.addIds.length+"曲 / 対象外 "+e.removeIds.length+"曲":kindLabels[e.kind];
        const canceled=cancelled.has(e.id);
        const counted=e.kind==="play"&&!canceled&&e.seq>(bundle.summary.countsResetSeq||0);
        return {...e,title,kindLabel:achieved.has(e.id)?"達成登録":kindLabels[e.kind],newAchievement:achieved.has(e.id),canceled,counted,canDelete:e.kind==="play"&&!canceled,
            search:[title,song?.reading,song?.unit,song?.composer,song?.lyricist,kindLabels[e.kind]].join(" ").normalize("NFKC").toLowerCase()};
    });
    return rows.filter(e=>(!q||e.search.includes(q))&&(filter==="all"||filter==="plays"&&e.kind==="play"||filter==="effective"&&e.counted||filter==="achievements"&&e.newAchievement||filter==="canceled"&&e.canceled));
}
function compare(a,b){
    const ca=a.record.counts,cb=b.record.counts;
    const aa=new Map(a.targets.map(t=>[t.id,t])),bb=new Map(b.targets.map(t=>[t.id,t]));
    const ids=new Set([...aa.keys(),...bb.keys()]);
    const common=[...ids].filter(id=>aa.has(id)&&!aa.get(id).removedAt&&bb.has(id)&&!bb.get(id).removedAt);
    const commonA=common.filter(id=>Object.hasOwn(a.summary.marks,String(id))).length,commonB=common.filter(id=>Object.hasOwn(b.summary.marks,String(id))).length;
    const plays=[...ids].map(id=>({id,title:(aa.get(id)||bb.get(id)).title,a:a.summary.appearances[String(id)]||0,b:b.summary.appearances[String(id)]||0})).filter(x=>x.a||x.b).map(x=>({...x,difference:x.a-x.b})).sort((a,b)=>Math.abs(b.difference)-Math.abs(a.difference)||b.a+b.b-a.a-a.b||a.id-b.id);
    return {a:ca,b:cb,common:{total:common.length,a:commonA,b:commonB,rateA:rate(commonA,common.length),rateB:rate(commonB,common.length)},plays};
}
window.ChallengeAnalysis=Object.freeze({summarize,history,compare,kindLabels});
})();
