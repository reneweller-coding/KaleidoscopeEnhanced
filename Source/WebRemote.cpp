/*****************************************************************************\
 *                              WebRemote
\*****************************************************************************/
/*! @file
 *
 *  @brief
 *  Implementation of WebRemote: the embedded phone-remote HTML/JS page and its GET-only JSON/JPEG /api/ endpoints.
 *
 *  See WebRemote.h.
 *
 *  @author René Weller
 */

#include "WebRemote.h"
#include "glwidget.h"
#include "RenderPipeline.h"
#include "Strings.h"

#include <QtNetwork/QTcpServer>
#include <QtNetwork/QHostInfo>
#include <QtNetwork/QTcpSocket>
#include <QtNetwork/QUdpSocket>
#include <QtNetwork/QHostAddress>
#include <QtCore/QUrl>
#include <QtCore/QUrlQuery>
#include <QtCore/QTimer>
#include <memory>
#include <QtCore/QSysInfo>
#include <QtCore/QCoreApplication>

/** LAN discovery: fixed UDP port + magic request string the Android app broadcasts.
 *
 * Bound with ShareAddress so several Kaleidoscope instances on the SAME PC can all listen here and each answer for
 * itself (Windows delivers a copy of every broadcast datagram to every bound socket).
 **/
static const quint16 DiscoveryPort = 45677;
/** The request payload the app broadcasts; anything else on the port is ignored. */
static const char *kDiscoveryMagic = "KALEIDO_DISCOVER_V1";

/** How long a kept-alive connection may sit idle before the server drops it.
 *
 * Long enough to span the page's 2 s polling cadence many times over, short enough that a phone that walked out of the
 * room doesn't hold a socket.
 **/
static const int KeepAliveIdleMs = 30000;

/**  Escapes a string for embedding inside a JSON double-quoted string literal (backslash, quote, and control
 * characters).
 *
 * @param s  The text. (in)
 *
 * @return
 *   The escaped text, without quotes.
 *
 * Every JSON string this file builds carries user-authored text at some remove (a preset's ConfigurationName, a scene's
 * bare filename) via plain QString::arg() interpolation with no escaping of its own -- a name containing a `"` would
 * otherwise break the whole response for every client (fetch()'s .json() throws, the Android app's JSONObject parse
 * throws).
 **/
static QString jsonEscape( const QString &s )
{
    QString out;
    out.reserve( s.size() + 8 );
    for ( QChar c : s )
    {
        switch ( c.unicode() )
        {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if ( c.unicode() < 0x20 )
                    out += QString( "\\u%1" ).arg( static_cast<int>( c.unicode() ), 4, 16, QChar( '0' ) );
                else
                    out += c;
        }
    }
    return out;
}

/** The single-page HTML/CSS/JS remote-control UI template served for GET "/".
 *
 * The phone page: dark, thumb-sized controls, fetch()-driven, self-refreshing. Polls
 * /api/state and /api/snapshot every 2s and posts user actions to the other /api/ endpoints
 * implemented in handleConnection(). Entirely self-contained (inline CSS/JS, no external
 * assets), so the server never has to serve anything besides this string and the JSON/JPEG
 * API responses.
 *
 * Every user-visible label is a @@TOKEN@@ placeholder, filled in by buildPage() from
 * Strings::T() in the CURRENT language -- see buildPage() below. Keeping the template as one
 * readable raw string (rather than building the HTML via C++ string concatenation) means the
 * markup/CSS/JS structure stays exactly as easy to read and edit as before.
 **/
