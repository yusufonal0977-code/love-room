(function(){if(window.__lrv)return;window.__lrv=1;var ch=window.LRVid;if(!ch)return;var V=null,ap=0,cast=0,cap=null,warned=0;
function find(){var a=document.querySelectorAll('video'),b=null;for(var i=0;i<a.length;i++){var v=a[i];if(v.duration>0&&(!b||v.offsetWidth*v.offsetHeight>b.offsetWidth*b.offsetHeight))b=v;}return b;}
function send(t){if(!V||Date.now()<ap)return;ch.postMessage(JSON.stringify({t:t,p:V.currentTime,s:V.paused?0:1}));}
function hook(v){if(V===v)return;V=v;['play','pause','seeked'].forEach(function(e){v.addEventListener(e,function(){send(e)})});send('ready');}
/* Yayın sesi: Android'in ses yakalaması mikrofon açıkken çalışmaz, ses doğrudan videodan alınır (mono, 48 kHz, 16 bit, 40 ms) */
function drop(){if(cap){var c=cap;cap=null;try{c.rd.cancel()}catch(x){}try{c.tr.stop()}catch(x){}}}
function aud(){if(!cast||!V){drop();return;}if(cap&&cap.v===V&&cap.tr.readyState==='live')return;drop();
var tr;try{tr=V.captureStream().getAudioTracks()[0];}catch(x){if(!warned&&V.readyState>1){warned=1;ch.postMessage('{"t":"noaud"}');}return;}
if(!tr||!window.MediaStreamTrackProcessor)return;
var me=cap={v:V,tr:tr,rd:new MediaStreamTrackProcessor({track:tr}).readable.getReader()},out=new Int16Array(1920),n=0,pos=0;
(function next(){me.rd.read().then(function(r){if(r.done||cap!==me)return;var f=r.value,k=f.numberOfFrames,c=Math.min(2,f.numberOfChannels),a=[],i,j;
for(i=0;i<c;i++){a[i]=new Float32Array(k);f.copyTo(a[i],{planeIndex:i,format:'f32-planar'});}
var st=f.sampleRate/48000;f.close();
for(;pos<k;pos+=st){j=pos|0;var s=c>1?(a[0][j]+a[1][j])/2:a[0][j];out[n++]=Math.max(-1,Math.min(1,s))*32767;
if(n===1920){ch.postMessage('a:'+btoa(String.fromCharCode.apply(null,new Uint8Array(out.buffer))));n=0;}}
pos-=k;next();}).catch(function(){if(cap===me)drop();});})();}
ch.postMessage('{"t":"hi"}');setInterval(function(){var v=find();if(v)hook(v);aud();},1000);
ch.onmessage=function(e){try{var c=JSON.parse(e.data);if('cast' in c){cast=c.cast;aud();return;}if(!V)return;ap=Date.now()+900;if(Math.abs(V.currentTime-c.p)>1.5)V.currentTime=c.p;if(c.s&&V.paused)V.play().catch(function(){});if(!c.s&&!V.paused)V.pause();}catch(x){}};})();
