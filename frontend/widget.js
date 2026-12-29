/* SA Embroidery Chat Widget — with product slideshow & cart */

(() => {
  'use strict';

  const cfg = Object.assign({
    api: (['localhost', '127.0.0.1'].includes(location.hostname) && location.port !== '8000' ? 'http://localhost:8000/chat' : '/chat'),
    productsApi: 'https://sa-embroidery-backend.onrender.com/api/read/Products',
    site: 'https://saembroidery.com',
    whatsapp: '923167937030',
    brand: 'SA Embroidery'
  }, window.SA_CHAT_CONFIG || {});
  // The logo comes from the server that serves this file, also when the chat is on another website.
  const logo = new URL('/frontend/img/logo.webp', document.currentScript ? document.currentScript.src : location.href).href;

  /* ─── STYLES ─────────────────────────────────────────────────────────── */
  const css = `
  .sa-refs{margin-top:12px;font-size:13px;border-top:1px solid #ddd;padding-top:8px}.sa-refs summary{color:#b21028;cursor:pointer}

  /* White, ink and one red, as on the home page. Green is only for WhatsApp. */
  #sa-panel,#sa-launcher,#sa-slide-panel{
    --red:#c8102e;--red-dark:#a50d26;--tint:#fdf2f4;--ink:#18181b;--muted:#52525b;--line:#e4e4e7;--soft:#f5f5f5;--green:#0f7a3d;
    font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;color:var(--ink);
  }
  #sa-panel *,#sa-slide-panel *{box-sizing:border-box;font-family:inherit}
  #sa-panel button,#sa-slide-panel button{cursor:pointer}
  #sa-panel [hidden]{display:none!important}
  #sa-launcher:focus-visible,#sa-panel button:focus-visible,#sa-panel a:focus-visible,#sa-slide-panel button:focus-visible,#sa-slide-panel a:focus-visible{outline:2px solid var(--red);outline-offset:3px}

  #sa-launcher{
    position:fixed;right:25px;bottom:25px;z-index:99997;width:62px;height:62px;border:0;border-radius:20px;
    display:grid;place-items:center;color:#fff;background:var(--red);cursor:pointer;box-shadow:0 10px 28px rgba(24,24,27,.28);transition:background .2s;
  }
  #sa-launcher[hidden]{display:none}
  #sa-launcher:hover{background:var(--red-dark)}

  /* Whole screen: the content stays in one readable column in the middle */
  html:has(#sa-panel.open){overflow:hidden}
  #sa-panel{position:fixed;z-index:99998;inset:0;width:100%;height:100vh;height:100dvh;display:none;flex-direction:column;overflow:hidden;background:#fff;font-size:16px;line-height:1.6}
  #sa-panel.open{display:flex;animation:sa-enter .2s ease both}
  @keyframes sa-enter{from{opacity:0}to{opacity:1}}
  #sa-panel>*{padding-left:max(24px,calc((100% - 860px)/2));padding-right:max(24px,calc((100% - 860px)/2))}

  .sa-head{flex:none;display:flex;align-items:center;gap:18px;min-height:76px;padding-top:env(safe-area-inset-top);border-bottom:1px solid var(--line)}
  .sa-head img{height:46px;width:auto;display:block}
  .sa-availability{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:var(--muted)}
  .sa-availability:before{content:'';width:8px;height:8px;background:var(--green);border-radius:50%}
  .sa-x{margin-left:auto;min-height:44px;padding:0 16px;border:1px solid var(--line);border-radius:11px;background:#fff;color:var(--ink);font-size:15px;font-weight:600;white-space:nowrap}
  .sa-x:hover{border-color:var(--ink)}

  .sa-messages{position:relative;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:20px;padding-top:32px;padding-bottom:32px;scrollbar-width:thin;scrollbar-color:var(--line) transparent}
  .sa-messages>*{flex:none}
  .sa-bubble{max-width:64ch;white-space:pre-wrap;overflow-wrap:anywhere}
  .sa-bot{align-self:flex-start}
  .sa-user{align-self:flex-end;max-width:82%;padding:11px 17px;border-radius:18px;background:var(--tint)}
  .sa-bubble strong{font-weight:700}
  .sa-bubble a.sa-link{font-weight:600;text-decoration:underline;text-decoration-color:var(--red);text-decoration-thickness:2px;text-underline-offset:4px;color:var(--ink);word-break:break-word}

  .sa-welcome{display:flex;flex-direction:column;align-items:flex-start}
  .sa-welcome-title{font-size:clamp(30px,4vw,44px);line-height:1.12;font-weight:700;letter-spacing:-.03em;text-wrap:balance}
  .sa-welcome-desc{margin-top:12px;max-width:56ch;color:var(--muted)}

  /* Shortcuts above the text field */
  .sa-actions{flex:none;display:flex;gap:8px;padding-top:10px;padding-bottom:10px;overflow-x:auto;scrollbar-width:none}
  .sa-actions::-webkit-scrollbar{display:none}
  .sa-chip{flex:none;min-height:44px;padding:0 16px;border:1px solid var(--line);border-radius:11px;background:#fff;color:var(--ink);font-size:15px;font-weight:600;white-space:nowrap}
  .sa-retry{display:block;margin-top:12px;color:var(--red);border-color:currentColor}
  .sa-chip:hover{border-color:var(--red);color:var(--red)}

  /* Photos of a part and the machine */
  .sa-tray{flex:none;padding-top:12px;font-size:14px;color:var(--muted)}
  .sa-shots{display:flex;gap:10px;flex-wrap:wrap}
  .sa-shots img{width:64px;height:64px;object-fit:cover;border-radius:12px;display:block;background:var(--soft)}
  .sa-user .sa-shots{margin-bottom:6px}.sa-user .sa-shots img{width:96px;height:96px}
  .sa-tray .sa-shots{margin-bottom:12px}
  .sa-shot{position:relative}
  .sa-shot button{position:absolute;top:-10px;right:-10px;width:28px;height:28px;border-radius:50%;border:2px solid #fff;background:var(--ink);color:#fff;font-size:15px;line-height:1;padding:0}
  .sa-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .sa-field{display:block;min-width:0;font-size:14px;font-weight:600;color:var(--ink)}
  .sa-field input{display:block;width:100%;min-width:0;margin-top:5px;min-height:46px;padding:0 14px;border:1px solid #8b8b94;border-radius:11px;background:#fff;color:var(--ink);font-size:16px;font-weight:400}
  .sa-field input:focus{outline:0;border-color:var(--red);box-shadow:0 0 0 4px var(--tint)}
  #sa-panel ::placeholder{color:#6b6b74;opacity:1}
  .sa-privacy{margin:10px 0 0;font-size:13px;line-height:1.5}
  .sa-privacy summary{cursor:pointer;text-decoration:underline;text-underline-offset:3px}

  .sa-compose{flex:none;display:flex;padding-top:4px}
  .sa-box{flex:1;min-width:0;display:flex;gap:6px;padding:6px;border:1.5px solid var(--ink);border-radius:16px;margin:0}
  .sa-box:focus-within{border-color:var(--red);box-shadow:0 0 0 4px var(--tint)}
  .sa-box #sa-input{flex:1;min-width:0;min-height:46px;padding:0 8px;border:0;outline:0;background:none;color:var(--ink);font-size:16px}
  .sa-box button{border:0;border-radius:11px;min-height:46px}
  .sa-cam{flex:none;width:46px;display:grid;place-items:center;background:none;color:var(--red)}
  .sa-cam:hover{background:var(--tint)}
  #sa-send-btn{padding:0 22px;background:var(--red);color:#fff;font-size:16px;font-weight:600}
  #sa-send-btn:hover{background:var(--red-dark)}
  #sa-send-btn:disabled{opacity:.55;cursor:wait}
  .sa-foot{flex:none;padding-top:8px;padding-bottom:max(12px,env(safe-area-inset-bottom));font-size:13px;line-height:1.45;text-align:center;color:var(--muted)}
  .sa-foot a{color:var(--ink);font-weight:600;text-underline-offset:3px}

  /* Result of a photo or a typed number */
  .sa-result{width:100%;display:grid;gap:14px;overflow-wrap:anywhere}
  .sa-result h3{margin:0;font-size:24px;line-height:1.2;font-weight:700;letter-spacing:-.02em}
  .sa-result p,.sa-result ul{margin:0;max-width:64ch}.sa-result ul{padding-left:18px}
  .sa-result dl{margin:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:12px 28px;font-size:15px}
  .sa-result dt{font-weight:700}.sa-result dd{margin:0}
  .sa-label{justify-self:start;align-self:flex-start;padding:4px 12px;border-radius:8px;background:var(--soft);font-size:14px;font-weight:600}
  .sa-label[data-level=found]{background:var(--ink);color:#fff}
  .sa-label[data-level=unsure]{background:var(--tint);color:var(--red-dark)}
  .sa-warn{color:var(--red);font-weight:600;font-size:15px}
  .sa-note{font-size:14px;color:var(--muted)}
  .sa-bubble .sa-warn,.sa-bubble .sa-note{display:block;margin-top:8px}
  .sa-need{padding:14px 18px;border:2px dashed var(--red);border-radius:18px;font-size:15px}
  .sa-more{min-height:44px;margin-top:4px;padding:0;border:0;background:none;color:var(--ink);font-size:15px;font-weight:600;text-decoration:underline;text-decoration-color:var(--red);text-decoration-thickness:2px;text-underline-offset:5px}

  /* Product cards */
  .sa-products{width:100%;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr));gap:16px}
  .sa-result .sa-products:has(>.sa-product:only-child){grid-template-columns:minmax(0,1fr)}
  .sa-product{display:flex;flex-direction:column;gap:8px;padding:10px;border:1px solid var(--line);border-radius:18px;background:#fff}
  .sa-product-thumb,.sa-product-thumb-placeholder{width:100%;height:160px;padding:10px;object-fit:contain;border-radius:12px;background:#fff}
  .sa-product-thumb-placeholder{display:grid;place-items:center;background:var(--soft);color:var(--muted);font-size:14px}
  .sa-product-content{display:grid;gap:5px;padding:0 6px;min-width:0}
  .sa-product .sa-label{font-size:13px;padding:2px 10px}
  .sa-product strong{font-size:16px;line-height:1.35;font-weight:600;overflow-wrap:anywhere}
  .sa-product small{font-size:14px;line-height:1.5;color:var(--muted)}
  .sa-product .sa-num{font-size:15px;font-weight:700;overflow-wrap:anywhere}
  .sa-product small.sa-warn{color:var(--red);font-size:14px}
  .sa-product-actions{display:flex;gap:6px;margin-top:auto;padding-top:4px}
  .sa-product-actions button{flex:1;min-height:44px;padding:0 8px;border-radius:11px;font-size:15px;font-weight:600;white-space:nowrap}
  .sa-view-btn{border:1px solid var(--line);background:#fff;color:var(--ink)}
  .sa-view-btn:hover{border-color:var(--ink)}
  .sa-mini-cart{border:0;background:var(--red);color:#fff}
  .sa-mini-cart:hover{background:var(--red-dark)}

  /* WhatsApp: a link, and the price request */
  .sa-quote-link{align-self:flex-start;display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border:1px solid var(--green);border-radius:11px;color:var(--green);font-size:15px;font-weight:600;text-decoration:none}
  .sa-quote-link:hover{background:var(--green);color:#fff}
  .sa-form{width:100%;display:grid;gap:14px;padding:20px;border:1px solid var(--line);border-radius:18px}
  .sa-form b{font-size:20px;letter-spacing:-.02em}
  .sa-form>button{justify-self:start;min-height:48px;padding:0 22px;border:0;border-radius:11px;background:var(--green);color:#fff;font-size:16px;font-weight:600}
  .sa-form>button:hover{background:#0b5f2f}

  /* Larger pictures of a product */
  #sa-slide-panel{position:fixed;z-index:99999;inset:0;margin:auto;width:min(440px,calc(100vw - 32px));height:min(600px,calc(100dvh - 32px));display:none;flex-direction:column;overflow:hidden;border-radius:18px;background:#fff;box-shadow:0 0 0 100vmax rgba(24,24,27,.45);opacity:0;transition:opacity .2s}
  #sa-slide-panel.sa-slide-open{display:flex}
  #sa-slide-panel.sa-slide-visible{opacity:1}
  .sa-sp-head{flex:none;display:flex;align-items:center;justify-content:space-between;padding:8px 8px 8px 18px;border-bottom:1px solid var(--line)}
  .sa-sp-title{font-weight:700}
  .sa-sp-close{width:44px;height:44px;border:0;border-radius:11px;background:none;color:var(--ink);font-size:24px;line-height:1}
  .sa-sp-close:hover{background:var(--soft)}
  .sa-sp-tabs{flex:none;display:flex;gap:6px;padding:10px 14px;overflow-x:auto;scrollbar-width:none}
  .sa-sp-tab{flex:none;min-height:40px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:#fff;color:var(--ink);font-size:13px;font-weight:600;white-space:nowrap}
  .sa-sp-tab.active{border-color:var(--red);color:var(--red-dark);background:var(--tint)}
  .sa-sp-slides{flex:1;min-height:0;position:relative;overflow:hidden}
  .sa-sp-slide{position:absolute;inset:0;display:grid;place-items:center;padding:14px;opacity:0;transition:opacity .25s,transform .25s;pointer-events:none}
  .sa-sp-slide.active{opacity:1;pointer-events:auto}
  .sa-sp-slide img{max-width:100%;max-height:100%;min-height:0;object-fit:contain}
  .sa-sp-nav{position:absolute;top:50%;transform:translateY(-50%);z-index:2;width:44px;height:44px;border:1px solid var(--line);border-radius:50%;background:#fff;color:var(--ink);font-size:20px}
  .sa-sp-prev{left:10px}.sa-sp-next{right:10px}
  .sa-sp-dots{flex:none;display:flex;justify-content:center;gap:8px;padding:8px}
  .sa-sp-dot{width:10px;height:10px;padding:0;border:0;border-radius:50%;background:#c4c4cc}
  .sa-sp-dot.active{background:var(--red)}
  .sa-sp-info{flex:none;padding:12px 18px 10px;border-top:1px solid var(--line)}
  .sa-sp-name{font-weight:600;line-height:1.35;margin-bottom:10px}.sa-sp-meta{display:none}
  .sa-cart-btn,.sa-sp-wa{display:flex;align-items:center;justify-content:center;gap:8px;min-height:46px;border-radius:11px;font-size:15px;font-weight:600;text-decoration:none}
  .sa-cart-btn{width:100%;border:0;background:var(--red);color:#fff}.sa-cart-btn:hover{background:var(--red-dark)}
  .sa-sp-wa{flex:none;margin:0 18px 18px;border:1px solid var(--green);color:var(--green)}.sa-sp-wa:hover{background:var(--green);color:#fff}

  @media(max-width:700px){
    #sa-panel>*{padding-left:16px;padding-right:16px}
    .sa-head{min-height:66px;gap:12px}.sa-head img{height:40px}
    .sa-messages{padding-top:22px;padding-bottom:22px}
    .sa-tray{max-height:46dvh;overflow:auto}
    #sa-send-btn{padding:0 16px}
    .sa-product{display:grid;grid-template-columns:104px minmax(0,1fr);gap:8px 6px}
    .sa-product-thumb,.sa-product-thumb-placeholder{height:104px;padding:4px}
    .sa-product-actions{grid-column:1/-1}
    .sa-form{padding:16px}
  }
  #sa-panel{--rail:clamp(238px,21vw,310px);padding-left:var(--rail);background:#f7f6f3;font-family:Arial,sans-serif}
  #sa-panel>*{padding-inline:max(24px,calc((100% - 860px)/2))}
  #sa-panel .sa-library{position:absolute;inset:0 auto 0 0;width:var(--rail);display:flex;flex-direction:column;gap:8px;padding:24px 20px;background:#19191b;color:white;overflow:auto}
  .sa-library>img{width:144px;filter:brightness(0) invert(1);margin:0 8px 18px}
  .sa-library small{font:600 11px monospace!important;letter-spacing:1.8px;color:#b4b4bb;margin:26px 8px 6px}
  .sa-library .sa-chip{display:flex;align-items:center;gap:12px;padding:6px 8px;background:none;border:none;color:#fff;font-size:14px;font-weight:500}
  .sa-library .sa-chip:hover{background:#343436}
  .sa-library .sa-chip img{width:42px;height:42px;background:#f4f3ef;border-radius:11px}
  .sa-library .sa-chip span{margin-left:auto;color:#abaab0}
  .sa-fresh{border:0;background:var(--red);color:white;font-size:14px;font-weight:600;min-height:46px;border-radius:13px}
  .sa-side-art{margin-top:auto;border-radius:18px;background:radial-gradient(#ffffff1c 1px,transparent 1px) center/12px 12px,#28282b;padding:14px;display:grid;justify-items:start;font-size:15px}
  .sa-side-art img{height:clamp(100px,19vh,195px);justify-self:center;filter:drop-shadow(0 12px 7px #0008);transform:rotate(-14deg)}
  .sa-side-art button{padding:6px 0;background:none;border:none;color:#ff8391;font-size:14px}
  #sa-panel .sa-head{background:#fff;gap:12px;padding-inline:4%;min-height:82px}
  .sa-head img,.sa-head .sa-fresh{display:none}
  .sa-head:before,.sa-bot:before{
    content:'';width:42px;height:42px;border-radius:50%;
    background:var(--red) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath stroke='white' stroke-width='2' d='M16 7v5'/%3E%3Ccircle cx='16' cy='7' r='2' fill='white'/%3E%3Crect x='6' y='10' width='20' height='15' rx='6' fill='white'/%3E%3Cpath stroke='%23c8102e' stroke-width='2.6' stroke-linecap='round' d='M12.5 16v3m7-3v3'/%3E%3C/svg%3E") center/100% no-repeat;
  }
  .sa-identity{display:grid;font-size:17px;line-height:1.35;letter-spacing:-.5px}
  .sa-identity span{font-size:13px;color:#716e70;letter-spacing:0}
  .sa-x{font-size:13px;border-radius:50px;min-height:38px}
  .sa-x:before{content:'←  '}
  .sa-messages{background:radial-gradient(#d5d1c947 .9px,transparent 1px) center/22px 22px}
  .sa-bubble.sa-user{background:#232325;color:white;border-bottom-right-radius:4px;box-shadow:0 5px 14px #16151a10}
  .sa-bubble.sa-bot,.sa-result,.sa-form{background:white;border:1px solid #e9e6e0;border-radius:4px 20px 20px;padding:20px;box-shadow:0 6px 18px #16151a06}
  .sa-bot:before{display:block;width:32px;height:32px;position:absolute;left:-44px;top:0}
  .sa-bubble.sa-bot{position:relative;margin-left:44px;max-width:min(68ch,calc(100% - 44px))}
  .sa-result dt{border:none;padding:0;color:var(--red)}
  .sa-result dd{font-size:15px}
  .sa-result .sa-label[data-level=found]{background:#def6e9;color:#146744}
  .sa-product{box-shadow:0 5px 14px #17161907;padding:12px;gap:14px;overflow:hidden}
  .sa-product-thumb{background:#f5f4f1;mix-blend-mode:multiply}
  .sa-product-thumb-placeholder + img{position:absolute;width:1px;height:1px;padding:0;opacity:0}
  .sa-about summary{font-size:13px;cursor:pointer;color:var(--red)}
  .sa-product .sa-num{font:600 13px/1.5 monospace!important}
  .sa-product .sa-product-content{gap:7px}
  .sa-product .sa-product-actions{padding-top:0}
  @media(min-width:701px){.sa-product-thumb,.sa-product-thumb-placeholder{height:clamp(105px,15vh,150px)}}
  .sa-product-content small{font-size:13px}
  .sa-product-actions button{font-size:13px;min-height:38px}
  .sa-actions .sa-chip{border-radius:40px;font-size:13px;min-height:36px;padding:0 13px}
  .sa-actions .sa-chip:first-child{color:var(--red);background:#fff4f5;border-color:#efd3d8}
  .sa-actions .sa-chip:first-child:before{content:'＋ '}
  .sa-box{background:white;padding:9px;border:1px solid #d7d4d1;border-radius:23px;box-shadow:0 5px 20px #15151a08}
  #sa-send-btn{width:46px;padding:0;border-radius:16px;font-size:25px}
  .sa-cam{background:#f6f4f1!important;color:#222}
  .sa-foot{font-size:12px;padding-block:14px}
  .sa-welcome{align-items:center;justify-content:center;text-align:center;margin:auto}
  .sa-welcome img{width:min(200px,22vh);filter:drop-shadow(0 10px 8px #1900001c)}
  .sa-welcome-desc{max-width:395px}
  #sa-panel:has(.sa-tray:not([hidden])) .sa-welcome img,
  #sa-panel:has(.sa-tray:not([hidden])) .sa-welcome-desc{display:none}
  #sa-panel:has(.sa-tray:not([hidden])) .sa-welcome-title{font-size:clamp(21px,3vw,30px)}
  .sa-tray{max-height:41dvh;overflow:auto}
  .sa-tray .sa-shots{padding-top:12px}
  @media(max-width:900px){
    #sa-panel{padding:0}
    #sa-panel .sa-library,.sa-head:before{display:none}
    .sa-head img{display:block;width:100px;height:auto}
    .sa-head .sa-fresh{display:block;margin-left:auto;min-height:36px;width:36px;font-size:22px}
    .sa-x{margin:0}
  }
  @media(max-width:600px){
    #sa-panel>*{padding-inline:14px}
    #sa-panel .sa-head{min-height:66px;gap:8px}
    .sa-identity{display:none}
    .sa-bubble.sa-bot,.sa-result,.sa-form{padding:15px;font-size:15px}
    .sa-actions .sa-chip{min-height:34px}
    .sa-foot{padding:9px 0;font-size:11px}
    .sa-box{padding:6px;gap:1px}
    .sa-x{padding:0 11px}
  }
  @media(prefers-reduced-motion:reduce){#sa-panel.open{animation:none}#sa-slide-panel,.sa-sp-slide{transition:none}}
  `;

  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));

  /* ─── LAUNCHER ──────────────────────────────────────────────────────── */
  const launch = document.createElement('button');
  launch.id = 'sa-launcher'; launch.type = 'button';
  launch.setAttribute('aria-label', 'Open SA Embroidery chat');
  launch.innerHTML = '<svg width="27" height="27" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-4.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 4H13a8.5 8.5 0 0 1 7 7.5Z"/></svg>';

  /* ─── MAIN CHAT PANEL ───────────────────────────────────────────────── */
  const panel = document.createElement('section');
  panel.id = 'sa-panel';
  panel.setAttribute('aria-label', 'SA Embroidery customer assistant');
  panel.innerHTML = `
    <aside class="sa-library">
      <img src="${logo}" alt="SA Embroidery">
      <button class="sa-fresh">＋ &nbsp; New conversation</button>
      <small>PARTS LIBRARY</small>
      ${[['hooks','Rotary hooks'],['bobbin','Bobbin cases'],['sew','Sewing machines'],['motor','Servo motors']].map(([key,name])=>`<button class="sa-chip" data-query="Show ${name}"><img alt="" src="${new URL('cat-'+key+'.webp',logo)}">${name} <span>↗</span></button>`).join('')}
      <div class="sa-side-art"><img alt="" src="${new URL('cat-hooks.webp',logo)}"><b>Need a closer look?</b><button id="sa-side-photo">Identify a part ↗</button></div>
    </aside>
    <div class="sa-head">
      <img src="${logo}" alt="SA Embroidery" width="384" height="138">
      <div class="sa-identity"><b>Parts assistant</b><span>SA Embroidery</span></div>
      <button class="sa-fresh" aria-label="New conversation">＋</button>
      <button class="sa-x" type="button">${cfg.closeText || 'Close chat'}</button>
    </div>
    <div class="sa-messages" id="sa-messages" role="log" aria-live="polite"></div>
    <div class="sa-actions">
      <button type="button" class="sa-chip" id="sa-photo-chip">Send a Photo</button>
      <button type="button" class="sa-chip" data-query="Show top selling products">Top Products</button>
      <button type="button" class="sa-chip" data-query="Show embroidery machine spare parts">Explore Parts</button>
      <button type="button" class="sa-chip" data-query="I need a wholesale quote">Get a Quote</button>
      <button type="button" class="sa-chip" data-query="Do you ship internationally?">Shipping</button>
    </div>
    <div class="sa-tray" id="sa-tray" hidden>
      <small>One part per search. Add a full view, a close-up of the number and a view beside a ruler.</small><div class="sa-shots" id="sa-shots"></div>
      <div class="sa-fields">
        <label class="sa-field">Machine brand (optional)<input id="sa-brand" maxlength="60" autocomplete="off" placeholder="Tajima"></label>
        <label class="sa-field">Machine model (optional)<input id="sa-model" maxlength="60" autocomplete="off" placeholder="On the machine plate"></label>
      </div>
      <div class="sa-privacy">For your privacy, keep faces, documents and personal details out of the photo.
        <details><summary>How we use your photos</summary>We share your photos with our service providers to help identify your part. We don’t store them, but our providers may retain or review them.</details>
      </div>
    </div>
    <form class="sa-compose" id="sa-form"><div class="sa-box">
      <button class="sa-cam" id="sa-cam" type="button" aria-label="Add a photo of a part"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg></button>
      <input id="sa-file" type="file" accept="image/*,.jxl,.heic,.heif,.avif,.tif,.tiff,.jfif,.webp,.bmp,.gif" multiple hidden>
      <input id="sa-input" maxlength="1200" placeholder="Ask about a part or machine…" aria-label="Your message" autocomplete="off">
      <button id="sa-send-btn" aria-label="Send message" type="submit">↑</button></div>
    </form>
    <div class="sa-foot">Confirm the fit before ordering.  <a id="sa-whatsapp" target="_blank" rel="noopener noreferrer">Contact our sales team</a></div>
  `;

  /* ─── SLIDE PANEL (left side) ───────────────────────────────────────── */
  const slidePanel = document.createElement('aside');
  slidePanel.id = 'sa-slide-panel';
  slidePanel.setAttribute('aria-label', 'Product image viewer');
  slidePanel.innerHTML = `
    <div class="sa-sp-head">
      <span class="sa-sp-title">Product Gallery</span>
      <button class="sa-sp-close" type="button" aria-label="Close gallery">×</button>
    </div>
    <div class="sa-sp-tabs" id="sa-sp-tabs"></div>
    <div class="sa-sp-slides" id="sa-sp-slides">
      <button class="sa-sp-nav sa-sp-prev" type="button" aria-label="Previous image">&#8249;</button>
      <button class="sa-sp-nav sa-sp-next" type="button" aria-label="Next image">&#8250;</button>
    </div>
    <div class="sa-sp-dots" id="sa-sp-dots"></div>
    <div class="sa-sp-info" id="sa-sp-info">
      <div class="sa-sp-name" id="sa-sp-name"></div>
      <div class="sa-sp-meta" id="sa-sp-meta"></div>
      <button class="sa-cart-btn" id="sa-cart-btn" type="button">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg>
        Add to Cart
      </button>
    </div>
    <a class="sa-sp-wa" id="sa-sp-wa" target="_blank" rel="noopener noreferrer">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"/></svg>
      Order via WhatsApp
    </a>
  `;

  document.body.append(launch, panel, slidePanel);

  /* ─── DOM REFS ──────────────────────────────────────────────────────── */
  const messages   = panel.querySelector('#sa-messages');
  const form       = panel.querySelector('#sa-form');
  const input      = panel.querySelector('#sa-input');
  const send       = panel.querySelector('#sa-send-btn');
  const spTabs     = slidePanel.querySelector('#sa-sp-tabs');
  const spSlides   = slidePanel.querySelector('#sa-sp-slides');
  const spDots     = slidePanel.querySelector('#sa-sp-dots');
  const spName     = slidePanel.querySelector('#sa-sp-name');
  const spMeta     = slidePanel.querySelector('#sa-sp-meta');
  const spCartBtn  = slidePanel.querySelector('#sa-cart-btn');
  const spWaLink   = slidePanel.querySelector('#sa-sp-wa');

  panel.querySelector('#sa-whatsapp').href = 'https://wa.me/' + cfg.whatsapp;

  /* ─── STATE ─────────────────────────────────────────────────────────── */
  const state = {
    products: [], loaded: false, history: [], busy: false,
    lastLanguage: 'en',
    photos: [],                                  // chosen, not sent yet
    sent: [],                                    // photos of the part the chat is about
    context: {},
    shown: '',                                   // what the server showed last
    quote: { name: '', no: '', url: '', sure: false },
    slide: { products: [], activeProduct: 0, activeImage: 0 }
  };

  /* ─── UTILS ─────────────────────────────────────────────────────────── */
  const stripHtml = x => String(x || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const parseJSON = x => { if (Array.isArray(x)) return x; try { const r = JSON.parse(x); return Array.isArray(r) ? r : [] } catch { return [] } };

  function normalize(p) {
    const imgs = parseJSON(p.product_images);
    return {
      id: p.id, name: String(p.product_name || ''), slug: String(p.url_slug || ''),
      category: String(p.category_name || p.category1 || ''),
      short: stripHtml(p.short_description),
      description: stripHtml(p.description).slice(0, 1300),
      images: imgs.map(i => i.edited_url || i.url).filter(x => typeof x === 'string' && /^https:\/\//.test(x)),
      faqs: parseJSON(p.faqs), features: parseJSON(p.features), raw: p
    };
  }

  async function loadCatalog() {
    if (state.loaded) return state.products;
    const response = await fetch(cfg.productsApi, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw Error('Catalog temporarily unavailable');
    const data = await response.json();
    const items = Array.isArray(data) ? data : Array.isArray(data.data) ? data.data : [];
    state.products = items.filter(p => p.active !== false && p.archive !== true).map(normalize);
    state.loaded = true;
    return state.products;
  }

  function lang(q) {
    const roman = /\b(bhai|mujhe|mujhay|chahiye|chaiye|hai|hain|ka|ki|kya|kitna|kitne|rate|batao|btao|ap|aap|milay|milega|kr|bhej|bhejo|mery|pas|paas|wala|walay|karna|kro|delivery kab)\b/i;
    return roman.test(q) ? 'ur' : /\b(hello|hi|hey|thanks|thank you)\b/i.test(q) ? 'en' : state.lastLanguage;
  }

  function formatReply(el, text) {
    el.replaceChildren();
    const tokens = String(text || '').split(/(\[[^\]]+\]\(https?:\/\/[^\)]+\)|https?:\/\/[^\s\)\*]+|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
    for (const token of tokens) {
      if (!token) continue;
      const mdLink = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\)]+)\)$/);
      if (mdLink) {
        const a = document.createElement('a');
        a.href = mdLink[2];
        a.textContent = mdLink[1];
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'sa-link';
        el.append(a);
        continue;
      }
      if (/^https?:\/\//i.test(token)) {
        const a = document.createElement('a');
        a.href = token;
        a.textContent = token;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.className = 'sa-link';
        el.append(a);
        continue;
      }
      const bold = token.match(/^\*\*([^*\n]+)\*\*$/);
      if (bold) {
        const strong = document.createElement('strong');
        strong.textContent = bold[1];
        el.append(strong);
        continue;
      }
      const italic = token.match(/^\*([^*\n]+)\*$/);
      if (italic) {
        const em = document.createElement('em');
        em.textContent = italic[1];
        el.append(em);
        continue;
      }
      el.append(document.createTextNode(token));
    }
  }

  function msg(t, cls = 'sa-bot') {
    const el = document.createElement('div'); el.className = 'sa-bubble ' + cls;
    if (cls === 'sa-bot') formatReply(el, t); else el.textContent = t;
    messages.append(el); messages.scrollTop = messages.scrollHeight; return el;
  }

  function whatsapp(msgText) { return 'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(msgText) }

  function productUrl(p) {
    const slug = String(p.slug || p.url_slug || '').replace(/^\/+/, '');
    return p.url && /^https:\/\//i.test(p.url)
      ? p.url
      : slug ? cfg.site.replace(/\/$/, '') + '/' + slug
      : cfg.site.replace(/\/$/, '') + '/products';
  }

  /* ─── SLIDE PANEL LOGIC ─────────────────────────────────────────────── */

  function buildSlide(imgUrl, alt) {
    const div = document.createElement('div'); div.className = 'sa-sp-slide';
    const img = document.createElement('img'); img.src = imgUrl; img.alt = alt || ''; img.loading = 'lazy';
    div.append(img); return div;
  }

  function openSlidePanel(products) {
    if (!products || !products.length) return;
    const ss = state.slide;
    ss.products = products;
    ss.activeProduct = 0;
    ss.activeImage = 0;
    renderSlideProduct(0, 0);
    slidePanel.classList.add('sa-slide-open');
    requestAnimationFrame(() => requestAnimationFrame(() => slidePanel.classList.add('sa-slide-visible')));
  }

  function closeSlidePanel() {
    slidePanel.classList.remove('sa-slide-visible');
    setTimeout(() => slidePanel.classList.remove('sa-slide-open'), 350);
  }

  function renderSlideProduct(prodIdx, imgIdx) {
    const ss = state.slide;
    const products = ss.products;
    if (!products.length) return;
    const p = products[prodIdx];

    // Get images list — support both backend normalized & raw product shapes
    const allImgs = (p.images && p.images.length) ? p.images
      : (p.image_url ? [p.image_url] : []);

    // Build tabs
    spTabs.replaceChildren();
    products.forEach((prod, i) => {
      const tab = document.createElement('button');
      tab.type = 'button'; tab.className = 'sa-sp-tab' + (i === prodIdx ? ' active' : '');
      tab.textContent = prod.name.length > 18 ? prod.name.slice(0, 17) + '…' : prod.name;
      tab.addEventListener('click', () => renderSlideProduct(i, 0));
      spTabs.append(tab);
    });

    // Build slides (keep nav buttons, replace slides)
    const prevBtn = spSlides.querySelector('.sa-sp-prev');
    const nextBtn = spSlides.querySelector('.sa-sp-next');
    // Remove old slides
    spSlides.querySelectorAll('.sa-sp-slide').forEach(s => s.remove());

    if (!allImgs.length) {
      const placeholder = document.createElement('div');
      placeholder.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;color:#8aa394;font-size:13px;';
      placeholder.textContent = 'No image available';
      spSlides.insertBefore(placeholder, nextBtn);
    } else {
      allImgs.forEach((url, i) => {
        const slide = buildSlide(url, p.name + ' image ' + (i + 1));
        if (i === imgIdx) slide.classList.add('active');
        spSlides.insertBefore(slide, nextBtn);
      });
    }

    // Dots
    spDots.replaceChildren();
    allImgs.forEach((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button'; dot.className = 'sa-sp-dot' + (i === imgIdx ? ' active' : '');
      dot.setAttribute('aria-label', 'Image ' + (i + 1));
      dot.addEventListener('click', () => goToImage(i));
      spDots.append(dot);
    });

    // Hide nav if only 1 image
    prevBtn.style.display = allImgs.length > 1 ? '' : 'none';
    nextBtn.style.display = allImgs.length > 1 ? '' : 'none';

    // Product info
    spName.textContent = p.name || '';
    spMeta.textContent = [p.category, p.short_description || p.short].filter(Boolean).join(' · ').slice(0, 120) || '';
    // Cart btn → go to product page
    spCartBtn.onclick = () => window.open(productUrl(p), '_blank', 'noopener,noreferrer');
    spCartBtn.textContent = '';
    spCartBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/></svg> Add to Cart`;

    // WA link
    spWaLink.href = whatsapp('Hello SA Embroidery, I want to order: ' + p.name);

    ss.activeProduct = prodIdx;
    ss.activeImage = imgIdx;
  }

  function goToImage(newIdx) {
    const ss = state.slide;
    const p = ss.products[ss.activeProduct];
    const allImgs = (p.images && p.images.length) ? p.images : (p.image_url ? [p.image_url] : []);
    if (!allImgs.length) return;
    newIdx = ((newIdx % allImgs.length) + allImgs.length) % allImgs.length;

    const slides = [...spSlides.querySelectorAll('.sa-sp-slide')];
    const dots = [...spDots.querySelectorAll('.sa-sp-dot')];
    const direction = newIdx > ss.activeImage ? 1 : -1;

    if (slides[ss.activeImage]) {
      slides[ss.activeImage].classList.remove('active');
      slides[ss.activeImage].classList.add('exit');
      setTimeout(() => { if (slides[ss.activeImage]) slides[ss.activeImage].classList.remove('exit'); }, 350);
    }
    if (dots[ss.activeImage]) dots[ss.activeImage].classList.remove('active');

    ss.activeImage = newIdx;

    if (slides[newIdx]) {
      slides[newIdx].style.transform = `translateX(${direction * 40}px)`;
      slides[newIdx].offsetHeight; // force reflow
      slides[newIdx].classList.add('active');
      slides[newIdx].style.transform = '';
    }
    if (dots[newIdx]) dots[newIdx].classList.add('active');
  }

  slidePanel.querySelector('.sa-sp-close').addEventListener('click', closeSlidePanel);
  slidePanel.querySelector('.sa-sp-prev').addEventListener('click', () => {
    const ss = state.slide;
    const p = ss.products[ss.activeProduct];
    const allImgs = (p && p.images && p.images.length) ? p.images : (p && p.image_url ? [p.image_url] : []);
    goToImage(ss.activeImage - 1);
  });
  slidePanel.querySelector('.sa-sp-next').addEventListener('click', () => {
    goToImage(state.slide.activeImage + 1);
  });

  /* ─── PRODUCT CARDS IN CHAT ─────────────────────────────────────────── */
  function node(tag, cls, text) {
    const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el;
  }
  function add(el) { messages.append(el); messages.scrollTo({ top: el.offsetTop - messages.offsetTop - 12 }); return el; }

  // Products of the website and parts from our list use the same card.
  function productCards(items, resultLabel = '') {
    const outer = node('div', 'sa-products');
    const withImage = items.filter(p => p.image_url);
    items.forEach(p => {
      const card = node('div', 'sa-product');
      const thumbSrc = (p.images && p.images[0]) || p.image_url;
      if (thumbSrc) {
        const img = node('img', 'sa-product-thumb');
        const placeholder = node('div', 'sa-product-thumb-placeholder', 'Loading photo…');
        img.onload = () => placeholder.remove();
        img.onerror = () => { img.remove(); placeholder.textContent = 'Photo unavailable'; };
        img.alt = p.name;
        img.loading = 'eager';
        img.src = thumbSrc;
        card.append(placeholder, img);
      } else {
        const ph = node('div', 'sa-product-thumb-placeholder'); ph.textContent = 'No photo yet'; card.append(ph);
      }

      const txt = node('div', 'sa-product-content');
      const label = p.tag === 'Same number in our list' ? 'Number not confirmed' : p.tag;
      if (label && label !== resultLabel) { const tag = node('span', 'sa-label', label); tag.dataset.level = p.tag === 'Number matches' ? 'found' : p.tag === 'Possible match' ? 'unsure' : ''; txt.append(tag); }
      txt.append(node('strong', '', p.name));
      const about = p.text || p.short_description || p.category || '';
      if (about) {
        if (items.length > 1) {
          const detail = node('details', 'sa-about');
          detail.append(node('summary', '', 'Part details'), node('small', '', about));
          txt.append(detail);
        } else txt.append(node('small', '', about));
      }
      if (p.no) txt.append(node('span', 'sa-num', 'Number: ' + p.no + (p.confirmed || label === 'Number not confirmed' ? '' : ' (not confirmed)')));
      if (p.wild) txt.append(node('small', '', 'The * in this number stands for a letter or digit that differs.'));
      if (p.fits) txt.append(node('small', '', 'Machines: ' + p.fits));
      if (p.source) txt.append(node('small', '', 'Source: ' + p.source));
      if (p.reason) txt.append(node('small', '', p.reason));
      if (p.warn) txt.append(node('small', 'sa-warn', p.warn));
      if (!p.confirmed && !p.machine && p.tag && !p.no) txt.append(node('small', 'sa-warn', 'Number not confirmed. Please ask us on WhatsApp.'));
      card.append(txt);

      const actions = node('div', 'sa-product-actions');
      const button = (cls, text, onClick) => { const b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); actions.append(b); };
      if (p.image_url) button('sa-view-btn', 'View', () => openSlidePanel([p, ...withImage.filter(x => x !== p)]));
      if (p.url) button('sa-view-btn', 'Page ↗', () => window.open(productUrl(p), '_blank', 'noopener,noreferrer'));
      button('sa-mini-cart', 'Price', () => {
        const key = String(p.part_id || p.id);
        if (state.context.selected !== key) {
          const pending = !state.context.selected && state.context.results?.includes(key);
          state.context = { ...(pending ? state.context : {}), selected: key, results: [key], intent: 'price' };
          clearDraft();
          state.shown = ''; state.sent = []; state.history = [];
          if (!pending) brand.value = model.value = '';
        }
        state.quote = { name: p.name, no: p.no || '', url: p.url || '', sure: !!p.sure };
        priceForm();
      });
      card.append(actions);
      outer.append(card);
    });
    return outer;
  }

  function showProducts(items) {
    if (!items || !items.length) return;
    messages.append(productCards(items));
  }

  /* ─── RESULT OF A PHOTO OR A TYPED NUMBER ───────────────────────────── */
  function showResult(r) {
    const box = node('article', 'sa-result');
    const label = node('span', 'sa-label', r.label); label.dataset.level = r.level;
    box.append(label, node('h3', '', r.title));
    if (r.text) box.append(node('p', '', r.text));
    if (r.clash) box.append(node('p', 'sa-warn', r.clash));
    if (r.facts && r.facts.length) {
      const list = node('dl');
      for (const [title, value] of r.facts) {
        const row = node('div'); row.append(node('dt', '', title));
        for (const v of [].concat(value)) row.append(node('dd', '', v));
        list.append(row);
      }
      box.append(list);
    }
    if (r.note) box.append(node('p', 'sa-note', r.note));
    if (r.cards && r.cards.length) box.append(productCards(r.cards, r.label));
    if (r.needs && r.needs.length) {
      const need = node('div', 'sa-need'), list = node('ul'), more = node('button', 'sa-view-btn sa-more', 'Add another photo of this part'), mine = state.sent;
      r.needs.forEach(x => list.append(node('li', '', x)));
      more.type = 'button';
      more.addEventListener('click', () => { if (!state.photos.length) { state.photos = mine.slice(0, 2); drawPhotos(); } file.click(); });
      need.append(node('b', '', 'Help us find the exact part'), list, more); box.append(need);
    }
    return add(box);
  }

  /* ─── PRICE REQUEST ON WHATSAPP ─────────────────────────────────────── */
  const priceBox = node('form', 'sa-form');
  priceBox.innerHTML = `
    <b>Ask for a price on WhatsApp</b>
    <label class="sa-field">Part<input name="part" maxlength="120" required autocomplete="off"></label>
    <div class="sa-fields">
      <label class="sa-field">Number (if known)<input name="no" maxlength="60" autocomplete="off"></label>
      <label class="sa-field">Machine model<input name="machine" maxlength="80" autocomplete="off"></label>
      <label class="sa-field">Quantity<input name="qty" type="number" min="1" max="99999" required></label>
      <label class="sa-field">Country<input name="country" maxlength="60" required autocomplete="country-name"></label>
    </div>
    <button type="submit">Open WhatsApp with this request</button>`;
  const field = name => priceBox.elements.namedItem(name);
  // The editable form belongs to one selection. An old card may be reselected later.
  let draftQuote = {};
  const edited = new Set();
  function clearDraft() {
    priceBox.remove();
    priceBox.reset();
    edited.clear();
    draftQuote = {};
  }
  priceBox.addEventListener('input', e => {
    const name = e.target.name;
    edited.add(name);
    if (name === 'part' || name === 'no') {
      draftQuote.url = ''; draftQuote.sure = false;
      if (name === 'part' && !edited.has('no')) field('no').value = '';
      if (name === 'no' && !edited.has('part')) field('part').value = '';
      state.context.selected = ''; state.context.results = [];
      state.shown = ''; state.sent = []; state.history = [];
      state.quote = { name: '', no: '', url: '', sure: false };
    }
    if (name === 'country') {
      state.context.country = e.target.value.trim();
      state.context.city = '';
    }
    if (name === 'qty') state.context.qty = e.target.validity.valid ? Number(e.target.value) : null;
    if (name === 'machine') {
      state.context.brand = '';
      state.context.model = e.target.value.trim().slice(0,60);
      brand.value = '';
      model.value = state.context.model;
    }
  });
  function priceForm() {
    const c = state.context;
    const machine = [c.brand, c.model].filter(Boolean).join(' ');
    if (!edited.has('part') && !edited.has('no')) {
      draftQuote = { ...state.quote };
      field('part').value = draftQuote.name || '';
      field('no').value = draftQuote.no || '';
    }
    field('qty').value = c.qty || '';
    field('country').value = c.country || '';
    if (!edited.has('machine') || field('machine').value.slice(0,60) !== machine) field('machine').value = machine;
    add(priceBox);
    (['part','qty','country'].map(field).find(x => !x.value) || field('country')).focus({ preventScroll: true });
  }
  priceBox.addEventListener('submit', e => {
    e.preventDefault(); e.stopPropagation();
    const v = name => field(name).value.trim(), q = draftQuote, c = state.context;
    if (!v('part') || !v('country')) return;
    const destination = [c.city, v('country')].filter(Boolean).join(', ');
    const unit = c.unit ? ' ' + c.unit : '';
    const text = ['Hello SA Embroidery,', 'I would like to request a quotation.',
      'Product: ' + v('part'), v('no') && 'Part Number: ' + v('no'),
      v('machine') && 'Machine Model: ' + v('machine'), 'Quantity: ' + v('qty') + unit,
      'Destination: ' + destination, q.url && 'Page: ' + q.url,
      !q.sure && 'The exact part is not confirmed. Please verify it before ordering.',
      'Please confirm the price, availability, compatibility and delivery charges.',
      'Thank you.'].filter(Boolean).join('\n');
    fetch(cfg.api.replace(/chat\/?$/, 'event'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"name":"quote"}', keepalive: true }).catch(() => {});
    window.open(whatsapp(text), '_blank', 'noopener,noreferrer');
  });

  function whatsappLink(url) {
    const a = node('a', 'sa-quote-link', 'Continue on WhatsApp ↗');
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; messages.append(a);
  }

  /* ─── PHOTOS ────────────────────────────────────────────────────────── */
  const file = panel.querySelector('#sa-file'), tray = panel.querySelector('#sa-tray'), shots = panel.querySelector('#sa-shots');
  const brand = panel.querySelector('#sa-brand'), model = panel.querySelector('#sa-model');

  // Load the larger decoders only when native browser decoding fails.
  const decoder = name => import(new URL('../decoders/' + name, logo).href);
  async function decodePhoto(file) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        return img;
      } catch {
        // Inspect the file header because phones sometimes omit the MIME type.
      } finally { URL.revokeObjectURL(url); }
    }
    const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    // JPEG XL can be a bare codestream or a container with a signature box.
    if (head.startsWith('\xff\x0a') || head.startsWith('\x00\x00\x00\x0cJXL \r\n\x87\n')) {
      const { default: decodeJxl } = await decoder('jxl/decode.js');
      const pixels = await decodeJxl(await file.arrayBuffer());
      if (pixels.width * pixels.height > 50000000) throw Error('too big');
      const canvas = document.createElement('canvas');
      canvas.width = pixels.width;
      canvas.height = pixels.height;
      canvas.getContext('2d').putImageData(pixels, 0, 0);
      return canvas;
    }
    if (/^....ftyp(hei[cfmsx]|mif1|msf1|avif|avis)/s.test(head) || /[.](heic|heif|avif)$/i.test(file.name)) {
      const { heicTo } = await decoder('heic-to.min.js');
      return heicTo({ blob: file, type: 'bitmap' });
    }
    if (head.startsWith('II*\0') || head.startsWith('MM\0*')) {
      await decoder('pako_inflate.min.js');
      await decoder('UTIF.js');
      const bytes = await file.arrayBuffer();
      const page = window.UTIF.decode(bytes)[0];
      const width = page.t256[0], height = page.t257[0];
      if (!width || !height || width * height > 50000000) throw Error('too big');
      window.UTIF.decodeImage(bytes, page);
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const pixels = new Uint8ClampedArray(window.UTIF.toRGBA8(page));
      canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
      return canvas;
    }
    throw Error('unsupported');
  }

  // Re-encode locally to remove metadata and stay under the chat payload limit.
  async function shrink(f) {
    const bmp = await decodePhoto(f);
    try {
      if (!bmp.width || !bmp.height) throw Error('unsupported');
      const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
      for (const side of [1400, 1000, 760]) {
        const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
        canvas.width = Math.max(1, Math.round(bmp.width * k)); canvas.height = Math.max(1, Math.round(bmp.height * k));
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', .82).split(',')[1];
        if (data?.startsWith('/9j/') && data.length < 1300000) return data;
      }
      throw Error('too big');
    } finally { bmp.close?.(); }
  }
  const picture = (data, alt) => { const i = node('img'); i.src = 'data:image/jpeg;base64,' + data; i.alt = alt; return i; };
  function drawPhotos() {
    shots.replaceChildren(...state.photos.map((data, i) => {
      const box = node('div', 'sa-shot'), x = node('button', '', '×');
      x.type = 'button'; x.setAttribute('aria-label', 'Remove photo ' + (i + 1));
      x.addEventListener('click', () => { state.photos = state.photos.filter((_, n) => n !== i); drawPhotos(); });
      box.append(picture(data, 'Photo ' + (i + 1)), x); return box;
    }));
    tray.hidden = !state.photos.length;
    if (tray.hidden) panel.querySelector('.sa-retry')?.remove();
  }
  async function addPhotos(files) {
    if (!files.length || state.busy || state.preparing) return;
    state.preparing = true;
    send.disabled = true;
    const progress = msg('Preparing your photos…');
    try {
      for (const f of files) {
        if (state.photos.length >= 3) { msg('You can send up to 3 photos of one part.'); break; }
        try {
          const data = await shrink(f);
          if (!progress.isConnected) return; // A new conversation was started.
          state.photos.push(data);
        } catch (err) {
          if (!progress.isConnected) return;
          msg(err.message === 'too big' ? 'This photo is too large. Try a smaller copy.' :
            'We couldn’t open this file. Try a screenshot or export the photo as a JPEG.');
        }
      }
      drawPhotos();
    } finally {
      progress.remove();
      state.preparing = false;
      send.disabled = false;
    }
    if (matchMedia('(hover:hover)').matches) input.focus();
  }
  file.addEventListener('change', () => { const files = [...file.files]; file.value = ''; addPhotos(files); });
  for (const id of ['#sa-cam', '#sa-photo-chip', '#sa-side-photo']) panel.querySelector(id).addEventListener('click', () => file.click());

  /* ─── SEND MESSAGE ──────────────────────────────────────────────────── */
  async function askServer(q, extra) {
    const ctrl = new AbortController(), timeout = setTimeout(() => ctrl.abort(), 100000);
    try {
      const res = await fetch(cfg.api, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
        body: JSON.stringify({ message: q, context: state.context, history: state.history.slice(-4), language: 'auto', shown: state.shown, brand: brand.value.trim(), model: model.value.trim(), ...extra })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { const e = Error('server'); e.retryable = res.status >= 500 || res.status === 429; e.say = typeof data.detail === 'string' ? data.detail : ''; throw e; }
      return data;
    } finally { clearTimeout(timeout); }
  }

  // Shows one answer of the server. "bubble" is the grey "Checking" message.
  function showAnswer(q, data, bubble) {
    if (data.result) {
      bubble.remove(); const box = showResult(data.result);
      for (const w of data.warnings || []) box.append(node('p', 'sa-warn', w));
      if (data.after) msg(data.after);
    } else {
      formatReply(bubble, data.answer);
      if (data.sources?.length) {
        const refs = node('details', 'sa-refs');
        refs.append(node('summary', '', 'Reference notes (' + data.sources.length + ')'));
        for (const title of data.sources) refs.append(node('div', '', title));
        bubble.append(refs);
      }
      for (const w of data.warnings || []) bubble.append(node('span', 'sa-warn', w));
      for (const i of data.info || []) bubble.append(node('span', 'sa-note', i));
    }
    if (data.selection_changed || data.intent === 'photo' || data.intent === 'off_topic') {
      clearDraft();
      state.history = [];
      state.quote = {};
      if (data.intent !== 'photo') state.sent = [];
    }
    if (data.context) {
      state.context = data.context;
      brand.value = state.context.brand || '';
      model.value = state.context.model || '';
    }
    if (data.quote) state.quote = data.quote;
    if (typeof data.shown === 'string') state.shown = data.shown;
    state.history.push({ role: 'user', content: q || '(photo of a part)' }, { role: 'assistant', content: data.answer });
    state.history = state.history.slice(-4);
    showProducts(data.products);
    if (data.form) priceForm();
    else if (data.whatsapp || /whats ?app|793 ?7030|واٹس|واتس/i.test(data.answer)) whatsappLink(data.whatsapp_url);
    if (!data.form && !data.result) messages.scrollTo({ top: bubble.offsetTop - messages.offsetTop - 12 });
  }

  async function sendMessage(q) {
    q = String(q || '').trim(); const photos = state.photos;
    if ((!q && !photos.length) || state.busy || state.preparing) return;
    panel.querySelector('.sa-retry')?.remove();
    welcome.remove();
    panel.querySelectorAll('.sa-fresh').forEach(b => b.disabled = true);
    state.busy = true; send.disabled = true; input.value = '';
    state.lastLanguage = lang(q); const ur = state.lastLanguage === 'ur';
    const mine = msg(q, 'sa-user');
    if (photos.length) {
      const row = node('div', 'sa-shots'); row.append(...photos.map((p, i) => picture(p, 'Your photo ' + (i + 1)))); mine.prepend(row);
      state.photos = []; drawPhotos(); state.sent = photos;
    }
    let found = false, bubble = msg(photos.length ? (ur ? 'Photo dekh raha hoon. Is mein aik minute lag sakta hai…' : 'Looking at your photo. This can take up to a minute…')
      : (ur ? 'Aapki request check kar raha hoon…' : 'Checking your request…'));
    try {
      const data = await askServer(q, photos.length ? { images: photos } : { earlier_images: state.shown ? state.sent : [] });
      if (!photos.length && typeof data.shown === 'string' && data.intent !== 'question') state.sent = []; // the chat is about another part now
      found = true; showAnswer(q, data, bubble);
      if (data.follow) {
        bubble = msg(ur ? 'Ab aap ke sawal ka jawab dekh raha hoon…' : 'Now looking at your question…');
        showAnswer(q, await askServer(q, { follow: true, earlier_images: photos }), bubble);
      }
    } catch (e) {
      if (!found && (photos.length || /[a-z0-9]-?\d{3}|\b(?:find|show|search)\b/i.test(q))) {
        clearDraft(); state.context = {}; state.quote = {}; state.history = []; state.sent = []; state.shown = '';
      }
      formatReply(bubble, e.say || (ur ? 'Abhi jawab nahi mil saka. Dobara koshish karein, ya WhatsApp par poochein.' : 'I could not get an answer. Please try again, or ask us on WhatsApp.'));
      whatsappLink(whatsapp('Hello SA Embroidery, I need help. ' + (q || 'I will send the photo of my part here.')));
      if (photos.length && !found) {
        state.photos = photos; drawPhotos(); input.value = q;
        if (e.retryable !== false) {
          const retry = node('button', 'sa-chip sa-retry', ur ? 'Dobara koshish karein ↻' : 'Retry photo search ↻');
          retry.type = 'button';
          retry.onclick = () => sendMessage(input.value);
          bubble.append(retry);
          retry.scrollIntoView({block: 'nearest'});
        }
      }
    }
    state.busy = false; send.disabled = false;
    panel.querySelectorAll('.sa-fresh').forEach(b => b.disabled = false);
    if (!priceBox.contains(document.activeElement) && matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true });
  }

  /* ─── EVENT LISTENERS ───────────────────────────────────────────────── */
  let before = null; // where the visitor was, to go back there
  const tellPage = open => document.dispatchEvent(new CustomEvent('sa-chat', { detail: { open } }));
  function openChat() {
    if (panel.classList.contains('open')) return;
    before = document.activeElement;
    panel.classList.add('open'); launch.hidden = true; tellPage(true);
    if (matchMedia('(hover:hover)').matches) input.focus({ preventScroll: true }); // on a phone, focus opens the keyboard over the chat
  }
  function closeChat() {
    panel.classList.remove('open'); launch.hidden = cfg.launcher === false; closeSlidePanel(); tellPage(false);
    (launch.hidden ? before : launch)?.focus?.({ preventScroll: true });
  }
  launch.hidden = cfg.launcher === false;
  launch.addEventListener('click', openChat);
  panel.querySelector('.sa-x').addEventListener('click', closeChat);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !panel.classList.contains('open')) return;
    if (slidePanel.classList.contains('sa-slide-open')) closeSlidePanel(); else closeChat();
  });
  // Used by the home page: typing, a photo or a button there opens the chat by itself.
  window.SAChat = { open: openChat, send: q => { openChat(); sendMessage(q); }, photos: (files, question='') => { openChat(); input.value=question; addPhotos(files); } };
  form.addEventListener('submit', e => {
    e.preventDefault();
    e.stopPropagation();
    sendMessage(input.value);
  });
  panel.querySelectorAll('.sa-chip').forEach(b => b.addEventListener('click', () => {
    if (b.dataset.query) sendMessage(b.dataset.query);
  }));

  /* ─── WELCOME MESSAGE ───────────────────────────────────────────────── */
  const welcome = document.createElement('div'); welcome.className = 'sa-welcome';
  const welcomePhoto = node('img');
  welcomePhoto.src = new URL('cat-bobbin.webp',logo);
  welcomePhoto.alt = '';
  welcome.append(welcomePhoto);
  const wTitle  = document.createElement('div'); wTitle.className  = 'sa-welcome-title';  wTitle.textContent  = 'Which part do you need?';
  const wDesc   = document.createElement('div'); wDesc.className   = 'sa-welcome-desc';   wDesc.textContent   = 'Send a photo, enter a part number or describe what’s happening with your machine.';
  welcome.append(wTitle, wDesc); messages.append(welcome);

  /* ─── PAGE PRODUCT PREVIEW (if #sa-live-products exists) ───────────── */
  async function preview() {
    const root = document.getElementById('sa-live-products'); if (!root) return;
    try {
      const all = await loadCatalog(); root.replaceChildren();
      for (const p of all.filter(p => p.images.length).slice(0, 4)) {
        const card = document.createElement('div'); card.className = 'card';
        const img = document.createElement('img'); img.className = 'card-img'; img.src = p.images[0]; img.alt = p.name; img.loading = 'lazy';
        const body = document.createElement('div'); body.className = 'card-body';
        const name = document.createElement('h3'); name.className = 'card-title'; name.textContent = p.name;
        const cat  = document.createElement('div'); cat.className  = 'card-cat';   cat.textContent  = p.category;
        const row  = document.createElement('div'); row.className  = 'card-price-row';
        const stock = document.createElement('span'); stock.className = 'card-price'; stock.textContent = 'Ask for a price';
        const btn = document.createElement('button'); btn.className = 'card-btn'; btn.textContent = 'Ask assistant';
        btn.addEventListener('click', () => { if (!panel.classList.contains('open')) launch.click(); sendMessage(p.name + ' part number ' + p.id); });
        row.append(stock, btn); body.append(name, cat, row); card.append(img, body); root.append(card);
      }
    } catch { root.textContent = 'Browse the full product catalog on saembroidery.com.'; }
  }
  panel.querySelectorAll('.sa-fresh').forEach(button => button.onclick = () => {
    if (state.busy) return;
    closeSlidePanel();
    Object.assign(state, {context: {}, history: [], photos: [], sent: [], shown: '', quote: {name:'',no:'',url:'',sure:false}});
    input.value = brand.value = model.value = '';
    clearDraft();
    drawPhotos();
    messages.replaceChildren(welcome);
    input.focus();
  });
  preview();

})();
