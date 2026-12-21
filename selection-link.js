(() => {
"use strict";
const D=ChallengeState,S=MusicSelectionState;
const fail=m=>{throw Error(m);};
const ids=values=>S.sourceIds(values);
function available(songs,mode=MusicData.eligibilityMode()){
    return new Set(S.targetRows(songs,mode).map(t=>t.id));
}
function scope(kind,name,values){return {kind,name:D.derivedName(name,""),ids:ids(values).sort((a,b)=>a-b)};}
function selection(bundle){return scope("selection",bundle.record.name,S.resultRows(bundle).map(t=>t.id));}
function challenge(bundle,kind){
    if(!["achieved","remaining"].includes(kind))fail("対象曲の指定が不正です。");
    return scope(kind,D.derivedName(bundle.record.name,kind==="achieved"?"（達成済み）":"（未達成）"),bundle.targets.filter(t=>!t.removedAt&&Object.hasOwn(bundle.summary.marks,String(t.id))===(kind==="achieved")).map(t=>t.id));
}
function bingo(card){
    if(!card||!Session.validBoard(card))fail("完成済みビンゴが見つかりません。");
    return {kind:"selection",name:D.derivedName(card.name,""),ids:ids(card.cells.filter(Number.isInteger))};
}
function eligibleIds(s,songs,mode){const a=available(songs,mode);return ids(s.ids).filter(id=>a.has(id));}
function intersect(a,b){
    const other=new Set(ids(b.ids));
    return scope("combined",D.derivedName(a.name," × "+(b.kind==="achieved"?"達成済み":"未達成")),ids(a.ids).filter(id=>other.has(id)));
}
function extend(s,added,songs){
    const a=available(songs);
    if(!ids(added).every(id=>a.has(id)))fail("追加曲は現在の選曲対象ではありません。");
    return scope(s.kind,s.name,[...new Set([...ids(s.ids),...added])]);
}
function supplement(s,songs,needed,rng=Math.random){
    if(!Number.isSafeInteger(needed)||needed<0||needed>25)fail("必要曲数が不正です。");
    const a=available(songs),used=new Set(s.ids),count=s.ids.filter(id=>a.has(id)).length;
    const missing=Math.max(0,needed-count),pool=[...a].filter(id=>!used.has(id));
    if(pool.length<missing)fail("全対象曲を含めても必要曲数に足りません。");
    for(let i=0;i<missing;i++){const j=i+Math.floor(rng()*(pool.length-i));[pool[i],pool[j]]=[pool[j],pool[i]];}
    return extend(s,pool.slice(0,missing),songs);
}
const PREFIX="prosekaSelectionBingoV1:";
function handoff(s,storage=sessionStorage){
    if(s.kind!=="selection")fail("共有セレクションの情報が不正です。");
    const clean=scope("selection",s.name,s.ids),key=D.uid();
    storage.setItem(PREFIX+key,JSON.stringify(clean));
    return "create.html?new=1&selectionTransfer="+encodeURIComponent(key);
}
function receive(key,storage=sessionStorage){
    if(!D.validKey(key))fail("引き継ぎIDが不正です。");
    const raw=storage.getItem(PREFIX+key);
    if(raw===null)fail("引き継ぎ情報がありません。元の共有画面からやり直してください。");
    const s=JSON.parse(raw);if(s?.kind!=="selection")fail("引き継ぎ情報が不正です。");
    return scope("selection",s.name,s.ids);
}
function consume(key,storage=sessionStorage){storage.removeItem(PREFIX+key);}
function favorites(bundle){return new Set(S.resultRows(bundle).map(t=>t.id));}
window.SelectionLink=Object.freeze({available,selection,challenge,bingo,eligibleIds,intersect,extend,supplement,handoff,receive,consume,favorites});
})();
