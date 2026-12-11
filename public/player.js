// Only packaged code runs here. YouTube runs in its own cross-origin iframe;
// sandboxing an ancestor disables APIs required by the embedded player.
const params = new URLSearchParams(location.search);
const token = params.get('token');
const videoId = params.get('v');
const playerOrigin = 'https://www.youtube.com';
const frame = document.createElement('iframe');
const source = new URL(`${playerOrigin}/embed/${encodeURIComponent(videoId || '')}`);
source.search = new URLSearchParams({enablejsapi:'1', origin:location.origin,
  start:String(Math.max(0, Math.floor(Number(params.get('t')) || 0))),
  playsinline:'1', rel:'0', widget_referrer:`https://${location.host}/`}).toString();
frame.title = 'YouTube';
frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
frame.referrerPolicy = 'strict-origin-when-cross-origin';
frame.src = source.href;
let ready = false;
let state = {time:Number(params.get('t')) || 0, duration:0, playing:false};
const send = data => parent.postMessage({tubejot:token, ...data}, location.origin);
const post = data => frame.contentWindow?.postMessage(JSON.stringify({id:'tubejot-player', channel:'widget', ...data}), playerOrigin);
const command = (func, args = []) => post({event:'command', func, args});
const listen = () => post({event:'listening'});
addEventListener('message', event => {
  if (event.source === frame.contentWindow && event.origin === playerOrigin) {
    let data;
    try { data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data; } catch { return; }
    if (!data || typeof data !== 'object') return;
    if (data.event === 'onReady' || data.event === 'initialDelivery') {
      if (!ready) {
        ready = true;
        command('addEventListener', ['onStateChange']);
        command('addEventListener', ['onError']);
        send({ready:true});
      }
    }
    if (data.event === 'infoDelivery' || data.event === 'initialDelivery') {
      const info = data.info || {};
      if (Number.isFinite(info.currentTime)) state.time = info.currentTime;
      if (Number.isFinite(info.duration)) state.duration = info.duration;
      if (Number.isFinite(info.playerState)) state.playing = info.playerState === 1;
      if (ready) send(state);
    }
    if (data.event === 'onStateChange') { state.playing = data.info === 1; send(state); }
    if (data.event === 'onError') send({error:`YouTube player error ${data.info}.`});
    return;
  }
  if (event.source !== parent || event.origin !== location.origin || event.data?.tubejot !== token) return;
  const message = event.data;
  if (message.action === 'capture-state') { send({captureId:message.captureId, time:state.time}); return; }
  if (message.action === 'seek' && Number.isFinite(message.time)) command('seekTo', [Math.max(0, message.time), true]);
  if (message.action === 'play') command('playVideo');
  if (message.action === 'pause') command('pauseVideo');
});
let loaded = false;
frame.addEventListener('load', () => { loaded = true; listen(); });
document.getElementById('player').append(frame);
const handshake = setInterval(() => { if (ready) clearInterval(handshake); else if (loaded) listen(); }, 250);
addEventListener('pagehide', () => clearInterval(handshake), {once:true});
