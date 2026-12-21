const {spawn}=require('child_process'), fs=require('fs'), os=require('os'), path=require('path'), http=require('http');
const root=path.resolve(__dirname,'../dist'), profile=fs.mkdtempSync(path.join(os.tmpdir(),'cv-browser-'));
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png'};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://localhost'), f=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname)); if(!f.startsWith(root+'/')||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end()}for(const line of fs.readFileSync(path.join(root,'_headers'),'utf8').split('\n')){const m=line.match(/^  ([^:]+): (.+)$/);if(m)res.setHeader(m[1],m[2]);}res.setHeader('Content-Type',mime[path.extname(f)]||'text/plain');fs.createReadStream(f).pipe(res)});
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); let chrome, ws;
// On Unix, launch Chrome as the leader of an isolated process group. Its
// renderer and profile-writer children can outlive the browser's own exit.
const isolatedGroup = process.platform !== 'win32';
function signalBrowser(signal) {
  if (!chrome?.pid) return false;
  if (!isolatedGroup && (chrome.exitCode !== null || chrome.signalCode !== null)) return false;
  try {
    process.kill(isolatedGroup ? -chrome.pid : chrome.pid, signal);
    return true;
  } catch (error) {
    if (error.code === 'ESRCH') return false;
    throw error;
  }
}
async function cleanup() {
  try {
    ws?.close();
    if (signalBrowser('SIGTERM')) {
      const deadline = Date.now() + 2500;
      while (Date.now() < deadline && signalBrowser(0)) await sleep(100);
      // Escalate only within the process group created by this test.
      if (signalBrowser(0)) signalBrowser('SIGKILL');
      const exitDeadline = Date.now() + 2500;
      while (chrome.exitCode === null && chrome.signalCode === null && Date.now() < exitDeadline) await sleep(100);
    }
  } finally {
    server.close();
    server.closeAllConnections();
    // Chrome may still have short-lived filesystem activity at shutdown.
    // Retry transient ENOTEMPTY/EBUSY errors; report persistent failures.
    await fs.promises.rm(profile,{recursive:true,force:true,maxRetries:12,retryDelay:150});
  }
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
chrome=spawn(process.env.CHROME_BIN || 'google-chrome',['--headless',...(process.env.CV_TEST_NO_SANDBOX==='1'?['--no-sandbox']:[]),'--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe'],detached:isolatedGroup});
let startupError, stderr='';
chrome.on('error',error=>{startupError=error});
chrome.stderr.on('data',chunk=>{stderr=(stderr+chunk.toString()).slice(-8192)});
let port;
const launchDeadline=Date.now()+30000;
while(Date.now()<launchDeadline){
  try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];if(port)break}catch{}
  if(startupError||chrome.exitCode!==null||chrome.signalCode!==null)break;
  await sleep(100);
}
if(!port)throw Error('Chrome failed to launch: '+(startupError?.message||'exit='+chrome.exitCode+', signal='+chrome.signalCode)+'\n'+stderr);
const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();ws=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.addEventListener('open',r,{once:true}));let n=0;const errors=[];const pending=new Map();ws.addEventListener('message',event=>{const m=JSON.parse(event.data);if(m.method==='Runtime.exceptionThrown'||(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')||(m.method==='Log.entryAdded'&&m.params.entry.level==='error'&&m.params.entry.source==='security'))errors.push(m.params);if(m.id&&pending.has(m.id)){const [resolve,reject]=pending.get(m.id);pending.delete(m.id);m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result)}});const c=(method,params={})=>new Promise((resolve,reject)=>{const id=++n;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}))});const ev=async expression=>{const r=await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value};await c('Page.enable');await c('Runtime.enable');await c('Log.enable');await c('Page.navigate',{url});for(let i=0;i<100&&!await ev("!!document.querySelector('h1')");i++)await sleep(100);
const assert=require('assert/strict');
for(const [w,h] of [[320,640],[390,844],[412,915],[768,1024],[1024,768],[1440,900],[1920,1080]]){await c('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:w<600?3:1,mobile:w<600});await c('Emulation.setTouchEmulationEnabled',{enabled:w<600});for(const route of ['front-door','one-thing','voice','craft','clearview','retractions']){await ev("document.querySelector('nav [data-route="+route+"]')?.click()");await sleep(120);const measurement=await ev("({overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,header:Math.round(document.querySelector('.topbar').getBoundingClientRect().height),grid:getComputedStyle(document.querySelector('.cv-layout,.card-grid')||document.body).gridTemplateColumns,off:[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+2&&e.getBoundingClientRect().width>0).slice(0,3).map(e=>e.className)})");assert.ok(measurement.overflow<=1,JSON.stringify({w,route,...measurement}));console.log(w,route,JSON.stringify(measurement));}}
const click=async selector=>{await ev("(()=>{const el=document.querySelector("+JSON.stringify(selector)+");el.focus();el.click()})()");await sleep(120)};
const key=async (key, modifiers=0)=>{await c('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,...(key==='Enter'?{text:'\r',unmodifiedText:'\r'}:{}),windowsVirtualKeyCode:key==='Tab'?9:key==='Escape'?27:key==='Enter'?13:0,modifiers});await c('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,modifiers});await sleep(100)};
await c('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:3,mobile:true});await c('Emulation.setTouchEmulationEnabled',{enabled:true});
await click('nav [data-route=front-door]');
// Exercise the new central entry, a source comparison and reciprocal links on mobile.
await click('.kingdom-entry [data-open-path=king-and-kingdom]');
assert.equal(await ev('location.hash'),'#paths/king-and-kingdom');
assert.equal(await ev("document.querySelectorAll('.path-step').length"),8);
await click('.path-step [data-verify]');
assert.equal(await ev("document.querySelector('#drawer-ref').textContent"),'Mark 1:15');
assert.equal(await ev("document.querySelector('#verify-drawer').hidden"),false);
await key('Escape');
await click('[data-onething-tab=guide]');
assert.equal(await ev("document.querySelectorAll('.kingdom-map dt').length"),6);
await click('.kingdom-map [data-route=clearview][data-route-param="7"]');
assert.equal(await ev('location.hash'),'#clearview/7');
assert.ok(await ev("document.querySelector('#cv-sec-7').textContent.includes('The King and His Kingdom')"));
await click('nav [data-route=craft]');
await click('[data-comp=attention]');
await click('.kingdom-entry [data-route=one-thing]');
assert.equal(await ev('location.hash'),'#one-thing/guide');
assert.ok(await ev("!!document.querySelector('.kingdom-map')"));
console.log('Kingdom path, verify drawer, prayer map and companion return tested');
await click('nav [data-route=front-door]');
assert.equal(await ev("getComputedStyle(document.querySelector('#app p')).userSelect"),'none');
await click('#text-selection-toggle');assert.equal(await ev("getComputedStyle(document.querySelector('#app p')).userSelect"),'text');
await click('#text-selection-toggle');assert.equal(await ev("getComputedStyle(document.querySelector('#app p')).userSelect"),'none');
await ev("document.querySelector('.skip-link').focus()");assert.equal(await ev('document.activeElement.className'),'skip-link');await key('Enter');assert.equal(await ev('document.activeElement.id'),'app');
await click('#global-search-open');assert.equal(await ev('document.activeElement.id'),'global-search-input');
await ev("(()=>{const i=document.querySelector('#global-search-input');i.value='Gehenna';i.dispatchEvent(new Event('input',{bubbles:true}))})()");
await click('[data-search-gloss]');assert.equal(await ev("document.querySelector('#glossary-popover').hidden"),false);assert.equal(await ev('document.activeElement.id'),'gloss-pop-close');await key('Escape');assert.equal(await ev('document.activeElement.id'),'global-search-open');
await click('#global-search-open');await key('Escape');assert.equal(await ev('document.activeElement.id'),'global-search-open');
await click('nav [data-route=voice]');await ev("document.querySelector('[data-bookmark]').focus()");await key('Enter');assert.equal(await ev("document.activeElement.getAttribute('aria-pressed')"),'true');
await click('[data-bookmark]');await click('#voice-tools-toggle');const id=await ev("document.querySelector('[data-bookmark]').dataset.bookmark");
await ev("(()=>{const input=document.querySelector('#bookmark-import-input');const t=new DataTransfer();t.items.add(new File([JSON.stringify({schema_version:1,bookmarks:["+JSON.stringify(id)+",'bad-id']})],'test.json',{type:'application/json'}));input.files=t.files;input.dispatchEvent(new Event('change'))})()");await sleep(250);
assert.deepEqual(await ev("JSON.parse(localStorage.getItem('cv-bookmarks'))"),[id]);assert.match(await ev("document.querySelector('#bookmark-import-status').textContent"),/^Imported 1 new bookmark\.$/);
await ev("(()=>{const input=document.querySelector('#bookmark-import-input');const t=new DataTransfer();t.items.add(new File(['bad-json'],'bad.json'));input.files=t.files;input.dispatchEvent(new Event('change'))})()");await sleep(150);assert.match(await ev("document.querySelector('#bookmark-import-status').textContent"),/Could not import/);
await ev("(()=>{const i=document.querySelector('#voice-search');i.focus();i.value='kingdom';i.setSelectionRange(2,2);i.dispatchEvent(new Event('input',{bubbles:true}))})()");
assert.equal(await ev("document.activeElement.id"),'voice-search');assert.equal(await ev("document.activeElement.selectionStart"),2);
await click('nav [data-route=clearview]');await c('Emulation.setEmulatedMedia',{media:'print'});assert.equal(await ev("getComputedStyle(document.querySelector('.cv-layout')).display"),'block');assert.equal(await ev("getComputedStyle(document.querySelector('.topbar')).display"),'none');const pdf=await c('Page.printToPDF',{printBackground:true,preferCSSPageSize:true});assert.ok(Buffer.from(pdf.data,'base64').subarray(0,4).toString()==='%PDF');console.log('print PDF bytes',Buffer.from(pdf.data,'base64').length);
await c('Emulation.setEmulatedMedia',{media:'screen'});
await ev('navigator.serviceWorker.ready.then(()=>true)');for(let i=0;i<30&&!await ev('!!navigator.serviceWorker.controller');i++)await sleep(100);
assert.equal(await ev('!!navigator.serviceWorker.controller'),true);
await c('Network.enable');await c('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
await c('Page.reload');await sleep(700);for(let i=0;i<100&&!await ev("!!document.querySelector('h1')");i++)await sleep(100);assert.match(await ev("document.querySelector('h1')?.textContent || document.body.innerText.slice(0,200)"),/Every Claim/);
// Verify the exact versioned script requested by each offline print export.
for (const filename of ['chapbook.html','clearview-booklet.html','recording-kit/cue-sheet.html']) {
  const result=await ev(`(async()=>{const page=await fetch(${JSON.stringify(filename)});if(!page.ok)return false;const doc=new DOMParser().parseFromString(await page.text(),'text/html');const script=doc.querySelector('script[src*="print.js?v="]');if(!script)return false;const src=new URL(script.getAttribute('src'),page.url);const res=await fetch(src);return res.ok&&(await res.text()).includes('window.print')})()`);
  assert.equal(result,true,'Offline versioned print script: '+filename);
}
console.log('offline reload and all three versioned print exports passed');
await c('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
await click('nav [data-route=voice]');await ev("document.querySelector('#listen-play-pause').scrollIntoView({block:'center'})");const pos=await ev("(()=>{const r=document.querySelector('#listen-play-pause').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");await c('Input.dispatchMouseEvent',{type:'mousePressed',...pos,button:'left',clickCount:1});await c('Input.dispatchMouseEvent',{type:'mouseReleased',...pos,button:'left',clickCount:1});await sleep(600);console.log('speech voices',await ev('speechSynthesis.getVoices().length'),'status',await ev("document.querySelector('#listen-now').textContent"));
// Exercise the exact chapbook artifact used by both public domains.
await c('Page.navigate',{url:url+'/chapbook.html'});
for(let i=0;i<100&&!await ev("document.readyState === 'complete' && !!document.querySelector('.colophon')");i++)await sleep(100);
assert.equal(await ev("document.readyState"),"complete", "Chapbook document did not fully load");
assert.equal(await ev("document.querySelectorAll('.spread').length"),329);
assert.equal(await ev("document.querySelectorAll('.verify-link').length"),329);
for(const [w,h] of [[320,640],[412,915],[768,1024],[1440,900]]){
  await c('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:w<600?3:1,mobile:w<600});
  await sleep(150);
  assert.ok(await ev("document.documentElement.scrollWidth-document.documentElement.clientWidth")<=1,'Chapbook overflow at '+w);
}
assert.equal(await ev("document.querySelector('.toolbar-links a').href"),'https://clearview.clearforge.dev/');
await c('Emulation.setEmulatedMedia',{media:'print'});
assert.equal(await ev("getComputedStyle(document.querySelector('.print-toolbar')).display"),'none');
const bookPdf=await c('Page.printToPDF',{printBackground:true,preferCSSPageSize:true});
assert.ok(Buffer.from(bookPdf.data,'base64').subarray(0,4).toString()==='%PDF');
console.log('Chapbook responsive layout, link count and PDF checked');
const study = await ev("({hash:new URL(document.querySelector('.verify-link').href).hash,ref:document.querySelector('.spread .ref').textContent})");
assert.match(study.hash,/^#voice\/[0-9a-f-]{36}$/);
await c('Emulation.setEmulatedMedia',{media:'screen'});
await c('Page.navigate',{url:url+'/'+study.hash});
for(let i=0;i<100&&!await ev("document.querySelector('#drawer-ref')?.textContent && !document.querySelector('#verify-drawer')?.hidden");i++)await sleep(100);
assert.equal(await ev("document.querySelector('#drawer-ref').textContent"),study.ref);
assert.equal(await ev("document.querySelector('#verify-drawer').hidden"),false);
console.log('Chapbook UUID study link resolves to the matching source drawer');
assert.deepEqual(errors,[]);console.log('keyboard, glossary, bookmark import, print, offline passed');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  try { await cleanup(); }
  catch (error) { console.error('Browser teardown failed:',error); process.exitCode=1; }
});
