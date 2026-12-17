(()=>{const id=new URLSearchParams(location.search).get('id');document.getElementById('image-link').href='result.html?id='+encodeURIComponent(id||'');})();
