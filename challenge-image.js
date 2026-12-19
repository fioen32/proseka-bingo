(() => {
"use strict";
const TYPES={summary:"進捗サマリー",all:"全楽曲ジャケット",achieved:"達成済み楽曲",remaining:"未達成楽曲",units:"ユニット別進捗",memory:"達成記念",ranking:"出現回数ランキング"};
const THEMES={white:"#ffffff",dark:"#182533",pink:"#fde8f0",blue:"#e5f1ff",purple:"#f0e8ff",mint:"#e2f7f1",custom:"#e2f7f1"};
const FLAGS={title:"楽曲名",unit:"ユニット名",check:"達成済みチェック",dim:"未達成楽曲の暗転",progress:"達成曲数・達成率",unitRate:"ユニット別達成率",plays:"総プレイ回数",appearances:"楽曲ごとの出現回数",dates:"開始・終了日時",elapsed:"経過時間",badges:"記念バッジ",site:"サイト名"};
function settings(v={}){
    if(!v||typeof v!=="object")v={};
    const str=(x,n)=>typeof x==="string"?Array.from(x.replace(/[\x00-\x1f\x7f]/g," ")).slice(0,n).join(""):"";
    const theme=Object.hasOwn(THEMES,v.theme)||MusicData.UNITS.some(u=>"unit:"+u.name===v.theme)?v.theme:"mint";
    const flags=Object.fromEntries(Object.keys(FLAGS).map(k=>[k,typeof v.flags?.[k]==="boolean"?v.flags[k]:true]));
    return {type:Object.hasOwn(TYPES,v.type)?v.type:"summary",theme,color:/^#[\da-f]{6}$/i.test(v.color)?v.color:"#e2f7f1",ratio:v.ratio==="portrait"?"portrait":"square",title:str(v.title,80),subtitle:str(v.subtitle,120),flags};
}
function layout(bundle,raw){
    const s=settings(raw),rows=bundle.targets.filter(t=>!t.removedAt),marks=bundle.summary.marks;
    let items=[],size=1;
    if(["all","achieved","remaining"].includes(s.type)){items=rows.filter(t=>s.type==="all"||(s.type==="achieved")===Object.hasOwn(marks,String(t.id)));size=s.ratio==="portrait"?64:48;}
    if(s.type==="ranking"){items=bundle.targets.filter(t=>bundle.summary.appearances[t.id]>0).sort((a,b)=>bundle.summary.appearances[b.id]-bundle.summary.appearances[a.id]||a.id-b.id);size=s.ratio==="portrait"?24:18;}
    if(s.type==="memory"){items=Object.values(bundle.summary.badges||{}).sort((a,b)=>a.at.localeCompare(b.at)||a.key.localeCompare(b.key));size=s.ratio==="portrait"?24:18;}
    return {items,size,pages:Math.max(1,Math.ceil(items.length/size)),width:1600,height:s.ratio==="portrait"?2200:1600};
}
function color(s){return s.theme==="custom"?s.color:s.theme.startsWith("unit:")?MusicData.UNITS.find(u=>u.name===s.theme.slice(5)).background:THEMES[s.theme];}
window.ChallengeImage=Object.freeze({TYPES,THEMES,FLAGS,settings,layout,color});
})();
