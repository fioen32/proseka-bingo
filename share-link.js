(()=>{const id=new URLSearchParams(location.search).get('id');for(const a of document.querySelectorAll('[data-share-link]'))a.href='share.html?id='+encodeURIComponent(id||'');})();
