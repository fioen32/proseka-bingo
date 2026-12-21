(() => {
"use strict";
const S=ChallengeState;
const fail=m=>{throw Error(m);};
const positive=x=>Number.isSafeInteger(x)&&x>0;
function cleanScope(scope){
    if(scope==null)return null;
    if(!scope||!["achieved","remaining","selection","combined"].includes(scope.kind)||typeof scope.name!=="string"||Array.from(scope.name).length>80||
       !Array.isArray(scope.ids)||scope.ids.length>5000||!scope.ids.every(positive)||new Set(scope.ids).size!==scope.ids.length)fail("選曲候補の情報が不正です。");
    return {kind:scope.kind,name:scope.name,ids:scope.ids.slice().sort((a,b)=>a-b)};
}
function makeScope(bundle,kind,songs){
    if(!["achieved","remaining"].includes(kind))fail("選曲条件が不正です。");
    const available=new Set(songs.filter(m=>MusicData.eligible(m)).map(m=>m.id));
    return cleanScope({kind,name:bundle.record.name,ids:bundle.targets.filter(t=>!t.removedAt&&available.has(t.id)&&
        Object.hasOwn(bundle.summary.marks,String(t.id))===(kind==="achieved")).map(t=>t.id)});
}
function restrict(songs,scope){
    const s=cleanScope(scope);if(!s)return songs;
    const allowed=new Set(s.ids);return songs.filter(m=>allowed.has(m.id));
}
function accepts(song,scope){return MusicData.eligible(song)&&(!scope||scope.ids.includes(song.id));}
function selection(attempt){return attempt.challengeLink?.challengeId||null;}
function pending(attempt){return attempt.challengeLink?.pending||null;}
function setSelection(attempt,id){
    if(pending(attempt))fail("未解決の連携操作があります。");
    if(id!==null&&!S.validKey(id))fail("連携先が不正です。");
    return {...attempt,challengeLink:{challengeId:id,pending:null}};
}
function operation(card,kind,challengeId,musicId,refEventId=null){
    const o={id:"bingo-"+S.uid(),kind,challengeId,musicId,refEventId,cardId:card.id,attemptId:card.attempt.id};
    return validateOperation(o);
}
function validateOperation(o){
    if(!o||!["play","undo"].includes(o.kind)||![o.id,o.challengeId,o.cardId,o.attemptId].every(S.validKey)||!o.id.startsWith("bingo-")||
        (o.kind==="play"?!(o.musicId===null||positive(o.musicId))||o.refEventId!==null:o.musicId!==null||!S.validKey(o.refEventId)||!o.refEventId.startsWith("bingo-")))fail("連携操作の情報が不正です。");
    return Object.fromEntries(["id","kind","challengeId","musicId","refEventId","cardId","attemptId"].map(k=>[k,o[k]]));
}
function verifyPending(card){
    const op=validateOperation(pending(card.attempt));
    if(op.cardId!==card.id||op.attemptId!==card.attempt.id)fail("別カードの連携操作は送信できません。");
    return op;
}
function snapshot(a){return {marked:a.marked.slice(),completedAt:a.completedAt,eventCount:a.events.length};}
function toggle(card,id,{linked=false,challengeMusicId=null,recordOnly=false,at=S.now()}={}){
    const a=structuredClone(card.attempt);
    if(pending(a))fail("未解決の連携操作があります。");
    const onCard=positive(id)&&card.cells.includes(id),wasMarked=onCard&&a.marked.includes(id);
    if(!linked&&!onCard)fail("盤面の楽曲ではありません。");
    if(linked&&!selection(a))fail("連携先を選択してください。");
    if(linked&&!recordOnly&&wasMarked)fail("達成済みマスは解除操作と出現登録を区別してください。");
    const before=snapshot(a);
    // A linked repeat or off-board play records the occurrence but does not toggle a mark.
    if(onCard&&(!linked||!wasMarked)){
        a.marked=wasMarked?a.marked.filter(x=>x!==id):[...a.marked,id];
        a.events.push({id,hit:!wasMarked,at});
        a.completedAt=Bingo.analyze(card.size,card.cells,a.marked).allComplete?(a.completedAt||at):null;
    }
    if(linked){
        const op=operation(card,"play",selection(a),challengeMusicId);
        before.linked={challengeId:op.challengeId,operationId:op.id};
        a.challengeLink={challengeId:selection(a),pending:op};
    }
    a.undo.push(before);if(a.undo.length>50)a.undo.shift();
    return a;
}
function undo(card){
    const a=structuredClone(card.attempt);
    if(pending(a))fail("未解決の連携操作があります。");
    const previous=a.undo.pop();if(!previous)return null;
    a.marked=previous.marked;a.completedAt=previous.completedAt;
    a.events=Array.isArray(previous.events)?previous.events:a.events.slice(0,previous.eventCount);
    if(previous.linked){
        const op=operation(card,"undo",previous.linked.challengeId,null,previous.linked.operationId);
        a.challengeLink={challengeId:selection(a),pending:op};
    }
    return a;
}
function resolve(card,result){
    const op=verifyPending(card),a=structuredClone(card.attempt);
    if(!["applied","already-corrected","skipped","missing"].includes(result))fail("連携結果が不正です。");
    if(op.kind==="play"&&(result==="skipped"||result==="missing"||result==="already-corrected")){
        for(const step of a.undo)if(step.linked?.operationId===op.id)delete step.linked;
    }
    a.challengeLink={challengeId:selection(a),pending:null};
    return a;
}
window.ChallengeLink=Object.freeze({cleanScope,makeScope,restrict,accepts,selection,pending,setSelection,operation,validateOperation,verifyPending,toggle,undo,resolve});
})();
