(() => {
"use strict";
async function loadCatalog(){
    const mode=MusicData.eligibilityMode();
    const songs=await MusicData.load({includeUnavailable:true});
    const targets=ChallengeState.snapshot(songs,mode);
    let metadata={};
    try{
        const response=await fetch("./data/metadata.json",{cache:"no-store"});
        if(response.ok){
            const data=await response.json();
            metadata={updatedAt:typeof data.updatedAt==="string"&&Number.isFinite(Date.parse(data.updatedAt))?data.updatedAt:null,
                sha256:typeof data.sha256==="string"&&/^[a-f0-9]{64}$/i.test(data.sha256)?data.sha256:null};
        }
    }catch{}
    return {songs,mode,targets,metadata};
}
window.ChallengeMusic=Object.freeze({loadCatalog});
})();
