(function(){if(window.__lrv)return;window.__lrv=1;var ch=window.LRVid;if(!ch)return;var V=null,ap=0;
function find(){var a=document.querySelectorAll('video'),b=null;for(var i=0;i<a.length;i++){var v=a[i];if(v.duration>0&&(!b||v.offsetWidth*v.offsetHeight>b.offsetWidth*b.offsetHeight))b=v;}return b;}
function send(t){if(!V||Date.now()<ap)return;ch.postMessage(JSON.stringify({t:t,p:V.currentTime,s:V.paused?0:1}));}
function hook(v){if(V===v)return;V=v;['play','pause','seeked'].forEach(function(e){v.addEventListener(e,function(){send(e)})});send('ready');}
ch.postMessage('{"t":"hi"}');setInterval(function(){var v=find();if(v)hook(v);},1000);
ch.onmessage=function(e){try{var c=JSON.parse(e.data);if(!V)return;ap=Date.now()+900;if(Math.abs(V.currentTime-c.p)>1.5)V.currentTime=c.p;if(c.s&&V.paused)V.play().catch(function(){});if(!c.s&&!V.paused)V.pause();}catch(x){}};})();
