(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const config = window.AETHER_PROXY_CONFIG || {};
  const query = new URLSearchParams(location.search);
  const theme = query.get('theme');
  if (['dark', 'light', 'oled'].includes(theme)) document.documentElement.dataset.theme = theme;
  const engine = query.get('engine');
  const transport = query.get('transport') || 'libcurl';
  let target;
  try { target = new URL(query.get('url') || ''); } catch {}
  const frame = $('targetFrame');
  const launchId = query.get('launchId') || '';
  let navigationTimer, documentReceived = false;
  const report = (stage, message = '') => {
    if (parent !== window && config.appOrigin) parent.postMessage({ type: 'aether-proxy-status', launchId, stage, message }, config.appOrigin);
  };
  function navigating() {
    report('engine-ready');
    clearTimeout(navigationTimer);
    if (!documentReceived) navigationTimer = setTimeout(() => {
      if (!documentReceived) {
        show('Waiting for the page', 'The site has not responded yet. You can keep waiting or return to the browser controls.');
        report('error', 'The site has not responded yet.');
      }
    }, 30_000);
  }
  const show = (title, detail, loading = false) => {
    $('statusTitle').textContent = title;
    $('statusDetail').textContent = detail;
    $('status').querySelector('.orbit').hidden = !loading;
    $('status').hidden = false;
  };
  const timeout = (promise, ms, message) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    Promise.resolve(promise).then(value => { clearTimeout(timer); resolve(value); }, error => { clearTimeout(timer); reject(error); });
  });
  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      let timer;
      const finish = error => {
        clearTimeout(timer);script.onload=null;script.onerror=null;
        if (error) {script.remove();reject(error);} else resolve();
      };
      script.src = `${path}?v=${encodeURIComponent(config.version || 'dev')}`;
      script.onload = () => finish();
      script.onerror = () => finish(new Error(`A browser engine file did not load: ${path}`));
      timer=setTimeout(()=>finish(new Error('A browser engine file took too long to load.')),18_000);
      document.head.append(script);
    });
  }
  async function worker(path, scope) {
    const registration = await navigator.serviceWorker.register(path, { scope });
    const current = registration.active || registration.installing || registration.waiting;
    if (!current) throw new Error('The browser engine did not install.');
    if (current.state === 'activated') return current;
    await timeout(new Promise((resolve, reject) => current.addEventListener('statechange', () => {
      if (current.state === 'activated') resolve();
      if (current.state === 'redundant') reject(new Error('The browser engine failed to activate.'));
    })), 18_000, 'The browser engine took too long to start.');
    return registration.active || current;
  }
  async function launchUV(url) {
    await loadScript('/uv/uv.bundle.js');
    await loadScript('/uv/uv.config.js');
    await loadScript('/baremux/index.js');
    const uv = window.__uv$config;
    if (!uv || !window.BareMux?.BareMuxConnection) throw new Error('Ultraviolet could not initialize.');
    const activeWorker = await worker(uv.sw, uv.prefix);
    // A fresh worker URL per launch: a wedged SharedWorker singleton (observed
    // live on the bare path) otherwise blocks every later launch in this tab.
    const mux = new window.BareMux.BareMuxConnection(`/baremux/worker.js?v=${encodeURIComponent(config.version || 'dev')}-w1-${Date.now().toString(36)}`);
    const wisp = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/wisp/`;
    await timeout(mux.setTransport('/epoxy/index.mjs', [{ wisp }]), 18_000, 'The proxy transport did not respond.');
    navigating();frame.src = `${uv.prefix}${uv.encodeUrl(url)}`;
    return activeWorker;
  }
  async function launchScramjet(url) {
    await loadScript('/scramjet/scramjet.js');
    await loadScript('/controller/controller.api.js');
    const api = window.$scramjetController;
    if (!api?.Controller) throw new Error('Scramjet could not initialize.');
    const activeWorker = await worker('/scramjet-sw.js', '/service-sj/');
    const version = encodeURIComponent(config.version || 'dev');
    Object.assign(api.config, { prefix: '/service-sj/', scramjetPath: `/scramjet/scramjet.js?v=${version}&build=${encodeURIComponent((config.version || 'dev').replace(/\./g, ''))}`, injectPath: `/controller/controller.inject.js?v=${version}&build=${encodeURIComponent((config.version || 'dev').replace(/\./g, ''))}`, wasmPath: `/scramjet/scramjet.wasm?v=${version}` });
    const transportChoice = transport;
    const wisp = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/wisp/`;
    let transportModule;
    if (transportChoice === 'epoxy') {
      const module = await timeout(import(`/epoxy-v3/index.mjs?v=${version}`), 18_000, 'The Epoxy 3 transport took too long to load.');
      if (typeof module.default !== 'function') throw new Error('The Epoxy 3 transport did not export its browser client.');
      transportModule = new module.default({ wisp });
    } else if (transportChoice === 'libcurl') {
      await loadScript('/libcurl/index.js');
      if (!window.LibcurlTransport?.LibcurlClient) throw new Error('The Libcurl transport could not initialize.');
      transportModule = new window.LibcurlTransport.LibcurlClient({ wisp });
    } else if (transportChoice === 'wisp') {
      await loadScript('/epoxy/index.mjs');
      if (!window.EpoxyTransport?.EpoxyClient) throw new Error('The Epoxy transport could not initialize.');
      transportModule = new window.EpoxyTransport.EpoxyClient({ wisp });
    } else {
      throw new Error('Choose the Epoxy, Libcurl, or Wisp Scramjet transport.');
    }
    const controller = new api.Controller({ serviceworker: activeWorker, transport: transportModule });
    await timeout(controller.wait(), 18_000, 'Scramjet took too long to start.');
    const proxyFrame = controller.createFrame(frame);
    navigating();proxyFrame.go(url);
  }
  async function launchRammerhead(url) {
    const host=new URL(url).hostname;
    const reuse=host==='poki.com'||host.endsWith('.poki.com');
    const cacheKey='aether.rh.poki.session.v1';
    let cached;
    if(reuse){try{cached=JSON.parse(sessionStorage.getItem(cacheKey));}catch{}}
    if(cached&&typeof cached.id==='string'&&/^[a-f0-9]{32}$/i.test(cached.id)&&Number.isFinite(cached.at)&&cached.at<=Date.now()&&Date.now()-cached.at<60*60*1000){
      try{
        const check=await timeout(fetch('/sessionexists?id='+cached.id,{credentials:'same-origin'}),5000,'Session check timed out.');
        if(check.ok&&(await timeout(check.text(),5000,'Session check body timed out.')).trim()==='exists'){
          navigating();frame.src=`/${cached.id}/${url}`;return;
        }
      }catch{ /* A stale session must not prevent a new launch. */ }
    }
    if(reuse){try{sessionStorage.removeItem(cacheKey);}catch{}}
    const response = await timeout(fetch('/newsession', { credentials: 'same-origin' }), 15_000, 'Rammerhead session creation timed out.');
    if (!response.ok) throw new Error(`Rammerhead session failed (${response.status}).`);
    const session = (await timeout(response.text(),15000,'Rammerhead session response timed out.')).trim();
    if (!/^[a-f0-9]{32}$/i.test(session)) throw new Error('Rammerhead returned an invalid session.');
    if(reuse){try{sessionStorage.setItem(cacheKey,JSON.stringify({id:session,at:Date.now()}));}catch{}}
    navigating();frame.src = `/${session}/${url}`;
  }
  async function launchFern(url) {
    // Fern-style Scramjet: uses Libcurl transport with Fern-specific settings
    // Fern is a Scramjet-based browser shell (https://fernisbest.com)
    await loadScript('/scramjet/scramjet.js');
    await loadScript('/controller/controller.api.js');
    const api = window.$scramjetController;
    if (!api?.Controller) throw new Error('Scramjet could not initialize for Fern.');
    const activeWorker = await worker('/scramjet-sw.js', '/service-sj/');
    const version = encodeURIComponent(config.version || 'dev');
    Object.assign(api.config, { prefix: '/service-sj/', scramjetPath: `/scramjet/scramjet.js?v=${version}&build=${encodeURIComponent((config.version || 'dev').replace(/\./g, ''))}`, injectPath: `/controller/controller.inject.js?v=${version}&build=${encodeURIComponent((config.version || 'dev').replace(/\./g, ''))}`, wasmPath: `/scramjet/scramjet.wasm?v=${version}` });
    const wisp = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/wisp/`;
    await loadScript('/libcurl/index.js');
    if (!window.LibcurlTransport?.LibcurlClient) throw new Error('The Libcurl transport could not initialize.');
    const transportModule = new window.LibcurlTransport.LibcurlClient({ wisp });
    const controller = new api.Controller({ serviceworker: activeWorker, transport: transportModule });
    await timeout(controller.wait(), 18_000, 'Fern took too long to start.');
    const proxyFrame = controller.createFrame(frame);
    navigating();proxyFrame.go(url);
  }
  async function launchWisp(url) {
    // Direct Wisp WebSocket proxy - minimal overhead, no service worker
    const wisp = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/wisp/`;
    const activeWorker = await worker('/wisp/worker.js', '/wisp/');
    // Wisp worker handles the connection directly
    navigating();frame.src = `/wisp/${wisp.replace(/^wss?:/, '')}${url}`;
  }
  async function launchBare(url) {
    // Direct Bare server - no service worker, uses BareMux directly
    await loadScript('/uv/uv.bundle.js');
    await loadScript('/uv/uv.config.js');
    await loadScript('/baremux/index.js');
    const uv = window.__uv$config;
    if (!uv || !window.BareMux?.BareMuxConnection) throw new Error('Bare could not initialize.');
    const mux = new window.BareMux.BareMuxConnection(`/baremux/worker.js?v=${encodeURIComponent(config.version || 'dev')}-w1-${Date.now().toString(36)}`);
    const wisp = `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/wisp/`;
    await timeout(mux.setTransport('/epoxy/index.mjs', [{ wisp }]), 18_000, 'The proxy transport did not respond.');
    navigating();frame.src = `${uv.prefix}${uv.encodeUrl(url)}`;
  }
  frame.addEventListener('load', () => {
    let href = '';
    try { href = frame.contentWindow.location.href; } catch { /* A cross-origin document still completed a navigation. */ }
    if (href === 'about:blank') return;
    if (href.startsWith('chrome-error://')) {
      clearTimeout(navigationTimer);
      show('This site could not be loaded', 'The destination refused the connection or blocked the proxy. Try another route, or open the source site directly.');
      report('error', 'The destination blocked or failed the proxied navigation.');
      return;
    }
    documentReceived = true;
    clearTimeout(navigationTimer);
    $('status').hidden = true;
    report('document-loaded');
  });
  (async () => {
    if (!target || !['http:', 'https:'].includes(target.protocol) || !['uv', 'scramjet', 'rammer', 'fern', 'wisp', 'bare'].includes(engine)) throw new Error('This browser session has an invalid destination or engine.');
    if (!window.isSecureContext || !navigator.serviceWorker) throw new Error('This browser route requires HTTPS.');
    document.title = `${target.hostname} | Cove Browser`;
    document.body.dataset.motion = query.get('motion') === 'reduced' ? 'reduced' : 'system';
    show('Preparing the browser', `Connecting to ${target.hostname}.`, true);
    report('preparing');
    if (engine === 'uv') await launchUV(target.href);
    else if (engine === 'scramjet') await launchScramjet(target.href);
    else if (engine === 'rammer') await launchRammerhead(target.href);
    else if (engine === 'fern') await launchFern(target.href);
    else if (engine === 'wisp') await launchWisp(target.href);
    else if (engine === 'bare') await launchBare(target.href);
  })().catch(error => {
    clearTimeout(navigationTimer);
    show('Could not open this page', error.message || 'The browser engine could not start.');
    report('error', error.message || 'The browser engine could not start.');
  });
})();
