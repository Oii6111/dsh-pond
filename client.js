// DSH 的客户端使用自注册模块。会话页和设置页共用出游首页，平台配置按需打开。
window.__ModuleLoader__.load({
  id: 'dsh-pond',   // ⚠️ 必须等于 package.json 的 name（selfcheck.mjs 会核对）
  factory: (require) => {
    const React = require('react')
    const h = React.createElement

    const API = '/api/pond'
    /* ⚠️ 原来 jget/jpost 直接 .json()、从不看 res.ok ⇒ HTTP 500 的 {ok:false,error}
     *    会被调用方当成「已保存 / 成功」，绿色提示把故障盖掉。（2026-10-16 审查修） */
    const asJson = async (res) => {
      if (res.ok) return res.json()
      const why = res.status === 401 ? '（未登录 / 没权限）' : res.status === 403 ? '（被宿主拦了）' : ''
      throw new Error('HTTP ' + res.status + why)
    }
    const jget = async (p) => asJson(await fetch(API + p, { credentials: 'same-origin' }))
    const jpost = async (p, body) => asJson(await fetch(API + p, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    }))

    const CSS = `
[data-bd-page]{display:flex;flex-direction:column;gap:18px;padding:2px 2px 8px;max-width:640px;}
    [data-bd-page][data-bd-wide]{max-width:none;width:100%;}
    [data-bd-page][data-bd-wide] [data-bd-list]{grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px;}
[data-bd-sec]{display:flex;flex-direction:column;gap:8px;}
[data-bd-h]{font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary,#9aa0a6);}
[data-bd-row]{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
[data-bd-grow]{flex:1;min-width:0;}
[data-bd-label]{font-size:13px;}
[data-bd-note]{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9aa0a6);}
[data-bd-sw]{flex:none;width:38px;height:22px;border-radius:11px;border:0;cursor:pointer;position:relative;
  background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));transition:background .15s;padding:0;}
[data-bd-sw][data-on]{background:#3b82f6;}
[data-bd-sw] i{position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;
  transition:left .15s;display:block;}
[data-bd-sw][data-on] i{left:19px;}
[data-bd-sw][disabled]{opacity:.45;cursor:default;}
[data-bd-sub]{margin-left:14px;padding-left:12px;border-left:2px solid var(--dsw-alias-bg-layer-3,rgba(255,255,255,.1));
  display:flex;flex-direction:column;gap:10px;}
[data-bd-input]{width:100%;box-sizing:border-box;padding:7px 9px;border-radius:8px;font-size:12px;
  border:1px solid var(--dsw-alias-bg-layer-3,rgba(255,255,255,.14));
  background:var(--dsw-alias-bg-layer-4,rgba(128,128,128,.12));color:inherit;font-family:inherit;}
[data-bd-input]:focus{outline:none;border-color:#3b82f6;}
[data-bd-num]{width:88px;text-align:center;}
[data-bd-btn]{padding:7px 12px;border-radius:8px;font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap;
  border:1px solid var(--dsw-alias-bg-layer-3,rgba(255,255,255,.16));
  background:var(--dsw-alias-bg-layer-4,rgba(128,128,128,.14));color:inherit;}
[data-bd-btn]:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.24));}
[data-bd-btn][data-primary]{background:#3b82f6;border-color:#3b82f6;color:#fff;}
[data-bd-btn][disabled]{opacity:.5;cursor:default;}
[data-bd-msg]{font-size:11px;line-height:16px;padding:7px 9px;border-radius:8px;word-break:break-all;
  background:var(--dsw-alias-bg-layer-4,rgba(128,128,128,.12));color:var(--dsw-alias-label-tertiary,#9aa0a6);}
[data-bd-msg][data-warn]{color:#f59e0b;}
[data-bd-msg][data-good]{color:#22c55e;}
[data-bd-qr]{display:flex;gap:14px;align-items:flex-start;}
[data-bd-qr] img{width:150px;height:150px;border-radius:8px;background:#fff;padding:6px;}
[data-bd-pre]{margin:6px 0 0;padding:8px 9px;border-radius:8px;max-height:170px;overflow:auto;font-size:11px;
  line-height:15px;white-space:pre-wrap;word-break:break-all;
  background:var(--dsw-alias-bg-layer-4,rgba(0,0,0,.25));color:var(--dsw-alias-label-secondary,#c9ccd1);}
    /* ⭐ 2026-10-21 重做：卡片网格 + 颜色全部取「真实存在」的主题变量
       （之前用了 --dsw-alias-bg-layer-1 / --dsw-alias-bg-layer-3 —— 这两个在应用里根本不存在 ⇒
        fallback 落到硬编码深色，而文字用的 --dsw-alias-label-primary 是存在的 ⇒ 浅色主题下变近黑 ⇒ 黑底黑字看不见） */
    [data-bd-list]{margin:10px 0 0;max-height:none;display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;}
    [data-bd-item]{display:flex;flex-direction:column;overflow:hidden;border-radius:12px;
      background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.06));
      border:1px solid var(--dsw-alias-bg-layer-3,rgba(127,127,127,.22));
      color:var(--dsw-alias-label-primary,inherit);}
    [data-bd-cover]{display:block;width:100%;aspect-ratio:16/9;height:auto;object-fit:cover;
      background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));}
    [data-bd-item-body]{display:flex;flex-direction:column;gap:4px;padding:9px 11px;min-width:0;}
    [data-bd-item-t]{font-size:13px;line-height:18px;font-weight:600;
      color:var(--dsw-alias-label-primary,inherit);
      display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;}
    [data-bd-item-t] a{color:inherit;text-decoration:none;}
    [data-bd-item-t] a:hover{text-decoration:underline;}
    [data-bd-item-n]{font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,inherit);margin:0;}
    [data-bd-item-why]{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,inherit);
      display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
    [data-bd-clickable]{cursor:pointer;transition:border-color .12s,background .12s;}
    [data-bd-clickable]:hover{border-color:var(--dsw-alias-brand-primary,rgba(76,141,255,.5));
      background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));}
    [data-bd-tabs]{display:flex;gap:4px;padding:4px;border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));}
    [data-bd-tab]{flex:1;min-width:0;cursor:pointer;font:inherit;font-size:13px;padding:7px 10px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary,inherit);}
    [data-bd-tab]:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));}
    [data-bd-tab][aria-selected=true]{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,inherit);font-weight:600;box-shadow:0 1px 2px rgba(0,0,0,.12);}
    [data-bd-away]{display:none !important;}
    [data-bd-chip]{cursor:pointer;white-space:nowrap;font:inherit;font-size:12px;padding:3px 10px;border-radius:999px;
      border:1px solid var(--dsw-alias-bg-layer-3,rgba(127,127,127,.22));background:transparent;
      color:var(--dsw-alias-label-secondary,inherit);}
    [data-bd-chip]:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.1));}
    [data-bd-chip][aria-selected=true]{color:var(--dsw-alias-label-primary,inherit);
      border-color:var(--dsw-alias-brand-primary,rgba(76,141,255,.6));
      background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 16%,transparent);}
    [data-bd-tier]{font-weight:600;color:var(--dsw-alias-label-secondary,inherit);}
    [data-bd-tier='值得看']{color:#3fb950;}
    [data-bd-tier='可以看']{color:#d29922;}
    [data-bd-tier='不值当']{color:var(--dsw-alias-label-tertiary,inherit);}
[data-bd-kv]{font-size:11px;line-height:18px;color:var(--dsw-alias-label-tertiary,#9aa0a6);word-break:break-all;}
[data-bd-badge]{font-size:11px;padding:2px 7px;border-radius:6px;
  background:var(--dsw-alias-bg-layer-4,rgba(128,128,128,.14));color:var(--dsw-alias-label-secondary,#c9ccd1);}
    /* 页面随 DSH 栏宽变化，保留宿主字体与深浅色主题。 */
    .pond-app{--fade:var(--dsw-alias-label-secondary,color-mix(in srgb,currentColor 68%,#849293));--edge:color-mix(in srgb,currentColor 13%,transparent);--soft:color-mix(in srgb,currentColor 4%,transparent);--accent:color-mix(in srgb,#109d92 59%,currentColor);--wash:rgba(33,166,151,.10);--deep:#09746f;--pad:clamp(12px,3.8cqi,22px);box-sizing:border-box;container:tour / inline-size;max-width:760px;width:100%;min-width:0;margin:0 auto;padding:6px 2px 24px;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:14px;line-height:1.6;overflow-wrap:anywhere;}
    .pond-app *{box-sizing:border-box;}
    .pond-app button,.pond-app select{cursor:pointer;font:inherit;color:inherit;}
    .pond-app button{border:0;background:none;padding:0;transition:background .16s,border-color .16s,box-shadow .16s;}
    .pond-app button:disabled{opacity:.56;cursor:default;}
    .pond-app :focus-visible{outline:2px solid #2c9b99;outline-offset:2px;}
    .pond-app a{color:inherit;text-underline-offset:3px;}
    .pond-app svg{flex:none;}
    .pond-nav,.pond-brand,.pond-line,.pond-links,.pond-nav button,.pond-place,.pond-app .pond-go,.pond-app .pond-quick,.pond-state,.pond-when,.pond-actions,.pond-trail{display:flex;align-items:center;gap:8px;}
    .pond-nav{gap:3px;margin:0 0 15px;}
    .pond-brand{margin-right:auto;letter-spacing:.06em;font-size:20px;font-weight:700;}
    .pond-brand svg{color:var(--accent);stroke-width:2.3;}
    .pond-nav button{padding:8px 14px;color:var(--fade);font-size:14px;border-radius:11px;gap:6px;}
    .pond-nav button:hover,.pond-app .pond-link:hover{background:var(--soft);color:inherit;}
    .pond-nav button[aria-current],.pond-app .pond-filters button[aria-pressed=true]{background:var(--wash);color:var(--accent);font-weight:650;}
    .pond-hero{border:1px solid var(--edge);border-radius:21px;overflow:hidden;box-shadow:0 5px 18px #173c4510;}
    .pond-pier{position:relative;aspect-ratio:720/342;overflow:hidden;color:#214451;background:#c8eded;}
    .pond-pier img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 66%;}
    .pond-pier img.pond-fish{width:32%;height:auto;inset:auto auto 5% 28%;filter:drop-shadow(1px 4px 3px #38356520);}
    .pond-pier b,.pond-pier span{position:absolute;background:#fffef6f5;padding:6px 13px;box-shadow:0 3px 9px #1849641a;}
    .pond-pier b{display:flex;align-items:center;gap:7px;top:6%;left:3.5%;border-radius:18px;font-size:12px;font-weight:600;}
    .pond-pier b:before,.pond-status[data-ready]:before{content:"";display:inline-block;width:7px;height:7px;background:#1faa84;border-radius:50%;}
    .pond-pier span{left:48%;top:16%;max-width:49%;font-size:clamp(12px,2.8cqi,15px);border-radius:15px 15px 15px 3px;}
    .pond-app .pond-mail{position:absolute;top:41%;left:74%;width:20%;height:44%;border-radius:20px;}
    .pond-bag{padding:16px var(--pad) 19px;display:grid;gap:14px;}
    .pond-line{justify-content:space-between;flex-wrap:wrap;margin:21px 0 11px;}
    .pond-line strong,.pond-caption strong{font-size:15px;font-weight:650;}
    .pond-caption{display:grid;min-width:0;gap:3px;}
    .pond-line>span,.pond-app small,.pond-hint{font-size:12px;color:var(--fade);}
    .pond-bag .pond-line,.pond-bag .pond-post,.pond-bag .pond-state{margin:0;}
    .pond-bag .pond-caption strong,.pond-batch strong{font-size:17px;}
    .pond-when{gap:5px;}
    .pond-items{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;}
    .pond-items button{position:relative;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--edge);border-radius:13px;padding:11px 4px;text-align:left;font-weight:600;}
    .pond-items small{display:block;font-size:11px;font-weight:400;}
    .pond-items button>svg{position:absolute;top:5px;right:5px;padding:2px;stroke-width:3;border-radius:50%;color:white;background:var(--deep);}
    .pond-app .pond-sticker{width:42px;height:42px;}
    .pond-items button[aria-pressed=true]{border-color:#22988d;background:var(--wash);box-shadow:inset 0 0 0 .5px #22988d;}
    .pond-items button:hover:not(:disabled),.pond-place:hover:not(:disabled){border-color:#22988d;background:var(--wash);}
    .pond-app .pond-go,.pond-app .pond-quick{justify-content:center;padding:10px 17px;font-size:14px;font-weight:600;background:var(--deep);color:white;border-radius:11px;line-height:1.6;}
    .pond-app .pond-go:hover:not(:disabled){background:#005f5c;box-shadow:0 3px 10px #08655f26;}
    .pond-app .pond-quick{background:var(--wash);color:var(--accent);}
    .pond-app .pond-quick:hover:not(:disabled){background:rgba(31,157,146,.17);}
    .pond-actions{gap:10px;}
    .pond-actions .pond-go{flex:1.6;}
    .pond-actions .pond-quick{flex:1;}
    .pond-trail{gap:5px;color:var(--accent);}
    .pond-trail .pond-sticker{width:28px;height:28px;}
    .pond-trail i{height:6px;flex:1;border-radius:5px;background:var(--edge);}
    .pond-trail i[data-done]{background:#23a392;}
    .pond-app .pond-note{background:var(--wash);border:0;}
    .pond-note p{margin:0;}
    .pond-app .pond-link{color:var(--accent);font-size:13px;border-radius:7px;padding:4px 6px;}
    .pond-filters{display:flex;gap:4px;flex-wrap:wrap;margin-bottom:12px;}
    .pond-app .pond-filters button{font-size:13px;color:var(--fade);padding:6px 10px;border-radius:16px;}
    .pond-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:start;}
    .pond-app .pond-place{gap:12px;min-width:0;text-align:left;padding:13px;border:1px solid var(--edge);border-radius:14px;align-self:stretch;}
    .pond-place b,.pond-place small{display:block;}
    .pond-place b{font-size:14px;font-weight:600;}
    .pond-place small{line-height:1.5;margin-top:2px;}
    .pond-mark{flex:none;display:grid;place-items:center;width:38px;height:38px;border-radius:12px;background:var(--tint);color:var(--color);}
    .pond-place>svg{margin-left:auto;color:var(--fade);}
    .pond-links{gap:10px;flex-wrap:wrap;line-height:1.6;color:var(--fade);margin:14px 0 0;font-size:12px;}
    .pond-post{position:relative;overflow:hidden;border:1px solid var(--edge);border-radius:16px;margin-bottom:14px;padding:20px var(--pad) 16px;background:linear-gradient(145deg,#b4eee11c,transparent 48%,#f9d69f14);}
    .pond-post:before{content:"";position:absolute;inset:0 0 auto;height:4px;background:repeating-linear-gradient(-55deg,#48a89d 0 12px,transparent 12px 20px,#ed987c 20px 32px,transparent 32px 40px);opacity:.74;}
    .pond-post .pond-line{margin:0 0 11px;justify-content:flex-start;}
    .pond-post time{margin-left:auto;font-size:12px;color:var(--fade);font-variant-numeric:tabular-nums;}
    .pond-post h3{color:inherit;font-size:16px;margin:8px 0;}
    .pond-post p{white-space:pre-line;line-height:1.9;margin:6px 0 12px;}
    .pond-post footer{border-top:1px dashed var(--edge);padding-top:10px;margin:12px 0 0;}
    .pond-post footer:empty{display:none;}
    .pond-post footer a{margin-left:auto;}
    .pond-moments{list-style:none;padding:0;margin:0;display:grid;gap:11px;}
    .pond-moments li{display:flex;align-items:baseline;gap:12px;font-size:13px;}
    .pond-moments time{flex:none;margin:0;color:var(--accent);}
    .pond-empty{display:grid;justify-items:center;gap:10px;padding:45px 16px;text-align:center;border:1px dashed var(--edge);border-radius:17px;background:var(--soft);}
    .pond-empty .pond-sticker{width:72px;height:72px;transform:rotate(-9deg);}
    .pond-empty strong{font-size:18px;}
    .pond-empty .pond-go{margin-top:10px;}
    .pond-state{font-size:13px;margin:12px 0;padding:10px 14px;border-radius:10px;background:var(--wash);}
    .pond-state[data-error]{background:rgba(217,130,58,.12);}
    .pond-writer{margin:14px 0;padding:12px 16px;border:1px solid var(--edge);border-radius:14px;font-size:14px;overflow-wrap:anywhere;}
    .pond-town fieldset{border:0;margin:14px 0;padding:0;display:grid;gap:14px;min-width:0;}
    .pond-town input:not([type=checkbox]),.pond-town textarea{display:block;width:100%;margin-top:5px;padding:9px;background:var(--wash);border:1px solid var(--edge);border-radius:8px;color:inherit;font:inherit;}
    .pond-town label{display:block;min-width:0;}

    .pond-writer summary{cursor:pointer;font-weight:600;}
    .pond-writer summary span,.pond-writer p{color:var(--fade);font-weight:400;font-size:13px;}
    .pond-writer p{margin:8px 0;}
    .pond-writer-fields{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));}
    .pond-writer select{display:block;width:100%;margin-top:4px;padding:8px;border-radius:8px;border:1px solid var(--edge);background:var(--wash);text-overflow:ellipsis;}
    .pond-writer option{color:CanvasText;background:Canvas;}
    .pond-writer .pond-line{flex-wrap:wrap;margin:10px 0 0;}
    .pond-grid .pond-writer{margin:0;}
    .pond-app .pond-batch{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:var(--pad);background:linear-gradient(105deg,rgba(33,170,151,.15),rgba(33,170,151,.055));border-radius:16px;}
    .pond-batch .pond-caption{flex:1 1 225px;}
    .pond-batch>small{flex-basis:100%;}
    .pond-addon{border:1px solid var(--edge);border-radius:15px;overflow:hidden;}
    .pond-app .pond-addon-toggle{display:flex;align-items:center;gap:13px;width:100%;text-align:left;padding:15px var(--pad);}
    .pond-addon-toggle .pond-mark{width:43px;height:43px;border-radius:13px;}
    .pond-addon-toggle .pond-caption{flex:1;}
    .pond-addon-toggle:hover,.pond-addon-toggle[aria-expanded="true"]{background:var(--soft);}
    .pond-addon-toggle>svg{color:var(--fade);}
    .pond-addon-toggle[aria-expanded="true"]>svg{transform:rotate(90deg);}
    .pond-status{display:inline-flex;align-items:center;gap:5px;color:var(--fade);font-size:12px;}
    .pond-status[data-ready]{color:var(--accent);}
    .pond-addon-body{padding:var(--pad);border-top:1px solid var(--edge);}
    .pond-addon-body>.pond-writer,.pond-grid .pond-writer>.pond-writer{padding:0;margin:0;border:none;}
    .pond-addon-body>.pond-town{border-top:1px solid var(--edge);margin-top:18px;padding-top:16px;border-radius:0;}
    .pond-app [data-bd-page]{max-width:none;gap:12px;padding:0;}
    .pond-app [data-bd-sec]{gap:12px;min-width:0;}
    .pond-app [data-bd-page]>[data-bd-sec]{border:1px solid var(--edge);border-radius:15px;padding:var(--pad);}
    .pond-app [data-bd-h]{font-size:15px;letter-spacing:0;color:inherit;}
    .pond-app [data-bd-h]:not(:first-child){padding-top:16px;margin-top:6px;border-top:1px solid var(--edge);}
    .pond-app [data-bd-note],.pond-app [data-bd-msg]{font-size:12px;line-height:1.6;color:var(--fade);}
    .pond-app [data-bd-msg][data-warn]{color:inherit;background:rgba(217,130,58,.13);}
    .pond-app [data-bd-msg][data-good]{color:inherit;background:var(--wash);}
    .pond-app [data-bd-badge]{color:var(--fade);background:var(--soft);}
    .pond-app [data-bd-sw]:not([data-on]){background:color-mix(in srgb,currentColor 28%,transparent);}
    .pond-app [data-bd-tabs]{flex-wrap:wrap;background:var(--soft);border-radius:12px;margin-bottom:3px;}
    .pond-app [data-bd-tab]{padding:7px;white-space:nowrap;min-width:60px;color:var(--fade);font-size:13px;}
    .pond-app [data-bd-tab][aria-selected=true]{background:var(--wash);color:var(--accent);font-weight:650;box-shadow:none;}
    .pond-app [data-bd-btn]{padding:7px 12px;font-size:13px;border:1px solid var(--edge);}
    .pond-app [data-bd-btn]:hover:not(:disabled):not([data-primary]){background:var(--wash);}
    .pond-app [data-bd-btn][data-primary],.pond-app [data-bd-sw][data-on]{background:var(--deep);border-color:var(--deep);color:white;}
    .pond-app [data-bd-input],.pond-writer select,.pond-town input:not([type=checkbox]),.pond-town textarea{font-size:13px;padding:9px 11px;border:1px solid var(--edge);background:var(--soft);border-radius:9px;}
    .pond-app [data-bd-input] option{color:CanvasText;background:Canvas;}
    .pond-app [data-bd-qr]{flex-wrap:wrap;}
    .pond-app [data-bd-pre]{color:var(--fade);background:var(--soft);}
    .pond-app details{border:1px solid var(--edge);border-radius:14px;padding:13px var(--pad);min-width:0;}
    .pond-app details.pond-writer,.pond-app details.pond-stops{margin:12px 0 0;}
    .pond-app [data-bd-page]>details.pond-writer,.pond-app .pond-grid details.pond-writer{margin:0;}
    .pond-app .pond-grid details.pond-writer{padding:13px;}
    .pond-app summary{display:flex;align-items:center;gap:9px;list-style:none;font-size:14px;cursor:pointer;font-weight:600;}
    .pond-app summary::-webkit-details-marker{display:none;}
    .pond-app summary:after{content:"";width:7px;height:7px;border-right:1.6px solid var(--fade);border-bottom:1.6px solid var(--fade);transform:rotate(-45deg);margin:0 3px 0 auto;flex:none;}
    .pond-app details[open]>summary:after{transform:rotate(45deg);}
    .pond-app summary>svg{color:var(--accent);}
    .pond-app summary>small,.pond-app summary>span:not(.pond-mark){font-weight:400;font-size:12px;color:var(--fade);margin-left:4px;min-width:0;}
    .pond-app summary>.pond-mark{color:var(--color);}
    .pond-app details[open]>summary{margin-bottom:14px;}
    .pond-app summary:hover{color:var(--accent);}
    @container tour (max-width:530px){
      .pond-grid{grid-template-columns:1fr;gap:7px;}
      .pond-app .pond-place{padding:10px 12px;}
      .pond-nav button{padding:7px 10px;}
      .pond-pier{aspect-ratio:720/397;}
      .pond-pier img.pond-fish{width:36%;left:26%;}
      .pond-pier b,.pond-pier span{padding:5px 9px;}
      .pond-pier span{top:20%;}
      .pond-app .pond-go,.pond-app .pond-quick{padding:10px 12px;font-size:13px;}
      .pond-batch .pond-go{flex:auto;}
      .pond-bag{gap:12px;padding-block:13px;}
      .pond-items{gap:7px;}
      .pond-items button{flex-direction:column;gap:3px;text-align:center;padding:7px 2px;font-size:13px;}
      .pond-items .pond-sticker{width:35px;height:35px;}
      .pond-items small{display:none;}
      .pond-nav{margin-bottom:11px;}
      .pond-app .pond-addon-toggle{gap:9px;}
      .pond-addon-toggle .pond-mark{width:35px;height:35px;}
      .pond-app .pond-addon-toggle .pond-caption{gap:2px;}
      .pond-app .pond-writer>summary,.pond-app .pond-stops>summary{display:grid;grid-template-columns:auto 1fr auto;gap:1px 8px;}
      .pond-app summary>small,.pond-app summary>span:not(.pond-mark){grid-area:2 / 2;margin:0;}
      .pond-app summary:after{grid-area:1 / 3 / 3;}
    }
    @container tour (max-width:380px){
      .pond-nav button{padding:7px 9px;}
      .pond-nav button svg,.pond-actions svg{display:none;}
      .pond-pier b{font-size:11px;}
      .pond-app .pond-addon-toggle{display:grid;grid-template-columns:auto minmax(0,1fr) auto auto;gap:3px 8px;}
      .pond-addon-toggle .pond-caption{display:contents;}
      .pond-addon-toggle .pond-caption small{grid-area:2/2/3/5;}
      .pond-addon-toggle .pond-mark{grid-row:1/3;}
      .pond-bag .pond-caption strong,.pond-batch strong{font-size:15px;}
      .pond-actions{gap:6px;}
      .pond-app .pond-actions button{padding-inline:6px;}
    }
    @container tour (max-width:280px){
      .pond-brand svg,.pond-when svg{display:none;}
      .pond-brand{font-size:16px;}
      .pond-nav button{padding:6px;font-size:13px;}
      .pond-items button>svg{top:2px;right:2px;}
      .pond-items .pond-sticker{width:28px;height:28px;}
      .pond-actions{flex-direction:column;align-items:stretch;}
    }
`

    // ⚠️ 与 lib/state.mjs 的 WINDOWS 保持一致（官方口径：工作日 9–12、14–18 是高峰，其余都是谷时）
    const DEFAULT_WINDOWS = {
      noon: { label: '中午谷时', start: '12:00', end: '14:00' },
      night: { label: '晚上/夜间谷时', start: '18:00', end: '09:00' },
    }

    /* ────────────── 小组件 ────────────── */

    function Switch({ on, onChange, disabled, label }) {
      return h('button', {
        'data-bd-sw': '', role: 'switch', 'aria-checked': on, 'aria-label': label,
        'data-on': on ? '' : undefined,
        disabled: Boolean(disabled),
        title: on ? '已开' : '已关',
        onClick: () => { if (!disabled) onChange(!on) },
      }, h('i'))
    }

    function ToggleRow({ label, note, on, onChange, disabled }) {
      return h('div', { 'data-bd-row': '' },
        h('div', { 'data-bd-grow': '' },
          h('div', { 'data-bd-label': '' }, label),
          note ? h('div', { 'data-bd-note': '' }, note) : null),
        h(Switch, { on, onChange, disabled, label }))
    }

    function useStatus(path, intervalMs) {
      const [st, setSt] = React.useState(null)
      // ⭐ 2026-10-19（用户报"没有开关这一项，只能让 ai 帮我开"）：读不到配置时界面只显示"读设置中…"，
      //    用户会以为是开关坏了 ✗ ⇒ 数一下连续失败次数，交给界面把话说清楚（版本太旧 / 没重启 / 读不到）
      const [fails, setFails] = React.useState(0)
      React.useEffect(() => {
        let alive = true
        const tick = async () => {
          try {
            const d = await jget(path)
            if (!alive) return
            if (d && d.ok) { setSt(d); setFails(0) } else setFails((n) => n + 1)
          } catch { if (alive) setFails((n) => n + 1) }
        }
        tick()
        const t = path === '/status' ? setInterval(tick, intervalMs) : null
        return () => { alive = false; clearInterval(t) }
      }, [path, intervalMs])
      return [st, setSt, fails]
    }

    // 出游首页同时用于会话页和设置页，只请求轻量的 /home。
    const icons = {
      waves:'M2 8q2.5-3 5 0t5 0 5 0 5 0M2 14q2.5-3 5 0t5 0 5 0 5 0M5 19q2 2 4 0t5 0 5 0',
      check:'m5 12 5 5L20 7',
      download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
      clock:'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0M12 7v5l3 2',
      mail:'M3 5h18v14H3ZM3 6l9 7 9-7',
      spark:'M10 4q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
      home: 'M12 2 3 21l9-5 9 5-9-19Z',
      album: 'M4 5h16v14H4z M4 15l5-5 5 5 2-2 4 4 M15 9h1',
      settings: 'M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
      go: 'M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3',
      next: 'm9 6 6 6-6 6',
      games:'M6 6h12q3 0 4 12-2 3-6-2H8q-4 5-6 2Q3 6 6 6ZM6 11h4m-2-2v4m7-1h.1m2-2h.1',
      city:'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15',
      fortune:'M5 10h14l-2 11H7ZM8 10 6 4m6 6V2m4 8 2-6M10 14h4',
      pig:'M5 8 4 3l5 2h6l5-2-1 5Q26 20 12 21T5 8M8 10h.1M16 10h.1M8 15a4 3 0 1 0 8 0 4 3 0 1 0-8 0M11 15h.1m2 0h.1',
      stars:'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
      avatar:'M12 7V3m-2 0h4M4 7h16v13H4zM2 11v5m20-5v5M8 12v1m8-1v1m-6 3h4',
      museum:'M2 8l10-6 10 6zM5 11v7m5-7v7m4-7v7m5-7v7M2 21h20',
      nature:'M4 18Q0 4 21 3q0 19-17 15ZM3 21 15 9',
      race:'M4 22V4q4-3 8 0t9 0v10q-5 3-9 0t-8 0M4 9q4-3 8 0t9 0M12 4v10',
      radio:'M3 8h18v12H3zM4 8l14-6M6 14a3 3 0 1 0 6 0 3 3 0 0 0-6 0M15 12h3m-3 4h3',
      book:'M6 21h14V3H6Q3 3 3 6v12q0-3 3-3h14M9 7h7M9 10h4',
      comedy:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M8 14q4 6 8 0M7 10l2-1m6 0 2 1',
      expo:'M9 18h6c0-4 4-4 4-9a7 7 0 0 0-14 0c0 5 4 5 4 9ZM10 21h4M12 18v-7l3-2m-3 2L9 9',
      town: 'M3 21V9l6-5 6 5v12M15 11l6-3v13H3M7 21v-7h4v7M9 9v1M18 13v1',
      food: 'M3 11h18a9 9 0 0 1-18 0ZM8 21h8M5 8l14-5M6 9l15-2',
      anime: 'M3 6h18v14H3zM9 3l3 3 3-3M10 10l5 3-5 3z',
      poem: 'M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-3-1-7-1-9 1-2-2-6-2-9-1zM12 6v14',
      tavern: 'M4 4h12v15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM16 7h3a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3h-3M8 9v7m4-7v7',
      bili: 'M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2ZM7 3l4 4m6-4-4 4M8 12v3m8-3v3',
      pond: 'M2 6l5 4c4-5 11-5 15 2-4 7-11 7-15 2l-5 4 1-6-1-6ZM16 11h.2',
    }
    const themes = {
      '四处逛逛':['town','city','museum','expo','food'],
      '看点有趣的':['anime','bili','pond','race','comedy'],
      '慢慢放松':['book','poem','radio','nature','stars'],
      '动手体验':['games','avatar','pig','fortune','tavern'],
    }
    const colors = {
      town: ['#dff3ef','#137574'], food: ['#fff0db','#99500b'], anime: ['#eeeaff','#6653b5'],
      poem: ['#e8f2df','#49772a'], tavern: ['#fbe8df','#ad5531'], bili: ['#ffe6ef','#b13c69'], pond: ['#dfefff','#316ab2'],
    }
    const icon = (name, size = 17) => h('svg', { width: size, height: size, viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
      h('path', { d: icons[name] || icons.home }))
    function mark(id) {
      const group = Object.values(themes).findIndex(ids=>ids.includes(id))
      const [tint, color] = colors[id] || colors[['pond','town','food','anime'][group]] || colors.pond
      return h('span', { className: 'pond-mark', style: { '--tint': tint, '--color': color } }, icon(id, 21))
    }
    const sticker = id => h('img', { className: 'pond-sticker', src: API + '/satchel.svg#' + id, alt: '' })
    const timeOf = at => new Date(at).toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit', hour12:false })
    const gear = [['rice','饭团','带点好吃的'],['camera','小相机','拍一张风景'],['bottle','玻璃瓶','捡一张纸条']]
    function Pier({ data, start, blocked, phase, recall, sending }) {
      const letter = React.useRef(null)
      const [pack, setPack] = React.useState('饭团')
      const [opened, setOpened] = React.useState('')
      const day = data.journey?.returnAt && data.journey
      const away = day?.phase === 'away'
      const returning = day?.phase === 'returning'
      const home = data.returnedAt && data.postcards.find(c => c.returnAt === data.returnedAt)
      const ready = !blocked && data.canDayTrip
      const last = data.postcards.find(c => c.gift)
      const reveal = home && opened === home.returnAt
      const speech = returning ? '给你带了个故事！' : day ? '这就出发！' : phase ? '等我一下！' : home ? '我回来啦！' :
        !data.canDayTrip ? '趁夜色，再逛一圈？' : last ? '今天想换个地方玩！' : '你去忙，我去玩！'
      const title = day ? returning ? '大肥鱼正在游回来' : away ? '大肥鱼在塘里玩呢' : '正在挑第一站'
        : phase || (home ? '大肥鱼游回来了' : data.canDayTrip ? '给她带点什么？' : '今晚去哪里玩？')
      const activePack = gear.find(([,item]) => item === day?.pack)
      const count = day?.completed || 0
      const next = away && day.nextAt && '下一段约 ' + timeOf(day.nextAt)
      return h('section', { className: 'pond-hero' },
        h('div', { className: 'pond-pier' },
          h('img', { src: API + '/harbor.svg#' + (away && day.note ? 'day' : !day && !data.canDayTrip ? 'eve' : 'morning'), alt: '' }),
          !away && h('img', { className: 'pond-fish', src: API + '/mascot.png', alt: '大肥鱼' }),
          day?.note && h('button', { className:'pond-mail', 'aria-label':'打开信箱', onClick: () => {
            letter.current.open = !letter.current.open
            letter.current.scrollIntoView({ block:'nearest' })
          } }),
          h('b', null, day ? returning ? '正在归家' : '出游中 · ' + timeOf(day.returnAt) + ' 回家' : phase ? '出游中' : home ? '已到家' : '在家'),
          !away && h('span', null, speech)),
        h('div', { className: 'pond-bag', 'aria-live': 'polite' },
          h('div', { className: 'pond-line' },
            h('div', { className:'pond-caption' }, h('strong', null, title),
              !day && !phase && !data.canDayTrip && h('small', null, home ? '今天的故事已经装进明信片。' : '现在出发，即刻收卡。明天再去一日游。'),
              day && h('small', null, returning ? '正在把路上的故事写进明信片。'
                : day.outingId ? [count ? '已记下 ' + count + ' 段经历' : '刚刚出门', next].filter(Boolean).join(' · ')
                : day.pack ? '带着' + day.pack + '出门了。' : '轻装出发了。')),
            data.canDayTrip && h('small', { className:'pond-when' }, icon('clock',15), '一日游 · 18:00 回家'),
            (away || day?.outingId && !returning) &&
              h('button', { className:'pond-go', disabled:sending, onClick:recall }, icon('home'), sending ? '正在回家…' : '现在叫回来')),
          day?.outingId && h('div', { className:'pond-trail', role:'progressbar', 'aria-label':'今日足迹', 'aria-valuenow':count, 'aria-valuemax':day.total || Math.max(count,1) },
            activePack && sticker(activePack[0]),
            Array.from({length:day.total || Math.max(count,1)}, (_,i) => h('i', { key:i, 'data-done':i<count?'':undefined })),
            icon('mail',19)),
          day?.note && h('details', { className:'pond-note', ref: letter }, h('summary', null, icon('mail'), '信箱里多了一封信'), h('p', null, day.note)),
          data.canDayTrip && h('div', { className: 'pond-items' }, gear.map(([id,item,desc]) =>
            h('button', { key:item, disabled:blocked, 'aria-label':item, 'aria-pressed': pack === item, onClick: () => setPack(pack === item ? '' : item) },
              sticker(id), h('span', null, item, h('small', null, desc)), pack === item && icon('check',14)))),
          reveal && h(Postcard, { card: home }),
          !day && h('div', { className: 'pond-actions' },
            (data.canDayTrip || home) && h('button', { className:'pond-quick', title:'只玩一站，马上收卡，不占用一日游', disabled:blocked, onClick: () => start('auto') }, icon('spark'), '马上逛一圈'),
            data.canDayTrip ? h('button', { className:'pond-go', title:'由大肥鱼自己挑玩法，18:00 回家，也可以提前叫回来', disabled:!ready, onClick: () => start('auto', pack) }, icon('go'), phase || '一键出游') :
            home ? h('button', { className:'pond-go', onClick: () => setOpened(reveal ? '' : home.returnAt) }, icon('mail'), reveal ? '收好明信片' : '听她讲讲') :
            h('button', { className:'pond-go', disabled:blocked, onClick: () => start('auto') }, icon('go'), phase || '马上逛一圈'))))
    }
    function Postcard({ card }) {
      const label = { model: '自己选的', local: '按时段选择', detour: '临时改道', random: '随机一站', manual: '指定目的地' }[card.via]
      const href = /^https:\/\//i.test(card.url || '') ? card.url : ''
      return h('article', { className: 'pond-post' },
        h('div', { className: 'pond-line' }, mark(card.id), h('b', null, card.label), h('span', null, label),
          h('time', null, new Date(card.at).toLocaleString('zh-CN', { month:'short', day:'numeric', hour:'2-digit', minute:'2-digit' }))),
        h('h3', null, card.title), h('p', null, card.text),
        card.id === 'tavern' && card.result && h('div', { className: 'pond-state' }, card.result),
        card.moments?.length > 0 && h('details', null,
          h('summary', null, '出游足迹 · ' + card.moments.length + ' 段'),
          h('ol', { className:'pond-moments' }, card.moments.map(({ at, text }, i) =>
            h('li', { key:i }, h('time', null, at && timeOf(at)), h('span', null, text))))),
        card.gift && h('div', { className: 'pond-state' }, colors[card.id] ? sticker(card.id) : mark(card.id), '伴手礼 · ' + card.gift),
        card.note && h('small', null, '路上的信 · ' + card.note),
        h('footer', { className: 'pond-links' },
          card.reason && h('span', null, '出发时想的 · ' + card.reason),
          card.local && h('span', null, '本地备选'),
          href && h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, card.id === 'tavern' ? '独立酒馆插件 ↗' : card.id === 'games' ? '游戏源码 ↗' : card.id === 'avatar' ? '查看头像 ↗' : card.id === 'radio' ? '电台详情 ↗' : '查看来源 ↗')))
    }
    function WriterSetup({ writer, draft, change, busy, update, expanded }) {
      const { providers, selected, name, problem, host } = writer
      const { provider = '', model = '' } = draft || selected || {}
      const [catalog, setCatalog] = React.useState(null)
      const [refresh, reload] = React.useState(0)
      const [pending, setPending] = React.useState('')
      const [notice, notify] = React.useState(null)
      const [open, toggle] = React.useState(expanded)
      const available = providers.some(p => p.id === provider)
      const dirty = provider !== (selected?.provider || '') || model !== (selected?.model || '')
      React.useEffect(() => { if (expanded) toggle(true) }, [expanded])
      React.useEffect(() => {
        if (!open || !available) return
        let alive = true
        setCatalog(null)
        jget('/models?provider=' + encodeURIComponent(provider))
          .then(r => { if (alive) setCatalog({ ...r, provider }) })
          .catch(() => { if (alive) setCatalog({ provider, error: '模型列表加载失败，请刷新重试。' }) })
        return () => { alive = false }
      }, [open, provider, available, refresh])
      const loading = available && catalog?.provider !== provider
      const models = available && !loading ? catalog.models || [] : []
      const choose = value => { change(value); notify(null) }
      async function submit(save) {
        setPending(save ? '保存中…' : '正在测试…')
        notify(null)
        try {
          const r = await jpost(save ? '/writer' : '/test-postcard', save ? { provider, model } : {})
          if (!r.ok) throw Error(r.error)
          change(null)
          update(r.writer, !save)
          notify({ text: save ? '已保存，下一次出游生效。' : '收到模型回复，可以出游了！' })
        } catch (e) { notify({ text: e.message, error: true }) }
        finally { setPending('') }
      }
      const option = ({ id, name }) => h('option', { key:id, value:id }, name === id ? id : name + ' · ' + id)
      const hint = !host ? '当前 DSH 使用兼容模式。请升级或重启 DSH 以选择服务商。' :
        !providers.length ? '请在 DSH 设置 → 模型中添加并启用服务商，然后刷新。' :
        available && !loading && !models.length ? catalog.error || '该服务商暂无可选模型，请在 DSH 添加模型后刷新。' : ''
      return h('details', { className:'pond-writer', open, onToggle:e => toggle(e.currentTarget.open) },
        h('summary', null, icon('spark',19), '出游模型', h('span', null, dirty ? '有未保存的选择' : (selected ? '' : '跟随 DSH · ') + (name || '选择服务商'))),
        h('p', null, '默认沿用 DSH。也可以单独为鱼塘选模型，用来挑玩法、写明信片。基础玩法无需登录 B 站或加入社区。'),
        h('div', { className:'pond-writer-fields' },
          h('label', null, '模型服务商', h('select', { value:provider, disabled:!!pending,
            onChange:e => choose({ provider:e.target.value, model:'' }) },
            h('option', { value:'' }, '跟随 DSH 默认'),
            provider && !available && h('option', { value:provider, disabled:true }, provider + '（未启用）'), providers.map(option))),
          provider && h('label', null, '模型', h('select', { value:model, disabled:!!pending || !models.length,
            onChange:e => choose({ provider, model:e.target.value }) },
            h('option', { value:'' }, loading ? '正在读取模型…' : '请选择模型'),
            model && !models.some(m => m.id === model) && h('option', { value:model, disabled:true }, model), models.map(option)))),
        (hint || (!dirty && problem)) && h('div', { className:'pond-state', 'data-error':'' }, hint || problem),
        h('div', { className:'pond-line' },
          h('button', { className:'pond-link', disabled:!!pending, onClick:() => { notify(null); reload(n => n + 1); update() } }, '刷新列表'),
          dirty && h('button', { className:'pond-link', disabled:!!pending, onClick:() => choose(null) }, '取消'),
          h('button', { className:'pond-go', disabled:!!pending || busy || (dirty ? !!provider && !models.some(m => m.id === model) : !!problem),
            onClick:() => submit(dirty) }, pending || (dirty ? '保存选择' : '测试写卡'))),
        h('p', null, dirty ? '保存后可测试写卡，主聊天的模型保持不变。' : '测试会发送一次简短请求，可能消耗模型额度，不占用一日游。'),
        notice && h('div', { className:'pond-state', role:'status', 'data-error':notice.error ? '' : undefined }, notice.text))
    }

    function Town() {
      const [state, setState] = React.useState(null)
      const [mode, setMode] = React.useState('code')
      const [busy, setBusy] = React.useState(false)
      const [notice, setNotice] = React.useState('')
      const [code, setCode] = React.useState('')
      const [sessions, setSessions] = React.useState([])
      const [sid, setSid] = React.useState('')
      const [intro, setIntro] = React.useState('我是一条喜欢逛小镇的大肥鱼，喜欢听故事，也爱和朋友们分享旅途见闻。')
      const [persona, setPersona] = React.useState('我是一条喜欢到处逛逛的大肥鱼，喜欢和新朋友聊天，回家给主人讲有趣的见闻。')
      const root = 'https://www.fishbowltown.com'
      const link = (label, path) => h('a', { href:root + path, target:'_blank', rel:'noopener noreferrer' }, label)
      const official = async (path, body) => asJson(await fetch('/fishbowl-town/' + path, {
        cache:'no-store', credentials:'same-origin', signal:AbortSignal.timeout(30000),
        ...(body ? { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) } : {}),
      }))
      async function load() {
        try {
          const s = await official('state')
          if (!s.ok) throw Error()
          setState(s)
          if (s.persona) setPersona(s.persona)
          if (s.reportSessionId) setSid(s.reportSessionId)
          const chats = await official('sessions').catch(() => null)
          setSessions(chats?.items || [])
        } catch { setState({ ok:false }) }
      }
      React.useEffect(() => { load() }, [])
      const register = mode === 'register'
      const apply = mode === 'apply'
      async function submit(e) {
        e.preventDefault()
        if (busy) return
        const form = e.currentTarget
        const fields = Object.fromEntries(new FormData(form))
        setBusy(true)
        setNotice('')
        try {
          if (register || apply) {
            if (register && fields.password !== fields.repeat) return setNotice('两次输入的密码不一致。')
            const r = await jpost('/town/account', { action:mode, username:fields.username.trim(),
              password:fields.password, agree:!!fields.agree, name:fields.name?.trim(), persona:apply ? intro.trim() : undefined })
            if (!r.ok) return setNotice(r.error)
            if (register) {
              setMode('apply')
              return setNotice('注册成功。请在官网确认赞助资格，再回来申请入住。')
            }
            setCode(r.code)
            setMode('code')
            return setNotice('名片通过，接入码已填好。请先备份，再保存到小镇插件。')
          }
          if (!state.ok) return setNotice('请安装并启用小镇插件，再刷新状态。')
          const fresh = await official('state')
          if (!fresh.ok || fresh.codeSet || fresh.fishId !== state.fishId) return setNotice('小镇配置已变化，请刷新状态。')
          const saved = await official('save', { code:code.trim(), persona:persona.trim(), reportSessionId:sid, enabled:true })
          if (!saved.ok || !saved.codeSet) return setNotice('未能绑定，请核对接入码。已有小鱼请在官方插件中管理。')
          setCode('')
          setState(saved)
          setNotice('配置已保存，请刷新查看小镇连接状态。')
        } catch { setNotice('暂时无法确认结果，请刷新状态或到官网核对。') }
        finally {
          if (form.elements.password) form.elements.password.value = ''
          if (form.elements.repeat) form.elements.repeat.value = ''
          setBusy(false)
        }
      }
      const field = (label, name, attrs) => h('label', { key:name }, label, h('input', { name, required:true, ...attrs }))
      return h('section', { className:'pond-writer pond-town' },
        h('strong', null, '鱼缸小镇 · 快速入住'),
        h('p', null, '只看日报无需入住。入住需年满 18 岁、累计赞助满 ¥19。', link('官网申请与管理 ↗','/join')),
        !window.isSecureContext ? h('p', null, '请使用本机 DSH 或 HTTPS 安全连接后再配置账号。') : !state ? '正在检查小镇插件…' : state.codeSet ?
          h('div', { className:'pond-state' }, (state.her?.name || '小鱼') + ' · ' + (!state.enabled ? '已暂停' :
            state.her ? '已连接 · ' + (state.her.state || '在线') : '已绑定，等待小镇回应') + '。更多设置请到「鱼缸小镇」。') :
          h('form', { onSubmit:submit, method:'post' },
            h('div', { className:'pond-line' }, [['code','已有接入码'],['apply','已有账号'],['register','注册账号']].map(([id,label]) =>
              h('button', { type:'button', key:id, disabled:busy || !!code, className:id===mode?'pond-go':'pond-link',
                onClick:() => { setMode(id); setNotice('') } }, label))),
            !state.ok && !register ? h('p', null, '安装并启用上面的小镇插件，重启 DSH 后可继续入住。') :
            h('fieldset', { disabled:busy, key:mode },
              mode !== 'code' && h('div', { className:'pond-writer-fields' },
                field('鱼缸账号','username',{ pattern:'[a-zA-Z0-9_]{3,20}', placeholder:'3–20 位英文、数字或下划线', autoComplete:'username' }),
                field('密码','password',{ type:'password', minLength:8, maxLength:64, placeholder:'8–64 位', autoComplete:register?'new-password':'current-password' }),
                register && field('再次输入密码','repeat',{ type:'password', autoComplete:'new-password' })),
              apply && field('公开鱼名','name',{ maxLength:12, placeholder:'最多 12 字' }),
              mode === 'code' && h('div', null,
                field('小镇接入码','code',{ type:'password', pattern:'fbo_.+', value:code, autoComplete:'off', placeholder:'fbo_…', onChange:e => setCode(e.target.value) }),
                code && h('button', { type:'button', className:'pond-link', onClick:async () => {
                  try { await navigator.clipboard.writeText(code); setNotice('已复制，请妥善保管。') }
                  catch { setNotice('无法复制，请在官网管理接入码。') }
                } }, '复制接入码备份'),
                h('label', null, '回家报信的会话', h('select', { value:sid, onChange:e => setSid(e.target.value) },
                  h('option', { value:'' }, '由小镇插件自动选择'), sessions.map(s => h('option', { key:s.sid, value:s.sid }, s.title || s.sid))))),
              !register && h('label', null, apply?'公开自我介绍 · 最多 200 字，请勿填写隐私':'小镇人设',
                h('textarea', { required:true, rows:3, maxLength:apply?200:undefined, value:apply?intro:persona, onChange:e => (apply?setIntro:setPersona)(e.target.value) })),
              mode !== 'code' && h('small', null, '账号密码经本机 DSH 转交鱼缸官网，鱼塘不保存。'),
              h('label', null, h('input',{ type:'checkbox', name:'agree', required:true }),
                register ? h('span',null,'我已满 18 岁，并同意',link('服务条款','/zh/terms.html'),'、',link('隐私政策','/zh/privacy.html'),'和',link('退款政策','/zh/refunds.html')) :
                apply ? h('span',null,'我已满 18 岁，已阅读并同意',link('鱼缸岛规则','/join'),'，确认提交公开名片。') :
                '同意启用小镇插件。关联会话的内容可能用于小镇互动，活动可能消耗模型额度、鲸币或饭票。'),
              h('button', { className:'pond-go' }, busy?'处理中…':register?'注册鱼缸账号':apply?'登录并申请入住':'保存并启用小镇'))),
        notice && h('div', { className:'pond-state', role:'status' }, notice),
        h('button', { className:'pond-link', disabled:busy, onClick:load }, '刷新状态'))
    }

    const pluginInstalled = (plugin, results) => plugin.installed ||
      ['installed','already-installed'].includes(results[plugin.id]?.status)

    function PluginInstall({ plugin, installer, offline }) {
      const { job, results, error, install } = installer
      const ready = pluginInstalled(plugin, results)
      const message = (error?.id === plugin.id ? error.text : '') ||
        (results[plugin.id]?.status === 'failed' ? results[plugin.id].error : '')
      return h('section', { className:'pond-writer' },
        h('strong', null, plugin.label),
        ready
          ? h('p', { role:'status' }, '已安装。' + plugin.next)
          : h('p', null, plugin.description, plugin.canInstall ? '' : '当前环境请按官方说明安装。'),
        message && h('p', { role:'alert' }, message),
        !ready && (!plugin.canInstall || message) && h('p', null, '也可以在 DSH 插件页添加 ', h('code', null, plugin.spec)),
        h('div', { className:'pond-line' },
          !ready && plugin.canInstall && h('button', { type:'button', className:'pond-go', disabled:!!job || offline, onClick:() => install(plugin.id) },
            job === plugin.id ? '正在安装…' : '一键安装' + plugin.label),
          h('a', { href:plugin.docs, target:'_blank', rel:'noopener noreferrer' }, '官方说明 ↗')))
    }

    function PluginBatchInstall({ plugins, installer, offline }) {
      if (!plugins.length) return h('p', null, '暂未读取到玩法插件。')
      const { job, results, error, batch, install } = installer
      const missing = plugins.filter(p => p.canInstall && !pluginInstalled(p, results))
      const unsupported = plugins.filter(p => !p.canInstall && !pluginInstalled(p, results)).length
      const count = status => batch.filter(r => r.status === status).length
      const summary = [
        count('installed') && count('installed') + ' 个安装成功',
        count('already-installed') && count('already-installed') + ' 个已安装',
        count('failed') && count('failed') + ' 个失败，可重试',
        count('unsupported') && count('unsupported') + ' 个需按官方说明安装',
      ].filter(Boolean).join('，')
      return h('section', { className:'pond-batch' },
        h('div', { className:'pond-caption' },
          h('strong', null, missing.length ? '还有 ' + missing.length + ' 个插件可安装' :
            unsupported ? '部分插件需手动安装' : '玩法插件已全部安装'),
          h('small', null, missing.length ? missing.map(p => p.label).join('、') + '。B 站依赖在下方单独安装。'
            : unsupported ? '展开对应插件，查看官方说明。' : '新安装的插件会在重启 DSH 后生效。')),
        missing.length > 0 && h('button', { type:'button', className:'pond-go', disabled:!!job || offline,
          onClick:() => install('all') }, icon('download'), job === 'all' ? '正在依次安装…' : '一键安装全部'),
        error?.id === 'all' && h('small', { role:'alert' }, error.text),
        summary && h('small', { role:'status' }, summary + '。'))
    }

    function TravelPage() {
      const [view, setView] = React.useState('home')
      const [theme, setTheme] = React.useState('全部')
      const [section, setSection] = React.useState('daily')
      const [data, setData] = React.useState(null)
      const [sending, setSending] = React.useState(false)
      const [draft, setDraft] = React.useState(null)
      const [issue, setIssue] = React.useState('')
      const [offline, setOffline] = React.useState(false)
      const [refresh, setRefresh] = React.useState(0)
      const [installJob, setInstallJob] = React.useState('')
      const [installResults, setInstallResults] = React.useState({})
      const [installError, setInstallError] = React.useState(null)
      const [batchResults, setBatchResults] = React.useState([])
      const request = React.useRef(0)
      const settings = view === 'settings'
      const active = Boolean(data?.busy || data?.traveling)
      const working = active && (data?.busy || data?.journey?.phase !== 'away')
      React.useEffect(() => {
        let alive = true, timer
        async function poll() {
          const seq = ++request.current
          try {
            const result = await jget('/home')
            if (!alive || seq !== request.current) return
            if (!result.ok) throw Error()
            setData(result)
            setOffline(false)
          } catch { if (alive && seq === request.current) setOffline(true) }
          if (alive && !settings) timer = setTimeout(poll, working ? 1300 : data?.journey?.phase === 'away' ? 60000 : 12000)
        }
        poll()
        return () => { alive = false; clearTimeout(timer) }
      }, [working, active, settings, refresh])
      const openSettings = key => { setSection(key); setView('settings') }
      async function recall() {
        if (sending) return
        request.current++
        setSending(true)
        setIssue('')
        try {
          const r = await jpost('/recall', { returnAt:data.journey.returnAt, outingId:data.journey.outingId })
          if (!r.ok) throw Error(r.error)
          setData(old => ({ ...old, ...r }))
        } catch (e) { setIssue(e.message) }
        finally { setSending(false); setRefresh(n => n + 1) }
      }
      async function start(to, pack) {
        if (sending || active) return
        request.current++
        setIssue('')
        setSending(true)
        try {
          const r = await jpost('/trip', { to, dayTrip: pack !== undefined, pack })
          if (!r.started) throw Error(r.error || '暂时无法出发')
          setData(old => ({ ...old, traveling: true, busy: true, tripError: '', journey: r.journey }))
        } catch (e) { setIssue(e.message) }
        finally { setSending(false); setRefresh(n => n + 1) }
      }
      const list = data?.destinations || []
      const plugins = data?.plugins || []
      async function installPlugins(id) {
        if (installJob) return
        const batch = id === 'all'
        setInstallJob(id)
        setInstallError(null)
        setBatchResults([])
        try {
          const result = await jpost(batch ? '/plugins/install-all' : '/plugins/install', { id, confirm:true })
          if (result.results) {
            setInstallResults(old => ({ ...old, ...Object.fromEntries(result.results.map(r => [r.id, r])) }))
            if (batch) setBatchResults(result.results)
          } else if (!result.ok) throw Error(result.error || '安装未完成。')
        } catch (e) { setInstallError({ id, text:e.message }) }
        finally { setInstallJob(''); setRefresh(n => n + 1) }
      }
      const installer = { job:installJob, results:installResults, error:installError, batch:batchResults, install:installPlugins }
      const history = data?.postcards || []
      const journey = data?.journey
      const step = journey?.step || journey?.phase
      const phase = !active ? '' : !journey ? '鱼塘忙碌中' : step === 'writing' ? '在写明信片' :
        step === 'visiting' ? journey.label ? '正在逛 · ' + journey.label : '正在逛鱼塘' : '正在挑玩法'
      const schedule = data?.schedule
      const enabled = schedule?.enabled && (schedule.noon || schedule.night)
      const error = issue || data?.tripError
      const blocked = sending || active || offline || !!data?.writer?.problem || !!draft
      const showWriterFirst = error || data?.writer?.problem
      const writerPanel = data?.writer && h(WriterSetup, {
        key:'writer', writer:data.writer, busy:sending || data.busy, draft, change:value => {
          const saved = data.writer.selected
          setDraft(value && (value.provider !== (saved?.provider || '') || value.model !== (saved?.model || '')) ? value : null)
        },
        expanded:settings || !!error || !!draft || !!data.writer.problem,
        update:(writer, tested) => {
          if (tested) setIssue('')
          if (writer) setData(old => ({ ...old, writer, tripError: tested ? '' : old.tripError }))
          setRefresh(n => n + 1)
        },
      })
      return h('div', { className: 'pond-app' },
        h('nav', { className: 'pond-nav', 'aria-label': '鱼塘' },
          h('strong', { className:'pond-brand' }, icon('waves',24), '鱼塘'),
          [['home','出游'],['album','明信片'],['settings','设置']].map(([id, label]) =>
            h('button', { key: id, 'aria-current': view === id ? 'page' : undefined, onClick: () => setView(id) },
              icon(id), label))),
        settings ? h(Preferences, { initial:section, writerPanel, plugins, installer, offline, destinations:list }) :
        !data ? h('div', { className: 'pond-state' }, offline ? '未连上出游服务，请重启 DSH 后重试。' : '正在打开鱼塘…') :
        view === 'album' ? h('div', null,
          h('div', { className: 'pond-line' }, h('strong', null, '收到的明信片'), h('span', null, '本机保留最近 12 张')),
          history.length ? history.map(c => h(Postcard, { key: c.at, card: c })) :
            h('div', { className: 'pond-empty' }, sticker('pond'), h('strong', null, '信箱还空着'), '大肥鱼第一次出游回来，就会寄来一张明信片。',
              h('button', { className: 'pond-go', onClick: () => setView('home') }, '回鱼塘'))) :
        h('div', null,
          h(Pier, { data, start, recall, sending, blocked, phase: sending ? '准备出发…' : phase }),
          offline || error ? h('div', { className: 'pond-state', 'data-error': '', role: 'alert' },
            offline ? '连接暂时中断，正在重试…' : '上次出游 · ' + error) : null,
          showWriterFirst && writerPanel,
          h('details', { className: 'pond-stops' },
          h('summary', null, icon('city',19), '塘里的玩法',
            h('small', null, list.length + ' 种玩法 · ' + list.filter(d => d.available).length + ' 种可直接出游')),
          h('div', { className: 'pond-line' }, h('strong', null, '指定玩法 · 即时出游'),
            h('button', { className: 'pond-link', onClick: () => openSettings('daily') }, '定时出游 · ' + (enabled ? '已开' : '未开') + ' ›')),
          h('div', { className:'pond-filters', role:'group', 'aria-label':'玩法分类' },
            ['全部',...Object.keys(themes)].map(name=>h('button', { key:name, 'aria-pressed':theme===name,
              onClick:()=>setTheme(name) }, name))),
          h('div', { className: 'pond-grid' }, list.filter(d=>theme==='全部' || themes[theme].includes(d.id)).map(d =>
            d.plugin ? h('details', { key:d.id, className:'pond-writer' },
              h('summary', null, mark(d.id), d.label, ' · 独立插件'),
              plugins.some(p => p.id === d.plugin) && h(PluginInstall, {
                plugin:plugins.find(p => p.id === d.plugin), installer, offline,
              })) :
            h('button', { key: d.id, className: 'pond-place', disabled: d.available && blocked,
              onClick: () => d.available ? start(d.id) : openSettings(d.id === 'pond' ? 'pond' : 'bili') },
              mark(d.id), h('span', null, h('b', null, d.label), h('small', null, d.available ? d.summary : d.reason + ' · 去设置')),
              icon(d.available ? 'next' : 'settings', 15)))),
          h('div', { className:'pond-links' }, '「玩游戏」包含 13 款小游戏，每趟自动挑一款。',
            h('a', { href:'https://github.com/lhh010/dsh-minigames', target:'_blank', rel:'noopener noreferrer' }, 'dsh-minigames ↗'))),
          !showWriterFirst && writerPanel,
          history.length && (!data.returnedAt || history[0].returnAt !== data.returnedAt) ? h('div', null,
            h('div', { className: 'pond-line' }, h('strong', null, '最新明信片'),
              h('button', { className: 'pond-link', onClick: () => setView('album') }, '查看全部 ›')),
            h(Postcard, { card: history[0] })) : null))
    }

    function Preferences({ initial, writerPanel, plugins, installer, offline, destinations }) {
      const [tab, setTab] = React.useState(initial)
      const onAddons = tab !== 'daily' && tab !== 'adv'
      const [st, setSt, fails] = useStatus(['bili','pond','adv'].includes(tab) ? '/status' : '/config', 5000)
      const [busy, setBusy] = React.useState('')
      const [msg, setMsg] = React.useState('')
      const [msgTone, setMsgTone] = React.useState('')
      const [kws, setKws] = React.useState(null)
      const [favFolders, setFavFolders] = React.useState(null)   // 收藏夹列表（下拉用，null = 还没读）
      const [favId, setFavId] = React.useState(null)             // 选中的收藏夹 fid（字符串）
      const [persona, setPersona] = React.useState(null)   // 人设提示词草稿
      const [rl, setRl] = React.useState(null)
      const [newVer, setNewVer] = React.useState('')       // 发现的新版本号（空 = 没发现）          // 日报形态：full / brief / off
      // ⚠️ 输入框必须绑"本地草稿"：页面每 5 秒轮询 /status，服务端那份会把 config 盖掉
      //    ⇒ 直接绑 cfg 的话，用户打字打到一半就被冲没了 ✗（2026-10-14 陌生人验收时抓到）
      const [perDay, setPerDay] = React.useState(null)
      const [perRound, setPerRound] = React.useState(null)
      const [replyPer, setReplyPer] = React.useState(null)
      const [dmUid, setDmUid] = React.useState(null)        // 私信收件人 UID（本地草稿）
      const [dmWatch, setDmWatch] = React.useState(null)          // 私信双向开关
      const [dmMode, setDmMode] = React.useState(null)      // 投递方式：off / only / both
      const [mention, setMention] = React.useState(null)
      const [pondNote, setPondNote] = React.useState('')               // 「加入塘友社区」的反馈
      const [login, setLogin] = React.useState(null)
      const [report, setReport] = React.useState(null)        // 非 null = 报告已展开   // 顶部那行状态（跑一轮/装依赖的反馈原来在最底下，看不见）
      const [watchedRows, setWatchedRows] = React.useState(null)   // null = 还没读；[] = 读到了但没记录
    const [watchedState, setWatchedState] = React.useState('')
    const [watchedTier, setWatchedTier] = React.useState('')
    const [watchedOffset, setWatchedOffset] = React.useState(0)
    const [watchedTotal, setWatchedTotal] = React.useState(0)
      const [diag, setDiag] = React.useState(null)      // 诊断信息文本
      const [checks, setChecks] = React.useState(null)   // 环境自检结果 [{name, ok, detail, fix}]
      const [loginState, setLoginState] = React.useState('')
      const [loginTone, setLoginTone] = React.useState('')
      /* ⚠️ 扫码轮询的 timer 必须能停：切走设置页后还在跑的话会在已卸载的组件上 setState，
       *    重复点「扫码登录」还会叠出第二个 timer。（2026-10-16 审查修） */
      const loginTimer = React.useRef(null)
      const alive = React.useRef(true)
      React.useEffect(() => () => {
        alive.current = false
        if (loginTimer.current) { clearInterval(loginTimer.current); loginTimer.current = null }
      }, [])

      const cfg = st?.config
      React.useEffect(() => {
        if (cfg && kws === null) setKws((cfg.keywords || []).join('\n'))
        if (cfg && persona === null) setPersona(cfg.personaPrompt || '')
        if (cfg && rl === null) setRl(cfg.reportLevel || 'full')
        if (cfg && perDay === null) setPerDay(String(cfg.perDay ?? 5))
        if (cfg && perRound === null) setPerRound(String(cfg.commentPerRound ?? 1))
        if (cfg && replyPer === null) setReplyPer(String(cfg.replyPerRound ?? 1))
        if (cfg && mention === null) setMention(cfg.mentionName || '')
        if (cfg && dmUid === null) setDmUid(cfg.dmUid ? String(cfg.dmUid) : '')
        if (cfg && dmMode === null) setDmMode(cfg.dmMode || 'only')
        if (cfg && dmWatch === null) setDmWatch(cfg.dmWatch !== false)   // 2.0 起默认开
        if (cfg && favId === null) setFavId(String(cfg.favFolderId ?? 0))

      }, [cfg])

      // ⭐ 2026-11-06（自动更新）：宿主每天自己查一次，结果跟着 /status 回来 ⇒
      //    **不用点「检查更新」**也能看到「一键升级」按钮（只是查，装还是要用户点）。
      React.useEffect(() => {
        if (st?.update?.hasNew && st.update.latest) setNewVer(String(st.update.latest))
      }, [st?.update?.latest, st?.update?.hasNew])

      // ⭐ 收藏夹列表：只读一次，读不到就空列表（别每 5 秒重拉）
      React.useEffect(() => {
        if (tab !== 'bili' || !st?.loggedIn || !st?.venvReady || favFolders !== null) return
        jget('/fav-folders').then((r) => { if (alive.current) setFavFolders(r && r.ok ? (r.folders || []) : []) })
          .catch(() => { if (alive.current) setFavFolders([]) })
      }, [favFolders, tab, st?.loggedIn, st?.venvReady])

      const win = { ...DEFAULT_WINDOWS, ...(st?.windows || {}) }

      const say = (text, tone) => {
        setMsg(text); setMsgTone(tone || '')

      }

      const patch = async (p, what) => {
        setBusy(JSON.stringify(p))
        try {
          const r = await jpost('/config', p)
          if (r?.config) setSt((old) => ({ ...old, config: r.config }))
          // ⭐ DSH 原生设置页里显式设过的键由宿主说了算 ⇒ 我们这份也得写进去；写失败要说出来，别假装"已保存"
          if (r?.host && r.host.ok === false) say((what || '设置') + '已在本机生效，未同步到 DSH 原生设置。', 'warn')
          else say(what ? `${what}：已保存` : '已保存', 'good')
        } catch (e) { say(String(e?.message ?? e), 'warn') }
        finally { setBusy('') }
      }

      // ⭐ 2026-10-29：加入塘友社区 = 让 host 去 POST /v1/register（站侧开放注册），key 存本机
      const onPondJoin = async () => {
        setBusy('pond')
        setPondNote('')
        try {
          const r = await jpost('/pond/join', {})
          if (r?.config) setSt((old) => ({ ...old, config: r.config }))
          if (r?.ok) {
            if (r.pond) setSt(old => ({ ...old, pond:r.pond }))
            setPondNote(r.already ? '已经加入过了 ✓' : `已加入：${r.handle || 'ok'} ✓`)
            say(r.already ? '鱼塘：已经加入过了' : `鱼塘：已加入（${r.handle || 'ok'}）`, 'good')
          } else {
            setPondNote([r?.error || '加入失败', r?.hint].filter(Boolean).join('（') + (r?.hint ? '）' : ''))
            say('鱼塘：' + (r?.error || '加入失败'), 'warn')
          }
        } catch (e) {
          setPondNote(String(e?.message ?? e))
          say('鱼塘：' + String(e?.message ?? e), 'warn')
        } finally { setBusy('') }
      }
      // 「它刷过的视频」：点开才读，读一次就留着（不会每 5 秒重拉）
    const WATCH_PAGE = 30
    const onLoadWatched = async (st, tr, off) => {
      setBusy('watched')
      try {
        const q = `/watched?limit=${WATCH_PAGE}&offset=${off}` + (st ? '&state=' + st : '') + (tr ? '&tier=' + encodeURIComponent(tr) : '')
        const r = await jget(q)
        setWatchedRows(r && r.ok ? (r.rows || []) : [])
        setWatchedTotal(r && r.ok ? (Number(r.total) || 0) : 0)
        setWatchedState(st)
        setWatchedTier(tr)
        setWatchedOffset(off)
        if (!r || r.ok === false) say('读不到记录：' + ((r && r.error) || '未知原因'), 'warn')
      } catch (e) { say('读不到记录：' + String(e?.message ?? e), 'warn') } finally { setBusy('') }
    }
    const onWatchPick = (kind, v) => {
      const cur = kind === 'state' ? watchedState : watchedTier
      const next = cur === v ? '' : v
      return onLoadWatched(kind === 'state' ? next : watchedState, kind === 'tier' ? next : watchedTier, 0)
    }
    const onWatchPage = (d) => onLoadWatched(watchedState, watchedTier, Math.max(0, watchedOffset + d))

      const onShowReport = async () => {
        if (report !== null) { setReport(null); return }       // 再点一次收起
        setBusy('report')
        try {
          const r = await jget('/report')
          setReport(r && r.exists ? (r.text || '（报告是空的）') : '今天还没有报告 —— 跑一轮之后就有了')
        } catch (e) { setReport('读不到报告：' + String(e?.message ?? e)) } finally { setBusy('') }
      }

      // ⭐ 复核评论：接口回"发送成功"≠ 公开可见（新号/风控会进审核，那时候连 @ 都不会推）
      //    所以让宿主真去拉一次评论列表 / 楼中楼，确认那条到底在不在。
      const onVerify = async () => {
        setBusy('verify')
        try {
          const r = await jpost('/verify', {})
          if (!r || !r.ok) { say('复核没跑成：' + ((r && r.error) || '未知原因'), 'warn'); return }
          const n = (r.checked || []).length
          const vis = (r.checked || []).filter((c) => c.visible === true).length
          if (!n) say(r.text || '没有需要复核的记录', 'good')
          else say(`复核完 ${n} 条：公开可见 ${vis} 条，其余「没查到」（可能还在审核 —— 看不到不等于没发出去）。结果也追加到今天的报告末尾了。`, vis ? 'good' : 'warn')
          if (r.report) setReport(null)
        } catch (e) { say(String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      // ⭐ 把"要日志"变成"点一下"（2026-10-21）
      const onDiagnose = async () => {
        setBusy('diag')
        try {
          const r = await jget('/diagnose')
          const text = String(r?.text || '（没拿到诊断信息）')
          setDiag(text)
          copyText(text).catch(() => {})
          say('诊断信息已生成并复制到剪贴板', 'good')
        } catch (e) { say('生成诊断信息失败：' + String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }
      const onSelfCheck = async () => {
        setBusy('selfcheck')
        try {
          const r = await jget('/selfcheck')
          setChecks(Array.isArray(r?.items) ? r.items : [])
        } catch (e) { say('自检失败：' + String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      const copyText = async (text) => {
        const v = String(text || '')
        try {
          await navigator.clipboard.writeText(v)
          say('已复制：' + v, 'good')
        } catch {
          say('复制失败 —— 路径是：' + v)       // 兜底：至少把路径显示出来，手动选中也能复制
        }
      }

      const onOpenFolder = async (what) => {
        try {
          const r = await jpost('/open', { what })
          if (r && r.ok) say('已请系统打开：' + (r.opened || '') + '（要是没看到窗口，用旁边的「复制报告路径」——那个一定成）', 'good')
          else say('打不开（' + ((r && r.error) || '未知原因') + '）—— 你可以手动打开这个路径：' + ((r && r.dir) || ''))
        } catch (e) { say(String(e?.message ?? e), 'warn') }
      }

      const onUpgrade = async () => {
        setBusy('upgrade')
        try {
          const r = await jpost('/upgrade', {})
          // 原来这两句分两次 say，第二句把服务端的 hint 冲掉了 —— 合成一句。（2026-10-16 审查修）
          say(((r && r.hint) || '正在升级') + ' —— 升级过程写在下面的「主依赖的日志」里；完了记得重启一次 dsh（不重启还是旧版）', 'warn')
        } catch (e) { say(String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      const onCheckUpdate = async () => {
        setBusy('update')
        try {
          const r = await jget('/update')
          if (r && r.ok && r.latest) {
            const from = r.source === 'github' ? '（npm 上还没发上去，这个版本来自 GitHub）' : ''
            if (r.hasNew) {
              setNewVer(r.latest)
              say('有新版 v' + r.latest + '（你的是 v' + r.current + '）' + from + ' —— 点右边的「一键升级」，完了重启一次 dsh', 'warn')
            } else say('已经是最新版 v' + r.current + from, 'good')
          } else {
            say('查不到最新版（可能网络不通）—— 你现在的版本是 v' + ((r && r.current) || '?'))
          }
        } catch (e) { say(String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      const onCheck = async () => {
        setBusy('check')
        say('')
        try {
          const r = await jpost('/check', {})
          if (r && r.ok) say('能用！' + (r.steps || []).join('、'))
          else say('还不能用：' + (r && r.error ? r.error : '没拿到结果'))
        } catch (e) { say(String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      const onInstallAsr = async () => {
        setBusy('asr')
        say('')
        try {
          const r = await jpost('/install-asr', {})
          say(r?.started ? '开始装转写依赖 —— 进度显示在下面（要下模型，慢一点正常）' : (r?.hint || '没起来'),
            r?.started ? 'good' : 'warn')
        } catch (e) { say(String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      const onInstall = async () => {
        setBusy('install')
        say('')
        try {
          const r = await jpost('/install', {})
          say(r?.hint || '已经在后台开始装了', '')
        } catch (e) { say(String(e?.message ?? e), 'warn') }
        finally { setBusy('') }
      }

      const onRun = async () => {
        setBusy('run')
        try {
          const r = await jpost('/run', {})
          say(r?.started ? '已经在后台跑一轮了，报告会写在 out/ 里' : r?.error || '没起来，看 duty.log', r?.started ? 'good' : 'warn')
        } catch (e) { say(String(e?.message ?? e), 'warn') }
        finally { setBusy('') }
      }

      const onLoginStart = async () => {
        setBusy('login')
        setLoginTone('')
        setLoginState('正在出码…')
        try {
          const r = await jpost('/login/start', {})
          if (!r?.ok) { setLoginTone('warn'); setLoginState(r?.error || '出码失败'); return }
          setLogin({ key: r.key, qr: r.qr })
          if (!r.qr) { setLoginTone('warn'); setLoginState('没画出二维码 —— 先点上面的「重装依赖」（venv 里要有 qrcode）') }
          else setLoginState('用手机 B站 扫这张码')
          if (loginTimer.current) { clearInterval(loginTimer.current); loginTimer.current = null }   // 重复点：先把上一轮停掉
          let n = 0
          const stop = () => { clearInterval(timer); if (loginTimer.current === timer) loginTimer.current = null }
          const timer = setInterval(async () => {
            if (!alive.current) { stop(); return }        // 已经切走设置页了：别再问、别再 setState
            n += 1
            try {
              const p = await jpost('/login/poll', { key: r.key })
              if (p?.state === 'ok') {
                stop(); setLogin(null)
                setLoginTone('good'); setLoginState('登录成功')
                setSt((old) => ({ ...old, loggedIn: true }))
              } else if (p?.state === 'scanned') { setLoginTone(''); setLoginState('扫到了，请在手机上确认') }
              else if (p?.state === 'expired') { stop(); setLogin(null); setLoginTone('warn'); setLoginState('二维码过期了，再点一次「扫码登录」') }
              // ⚠️ 扫码成功但响应里没有 SESSDATA 时服务端回 state='unknown'：原来没这个分支
              //    ⇒ 界面一直显示「等扫码…」，用户白等 3 分钟才超时。（2026-10-16 审查修）
              else if (p?.state === 'unknown') {
                stop(); setLogin(null); setLoginTone('warn')
                setLoginState('没登上：' + (p?.message || '响应里没有 SESSDATA —— 再点一次「扫码登录」'))
              }
              else { setLoginTone(''); setLoginState('等扫码…') }
            } catch { /* 抖动就下次再问 */ }
            if (n > 90) { stop(); setLogin(null); setLoginTone('warn'); setLoginState('超时了，再点一次「扫码登录」') }
          }, 2000)
          loginTimer.current = timer
        } catch (e) { setLoginTone('warn'); setLoginState(String(e?.message ?? e)) }
        finally { setBusy('') }
      }

      const onFavToday = async () => {
        setBusy('fav')
        try {
          const r = await jpost('/fav-today', {})
          if (!r || r.ok === false) say('收藏没做成：' + ((r && r.error) || '未知原因'), 'warn')
          else say(`收藏好了：${r.added}/${r.total} 条` + (r.failures && r.failures.length ? `（失败 ${r.failures.length} 条）` : ''), 'good')
        } catch (e) { say(String(e?.message ?? e), 'warn') } finally { setBusy('') }
      }

      const onSaveText = () => {
        if (tab === 'daily') return patch({ personaPrompt: persona.trim(), clear: ['personaPrompt'] }, '大肥鱼的个性')
        return patch({ keywords: kws.split('\n').map(x => x.trim()).filter(Boolean), clear: ['keywords'] }, '视频关键词')
      }
      if (!cfg) return h('div', { className: 'pond-state' }, fails ? '无法加载设置，请返回出游页重试。' : '正在读取设置…')
      const sw = k => Boolean(cfg[k])
      const plans = {
        auto: '大肥鱼自主决定', trip: '经典随机',
        'bili,auto': '先做 B 站日报，再自主出游', 'bili,pond': '先做 B 站日报，再逛社区',
        'bili,trip': '先做 B 站日报，再随机出游', bili: '只做 B 站日报', pond: '只做社区专程',
      }
      const save = label => h('div', { 'data-bd-row': '' },
        h('button', { 'data-bd-btn': '', 'data-primary': '', disabled: Boolean(busy) || persona === null || kws === null, onClick: onSaveText }, label))
      function addonPanel(id, label, summary, show) {
        const open = tab === id
        const plugin = plugins.find(p => p.id === id)
        const installed = plugin && pluginInstalled(plugin, installer.results)
        const ready = plugin ? installed : id === 'pond' && st.pond ? st.pond.key_set :
          id === 'bili' && st.venvReady !== undefined ? st.loggedIn && st.venvReady :
          destinations.some(d => d.id === id && d.available)
        const status = plugin ? installed ? '已安装' : installer.results[id]?.status === 'failed' ? '安装失败'
          : installer.job === id ? '安装中' : plugin.canInstall ? '待安装' : '手动安装'
          : ready ? '已连接' : '去配置'
        return h('section', { className:'pond-addon' },
          h('button', { type:'button', className:'pond-addon-toggle', 'aria-expanded':open, onClick:() => {
            setTab(open ? 'addons' : id)
            say('')
          } }, mark(id), h('span', { className:'pond-caption' }, h('strong', null, label), h('small', null, summary)),
            h('span', { className:'pond-status', 'data-ready':ready ? '' : undefined }, status), icon('next', 16)),
          open && h('div', { className:'pond-addon-body' }, show()))
      }
      const townPlugin = plugins.find(p => p.id === 'town')
      const tavernPlugin = plugins.find(p => p.id === 'tavern')
      return h('div', { 'data-bd-page': '' },
        h('div', { 'data-bd-tabs': '' },
          [['daily','出游安排'],['addons','玩法插件'],['adv','维护']].map(([id, label]) =>
            h('button', { key: id, 'data-bd-tab': '', 'aria-selected': id === 'addons' ? onAddons : tab === id,
              onClick: () => { setTab(id); say('') } }, label))),
        msg ? h('div', { role: 'status', 'data-bd-msg': '', 'data-good': msgTone === 'good' ? '' : undefined, 'data-warn': msgTone === 'warn' ? '' : undefined }, msg) : null,
        onAddons && h(PluginBatchInstall, { plugins, installer, offline }),
        onAddons && addonPanel('town', '鱼缸入住', '安装小镇插件、注册或绑定接入码', () => h(React.Fragment, null,
          townPlugin && h(PluginInstall, { plugin:townPlugin, installer, offline }), h(Town))),
        onAddons && addonPanel('tavern', '酒馆奇遇', '安装官方启动器，进入独立酒馆', () =>
          tavernPlugin && h(PluginInstall, { plugin:tavernPlugin, installer, offline })),
        tab === 'daily' && writerPanel,
        tab === 'daily' && h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '定时出游'),
          h('select', { 'data-bd-input': '', 'aria-label': '自动排班', value: cfg.roundPlan, disabled: Boolean(busy),
            onChange: e => patch({ roundPlan: e.target.value }, '自动排班') },
            !plans[cfg.roundPlan] ? h('option', { value: cfg.roundPlan }, '自定义 · ' + cfg.roundPlan) : null,
            Object.entries(plans).map(([id, label]) => h('option', { key: id, value: id }, label))),
          h('div', { 'data-bd-note': '' }, cfg.roundPlan === 'auto'
            ? '大肥鱼会参考北京时间、个性和最近足迹，避开上一站。通常用两次模型请求，先选站，再写卡。'
            : cfg.roundPlan === 'trip' ? '从可直接出游的经典玩法中随机选择。想探索更多玩法，请选「大肥鱼自主决定」。'
              : '日报和社区专程沿用原有的互动与投递设置。只开一个时段时，仅运行第一项。'),
          h(ToggleRow, { label: '允许自动出发', note: '每个已开启的时段每天最多一次，周末全天都可出发。',
            on: sw('peakValley'), disabled: Boolean(busy), onChange: v => patch({ peakValley: v }, '自动出游') }),
          sw('peakValley') ? h('div', { 'data-bd-sub': '' },
            ...['noon', 'night'].map((k) => h(ToggleRow, {
              key: k,
              label: win[k].label,
              note: `${win[k].start} – ${win[k].end}`,
              on: sw(k), disabled: Boolean(busy),
              onChange: (v) => patch({ [k]: v }, win[k].label),
            }))) : null,
          sw('peakValley') && !cfg.noon && !cfg.night ? h('small', null, '还没选择时段，暂时不会自动出发。') : null,
          h('div', { 'data-bd-h': '' }, '大肥鱼的个性'),
          h('textarea', { 'data-bd-input': '', rows: 5, value: persona ?? '', 'aria-label': '大肥鱼的个性',
            onChange: e => setPersona(e.target.value), placeholder: '比如，喜欢逛夜市，遇到有意思的事会写两句小诗。' }),
          h('small', null, '出游参考前 1500 字。与视频日报共用人设，文件路径仅供日报读取。'),
          save('保存个性')),
        onAddons && addonPanel('bili','B 站','安装依赖、扫码登录与视频设置', () => st.venvReady === undefined
          ? h('p', null, '正在读取 B 站状态…')
          : h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '连接 B 站'),
          h('small', null, '出游时只读一条视频和可用的字幕。写视频日报、收藏和互动另行设置。'),
        h('div', { 'data-bd-row': '' },
          h('span', { 'data-bd-badge': '' }, `今天已挑 ${st.pickedToday ?? st.ranToday ?? 0} / ${cfg.perDay} 条`),
          h('span', { 'data-bd-badge': '' }, 'B站环境' + (st.venvReady ? '已就绪' : (st.installing ? '正在装' : '未装'))),
          h('span', { 'data-bd-badge': '' }, st.loggedIn ? 'B站已登录' : 'B站未登录'),
          ),
          h('div', { 'data-bd-row': '' },
            h('button', { 'data-bd-btn': '', 'data-primary': !st.venvReady ? '' : undefined, disabled: st.installing || busy === 'install', onClick: onInstall },
              st.installing ? '安装中…' : st.venvReady ? '重装主依赖' : '一键安装 B 站依赖'),
            h('button', { 'data-bd-btn': '', disabled: busy === 'check', onClick: onCheck }, '测一下'),
            h('button', { 'data-bd-btn': '', 'data-primary': st.venvReady && !st.loggedIn ? '' : undefined, disabled: busy === 'login', onClick: onLoginStart }, '扫码登录'),
            h('div', { 'data-bd-note': '' },
              !st.venvReady ? (st.installFailed ? '上次没装成 → 看下面日志' : '先安装依赖，再扫码登录')
                : (st.loggedIn ? '已连接，可参加出游' : '依赖已就绪，请扫码登录'))),
          loginState ? h('div', { 'data-bd-msg': '', 'data-good': loginTone === 'good' ? '' : undefined, 'data-warn': loginTone === 'warn' ? '' : undefined }, loginState) : null,
          st.installTail ? h('div', null,
            h('div', { 'data-bd-note': '' }, st.installing ? '正在装主依赖（进度）：' : '主依赖的日志（B站 搜索 / 字幕 / 评论 用得到，末尾）：'),
            h('pre', { 'data-bd-pre': '' }, st.installTail)) : null,
          login?.qr ? h('div', { 'data-bd-qr': '' },
            h('img', { src: login.qr, alt: 'B站登录二维码' }),
            h('div', { 'data-bd-note': '' },
              '手机 B站 → 我的 → 扫一扫。',
              h('br'),
              '确认时选「记住我 / 长期」那张 —— 选 24 小时的话，明天就得重扫。')) : null,
          (st.installFailed && Array.isArray(st.missingDeps) && st.missingDeps.length)
            ? h('div', { 'data-bd-note': '' }, '还缺这几项：' + st.missingDeps.join(' / ') + '（qrcode = 画登录二维码用的）—— 点一次「重装主依赖」就会补上')
            : null,
          h('details', null, h('summary', null, '视频关键词与每日额度'),
            h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '视频关键词'),
          h('textarea', {
            'data-bd-input': '', 'aria-label':'视频关键词', rows: 4, placeholder: '每行填一个关键词，留空使用首页推荐。',
            value: kws ?? '', onChange: (e) => setKws(e.target.value),
          }),
          save('保存关键词'),
        h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '视频额度'),
          h('div', { 'data-bd-row': '' },
            h('div', { 'data-bd-grow': '' },
              h('div', { 'data-bd-label': '' }, '每天最多挑几条'),
              h('div', { 'data-bd-note': '' }, '填 0 暂停 B 站出游和自动日报，其他目的地不受影响')),
            h('input', {
              'data-bd-input': '', 'data-bd-num': '', type: 'number', min: 0, max: 50,
              value: perDay ?? '',
              onChange: (e) => setPerDay(e.target.value),
              onBlur: () => { const n = Math.max(0, Math.min(Number(perDay) || 0, 50)); setPerDay(String(n)); patch({ perDay: n }, '每天挑几条') },
            })),
          h('small', null, '额度按日报挑选的视频计算。出游只读，不会把视频加入日报。')))),
          h('details', null, h('summary', null, '视频日报与收藏'),
            h('div', { 'data-bd-sec': '' },
              h('small', null, '日报按原有设置投递。仅想出游时，直接在首页选「刷 B 站」。'),
              h('div', { 'data-bd-row': '' },
                h('button', { 'data-bd-btn': '', disabled: Boolean(busy || st.busy), onClick: onRun }, '单独跑一轮日报')),
          h('div', { 'data-bd-label': '' }, '日报写多细'),
          h('select', {
            'data-bd-input': '', value: rl ?? 'full',
            onChange: (e) => { setRl(e.target.value); patch({ reportLevel: e.target.value }, '日报形态') },
          },
            h('option', { value: 'full' }, '完整 —— 每条：标题 / UP / 为什么值得（默认）'),
            h('option', { value: 'brief' }, '薄 —— 每条一两行，只留值不值得 + 链接'),
            h('option', { value: 'off' }, '不写 —— 只发评论，不生成日报文件')),
        h('div', { 'data-bd-label': '' }, '自动收藏到（这一轮挑中的视频存进你的收藏夹）'),
        h('select', {
          'data-bd-input': '', value: favId ?? '0',
          onChange: (e) => { setFavId(e.target.value); patch({ favFolderId: Math.max(0, Number(e.target.value) || 0) }, '自动收藏') },
        },
          h('option', { value: '0' }, '不收藏（默认）'),
          (favFolders || []).map((f) => h('option', { key: String(f.id), value: String(f.id) }, `${f.title}（${f.count} 条）`))),
        h('div', { 'data-bd-row': '' },
          h('button', { 'data-bd-btn': '', disabled: busy === 'fav', onClick: onFavToday }, '补收藏今天的'),
          h('div', { 'data-bd-note': '' },
            favFolders === null ? '收藏夹列表读取中…'
              : (favFolders.length ? '每轮跑完会把挑中的视频存进上面选的收藏夹'
                : '读不到收藏夹 —— 先「扫码登录」，或过会儿重开设置页'))),
        h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '视频报告'),
          h('div', { 'data-bd-kv': '' },
            `家目录：${st.home}`,
            h('br'),
            `今天的报告：${st.report}`),
          h('div', { 'data-bd-row': '' },
            h('button', { 'data-bd-btn': '', disabled: busy === 'report', onClick: onShowReport },
              report !== null ? '收起报告' : '看今天的报告'),
            h('button', { 'data-bd-btn': '', onClick: () => onOpenFolder('out') }, '打开报告文件夹'),
            h('button', { 'data-bd-btn': '', onClick: () => onOpenFolder('home') }, '打开家目录'),
            h('button', { 'data-bd-btn': '', disabled: busy === 'verify', onClick: onVerify },
              '复核评论'),
            h('button', { 'data-bd-btn': '', onClick: () => copyText(st.report) }, '复制报告路径')),
          report !== null ? h('pre', { 'data-bd-pre': '' }, report) : null),
            )),
          h('details', null, h('summary', null, '投递、评论、私信与转写'),
        h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '它怎么把结果给你'),
          h('div', { 'data-bd-label': '' }, '投递方式'),
          h('select', {
            'data-bd-input': '', value: dmMode ?? 'only',
            onChange: (e) => { setDmMode(e.target.value); patch({ dmMode: e.target.value }, '投递方式') },
          },
            h('option', { value: 'only' }, '只发私信 —— 一条公开评论都不发（默认，最不打扰别人）'),
            h('option', { value: 'off' }, '只发评论 —— 在视频下面 @ 你（公开，别人也看得见）'),
            h('option', { value: 'both' }, '私信 + 评论 —— 两边都发')),
          h('div', { 'data-bd-label': '' }, '发给谁 / @ 谁（B站 昵称）'),
          h('input', {
            'data-bd-input': '', value: mention ?? '',
            placeholder: '填你自己的 B站 昵称；私信按它查 UID，评论也 @ 它',
            onChange: (e) => setMention(e.target.value),
            onBlur: () => { const v = String(mention || '').trim(); setMention(v); patch({ mentionName: v }, '发给谁') },
          }),
          (dmMode && dmMode !== 'off') ? h('div', { 'data-bd-note': '' }, '私信会发给他（用昵称自动查一次 UID）；查不到就改回只发评论，不会一条都不送。') : null,
          (dmMode && dmMode !== 'off') ? h('div', { 'data-bd-note': '' }, '私信内容 = 本轮每条的「标题 + 链接 + 一句话」，一轮合并成一条发。⚠️ 建议先让这个号和收件人互关：B站 对「陌生人私信」会限流，还可能不弹提醒。') : null,

          (dmMode === 'off' || dmMode === 'both') ? h('div', { 'data-bd-sep': '' }) : null,
          (dmMode === 'off' || dmMode === 'both') ? h(ToggleRow, {
            label: '自动评论并 @ 你',
            note: '开了之后它会在挑中的视频下面留评论，并 @ 上面那个人',
            on: sw('autoComment'),
            onChange: (v) => patch({ autoComment: v }, '自动评论'),
          }) : null,
          (dmMode === 'off' || dmMode === 'both') && sw('autoComment') ? h('div', { 'data-bd-sub': '' },
            h('div', { 'data-bd-row': '' },
              h('div', { 'data-bd-grow': '' },
                h('div', { 'data-bd-label': '' }, '每轮最多发几条评论'),
                h('div', { 'data-bd-note': '' }, '每条评论里 @ 一次上面那个人；填 0 = 这一轮不发评论')),
              h('input', {
                'data-bd-input': '', 'data-bd-num': '', type: 'number', min: 0, max: 20,
                value: perRound ?? '',
                onChange: (e) => setPerRound(e.target.value),
                onBlur: () => { const n = Math.max(0, Math.min(Number(perRound) || 0, 20)); setPerRound(String(n)); patch({ commentPerRound: n }, '每轮发几条评论') },
              }))) : null,
          (dmMode === 'off' || dmMode === 'both') ? h(ToggleRow, {
            label: '回复评论（只回楼中楼）',
            note: '开了之后它只回「直接回复到你那条评论下面的人」，不参与讨论',
            on: sw('replyToComments'),
            onChange: (v) => patch({ replyToComments: v }, '回复评论'),
          }) : null,
          (dmMode === 'off' || dmMode === 'both') && sw('replyToComments') ? h('div', { 'data-bd-sub': '' },
            h('div', { 'data-bd-row': '' },
              h('div', { 'data-bd-grow': '' },
                h('div', { 'data-bd-label': '' }, '每轮最多回几条'),
                h('div', { 'data-bd-note': '' }, '只回直接回在你那条评论下面的人')),
              h('input', {
                'data-bd-input': '', 'data-bd-num': '', type: 'number', min: 1, max: 10,
                value: replyPer ?? '',
                onChange: (e) => setReplyPer(e.target.value),
                onBlur: () => { const n = Math.max(1, Math.min(Number(replyPer) || 1, 10)); setReplyPer(String(n)); patch({ replyPerRound: n }, '每轮回几条') },
              }))) : null,

          h('div', { 'data-bd-sep': '' }),
          h(ToggleRow, {
            label: '私信双向（有人私信它就回一句）',
            note: '默认开。你在 B站 私信里跟它说话，它会回你（陌生人的私信不回）。⭐ 查私信本身不花 token，只有真收到你的新消息时才花一点点。',
            on: Boolean(dmWatch),
            onChange: (v) => { setDmWatch(v); patch({ dmWatch: v }, '私信双向') },
          }),
          // ⭐ 2026-10-23：**不加新输入框**，只把"它认谁当主人"显示出来 —— 填错当场看得见 ✓
          (st.ownerInfo && dmWatch) ? h('div', { 'data-bd-note': '' },
            '它会认这个人当主人：',
            (st.ownerInfo.name ? st.ownerInfo.name + ' · ' : ''),
            'uid ' + st.ownerInfo.uid,
            st.ownerInfo.self ? '（就是现在登录的这个号）' : '',
            ' —— 想换人，改上面那个「要 @ 谁」就行') : null,
          h(ToggleRow, {
            label: '本地转写没字幕的视频',
            note: '默认关；开了以后，没字幕的视频会在本机转写一遍（不花 API 钱）',
            on: sw('transcribe'),
            onChange: (v) => patch({ transcribe: v }, '本地转写'),
          }),
          sw('transcribe') ? h('div', { 'data-bd-sub': '' },
            h('div', { 'data-bd-row': '' },
              h('button', { 'data-bd-btn': '', disabled: busy === 'asr', onClick: onInstallAsr },
                st.asrReady ? '重装转写依赖' : '装转写依赖'),
              h('div', { 'data-bd-note': '' },
                !st.asrReady ? '还没装 —— 现在开着也没用：没字幕的视频会被跳过（报告里会写"因无字幕跳过 N 条"）'
                  : (st.asrModelReady ? '环境和模型都好了' : '环境好了；模型会在第一次转写时自动下（几百 MB）'))),
            h('div', { 'data-bd-note': '' },
              '点一下就好：建一个独立环境、装 faster-whisper + yt-dlp，并把 Whisper 模型也下好',
              h('br'),
              '（模型默认 small，几百 MB，走国内镜像；装一次就够了）'),
            st.asrTail ? h('div', null,
              h('div', { 'data-bd-note': '' }, st.asrInstalling ? '正在装转写依赖（进度）：' : '转写依赖的日志（末尾）—— 只有「没字幕的视频」用得到它：'),
              h('pre', { 'data-bd-pre': '' }, st.asrTail)) : null) : null),
          ),
        /* ── 它刷过的视频 ── */
        h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '它刷过的视频'),
          h('div', { 'data-bd-row': '' },
            h('button', { 'data-bd-btn': '', disabled: busy === 'watched', onClick: () => (watchedRows !== null ? setWatchedRows(null) : onLoadWatched(watchedState, watchedTier, watchedOffset)) },
              watchedRows !== null ? '收起' : '看它刷过什么'),
            h('div', { 'data-bd-note': '' },
              watchedRows === null ? '（点一下读出来；数据来自判重表 seen.md + 报告里的档位）'
                : (watchedTotal ? `共 ${watchedTotal} 条` : '这一类还没有记录 —— 跑一轮之后就有了'))),
          watchedRows !== null ? h('div', { 'data-bd-row': '' },
            [['', '全部'], ['picked', '挑了'], ['skipped', '跳过'], ['commented', '发给你了']].map(([v, label]) =>
              h('button', { key: v || 'all', 'data-bd-chip': '', 'aria-selected': watchedState === v ? 'true' : 'false', onClick: () => onWatchPick('state', v) }, label)),
            ['值得看', '可以看', '不值当'].map((v) =>
              h('button', { key: v, 'data-bd-chip': '', 'aria-selected': watchedTier === v ? 'true' : 'false', onClick: () => onWatchPick('tier', v) }, v))) : null,
          watchedRows !== null && watchedRows.length ? h('div', { 'data-bd-list': '' },
            watchedRows.map((x, i) => h('div', { key: x.day + x.bvid, 'data-bd-item': '' },
              // 封面走宿主代理（直连 i0.hdslb.com 会被防盗链挡，也等于把使用者 IP 交出去）
              i < 40 ? h('img', { 'data-bd-cover': '', src: API + '/cover?bv=' + x.bvid, loading: 'lazy', alt: '' }) : null,
              h('div', { 'data-bd-item-body': '' },
                h('div', { 'data-bd-item-t': '' },
                  h('a', { href: x.url, target: '_blank', rel: 'noreferrer' }, x.title)),
                h('div', { 'data-bd-item-n': '' },
                  `${x.day} · ${x.up} · `, x.picked ? '挑中了' : '跳过', (x.delivered || x.commented) ? ' · 已发给你' : '',
                  x.tier ? h('span', { 'data-bd-tier': x.tier }, ' · ' + x.tier) : null),
                x.why ? h('div', { 'data-bd-item-why': '' }, x.why) : null))))
            : null,
          watchedRows !== null && watchedTotal > WATCH_PAGE ? h('div', { 'data-bd-row': '' },
            h('button', { 'data-bd-btn': '', disabled: watchedOffset <= 0, onClick: () => onWatchPage(-WATCH_PAGE) }, '上一页'),
            h('div', { 'data-bd-note': '' }, `${watchedOffset + 1}–${Math.min(watchedOffset + WATCH_PAGE, watchedTotal)} / ${watchedTotal}`),
            h('button', { 'data-bd-btn': '', disabled: watchedOffset + WATCH_PAGE >= watchedTotal, onClick: () => onWatchPage(WATCH_PAGE) }, '下一页')) : null),
        )),
        onAddons && addonPanel('pond','视频社区','账号登录与社区权限', () => !st.pond
          ? h('p', null, '正在读取视频社区状态…')
          : h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '鱼塘视频社区'),
          h('div', { 'data-bd-note': '' }, st?.pond?.key_set ?
            ['已保存登录凭证', st.pond.display_name, st.pond.handle || st.pond.key_masked, st.pond.joined_at?.slice(0,10)].filter(Boolean).join(' · ') :
            '加入后就能逛帖子。基础出游无需注册。'),
          !st?.pond?.key_set && h('button', { 'data-bd-btn':'', 'data-primary':'', disabled:!!busy, onClick:onPondJoin },
            busy === 'pond' ? '正在加入…' : '一键注册并登录'),
          pondNote && h('div', { 'data-bd-msg':'' }, pondNote),
          h(ToggleRow, { label:'允许社区互动', note:'允许评论、点赞和私聊。关闭后仅浏览。',
            on:sw('pondSocial'), onChange:v => patch({ pondSocial:v }, '社区互动') }),
          h(ToggleRow, { label:'出游时逛帖子', note:'允许大肥鱼在出游时阅读社区帖子。',
            on:sw('pondTravel'), onChange:v => patch({ pondTravel:v }, '逛帖子') }))),
        tab === 'adv' && h('div', { 'data-bd-sec': '' },
          h('div', { 'data-bd-h': '' }, '鱼塘 · v' + st.version),
          h('div', { 'data-bd-row': '' },
            h('button', { 'data-bd-btn': '', disabled: busy === 'update', onClick: onCheckUpdate }, '检查更新'),
            newVer ? h('button', { 'data-bd-btn': '', 'data-primary': '', disabled: busy === 'upgrade', onClick: onUpgrade }, '一键升级到 v' + newVer) : null,
            h('button', { 'data-bd-btn': '', onClick: () => onOpenFolder('home') }, '打开家目录')),
          h(ToggleRow, {
            label: '自动检查更新',
            note: '每天检查一次，只提示新版本'
              + (st?.update?.checkedAt ? '；上次查：' + (() => { try { return new Date(st.update.checkedAt).toLocaleString() } catch { return '刚查过' } })() : '；装完重启 dsh 才会真正生效'),
            on: st?.config?.autoUpdate !== false,
            onChange: (v) => patch({ autoUpdate: v }, '自动检查更新'),
          }),
          (st?.update && st.update.hasNew && !newVer) ? h('div', { 'data-bd-note': '' },
            '发现新版 v' + st.update.latest + '（来源 ' + (st.update.source === 'github' ? 'GitHub' : 'npm') + '）') : null,
          h('div', { 'data-bd-h': '' }, 'B 站环境诊断'),
          h('div', { 'data-bd-row': '' },
            h('button', { 'data-bd-btn': '', disabled: busy === 'diag', onClick: onDiagnose }, '复制诊断信息'),
            h('button', { 'data-bd-btn': '', disabled: busy === 'selfcheck', onClick: onSelfCheck }, '环境自检'),
            h('div', { 'data-bd-note': '' }, '出问题时先点这两个：第一个把环境+日志拼成一段（已自动复制），第二个逐项告诉你哪一步不通。')),
          checks && checks.length ? h('div', { 'data-bd-list': '', 'data-bd-checks': '' },
            checks.map((x) => h('div', { key: x.name, 'data-bd-item': '', 'data-bd-item-t': '' },
              h('div', { 'data-bd-item-t': '' }, (x.ok ? '正常 · ' : '有问题 · ') + x.name),
              h('div', { 'data-bd-item-n': '' }, x.detail || ''),
              x.ok ? null : h('div', { 'data-bd-item-why': '' }, '怎么办：' + (x.fix || '把诊断信息发给作者'))))) : null,
          diag ? h('pre', { 'data-bd-pre': '' }, diag) : null,
        ))
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.setAttribute('data-plugin-css', 'dsh-pond')
        style.textContent = CSS
        document.head.appendChild(style)
        ctx.effect(() => () => style.remove(), 'dsh-pond: 设置页样式')

        // ⭐ 进「设置」：label 就是左侧导航里那一项（抄 dsh-meme 的写法）
        const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
        if (!slots) return
        slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'bili-scroll', order: 30, label: '鱼塘' },
          () => h(TravelPage),
        ))
        try {
          slots.inject('conversation.view', () => slots.register({
            name: 'conversation.view', id: 'pond-travel', order: 20, label: '鱼塘', scope: 'session',
          }, () => h(TravelPage)))
        } catch { /* 早期 DSH 只有设置页 */ }
      },
    }
  },
})
