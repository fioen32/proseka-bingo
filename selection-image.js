(() => {
"use strict";
const TYPES={jackets:"ジャケットだけ",titles:"タイトル・楽曲名付き",units:"ユニット別",summary:"統計サマリー"};
const THEMES={white:"#ffffff",dark:"#182533",pink:"#fde8f0",blue:"#e5f1ff",purple:"#f0e8ff",mint:"#e2f7f1",custom:"#e2f7f1",gradient:"#e0f8f2"};
const FLAGS={song:"楽曲名",unit:"ユニット名",credits:"作詞者・作曲者",kind:"書き下ろし・既存曲",year:"実装年",count:"選択曲数",units:"ユニット別楽曲数",types:"楽曲種類別内訳",years:"実装年別内訳",date:"作成日",site:"サイト名"};
const DEFAULT={song:true,unit:true,credits:false,kind:false,year:false,count:true,units:false,types:false,years:false,date:true,site:true};
const clean=(v,n)=>typeof v==="string"?Array.from(v.replace(/[\x00-\x1f\x7f]/g," ")).slice(0,n).join(""):"";
function settings(raw={}){
    if(!raw||typeof raw!=="object"||Array.isArray(raw))raw={};
    const type=Object.hasOwn(TYPES,raw.type)?raw.type:"titles";
    const theme=Object.hasOwn(THEMES,raw.theme)||MusicData.UNITS.some(u=>"unit:"+u.name===raw.theme)?raw.theme:"mint";
    return {type,theme,color:typeof raw.color==="string"&&/^#[a-f0-9]{6}$/i.test(raw.color)?raw.color:"#e2f7f1",
        color2:typeof raw.color2==="string"&&/^#[a-f0-9]{6}$/i.test(raw.color2)?raw.color2:"#dfeaff",ratio:raw.ratio==="portrait"?"portrait":"square",
        title:clean(raw.title,80),subtitle:clean(raw.subtitle,120),order:["unit","date","reading","selected"].includes(raw.order)?raw.order:"unit",
        flags:Object.fromEntries(Object.keys(FLAGS).map(k=>[k,typeof raw.flags?.[k]==="boolean"?raw.flags[k]:type==="summary"&&["units","types","years"].includes(k)?true:DEFAULT[k]]))};
}
function color(s){return s.theme==="custom"||s.theme==="gradient"?s.color:s.theme.startsWith("unit:")?MusicData.UNITS.find(u=>u.name===s.theme.slice(5)).background:THEMES[s.theme];}
function palette(s){const bg=color(s),lum=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).reduce((a,v,i)=>a+v*[.299,.587,.114][i],0),dark=lum(bg)<140||(s.theme==="gradient"&&lum(s.color2)<140),mixed=s.theme==="gradient"&&((lum(bg)<140)!==(lum(s.color2)<140));return {bg,mixed,fg:dark?"#f4faf9":"#263c41",sub:dark?"#dce8e7":"#456067",card:dark?"#233741":"#ffffff",accent:dark?"#97e6d6":"#147f72"};}
function ordered(rows,s){return s.order==="selected"?[...rows]:MusicData.sort(rows,s.order);}
function statLines(stats,s){
    const f=s.flags,lines=[];
    if(f.units)for(const u of MusicData.UNITS)lines.push([u.name,stats.units[u.name]||0]);
    if(f.types)lines.push(["書き下ろし",stats.types.original],["既存曲",stats.types.cover]);
    if(f.years)for(const [y,n] of Object.entries(stats.years).sort(([a],[b])=>a.localeCompare(b)))lines.push([y+"年",n]);
    return lines;
}
function dimensions(s){return {width:1800,height:s.ratio==="portrait"?2480:1800};}
function gridPages(rows,s,label="",grouped=false){
    const detail=s.type!=="jackets"&&(s.flags.song||s.flags.unit||s.flags.credits||s.flags.kind||s.flags.year);
    const dense=detail&&(s.flags.credits||s.flags.kind||s.flags.year),colsMax=detail?(dense?5:6):7,rowsMax=s.ratio==="portrait"?(dense?6:detail?8:9):(dense?4:detail?5:6),cap=colsMax*rowsMax;
    const pages=[];
    for(let i=0;i<rows.length;i+=cap){
        const items=rows.slice(i,i+cap),cols=Math.min(colsMax,Math.max(1,Math.ceil(Math.sqrt(items.length*(s.ratio==="portrait"?0.8:detail?1.25:1))))); 
        pages.push({kind:"grid",items,label,cols:Math.max(cols,Math.ceil(items.length/rowsMax)),grouped});
    }
    return pages;
}
function plan(bundle,raw,other=null){
    const s=settings(raw),rows=ordered(MusicSelectionState.resultRows(bundle),s),pages=[],dim=dimensions(s);
    const stats=MusicSelectionState.breakdown(rows);
    const chunk=(list,kind,n,label)=>{for(let i=0;i<list.length;i+=n)pages.push({kind,lines:list.slice(i,i+n),label});};
    if(other){
        const m=MusicSelectionState.compare(bundle,other);
        pages.push({kind:"compare",model:m,label:"選曲一致率"});
        const av=statLines(m.aStats,s),bv=new Map(statLines(m.bStats,s));
        const aMap=new Map(av);
        const lines=[...new Set([...aMap.keys(),...bv.keys()])].map(k=>[k,aMap.get(k)||0,bv.get(k)||0]);
        chunk(lines,"compare-stats",s.ratio==="portrait"?20:13,"選曲内訳（A / B）");
        for(const [label,list] of [["共通曲",m.common],["Aのみ",m.aOnly],["Bのみ",m.bOnly]])pages.push(...gridPages(ordered(list,s),s,label));
    }else{
        if(s.type==="summary"){
            const lines=statLines(stats,s);
            chunk(lines,"stats",s.ratio==="portrait"?22:14,"選曲内訳");
            if(!pages.length)pages.push({kind:"stats",lines:[],label:""});
        }else if(s.type==="units"){
            for(const u of MusicData.UNITS)pages.push(...gridPages(rows.filter(t=>t.unit===u.name),s,u.name,true));
        }else pages.push(...gridPages(rows,s));
        // For jacket lists, optional breakdowns are on separate pages, not squeezed into tiny tiles.
        if(s.type!=="summary"&&s.type!=="jackets"){
            const lines=statLines(stats,s);
            chunk(lines,"stats",s.ratio==="portrait"?22:14,"選曲内訳");
        }
    }
    return {...dim,pages,settings:s,total:rows.length};
}
window.MusicSelectionImage=Object.freeze({TYPES,THEMES,FLAGS,settings,palette,ordered,statLines,plan});
})();