static const char *kPageTemplate = R"HTML(<!DOCTYPE html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>@@TITLE@@</title>
<style>
 body{background:#101018;color:#eee;font-family:sans-serif;margin:0;padding:12px;
      -webkit-text-size-adjust:100%}
 h1{font-size:1.1em;color:#8cf;margin:4px 0 8px}
 .row{margin:10px 0}
 button{background:#26263a;color:#eee;border:1px solid #446;border-radius:10px;
        padding:12px 16px;font-size:1em;margin:3px}
 button.active{background:#3a6ea5;border-color:#8cf}
 button.big{width:100%;padding:16px;font-size:1.15em}
 button.rec{background:#7a2233;border-color:#c55}
 button.rec.active{background:#c0392b;border-color:#f88}
 input[type=range]{width:100%}
 label{display:block;color:#9ab;font-size:.85em;margin-top:8px}
 .val{color:#8cf;float:right}
 /* Status strip: what is playing right now, always visible above the tabs --
    the preset row alone could not show a HIDDEN preset (e.g. -c Komplett),
    which is why "which preset is active" used to be invisible. */
 .status{display:flex;justify-content:space-between;align-items:center;gap:8px;
         background:#181826;border:1px solid #303048;border-radius:10px;
         padding:8px 10px;margin:8px 0;font-size:.85em}
 .status b{color:#8cf;font-weight:600}
 .dot{display:inline-block;width:9px;height:9px;border-radius:50%;
      background:#c0392b;margin-right:5px;animation:blink 1.2s infinite}
 @keyframes blink{50%{opacity:.25}}
 /* Tab bar: horizontally scrollable so it never wraps on a narrow phone. */
 .tabs{display:flex;overflow-x:auto;gap:4px;margin:10px 0 4px;
       padding-bottom:4px;-webkit-overflow-scrolling:touch}
 .tabs button{flex:0 0 auto;margin:0;padding:10px 14px;font-size:.95em;
              border-radius:10px 10px 0 0}
 .panel{display:none}
 .panel.on{display:block}
 .hint{color:#778;font-size:.78em;margin:6px 2px}
 pre.info{background:#181826;border:1px solid #303048;border-radius:10px;
          padding:10px;font-size:.8em;color:#adf;white-space:pre-wrap;
          word-break:break-word;margin:6px 0}
 /* The rating walk: three buttons a thumb finds without looking. */
 button.rate{display:block;box-sizing:border-box;width:100%;margin:8px 0;
             padding:20px 16px;font-size:1.3em}
 button.rate.like{background:#1f4a2c;border-color:#4c8}
 button.rate.never{background:#4a1f26;border-color:#c55}
 button:disabled{opacity:.35}
 .rstat{display:flex;justify-content:space-between;align-items:baseline;margin:8px 2px 2px}
 .rstat b{color:#8cf;font-size:1.1em;font-weight:600}
 .rscene{font-size:1em;margin:2px 2px 6px;word-break:break-word;min-height:1.3em}
 .rbar{height:6px;background:#26263a;border-radius:3px;overflow:hidden}
 .rbar i{display:block;height:100%;width:0;background:#8cf}
</style></head><body>
<h1>@@H1@@</h1>
<img id="prev" style="width:100%;border-radius:10px;background:#000;min-height:80px"
     src="/api/snapshot" alt="">
<div class="status">
 <span>@@ACTIVEPRESET@@: <b id="curcfg">–</b></span>
 <span id="recind" style="display:none;color:#f88"><i class="dot"></i>@@RECORDINGNOW@@</span>
 <span id="fpsind" style="color:#778"></span>
</div>

<div class="tabs">
 <button id="tab-live"    onclick="showTab('live')">@@TABLIVE@@</button>
 <button id="tab-rate"    onclick="showTab('rate')">@@TABRATE@@</button>
 <button id="tab-presets" onclick="showTab('presets')">@@TABPRESETS@@</button>
 <button id="tab-capture" onclick="showTab('capture')">@@TABCAPTURE@@</button>
 <button id="tab-display" onclick="showTab('display')">@@TABDISPLAY@@</button>
 <button id="tab-image"   onclick="showTab('image')">@@TABIMAGE@@</button>
 <button id="tab-info"    onclick="showTab('info')">@@TABINFO@@</button>
</div>

<div class="panel on" id="p-live">
 <button class="big" onclick="cmd('/api/next')">&#9193; @@NEXT@@</button>
 <div class="row">
  <button id="blackout" onclick="cmd('/api/toggle?k=blackout')">&#9899; @@BLACKOUT@@</button>
  <button id="freeze" onclick="cmd('/api/toggle?k=freeze')">&#10052; @@FREEZE@@</button>
  <button id="pin" onclick="cmd('/api/toggle?k=pin')">&#128204; @@PIN@@</button>
 </div>
 <div class="row">
  <button onclick="cmd('/api/fav')">&#11088; @@FAVORITE@@</button>
  <button onclick="cmd('/api/unfav')">&#9734; @@UNFAV@@</button>
  <button onclick="if(confirm('@@BANQ@@'))cmd('/api/ban')">&#8856; @@BAN@@</button>
  <button onclick="cmd('/api/forgetcues')">&#9003; @@FORGETCUES@@</button>
  <button onclick="cmd('/api/mark')">&#128278; @@MARK@@</button>
  <button onclick="cmd('/api/tap')">&#128341; @@TAPTEMPO@@</button>
 </div>
 <label>@@REACTIVITY@@ <span class="val" id="vreactivity"></span></label>
 <input type="range" id="reactivity" min="0" max="3" step="0.05"
        oninput="setv('reactivity',this.value)">
 <label>@@TRAILS@@ <span class="val" id="vtrails"></span></label>
 <input type="range" id="trails" min="0" max="0.95" step="0.05"
        oninput="setv('trails',this.value)">
 <label>@@MOOD@@ <span class="val" id="vmood"></span></label>
 <input type="range" id="mood" min="0" max="2.5" step="0.05"
        oninput="setv('mood',this.value)">
 <label>@@LATENCY@@ <span class="val" id="vlatency"></span></label>
 <input type="range" id="latency" min="-500" max="250" step="5"
        oninput="setv('latency',this.value/1000)">
 <div class="row">
  <button id="calib" onclick="cmd('/api/toggle?k=calib')">&#9711; @@CALIB@@</button>
  <button id="tapopen" onclick="tapOpen()">&#9995; @@TAPALONG@@</button>
 </div>
 <div id="tapbox" style="display:none">
  <div class="hint">@@TAPHINT@@</div>
  <button class="big" id="tappad" style="padding:44px 16px;touch-action:manipulation">&#9679;</button>
  <div class="rstat"><span id="tapres" style="color:#9ab"></span></div>
  <button id="tapapply" onclick="tapApply()" disabled>@@TAPAPPLY@@</button>
 </div>
</div>

<div class="panel" id="p-rate">
 <div class="rstat"><b id="rcount">–</b><span id="rleft" style="color:#9ab"></span></div>
 <div class="rscene" id="rscene">–</div>
 <div class="rbar"><i id="rbar"></i></div>
 <button class="rate like" id="rlike" onclick="rate('like')" disabled>&#9829; @@RATELIKE@@</button>
 <button class="rate" id="rnext" onclick="rate('next')" disabled>&#9193; @@RATENEXT@@</button>
 <button class="rate never" id="rnever" onclick="rate('never')" disabled>&#8856; @@RATENEVER@@</button>
 <div class="row"><button id="rundo" onclick="rateCmd('/api/rate/undo')" disabled>&#8630; @@RATEUNDO@@</button></div>
 <label>@@RATESECS@@ <span class="val" id="vratesecs"></span></label>
 <input type="range" id="ratesecs" min="3" max="60" step="1" value="12" oninput="rateSecs(this.value)">
 <button class="rate" id="rtoggle" onclick="rateToggle()">@@RATESTART@@</button>
 <div class="hint">@@RATEHINT@@</div>
</div>

<div class="panel" id="p-presets">
 <div class="row" id="cfgs"></div>
 <button class="big" id="scenetoggle" onclick="toggleScenes()">&#127916; @@SCENEBROWSER@@</button>
 <div id="scenes" style="display:none;max-height:45vh;overflow-y:auto;
      grid-template-columns:1fr 1fr;gap:4px"></div>
</div>

<div class="panel" id="p-capture">
 <button class="big rec" id="record" onclick="cmd('/api/toggle?k=record')">
  &#9210; @@RECORDSTART@@</button>
 <div class="row">
  <button onclick="shot()">&#128247; @@SCREENSHOT@@</button>
 </div>
 <a id="shotlink" href="/api/lastshot" target="_blank" style="display:none"><img id="shot" alt=""
   style="width:100%;border-radius:8px;margin-top:6px"></a>
 <div class="row">
  <button id="replayarm" onclick="cmd('/api/toggle?k=replayarm')">@@REPLAYBUF@@</button>
  <button onclick="cmd('/api/replay')">&#128190; @@REPLAYSAVE@@</button>
 </div>
 <div class="row">
  <button onclick="cmd('/api/savemarked')">&#128193; @@SAVEMARKED@@</button>
 </div>
</div>

<div class="panel" id="p-display">
 <div class="row">
  <button id="lightshow" onclick="cmd('/api/toggle?k=lightshow')">@@LIGHTSHOW@@</button>
  <button id="nowplaying" onclick="cmd('/api/toggle?k=nowplaying')">@@TITLEREVEAL@@</button>
 </div>
 <div class="row">
  <button id="lyrics" onclick="cmd('/api/toggle?k=lyrics')">@@LYRICSPREFIX@@?</button>
 </div>
 <div class="row">
  <button id="artistimages" onclick="cmd('/api/toggle?k=artistimages')">@@ARTISTIMAGES@@</button>
  <button id="video" onclick="cmd('/api/toggle?k=video')">@@VIDEO@@</button>
 </div>
 <div class="row">
  <button id="shaderinfo" onclick="cmd('/api/toggle?k=shaderinfo')">@@SHADERNAMES@@</button>
  <button id="features" onclick="cmd('/api/toggle?k=features')">@@FEATUREOVERLAY@@</button>
 </div>
 <div class="row">
  <button id="guard" onclick="cmd('/api/toggle?k=guard')">@@GUARD@@</button>
 </div>
</div>

<div class="panel" id="p-image">
 <label>@@STEREOMODE@@</label>
 <div class="row" id="stereo"></div>
 <label>@@STEREODEPTH@@ <span class="val" id="vstereodepth"></span></label>
 <input type="range" id="stereodepth" min="0" max="2" step="0.1"
        oninput="setv('stereodepth',this.value)">
 <label>@@RENDERSCALE@@ <span class="val" id="vrenderscale"></span></label>
 <input type="range" id="renderscale" min="0.4" max="1" step="0.05"
        oninput="setv('renderscale',this.value)">
 <div class="row">
  <button id="autoscale" onclick="cmd('/api/toggle?k=autoscale')">@@AUTOSCALE@@</button>
  <button id="autoconfig" onclick="cmd('/api/toggle?k=autoconfig')">@@AUTOPRESET@@</button>
 </div>
 <div class="row">
  <button id="hdr" onclick="cmd('/api/toggle?k=hdr')">@@HDR@@</button>
 </div>
</div>

<div class="panel" id="p-info">
 <pre class="info" id="shaders">–</pre>
 <div class="status"><span>@@VERSION@@: <b id="appver">–</b></span>
  <span id="updstatus" style="color:#778"></span></div>
 <div class="row" id="updrow" style="display:none">
  <button class="big" id="updbtn" onclick="cmd('/api/installupdate')">
   &#11015; @@INSTALLUPDATE@@</button>
  <div class="hint">@@UPDATEHINT@@</div>
 </div>
 <div class="row">
  <button onclick="cmd('/api/savedefaults')">&#128190; @@SAVEDEFAULTS@@</button>
 </div>
</div>
<script>
let hold=0;
const H={headers:{'X-Kaleido':'1'}};
function cmd(u){hold=Date.now()+300;fetch(u,H).then(refresh);}
function shot(){fetch('/api/screenshot',H).then(r=>r.json()).then(j=>{
  const want=(j.file||'').split(/[\\/]/).pop();let n=0;
  const poll=()=>fetch('/api/state').then(r=>r.json()).then(s=>{
   if(want&&s.lastShot==want){const i=document.getElementById('shot');
    i.src='/api/lastshot?ts='+Date.now();i.parentNode.style.display='block';}
   else if(++n<15)setTimeout(poll,700);});
  poll();});}
function setv(k,v){hold=Date.now()+800;fetch('/api/set?k='+k+'&v='+v,H);
  document.getElementById('v'+k).textContent=(k=='latency')?Math.round(v*1000):(+v).toFixed(2);}
let tab='live';
function showTab(t){
 tab=t;
 document.querySelectorAll('.panel').forEach(p=>p.classList.remove('on'));
 document.getElementById('p-'+t).classList.add('on');
 document.querySelectorAll('.tabs button').forEach(b=>b.className='');
 document.getElementById('tab-'+t).className='active';
 // The scene grid only makes sense (and only costs requests) while its own
 // tab is on screen -- leaving it means its lazy loader should stop too.
 if(t!='presets'&&scenesOpen) toggleScenes();
 if(t=='rate') ratePoll();
 try{localStorage.setItem('krTab',t);}catch(e){}}
// The rating walk: the server walks the scenes and keeps the verdicts; the page
// shows where it stands (polled every second while its tab is open) and sends
// the scene it shows with each verdict, so a second tap cannot judge the scene
// after it.
let rk='',rActive=false,rSecsHold=0;
function rateShow(r){
 rActive=!!r.active; rk=r.key||'';
 document.getElementById('rcount').textContent='@@RATECOUNT@@'.replace('%1',r.rated).replace('%2',r.total);
 document.getElementById('rscene').textContent=r.active?(r.scene||'–'):(r.done?'@@RATEDONE@@':'@@RATEOFF@@');
 document.getElementById('rleft').textContent=r.active?(Math.ceil(r.left)+' s'):'';
 document.getElementById('rbar').style.width=(r.active&&r.secs>0)?
   Math.max(0,Math.min(100,100*(1-r.left/r.secs)))+'%':'0';
 ['rlike','rnext','rnever'].forEach(id=>document.getElementById(id).disabled=!r.active);
 document.getElementById('rundo').disabled=!r.last;
 const t=document.getElementById('rtoggle');
 t.textContent=r.active?'@@RATESTOP@@':'@@RATESTART@@'; t.className='rate'+(r.active?' active':'');
 if(Date.now()>rSecsHold){document.getElementById('ratesecs').value=r.secs;
  document.getElementById('vratesecs').textContent=Math.round(r.secs);}}
function ratePoll(){fetch('/api/rate').then(r=>r.json()).then(rateShow).catch(()=>{});}
function rateCmd(u){fetch(u,H).then(r=>r.json()).then(rateShow).catch(()=>{});}
function rate(v){if(!rActive)return; if(navigator.vibrate)navigator.vibrate(15);
 rateCmd('/api/rate/verdict?v='+v+'&k='+encodeURIComponent(rk));}
function rateToggle(){rateCmd(rActive?'/api/rate/stop':'/api/rate/start?s='+document.getElementById('ratesecs').value);}
function rateSecs(v){document.getElementById('vratesecs').textContent=v; rSecsHold=Date.now()+1500;
 fetch('/api/rate/secs?s='+v,H);}
setInterval(()=>{if(tab=='rate')ratePoll();},1000);
// Tap-along (docs/PLAN_2026-11-26.md Z1): only a start value for the latency.  The loopback's own beat grid
// (/api/beat, before any delay) is put on this phone's clock from the round trip with the shortest time; each tap's
// distance to the nearest grid beat is how late the music reaches the ear -- minus the negative mean asynchrony:
// people tap some tens of ms AHEAD of the beat they hear (Repp 2005), so 30 ms are added back.  The setting is then
// the default lead of 50 ms (which fits speakers on a cable) less that lag.
let tapGrid=null,tapOffs=[],tapSuggest=null,tapSyncT=null;
function tapSync(){let best=null,n=0;
 const one=()=>{const t0=performance.now();
  fetch('/api/beat?ts='+Date.now()).then(r=>r.json()).then(j=>{const t1=performance.now();
   if(j.bpm>0&&(!best||t1-t0<best.rtt))best={rtt:t1-t0,mid:(t0+t1)/2,phase:j.phase,bpm:j.bpm};
   if(++n<5){one();return;}
   if(best){const p=60000/best.bpm;tapGrid={p:p,t0:best.mid-best.phase*p};}
   else{tapGrid=null;document.getElementById('tapres').textContent='@@TAPNOBEAT@@';}}).catch(()=>{});};
 one();}
function tapOpen(){const b=document.getElementById('tapbox'),on=b.style.display=='none';
 b.style.display=on?'':'none';tapOffs=[];tapSuggest=null;
 document.getElementById('tapres').textContent='';document.getElementById('tapapply').disabled=true;
 if(tapSyncT){clearInterval(tapSyncT);tapSyncT=null;}
 if(on){tapSync();tapSyncT=setInterval(tapSync,2000);}}
document.getElementById('tappad').addEventListener('pointerdown',e=>{
 if(!tapGrid)return;
 const t=(e.timeStamp&&e.timeStamp<1e11)?e.timeStamp:performance.now();
 let d=((t-tapGrid.t0)%tapGrid.p+tapGrid.p)%tapGrid.p;if(d>tapGrid.p/2)d-=tapGrid.p;
 tapOffs.push(d);if(tapOffs.length>32)tapOffs.shift();
 const r=document.getElementById('tapres');
 if(tapOffs.length<12){r.textContent=tapOffs.length+' / 12';return;}
 const s=tapOffs.slice().sort((a,b)=>a-b),med=s[s.length>>1];
 const q=s.filter(x=>Math.abs(x-med)<tapGrid.p/4);
 const m=q.reduce((a,b)=>a+b,0)/q.length;
 const sd=Math.sqrt(q.reduce((a,b)=>a+(b-m)*(b-m),0)/q.length);
 tapSuggest=Math.max(-0.5,Math.min(0.25,0.05-(m+30)/1000));
 r.textContent='@@TAPRESULT@@'.replace('%1',Math.round(tapSuggest*1000)).replace('%2',Math.round(sd))
  .replace('%3',q.length);
 document.getElementById('tapapply').disabled=false;});
function tapApply(){if(tapSuggest==null)return;setv('latency',tapSuggest);
 document.getElementById('latency').value=Math.round(tapSuggest*1000);}
const setCls=(id,on)=>{const e=document.getElementById(id);
 if(e) e.className=(e.id=='record'?'big rec':'')+(on?(e.id=='record'?' active':'active'):'');};
function refresh(){ if(Date.now()<hold) return;
 fetch('/api/state').then(r=>r.json()).then(s=>{
  for(const k of ['reactivity','trails','mood']){
   document.getElementById(k).value=s[k];
   document.getElementById('v'+k).textContent=(+s[k]).toFixed(2);}
  document.getElementById('latency').value=s.latency*1000;
  document.getElementById('vlatency').textContent=Math.round(s.latency*1000);
  document.getElementById('stereodepth').value=s.stereoDepth;
  document.getElementById('vstereodepth').textContent=(+s.stereoDepth).toFixed(1);
  document.getElementById('renderscale').value=s.renderScale;
  document.getElementById('vrenderscale').textContent=(+s.renderScale).toFixed(2);
  setCls('lightshow',s.lightShow); setCls('autoconfig',s.autoConfig);
  setCls('blackout',s.blackout);   setCls('replayarm',s.replayArmed);
  setCls('autoscale',s.autoScale); setCls('nowplaying',s.nowPlaying);
  setCls('artistimages',s.artistImages); setCls('video',s.videoEnabled);
  setCls('freeze',s.frozen);       setCls('pin',s.pinned);
  setCls('shaderinfo',s.shaderInfo); setCls('features',s.featureOverlay);
  setCls('calib',s.calib);         setCls('guard',s.guard);
  setCls('hdr',s.hdr);
  setCls('record',s.recording);
  document.getElementById('record').innerHTML=
    (s.recording?'⏹ @@RECORDSTOP@@':'⏺ @@RECORDSTART@@');
  document.getElementById('recind').style.display=s.recording?'':'none';
  document.getElementById('fpsind').textContent='@@FPS@@ '+s.fps;
  document.getElementById('curcfg').textContent=s.activeName||'@@NOTHINGPLAYING@@';
  document.getElementById('shaders').textContent=s.shaders||'–';
  document.getElementById('appver').textContent=s.appVersion||'–';
  document.getElementById('updstatus').textContent=s.updateStatus||'';
  // The install button only exists once a newer release was actually found.
  document.getElementById('updrow').style.display=s.updateAvail?'':'none';
  if(s.updateAvail) document.getElementById('updbtn').innerHTML=
    '⬇ @@INSTALLUPDATE@@ '+(s.updateVersion||'');
  const lyricsNames=@@LYRICSARR@@;
  const lb=document.getElementById('lyrics');
  lb.textContent='@@LYRICSPREFIX@@'+lyricsNames[s.lyricsMode];
  lb.className=s.lyricsMode>0?'active':'';
  // Preset row: highlight by NAME, not by index -- the active preset can be a
  // hidden one that isn't in this list at all (started with -c), in which case
  // no button lights up and the status strip above is what names it.
  const c=document.getElementById('cfgs'); c.innerHTML='';
  s.configs.forEach((n,i)=>{const b=document.createElement('button');
   b.textContent=n; if(n===s.activeName)b.className='active';
   b.onclick=()=>cmd('/api/config?i='+i); c.appendChild(b);});
  const st=document.getElementById('stereo'); st.innerHTML='';
  @@STEREOARR@@.forEach((n,i)=>{
   const b=document.createElement('button');
   b.textContent=n; if(i==s.stereoMode)b.className='active';
   b.onclick=()=>cmd('/api/set?k=stereomode&v='+i); st.appendChild(b);});
 });}
setInterval(refresh,2000); refresh();
setInterval(()=>{document.getElementById('prev').src='/api/snapshot?ts='+Date.now();},2000);
// Scene browser: with 300+ scenes, the naive "fetch every thumbnail, every
// 5s, forever" design (still in git history) fires that many no-keep-alive
// TCP connections in a burst -- on the SAME thread as rendering -- every
// time the panel is open, which is what made this feel like it hangs.
// Instead: build the button/label grid once per open (cheap, no network
// beyond one small /api/scenes JSON call), but only fetch a thumbnail image
// once its <img> actually scrolls into view (IntersectionObserver), and only
// re-poll the ones that failed (scene not visited yet this session) AND are
// currently visible, on a slower cadence.
let scenesOpen=false, sceneRetryTimer=null, sceneObserver=null;
function toggleScenes(){
 scenesOpen=!scenesOpen;
 const d=document.getElementById('scenes');
 if(!scenesOpen){
  d.style.display='none';
  if(sceneRetryTimer){clearInterval(sceneRetryTimer);sceneRetryTimer=null;}
  return;}
 d.style.display='grid';
 buildScenes();
 if(!sceneRetryTimer) sceneRetryTimer=setInterval(retryFailedThumbs,4000);}
function buildScenes(){
 fetch('/api/scenes').then(r=>r.json()).then(s=>{
  const d=document.getElementById('scenes');
  d.innerHTML='';
  if(sceneObserver) sceneObserver.disconnect();
  sceneObserver=new IntersectionObserver(entries=>{
   entries.forEach(e=>{ if(e.isIntersecting) loadThumb(e.target); });
  },{root:d,rootMargin:'200px'});
  s.scenes.forEach((n,i)=>{const b=document.createElement('button');
   b.style.cssText='margin:0;padding:0;display:flex;flex-direction:column;'+
                    'align-items:stretch;overflow:hidden';
   const im=document.createElement('img');
   im.dataset.idx=i;
   im.style.cssText='width:100%;height:52px;object-fit:cover;background:#1a1a26';
   im.onerror=()=>{im.style.display='none'; im.dataset.failed='1';};
   const lbl=document.createElement('div');
   const t=(s.taste||[])[i]||1, ban=(s.banned||[])[i];
   lbl.textContent=n+(Math.abs(t-1)>0.01?(' \u2665'+t.toFixed(2)):'');
   if(ban){b.style.opacity='.35';lbl.textContent='\u2298 '+lbl.textContent;}
   lbl.style.cssText='padding:6px 4px;font-size:.78em';
   b.appendChild(im); b.appendChild(lbl);
   b.onclick=()=>{if(ban){if(confirm('@@UNBANQ@@')){fetch('/api/unban?i='+i,H).then(buildScenes);}}
                  else cmd('/api/force?i='+i);};
   d.appendChild(b);
   sceneObserver.observe(im);});
 });}
function loadThumb(im,retry){
 sceneObserver.unobserve(im);
 im.style.display='';
 delete im.dataset.failed;
 im.src='/api/thumb?i='+im.dataset.idx+(retry?('&ts='+Date.now()):'');}
function retryFailedThumbs(){
 if(!scenesOpen) return;
 const cr=document.getElementById('scenes').getBoundingClientRect();
 document.querySelectorAll('#scenes img[data-failed="1"]').forEach(im=>{
  const r=im.getBoundingClientRect();
  if(r.bottom<cr.top||r.top>cr.bottom) return;   // not currently visible -- wait
  loadThumb(im,true);});}
// Restore the last-used tab LAST: showTab() touches scenesOpen, and a `let`
// is in its temporal dead zone until its declaration above has run -- calling
// this any earlier throws a ReferenceError and leaves no tab selected at all.
try{const t=localStorage.getItem('krTab');
    showTab(t&&document.getElementById('p-'+t)?t:'live');}catch(e){showTab('live');}
</script></body></html>)HTML";

/**  Fills in kPageTemplate's @@TOKEN@@ placeholders from Strings::T() in the CURRENT language, rebuilt fresh on every
 * GET "/" so a language change in the setup tool takes effect on the phone the next time it (re)loads the page --
 * no server restart needed.
 *
 * @return
 *   The page, UTF-8.
 **/
static QByteArray buildPage()
{
    QString page = QString::fromUtf8( kPageTemplate );
    auto    sub = [&page]( const char *token, StrIdE id )
    {
        page.replace( QLatin1String( token ), QString::fromUtf8( Strings::uiText( id ) ) );
    };
    sub( "@@TITLE@@", S_WR_TITLE );
    sub( "@@H1@@", S_WR_H1 );
    sub( "@@NEXT@@", S_WR_NEXT );
    sub( "@@BLACKOUT@@", S_WR_BLACKOUT );
    sub( "@@FAVORITE@@", S_WR_FAVORITE );
    sub( "@@UNFAV@@", S_WR_UNFAV );
    sub( "@@BAN@@", S_WR_BAN );
    sub( "@@BANQ@@", S_WR_BAN_Q );
    sub( "@@UNBANQ@@", S_WR_UNBAN_Q );
    sub( "@@FORGETCUES@@", S_WR_FORGETCUES );
    sub( "@@MARK@@", S_WR_MARK );
    sub( "@@SAVEMARKED@@", S_WR_SAVEMARKED );
    sub( "@@REPLAYBUF@@", S_WR_REPLAY_BUFFER );
    sub( "@@REPLAYSAVE@@", S_WR_REPLAY_SAVE );
    sub( "@@REACTIVITY@@", S_WR_REACTIVITY );
    sub( "@@TRAILS@@", S_WR_TRAILS );
    sub( "@@MOOD@@", S_WR_MOOD );
    sub( "@@LATENCY@@", S_WR_LATENCY );
    // The latency calibration and the picture guard (26.11.2026); TAPRESULT and TAPNOBEAT go into single-quoted JS
    // literals and hold neither a quote nor a backslash.
    sub( "@@CALIB@@", S_WR_CALIB );
    sub( "@@TAPALONG@@", S_WR_TAPALONG );
    sub( "@@TAPHINT@@", S_WR_TAPALONG_HINT );
    sub( "@@TAPAPPLY@@", S_WR_TAPALONG_APPLY );
    sub( "@@TAPRESULT@@", S_WR_TAPALONG_RESULT );
    sub( "@@TAPNOBEAT@@", S_WR_TAPALONG_NOBEAT );
    sub( "@@GUARD@@", S_WR_GUARD );
    sub( "@@HDR@@", S_WR_HDR ); // 16-bit intermediates (27.11.2026): the setting, applied at the next start
    sub( "@@LIGHTSHOW@@", S_WR_LIGHTSHOW );
    sub( "@@AUTOPRESET@@", S_WR_AUTOPRESET );
    sub( "@@AUTOSCALE@@", S_WR_AUTOSCALE );
    sub( "@@TITLEREVEAL@@", S_WR_TITLEREVEAL );
    sub( "@@ARTISTIMAGES@@", S_WR_ARTISTIMAGES );
    sub( "@@VIDEO@@", S_WR_VIDEO );
    sub( "@@SCENEBROWSER@@", S_WR_SCENEBROWSER );
    sub( "@@TABLIVE@@", S_WR_TAB_LIVE );
    sub( "@@TABPRESETS@@", S_WR_TAB_PRESETS );
    sub( "@@TABCAPTURE@@", S_WR_TAB_CAPTURE );
    sub( "@@TABDISPLAY@@", S_WR_TAB_DISPLAY );
    sub( "@@TABIMAGE@@", S_WR_TAB_IMAGE );
    sub( "@@TABINFO@@", S_WR_TAB_INFO );
    sub( "@@FREEZE@@", S_WR_FREEZE );
    sub( "@@PIN@@", S_WR_PIN );
    sub( "@@TAPTEMPO@@", S_WR_TAPTEMPO );
    // @@RECORDSTART@@ appears twice (initial button text + the JS that swaps
    // the label live), same unlimited-replace reasoning as @@LYRICSPREFIX@@.
    sub( "@@RECORDSTART@@", S_WR_RECORD_START );
    sub( "@@RECORDSTOP@@", S_WR_RECORD_STOP );
    sub( "@@SCREENSHOT@@", S_WR_SCREENSHOT );
    sub( "@@SHADERNAMES@@", S_WR_SHADERNAMES );
    sub( "@@FEATUREOVERLAY@@", S_WR_FEATUREOVERLAY );
    sub( "@@STEREOMODE@@", S_WR_STEREOMODE );
    sub( "@@STEREODEPTH@@", S_WR_STEREODEPTH );
    sub( "@@RENDERSCALE@@", S_WR_RENDERSCALE );
    sub( "@@SAVEDEFAULTS@@", S_WR_SAVEDEFAULTS );
    sub( "@@ACTIVEPRESET@@", S_WR_ACTIVE_PRESET );
    sub( "@@NOTHINGPLAYING@@", S_WR_NOTHING_PLAYING );
    sub( "@@FPS@@", S_WR_FPS );
    sub( "@@RECORDINGNOW@@", S_WR_RECORDING_NOW );
    sub( "@@VERSION@@", S_WR_VERSION );
    // appears twice (initial button text + the JS that appends the version)
    sub( "@@INSTALLUPDATE@@", S_WR_INSTALLUPDATE );
    sub( "@@UPDATEHINT@@", S_WR_UPDATEHINT );
    // The rating walk.  @@RATESTART@@/@@RATESTOP@@ appear twice (button text + the JS that swaps it); the texts go
    // into single-quoted JS literals, and none of them holds a quote or a backslash.
    sub( "@@TABRATE@@", S_WR_TAB_RATE );
    sub( "@@RATESTART@@", S_WR_RATE_START );
    sub( "@@RATESTOP@@", S_WR_RATE_STOP );
    sub( "@@RATELIKE@@", S_WR_RATE_LIKE );
    sub( "@@RATENEXT@@", S_WR_RATE_NEXT );
    sub( "@@RATENEVER@@", S_WR_RATE_NEVER );
    sub( "@@RATEUNDO@@", S_WR_RATE_UNDO );
    sub( "@@RATECOUNT@@", S_WR_RATE_COUNT_FMT );
    sub( "@@RATESECS@@", S_WR_RATE_SECS );
    sub( "@@RATEHINT@@", S_WR_RATE_HINT );
    sub( "@@RATEDONE@@", S_WR_RATE_DONE );
    sub( "@@RATEOFF@@", S_WR_RATE_OFF );
    // @@LYRICSPREFIX@@ appears twice (the initial button text and the JS
    // template literal) -- QString::replace() with no count limit handles
    // both occurrences from one call, same as every sub() above.
    sub( "@@LYRICSPREFIX@@", S_WR_LYRICS_PREFIX );
    // The JS array literal: these three words are our OWN fixed translation
    // strings (never user data), so no JS-string escaping is needed -- see
    // Strings.cpp, none of them contain a quote/backslash.
    // The stereo modes in the order of RenderPipeline::M_StereoMode (the button's index is the mode); our own
    // texts again, none with a quote or a backslash.
    {
        QStringList modes;
        for ( StrIdE id : { S_SETUP_STEREO_OFF, S_SETUP_STEREO_SBS, S_SETUP_STEREO_TB, S_SETUP_STEREO_ANA,
                            S_SETUP_STEREO_FSBS, S_SETUP_STEREO_FTB } )
            modes << "'" + QString::fromUtf8( Strings::uiText( id ) ) + "'";
        page.replace( QLatin1String( "@@STEREOARR@@" ), "[" + modes.join( ',' ) + "]" );
    }
    page.replace( QLatin1String( "@@LYRICSARR@@" ),
                  QString( "['%1','%2','%3']" )
                      .arg( QString::fromUtf8( Strings::uiText( S_WR_LYRICS_OFF ) ) )
                      .arg( QString::fromUtf8( Strings::uiText( S_WR_LYRICS_SCROLL ) ) )
                      .arg( QString::fromUtf8( Strings::uiText( S_WR_LYRICS_KARAOKE ) ) ) );
    return page.toUtf8();
}

WebRemote::WebRemote( GLwidget *widget, int port )
    : QObject( widget ),
      m_widget( widget )
{
    m_server = new QTcpServer( this );
    QObject::connect( m_server, &QTcpServer::newConnection,
                      this, [this]()
    { handleConnection(); } );

    m_httpPort = bindFreePort( port );
    if ( m_httpPort )
        fprintf( stderr, "WEB REMOTE: http://<this-pc>:%d/\n", m_httpPort );
    else
        fprintf( stderr, "WEB REMOTE: could not find a free port near %d (%s)\n",
                 port, m_server->errorString().toLocal8Bit().constData() );

    // LAN auto-discovery, so the Android app never needs a typed IP. Runs
    // independently of whether the HTTP bind above succeeded — a discovery
    // reply that carries port 0 is harmless (the app would just fail to
    // connect, same as today), and it costs nothing to still answer.
    m_discoverySocket = new QUdpSocket( this );
    if ( m_discoverySocket->bind( QHostAddress::AnyIPv4, DiscoveryPort,
                                  QUdpSocket::ShareAddress | QUdpSocket::ReuseAddressHint ) )
    {
        QObject::connect( m_discoverySocket, &QUdpSocket::readyRead,
                          this, [this]()
        { handleDiscovery(); } );
        fprintf( stderr, "WEB REMOTE: LAN auto-discovery listening on UDP %d\n", DiscoveryPort );
    }
    else
        fprintf( stderr, "WEB REMOTE: could not bind discovery UDP %d (%s) "
                         "- the phone app will need the address typed in manually.\n",
                 DiscoveryPort, m_discoverySocket->errorString().toLocal8Bit().constData() );
}

int WebRemote::bindFreePort( int preferred )
{
    // A handful of instances on one PC is the realistic ceiling; beyond that
    // something else is wrong and failing loudly (port 0 => the log message
    // above) is more useful than silently trying dozens of ports.
    for ( int p = preferred; p < preferred + 20; ++p )
        if ( m_server->listen( QHostAddress::Any, static_cast<quint16>( p ) ) )
            return p;
    // Windows can reserve whole port blocks (Hyper-V / WinNAT "excluded port
    // ranges", e.g. 7498-8665 on the dev machine), and then EVERY port near
    // the default fails with "The address is protected" -- the remote was
    // simply dead.  Fall back to a block far away, and finally to any port
    // the OS hands out; LAN discovery advertises m_httpPort, so the phone app
    // still finds the instance, and the log line names the port for a browser.
    if ( m_server->serverError() == QAbstractSocket::SocketAccessError )
    {
        for ( int p = preferred + 10000; p < preferred + 10020 && p < 65536; ++p )
            if ( m_server->listen( QHostAddress::Any, static_cast<quint16>( p ) ) )
                return p;
        if ( m_server->listen( QHostAddress::Any, 0 ) )
            return static_cast<int>( m_server->serverPort() );
    }
    return 0;
}

void WebRemote::handleDiscovery()
{
    while ( m_discoverySocket->hasPendingDatagrams() )
    {
        QByteArray buf;
        buf.resize( static_cast<int>( m_discoverySocket->pendingDatagramSize() ) );
        QHostAddress sender;
        quint16      sender_port;
        m_discoverySocket->readDatagram( buf.data(), buf.size(), &sender, &sender_port );

        if ( buf != kDiscoveryMagic )
            continue; // stray traffic on the port - not our protocol

        // Don't advertise an instance nobody could actually connect to: the
        // app would auto-pick it (by identity, or as the sole result) and
        // loop forever redialling a port that was never open. Silence here
        // just makes this instance invisible to discovery, same as if its
        // UDP reply never arrived at all -- the app's normal "none found"
        // fallback (last known address / manual entry) takes over.
        if ( m_httpPort == 0 )
            continue;

        QString           active_config;
        const int         active = m_widget->remoteActiveConfig();
        const QStringList cfgs = m_widget->remoteConfigNames();
        if ( active >= 0 && active < cfgs.size() )
            active_config = cfgs[active];

        const QByteArray reply = QString(
                                     "{\"name\":\"%1\",\"port\":%2,\"pid\":\"%3\",\"config\":\"%4\"}" )
                                     .arg( jsonEscape( QSysInfo::machineHostName() ) )
                                     .arg( m_httpPort )
                                     .arg( QCoreApplication::applicationPid() )
                                     .arg( jsonEscape( active_config ) )
                                     .toUtf8();
        m_discoverySocket->writeDatagram( reply, sender, sender_port );
    }
}

/**  A request header's value; the name is matched without regard to case.
 *
 * @param req   The request: request line and headers. (in)
 * @param name  The header's name. (in)
 *
 * @return
 *   The value, trimmed; empty when the header is absent.
 **/
static QByteArray headerValue( const QByteArray &req, const QByteArray &name )
{
    const QByteArray want = name.toLower();
    for ( const QByteArray &line : req.split( '\n' ) )
    {
        const int colon = line.indexOf( ':' );
        if ( colon > 0 && line.left( colon ).trimmed().toLower() == want )
            return line.mid( colon + 1 ).trimmed();
    }
    return QByteArray();
}

/**  Whether a request's Host header names this machine: an IP address, localhost, or the computer's own name.
 *
 * @param host  The Host header's value ("192.168.1.20:18091", "[::1]:18091", "studio-pc:18091"). (in)
 *
 * @return
 *   True for this machine (and for a request without the header, which no browser sends).
 *
 * DNS rebinding: a foreign page whose domain is made to resolve to this address reaches the remote as the same
 * origin, but its requests still carry that domain as Host -- refused here.
 **/
static bool hostIsOurs( const QByteArray &host )
{
    if ( host.isEmpty() )
        return true;
    QString h = QString::fromLatin1( host ).toLower();
    if ( h.startsWith( '[' ) )
        h = h.mid( 1, h.indexOf( ']' ) - 1 ); // [v6]:port
    else if ( h.count( ':' ) == 1 )
        h = h.left( h.indexOf( ':' ) ); // name:port, v4:port
    if ( !QHostAddress( h ).isNull() )
        return true;
    const QString me = QHostInfo::localHostName().toLower();
    return h == "localhost" || h == me || h == me + ".local";
}

/**  The rating walk's state as the page reads it (GET /api/rate and the answer to every /api/rate/... action).
 *
 * @param r       Where the walk stands. (in)
 * @param result  The outcome of the action: a verdict's (RenderPipeline::rateScene()), else 0 or -1. (in)
 *
 * @return
 *   The JSON object, UTF-8.
 **/
static QByteArray rateJson( const RenderPipeline::RatingState &r, int result )
{
    auto flag = []( bool b )
    { return QString( b ? "1" : "0" ); };
    return ( "{\"active\":" + flag( r.active ) + ",\"done\":" + flag( r.done )
             + ",\"rated\":" + QString::number( r.rated ) + ",\"total\":" + QString::number( r.total )
             + ",\"likes\":" + QString::number( r.likes ) + ",\"nexts\":" + QString::number( r.nexts )
             + ",\"nevers\":" + QString::number( r.nevers ) + ",\"secs\":" + QString::number( r.secs, 'f', 1 )
             + ",\"left\":" + QString::number( r.left, 'f', 1 ) + ",\"scene\":\"" + jsonEscape( r.scene )
             + "\",\"key\":\"" + jsonEscape( r.key ) + "\",\"last\":\"" + jsonEscape( r.last )
             + "\",\"result\":" + QString::number( result ) + "}" )
        .toUtf8();
}

void WebRemote::handleConnection()
{
    while ( QTcpSocket *sock = m_server->nextPendingConnection() )
    {
        // HTTP/1.1 keep-alive: the page fires a burst of small GETs (state,
        // snapshot, and one per visible scene thumbnail). Closing after each
        // one forced a fresh TCP handshake per request -- barely noticeable on
        // localhost, but a full extra round trip each time over the WiFi link
        // a phone actually uses. The connection is now reused until the client
        // drops it or it goes idle.
        //
        // That means a socket can carry SEVERAL requests, so the old
        // "readAll() is exactly one request" assumption no longer holds:
        // bytes are accumulated per connection and every COMPLETE request in
        // the buffer is answered in turn. GET has no body, so end-of-headers
        // (CRLFCRLF) is end-of-request.
        auto buf = std::make_shared<QByteArray>();

        // Without this an abandoned connection (phone locked, app swiped away)
        // would sit in the server forever now that nothing closes it.
        QTimer *idle = new QTimer( sock );
        idle->setSingleShot( true );
        idle->setInterval( KeepAliveIdleMs );
        QObject::connect( idle, &QTimer::timeout, sock, [sock]()
        { sock->disconnectFromHost(); } );
        idle->start();

        QObject::connect( sock, &QTcpSocket::readyRead, sock, [this, sock, buf, idle]()
        {
            idle->start(); // re-arm: this connection is alive
            buf->append( sock->readAll() );
            int hdr_end;
            while ( ( hdr_end = buf->indexOf( "\r\n\r\n" ) ) >= 0 )
            {
                const QByteArray req = buf->left( hdr_end + 4 );
                buf->remove( 0, hdr_end + 4 );
                // HTTP/1.1 keeps the connection open unless the client says otherwise.
                const bool              close_after = req.contains( "Connection: close" )
                                                      || req.contains( "connection: close" );
                const int               eol = req.indexOf( "\r\n" );
                const QList<QByteArray> parts = req.left( eol < 0 ? req.size() : eol ).split( ' ' );
                // Default response for an unmatched GET path (or a non-GET request): 200 OK with an
                // empty JSON object, rather than a 404 — the page's polling fetches never hit this.
                QByteArray body = "{}";
                QByteArray ctype = "application/json";
                bool       cacheable = false; // only /api/thumb hits (a real JPEG) sets this
                QByteArray status = "200 OK";

                // GET-only dispatch: the request line's method/target, then one branch per route.
                // Every branch either fills body/ctype for the response below, or (for the
                // fire-and-forget action routes) just calls straight into GLwidget/RenderPipeline
                // and leaves body as the default "{}" acknowledgement.
                // Guarded against other web pages (16.10.2026): every route answered any GET -- blackout,
                // recording, "save as default", "install update" -- so a page in any browser on this network
                // could fire them with an <img> tag.  An action now needs the header X-Kaleido: 1, which a
                // foreign page cannot send without a preflight this server never answers; the page and the
                // Android app (the same page in a WebView) send it.  Reading stays open.  And the Host must
                // name this machine, against DNS rebinding.
                if ( !hostIsOurs( headerValue( req, "Host" ) ) )
                {
                    status = "403 Forbidden";
                    body = "{\"error\":\"unknown host\"}";
                }
                else if ( parts.size() >= 2 && parts[0] == "GET" )
                {
                    const QUrl      url = QUrl::fromEncoded( parts[1] );
                    const QString   path = url.path();
                    const QUrlQuery q( url );
                    const bool      reads = path == "/" || path == "/api/state" || path == "/api/snapshot"
                                            || path == "/api/color" || path == "/api/thumb" || path == "/api/scenes"
                                            || path == "/api/lastshot" || path == "/api/rate" || path == "/api/beat";
                    const bool      allowed = reads || headerValue( req, "X-Kaleido" ) == "1";

                    // A request that does something wakes a resting show; the page's own polling does not.
                    if ( !reads && allowed && path.startsWith( "/api/" ) )
                        m_widget->remoteActivity();

                    if ( !allowed )
                    {
                        status = "403 Forbidden";
                        body = "{\"error\":\"X-Kaleido header required\"}";
                    }
                    else if ( path == "/" )
                    {
                        body = buildPage();
                        ctype = "text/html; charset=utf-8";
                    }
                    else if ( path == "/api/state" )
                    {
                        QStringList cfgs;
                        for ( const QString &n : m_widget->remoteConfigNames() )
                            cfgs << ( "\"" + jsonEscape( n ) + "\"" );
                        // QString::arg() only reaches %99, and more importantly
                        // re-scans the WHOLE string for the lowest-numbered marker
                        // on every call -- a %1 appearing inside an already-
                        // substituted value would be eaten by the next arg(). Built
                        // by concatenation instead now that the state carries this
                        // many fields.
                        auto num = []( double v )
                        { return QString::number( v ); };
                        auto flag = []( bool b )
                        { return QString( b ? "1" : "0" ); };
                        body = ( "{\"reactivity\":" + num( RenderPipeline::reactivity() )
                                 + ",\"trails\":" + num( RenderPipeline::trails() )
                                 + ",\"mood\":" + num( RenderPipeline::mood() )
                                 + ",\"latency\":" + num( RenderPipeline::latency() )
                                 + ",\"lightShow\":" + flag( RenderPipeline::lightShow() )
                                 + ",\"autoConfig\":" + flag( m_widget->autoConfigEnabled() )
                                 + ",\"active\":" + QString::number( m_widget->remoteActiveConfig() )
                                 + ",\"activeName\":\"" + jsonEscape( m_widget->remoteActiveConfigName() ) + "\""
                                 + ",\"blackout\":" + flag( RenderPipeline::blackout() )
                                 + ",\"replayArmed\":" + flag( m_widget->remoteReplayArmed() )
                                 + ",\"fps\":" + QString::number( m_widget->fpsValue() )
                                 + ",\"renderScale\":" + num( RenderPipeline::renderScale() )
                                 + ",\"autoScale\":" + flag( m_widget->autoScaleEnabled() )
                                 + ",\"nowPlaying\":" + flag( m_widget->nowPlayingEnabled() )
                                 + ",\"lyricsMode\":" + QString::number( m_widget->lyricsModeValue() )
                                 + ",\"artistImages\":" + flag( m_widget->artistImagesEnabled() )
                                 + ",\"videoEnabled\":" + flag( m_widget->videoPipEnabled() )
                                 // second wave: the remaining keyboard functions
                                 + ",\"recording\":" + flag( m_widget->remoteRecording() )
                                 + ",\"frozen\":" + flag( RenderPipeline::frozen() )
                                 + ",\"pinned\":" + flag( RenderPipeline::pinned() )
                                 + ",\"shaderInfo\":" + flag( m_widget->shaderInfoVisible() )
                                 + ",\"featureOverlay\":" + flag( m_widget->featureOverlayVisible() )
                                 + ",\"calib\":" + flag( m_widget->calibrationVisible() )
                                 + ",\"guard\":" + flag( RenderPipeline::pictureGuard() )
                                 + ",\"hdr\":" + flag( RenderPipeline::hdrBuffersSetting() )
                                 + ",\"stereoMode\":" + QString::number( RenderPipeline::stereoMode() )
                                 + ",\"stereoDepth\":" + num( RenderPipeline::stereoDepth() )
                                 + ",\"shaders\":\"" + jsonEscape( m_widget->remoteShaderInfo() ) + "\""
                                 + ",\"appVersion\":\"" + jsonEscape( m_widget->appVersion() ) + "\""
                                 + ",\"updateCheck\":" + flag( m_widget->updateCheckEnabled() )
                                 + ",\"updateAvail\":" + flag( m_widget->updateAvailable() )
                                 + ",\"updateVersion\":\"" + jsonEscape( m_widget->updateVersion() ) + "\""
                                 + ",\"updateStatus\":\"" + jsonEscape( m_widget->updateStatus() ) + "\""
                                 + ",\"lastShot\":\"" + jsonEscape( m_widget->remoteLastShotName() ) + "\""
                                 + ",\"configs\":[" + cfgs.join( "," ) + "]}" )
                                   .toUtf8();
                    }
                    else if ( path == "/api/snapshot" )
                    {
                        body = m_widget->remoteSnapshot();
                        ctype = "image/jpeg";
                        if ( body.isEmpty() )
                        {
                            body = "{}";
                            ctype = "application/json";
                        }
                    }
                    else if ( path == "/api/color" )
                        body = m_widget->remoteColor(); // the ambilight colour, for Home Assistant
                    else if ( path == "/api/key" )      // a remote key (?k=up, ok, menu, back, ...), e.g. from Kodi
                        body = m_widget->remoteKey( q.queryItemValue( "k" ) ) ? "{\"ok\":true}" : "{\"ok\":false}";

                    else if ( path == "/api/next" )
                        m_widget->remoteNextEffect();
                    else if ( path == "/api/beat" )
                    {
                        // The tap-along's grid: the loopback's beat phase and tempo, before any feature delay.
                        float phase = 0.f, bpm = 0.f, conf = 0.f;
                        m_widget->remoteBeat( phase, bpm, conf );
                        body = ( "{\"phase\":" + QString::number( phase, 'f', 4 ) + ",\"bpm\":"
                                 + QString::number( bpm, 'f', 2 ) + ",\"conf\":" + QString::number( conf, 'f', 3 )
                                 + "}" )
                                   .toUtf8();
                    }
                    else if ( path == "/api/scenes" )
                    {
                        QStringList names, tastes, bans;
                        for ( const QString &n : m_widget->remoteSceneNames() )
                            names << ( "\"" + jsonEscape( n ) + "\"" );
                        // Each scene's learned taste and its ban, for the browser to show (and lift).
                        for ( int i = 0; i < names.size(); ++i )
                        {
                            bool        banned = false;
                            const float taste = m_widget->remoteSceneTaste( i, banned );
                            tastes << QString::number( taste, 'f', 2 );
                            bans << ( banned ? "1" : "0" );
                        }
                        body = ( "{\"scenes\":[" + names.join( "," ) + "],\"taste\":[" + tastes.join( "," )
                                 + "],\"banned\":[" + bans.join( "," ) + "]}" )
                                   .toUtf8();
                    }
                    else if ( path.startsWith( "/api/rate" ) )
                    {
                        // The rating walk: every call answers with where the walk stands, so the page needs no
                        // second request to show the next scene.  "result" is the verdict's outcome
                        // (RenderPipeline::rateScene()) or whether start/undo took.
                        int result = 0;
                        if ( path == "/api/rate/start" )
                        {
                            const float secs = q.queryItemValue( "s" ).toFloat();
                            result = m_widget->remoteRateStart( secs > 0.f ? secs : 12.f ) ? 0 : -1;
                        }
                        else if ( path == "/api/rate/stop" )
                            m_widget->remoteRateStop();
                        else if ( path == "/api/rate/secs" )
                            m_widget->remoteRateSecs( q.queryItemValue( "s" ).toFloat() );
                        else if ( path == "/api/rate/verdict" )
                            result = m_widget->remoteRateVerdict( q.queryItemValue( "v" ),
                                                                  q.queryItemValue( "k", QUrl::FullyDecoded ) );
                        else if ( path == "/api/rate/undo" )
                            result = m_widget->remoteRateUndo() ? 0 : -1;
                        body = rateJson( m_widget->remoteRateState(), result );
                    }
                    else if ( path == "/api/ban" )
                        m_widget->remoteBan();
                    else if ( path == "/api/unban" )
                        m_widget->remoteUnbanIndex( q.queryItemValue( "i" ).toInt() );
                    else if ( path == "/api/unfav" )
                        m_widget->remoteUnfavorite();
                    else if ( path == "/api/forgetcues" )
                        m_widget->remoteForgetCues();
                    else if ( path == "/api/force" )
                        m_widget->remoteForceScene( q.queryItemValue( "i" ).toInt() );
                    else if ( path == "/api/thumb" )
                    {
                        body = m_widget->remoteThumb( q.queryItemValue( "i" ).toInt() );
                        ctype = "image/jpeg";
                        if ( body.isEmpty() )
                        {
                            body = "{}";
                            ctype = "application/json";
                        }
                        else
                            cacheable = true; // a real JPEG: safe for the browser to cache (see below)
                    }
                    else if ( path == "/api/fav" )
                        m_widget->remoteFavorite();
                    else if ( path == "/api/mark" )
                        m_widget->remoteToggleMark();
                    else if ( path == "/api/savemarked" )
                        m_widget->remoteSaveMarked();
                    else if ( path == "/api/replay" )
                        m_widget->remoteSaveReplay();
                    else if ( path == "/api/config" )
                        m_widget->remoteSelectConfig( q.queryItemValue( "i" ).toInt() );
                    else if ( path == "/api/set" )
                    {
                        const QString k = q.queryItemValue( "k" );
                        const float   v = q.queryItemValue( "v" ).toFloat();
                        if ( k == "reactivity" )
                            RenderPipeline::setReactivity( v );
                        else if ( k == "trails" )
                            RenderPipeline::setTrails( v );
                        else if ( k == "mood" )
                            RenderPipeline::setMood( v );
                        else if ( k == "latency" )
                            RenderPipeline::setLatency( v );
                        else if ( k == "stereodepth" )
                            RenderPipeline::setStereoDepth( v );
                        else if ( k == "renderscale" )
                            RenderPipeline::setRenderScale( v );
                        else if ( k == "stereomode" )
                            RenderPipeline::setStereoMode( static_cast<int>( v ) );
                        else if ( k == "lyricsmode" )
                            m_widget->setLyricsModeValue( static_cast<int>( v ) );
                    }
                    else if ( path == "/api/tap" )
                        m_widget->remoteTapTempo();
                    else if ( path == "/api/lastshot" )
                    {
                        // The screenshot saved last, and only that one: no path parameter, nothing else on disk.
                        body = m_widget->remoteLastShot();
                        ctype = "image/png";
                        if ( body.isEmpty() )
                        {
                            body = "{}";
                            ctype = "application/json";
                        }
                    }
                    else if ( path == "/api/screenshot" )
                    {
                        const QString fn = m_widget->remoteScreenshot();
                        body = ( "{\"file\":\"" + jsonEscape( fn ) + "\"}" ).toUtf8();
                    }
                    else if ( path == "/api/savedefaults" )
                        m_widget->remoteSaveDefaults();
                    // Explicit user action only -- the check itself never downloads.
                    else if ( path == "/api/installupdate" )
                        m_widget->remoteInstallUpdate();
                    else if ( path == "/api/toggle" )
                    {
                        const QString k = q.queryItemValue( "k" );
                        if ( k == "lightshow" )
                            RenderPipeline::toggleLightShow();
                        else if ( k == "blackout" )
                            RenderPipeline::toggleBlackout();
                        else if ( k == "replayarm" )
                            m_widget->remoteToggleReplayArm();
                        else if ( k == "record" )
                            m_widget->remoteToggleRecord();
                        else if ( k == "freeze" )
                            RenderPipeline::toggleFreeze();
                        else if ( k == "pin" )
                            RenderPipeline::togglePin();
                        else if ( k == "stereo" )
                            RenderPipeline::cycleStereo();
                        else if ( k == "shaderinfo" )
                            m_widget->setShaderInfoVisible( !m_widget->shaderInfoVisible() );
                        else if ( k == "features" )
                            m_widget->setFeatureOverlayVisible( !m_widget->featureOverlayVisible() );
                        else if ( k == "calib" )
                            m_widget->setCalibrationVisible( !m_widget->calibrationVisible() );
                        else if ( k == "guard" )
                            RenderPipeline::setPictureGuard( !RenderPipeline::pictureGuard() );
                        else if ( k == "hdr" )
                            RenderPipeline::setHdrBuffers( !RenderPipeline::hdrBuffersSetting() );
                        else if ( k == "autoconfig" )
                            m_widget->setAutoConfigEnabled( !m_widget->autoConfigEnabled() );
                        else if ( k == "autoscale" )
                            m_widget->setAutoScaleEnabled( !m_widget->autoScaleEnabled() );
                        else if ( k == "nowplaying" )
                            m_widget->setNowPlayingEnabled( !m_widget->nowPlayingEnabled() );
                        else if ( k == "artistimages" )
                            m_widget->setArtistImagesEnabled( !m_widget->artistImagesEnabled() );
                        else if ( k == "video" )
                            m_widget->setVideoPipEnabled( !m_widget->videoPipEnabled() );
                        else if ( k == "lyrics" ) // cycles: off -> scroll -> karaoke -> off
                            m_widget->setLyricsModeValue( ( m_widget->lyricsModeValue() + 1 ) % 3 );
                    }
                }

                // A scene thumbnail is near-static (the active scene's is the only one that can
                // ever change, and only once per session-visit) -- a short max-age lets the
                // browser skip the round trip on a quick close/reopen of the scene browser
                // instead of re-fetching all of them from scratch every time.
                QByteArray resp = "HTTP/1.1 " + status + "\r\nContent-Type: " + ctype
                                  + "\r\nContent-Length: " + QByteArray::number( body.size() )
                                  + ( cacheable ? "\r\nCache-Control: max-age=30" : "" )
                                  + ( close_after ? "\r\nConnection: close" : "\r\nConnection: keep-alive" )
                                  + "\r\n\r\n" + body;
                sock->write( resp );
                if ( close_after )
                {
                    sock->disconnectFromHost();
                    return;
                }
            }
        } );
        QObject::connect( sock, &QTcpSocket::disconnected, sock, &QObject::deleteLater );
    }
}
