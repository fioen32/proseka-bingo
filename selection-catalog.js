(() => {
"use strict";
async function load(){
    const mode=MusicData.eligibilityMode(),songs=await MusicData.load({includeUnavailable:true});
    const targets=MusicSelectionState.targetRows(songs,mode);
    let metadata={};
    try {
        const response=await fetch("./data/metadata.json",{cache:"no-store"});
        if(response.ok){const data=await response.json();metadata={updatedAt:typeof data.updatedAt==="string"&&Number.isFinite(Date.parse(data.updatedAt))?data.updatedAt:null,
            sha256:typeof data.sha256==="string"&&/^[a-f0-9]{64}$/i.test(data.sha256)?data.sha256:null};}
    }catch{}
    return {mode,songs,targets,metadata,years:[...new Set(targets.map(t=>t.publishedDate.slice(0,4)))].sort().reverse()};
}
window.MusicSelectionCatalog=Object.freeze({load});
})();
