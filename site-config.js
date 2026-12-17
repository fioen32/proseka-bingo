// 公開設定。正式な選曲対象を確認するまでは development のまま。
window.BingoConfig = Object.freeze({
    eligibility: "development", // 確認後に "confirmed" に変更
    contactUrl: "https://forms.gle/tDTK2D4i63ArttNP8", // 公開済み Google フォームの回答用 HTTPS URL
    rankingUrl: "" // 推し曲ランキングの公開 HTTPS URL
});
