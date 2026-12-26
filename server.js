const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = process.env.BOT_TOKEN || "";
const DB_PATH = path.join(__dirname, "db.json");

function loadDb() {
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(
      DB_PATH,
      JSON.stringify({ users: {}, processedPayments: [], requests: [], live: [] }, null, 2)
    );
  }
  return JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
}
function saveDb(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function verifyInitData(initData) {
  if (!initData || !BOT_TOKEN) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const computed = crypto.createHmac("sha256", secretKey).update(checkString).digest("hex");
  if (computed !== hash) return null;
  try {
    return JSON.parse(params.get("user") || "null");
  } catch {
    return null;
  }
}

function getUser(db, tgUser) {
  const id = String(tgUser.id);
  if (!db.users[id]) {
    db.users[id] = {
      id,
      username: tgUser.username || "",
      balances: { rub: 0, usd: 0, gram: 0, stars: 0 },
      inventory: [],
      stats: { best: 0, turnover: 0, games: 0, wins: 0 },
      questsDone: [],
      lastBonusAt: 0,
      usedPromos: []
    };
  }
  return db.users[id];
}

function json(res, code, data) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, X-Telegram-Init-Data",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 1e6) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

const HTML = `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>RAFAP</title>
  <script src="https://telegram.org/js/telegram-web-app.js"></script>
  <style>
    :root{--bg:#0c0e18;--bg2:#141829;--card:#1a2035;--card2:#222944;--text:#f4f6ff;--muted:#939bb8;--p:#7c5cff;--p2:#9b7dff;--ok:#22c55e;--b:rgba(255,255,255,.09)}
    *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
    body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:radial-gradient(circle at 50% 0%,#241b4b,var(--bg) 55%);color:var(--text);min-height:100dvh}
    #splash{position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:radial-gradient(circle at 50% 45%,#1d1a38,#090b13 72%);transition:opacity .35s,visibility .35s}
    #splash.hide{opacity:0;visibility:hidden}
    .logo{font-weight:900;letter-spacing:-.5px;line-height:1;user-select:none}
    .logo .a{color:#fbbf24}
    .logo .u{display:block;height:4px;margin-top:4px;border-radius:999px;background:linear-gradient(90deg,transparent,#fbbf24)}
    .app{max-width:540px;margin:0 auto;padding:12px 12px 92px}
    .top{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border-radius:18px;background:rgba(16,20,36,.9);backdrop-filter:blur(12px);border:1px solid var(--b)}
    .row{display:flex;gap:8px;align-items:center}.wrap{flex-wrap:wrap}
    .pill,.btn{border:0;color:var(--text);font-weight:700;cursor:pointer}
    .pill{display:inline-flex;align-items:center;gap:6px;padding:7px 10px;border-radius:999px;background:var(--card2);border:1px solid var(--b);font-size:13px}
    .btn{border-radius:14px;padding:11px 14px;font-size:14px;background:linear-gradient(135deg,var(--p),var(--p2))}
    .btn.sm{padding:8px 12px;border-radius:999px;font-size:13px}
    .btn.ghost{background:var(--card2);border:1px solid var(--b)}
    .btn.ton{background:#1d9bf0}
    .av{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;background:#14b8a6;font-weight:800;cursor:pointer}
    .live{display:flex;gap:8px;overflow-x:auto;padding:10px 2px;scrollbar-width:none}
    .live-b{flex:0 0 auto;width:28px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:rgba(34,197,94,.14);border:1px solid rgba(34,197,94,.35);color:#4ade80;font-size:11px;font-weight:800;writing-mode:vertical-rl;transform:rotate(180deg)}
    .live-i{flex:0 0 auto;min-width:140px;padding:8px 10px;border-radius:14px;background:var(--card);border:1px solid var(--b);font-size:12px}
    .live-i strong{display:block;color:#fbbf24;font-size:13px;margin-top:2px}
    .title{font-size:20px;font-weight:800;margin:12px 2px 10px}
    .g2{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
    .gcard{border-radius:20px;padding:14px;min-height:144px;display:flex;flex-direction:column;justify-content:space-between;border:1px solid var(--b);background:linear-gradient(160deg,#2b2458,#161b30);cursor:pointer}
    .badge{font-size:11px;font-weight:700;padding:4px 8px;border-radius:999px;background:rgba(0,0,0,.45)}
    .card{background:var(--card);border:1px solid var(--b);border-radius:18px;padding:14px;margin-bottom:10px}
    input,select{width:100%;background:var(--card2);border:1px solid var(--b);color:var(--text);border-radius:12px;padding:11px 12px;font-size:14px}
    .chips{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px}
    .chip{flex:0 0 auto;padding:8px 12px;border-radius:999px;background:var(--card);border:1px solid var(--b);color:var(--muted);font-size:13px;font-weight:700;cursor:pointer}
    .chip.active{background:var(--p);color:#fff;border-color:transparent}
    .banner{border-radius:20px;padding:18px;background:linear-gradient(120deg,#3b1d6e,#9d174d);border:1px solid var(--b);margin-bottom:12px}
    .rule{border-radius:16px;padding:12px;margin-bottom:8px;border:1px solid var(--b)}
    .okb{background:rgba(34,197,94,.14);border-color:rgba(34,197,94,.45)}
    .nob{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.45)}
    .log{margin-top:10px;padding:10px 12px;border-radius:12px;background:var(--card2);font-size:13px;color:var(--muted);white-space:pre-wrap}
    .ok{color:var(--ok)}.err{color:#f87171}
    .stats{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
    .sbox{background:var(--card2);border-radius:14px;padding:12px}.sbox span{color:var(--muted);font-size:12px;display:block}.sbox strong{font-size:18px}
    .nav{position:fixed;left:0;right:0;bottom:0;z-index:30;background:rgba(16,20,36,.94);backdrop-filter:blur(12px);border-top:1px solid var(--b);padding:8px 10px}
    .nav-in{max-width:540px;margin:0 auto;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
    .nbtn{border:0;border-radius:14px;padding:10px 6px;background:transparent;color:var(--muted);font-weight:700;font-size:13px;cursor:pointer}
    .nbtn.active{background:var(--p);color:#fff}
    .mb{position:fixed;inset:0;z-index:60;display:none;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.65)}
    .mb.open{display:flex}
    .m{width:100%;max-width:540px;max-height:90dvh;overflow-y:auto;background:var(--bg2);border-top-left-radius:24px;border-top-right-radius:24px;border:1px solid var(--b);padding:16px}
    .hidden{display:none!important}
  </style>
</head>
<body>
  <div id="splash"><div class="logo" style="font-size:52px">RAF<span class="a">AP</span><span class="u"></span></div><div style="color:var(--muted);font-size:13px">Проверка initData...</div></div>
  <div class="app">
    <header class="top">
      <div class="row"><div class="logo" style="font-size:20px">RAF<span class="a">AP</span></div><span style="font-size:12px;color:#4ade80;font-weight:700" id="online">● 0</span></div>
      <div class="row">
        <button class="pill" onclick="openCurrency()"><span id="csym">★</span><span id="hbal">0</span><span>▾</span></button>
        <button class="btn sm" onclick="openDeposit('stars')">Пополнить</button>
        <div class="av" id="hav" onclick="tab('profile')">R</div>
      </div>
    </header>
    <div class="live" id="live"><div class="live-b">LIVE</div></div>

    <section id="t-games">
      <div class="title">Игры</div>
      <div class="g2" id="gamesGrid"></div>
      <div class="card" style="margin-top:12px">
        <div class="row" style="justify-content:space-between"><strong id="gTitle">Апгрейд</strong><span class="badge">SERVER</span></div>
        <div class="row" style="margin-top:10px"><input id="gBet" type="number" min="1" value="10" /><select id="gOpt" style="max-width:160px"></select></div>
        <div class="row" style="margin-top:10px"><button class="btn" style="width:100%" onclick="play()">Играть</button><button class="btn ghost" onclick="syncMe()">Обновить</button></div>
        <div class="log" id="gLog">Ожидание сервера...</div>
      </div>
    </section>

    <section id="t-cases" class="hidden">
      <div class="banner"><div style="font-size:22px;font-weight:900">Кейс-батл</div><div style="font-size:13px;margin:4px 0 12px">PvP-открытие кейсов</div><button class="btn" onclick="selGame('case_battle');tab('games');play()">Играть</button></div>
      <div class="row" style="margin-bottom:8px"><button class="btn" style="width:100%" id="cGifts" onclick="setCat('gifts')">Подарки</button><button class="btn ghost" style="width:100%" id="cSkins" onclick="setCat('skins')">CS-скины</button></div>
      <div class="row" style="margin-bottom:8px"><input id="cSearch" placeholder="Поиск кейса..." oninput="renderCases()" /><select id="cSort" style="max-width:140px" onchange="renderCases()"><option value="asc">Цена ↑</option><option value="desc">Цена ↓</option></select></div>
      <div class="chips" id="cTags"><button class="chip active" data-t="all">Все</button><button class="chip" data-t="free">Бесплатные</button><button class="chip" data-t="newyear">Новый год</button><button class="chip" data-t="gtavi">GTA VI</button></div>
      <div class="g2" id="casesGrid"></div>
      <div class="log" id="cLog">Выберите кейс.</div>
    </section>

    <section id="t-quests" class="hidden"><div class="title">Задания</div><div id="qList"></div><div class="log" id="qLog">Синхронизация с сервером.</div></section>
    <section id="t-bonuses" class="hidden"><div class="title">Бонусы</div><div class="card"><strong>Ежедневный бонус</strong><div style="color:var(--muted);font-size:13px;margin:4px 0 10px">Серверный таймер 24ч</div><button class="btn" onclick="claimBonus()">Забрать бонус</button><div class="log" id="bLog">Готово.</div></div></section>

    <section id="t-profile" class="hidden">
      <div class="card">
        <div class="row"><div class="av" style="width:52px;height:52px;font-size:20px" id="pav">R</div><div><strong id="pname">Гость</strong><div id="auth" style="color:var(--muted);font-size:12px">Проверка...</div></div></div>
        <div style="text-align:center;margin:14px 0"><div style="color:var(--muted);font-size:13px">Баланс</div><div style="font-size:32px;font-weight:900" id="pbal">0 ★</div></div>
        <div class="row"><button class="btn" style="width:100%" onclick="openDeposit('stars')">Пополнить</button><button class="btn ghost" style="width:100%" onclick="openWithdraw('gram')">Вывести</button></div>
      </div>
      <div class="card"><strong>Промокод</strong><div class="row" style="margin-top:8px"><input id="promo" placeholder="Ваш код" /><button class="btn" onclick="sendPromo()">Активировать</button></div><div class="log" id="pLog">Введите промокод.</div></div>
      <div class="card"><div class="row" style="justify-content:space-between"><div><strong>Друзья</strong><div style="color:var(--muted);font-size:13px">Получайте доход с их игры</div></div><button class="btn sm" onclick="shareRef()">Пригласить</button></div></div>
      <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:8px"><strong>Инвентарь</strong><span style="color:var(--muted);font-size:13px" id="invSum">0</span></div><div class="g2" id="invGrid"></div></div>
      <div class="card"><div class="row" style="justify-content:space-between;margin-bottom:8px"><strong>Моя статистика</strong><span style="color:var(--muted);font-size:13px">за 30 дней</span></div><div class="stats"><div class="sbox"><span>Лучший выигрыш</span><strong id="stBest">0 ★</strong></div><div class="sbox"><span>Оборот</span><strong id="stTurn">0 ★</strong></div><div class="sbox"><span>Игр сыграно</span><strong id="stGames">0</strong></div><div class="sbox"><span>Выигрышей</span><strong id="stWins">0%</strong></div></div></div>
      <div class="card"><div class="row" style="justify-content:space-between;color:var(--muted);font-size:13px"><div class="logo" style="font-size:18px">RAF<span class="a">AP</span></div><span>18+ • © 2026 RAFAP</span></div></div>
    </section>
  </div>

  <nav class="nav"><div class="nav-in"><button class="nbtn active" data-t="games" onclick="tab('games')">Игры</button><button class="nbtn" data-t="cases" onclick="tab('cases')">Кейсы</button><button class="nbtn" data-t="quests" onclick="tab('quests')">Задания</button><button class="nbtn" data-t="bonuses" onclick="tab('bonuses')">Бонусы</button></div></nav>

  <div class="mb" id="mCur" onclick="if(event.target===this)closeM()"><div class="m"><strong>Валюта</strong><div id="curList" style="margin-top:8px"></div></div></div>
  <div class="mb" id="mDep" onclick="if(event.target===this)closeM()"><div class="m">
    <strong>Пополнить баланс</strong>
    <div class="chips" style="margin-top:8px"><button class="chip active" data-p="stars" onclick="payTab('stars')">Stars</button><button class="chip" data-p="gram" onclick="payTab('gram')">GRAM +5%</button><button class="chip" data-p="crypto" onclick="payTab('crypto')">Криптоботы +5%</button><button class="chip" data-p="gift" onclick="payTab('gift')">Подарком</button></div>
    <div id="pStars"><input id="sAmt" type="number" min="1" value="100" /><div class="row wrap" style="margin-top:8px"><button class="btn sm ghost" onclick="addS(50)">+50 ★</button><button class="btn sm ghost" onclick="addS(100)">+100 ★</button><button class="btn sm ghost" onclick="addS(500)">+500 ★</button><button class="btn sm ghost" onclick="addS(1000)">+1 000 ★</button></div><button class="btn" style="width:100%;margin-top:10px" onclick="payStars()">Оплатить звездами</button></div>
    <div id="pGram" class="hidden"><input id="gAmt" type="number" min="1" value="10" /><button class="btn" style="width:100%;margin-top:10px" onclick="reqDep('gram')">Открыть кошелек</button></div>
    <div id="pCrypto" class="hidden"><input id="cAmt" type="number" min="250" value="500" /><button class="btn" style="width:100%;margin-top:10px" onclick="reqDep('crypto')">Создать заявку</button></div>
    <div id="pGift" class="hidden"><div class="rule okb"><b>NFT-подарки</b> — принимаем по цене рынка</div><div class="rule nob"><b>Обычные подарки за звезды</b> — не принимаем</div><div class="rule nob"><b>Подарки через блокчейн TON</b> — не принимаем</div><div style="font-size:13px;color:var(--muted);margin:8px 0">1. Отправьте NFT-подарок в чат @rafapgift<br>2. Он появится в инвентаре</div><button class="btn" style="width:100%" onclick="reqDep('gift')">Отправить NFT</button></div>
    <div class="log" id="dLog">Оплата XTR зачисляется после вебхука Telegram.</div>
  </div></div>

  <div class="mb" id="mWd" onclick="if(event.target===this)closeM()"><div class="m">
    <strong>Кошелек — Вывести</strong>
    <div class="row" style="margin:8px 0"><button class="btn" style="width:100%" onclick="wdTab('gram')">GRAM</button><button class="btn ghost" style="width:100%" onclick="wdTab('gift')">Подарком</button></div>
    <div id="wGram"><input id="wAmt" type="number" min="1" placeholder="Сумма" /><input id="wAddr" placeholder="TON-адрес" style="margin-top:8px" /><button class="btn ton" style="width:100%;margin-top:8px" onclick="const a=prompt('TON-адрес:');if(a)wAddr.value=a">Подключить кошелек</button><button class="btn" style="width:100%;margin-top:8px" onclick="sendWd('gram')">Вывести</button></div>
    <div id="wGift" class="hidden"><input id="wItem" placeholder="ID предмета" /><button class="btn" style="width:100%;margin-top:8px" onclick="sendWd('gift')">Запросить вывод</button></div>
    <div class="log" id="wLog">Заявки проверяются сервером.</div>
  </div></div>

  <script>
    const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand()}
    const initData=tg?.initData||"",tgUser=tg?.initDataUnsafe?.user;
    const GAMES=[{id:"upgrade",n:"Апгрейд",o:1272,t:"RNG",opts:[["1.5","x1.5"],["2","x2.0"],["3","x3.0"]]},{id:"cow",n:"Коровка",o:726,t:"NEW",opts:[["1","Загон 1"],["2","Загон 2"],["3","Загон 3"]]},{id:"rocket",n:"Ракетка",o:293,t:"LIVE",opts:[["1.4","1.4x"],["2.2","2.2x"],["4.0","4.0x"]]},{id:"case_battle",n:"Кейс-батл",o:3430,t:"PvP",opts:[["low","Low"],["mid","Mid"],["high","High"]]}];
    const CASES=[{id:"free_nft",n:"NFT-кейс",p:0,c:"gifts",t:["all","free"]},{id:"ny_box",n:"Новогодний",p:50,c:"gifts",t:["all","newyear"]},{id:"gta_box",n:"Vice Drop",p:150,c:"skins",t:["all","gtavi"]},{id:"star_vault",n:"Star Vault",p:250,c:"gifts",t:["all"]}];
    const QUESTS=[{id:"q_games_5",t:"Сыграть 5 раундов",r:15},{id:"q_case_1",t:"Открыть 1 кейс",r:20}];
    let S={g:"upgrade",cat:"gifts",tag:"all",cur:"stars",u:{balances:{rub:0,usd:0,gram:0,stars:0},inventory:[],stats:{best:0,turnover:0,games:0,wins:0},questsDone:[]}};
    const log=(id,t,c="")=>{const e=document.getElementById(id);e.className="log "+c;e.textContent=t};
    async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json","X-Telegram-Init-Data":initData},body:body?JSON.stringify(body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||r.status);return d}
    function tab(t){["games","cases","quests","bonuses","profile"].forEach(x=>document.getElementById("t-"+x).classList.toggle("hidden",x!==t));document.querySelectorAll(".nbtn").forEach(b=>b.classList.toggle("active",b.dataset.t===t));if(t==="cases")renderCases();if(t==="quests")renderQuests();if(t==="profile")renderProfile()}
    function selGame(id){S.g=id;const g=GAMES.find(x=>x.id===id)||GAMES[0];gTitle.textContent=g.n;gOpt.innerHTML=g.opts.map(([v,l])=>\`<option value="\${v}">\${l}</option>\`).join("")}
    function renderGames(){gamesGrid.innerHTML=GAMES.map(g=>\`<div class="gcard" onclick="selGame('\${g.id}')"><div class="row" style="justify-content:space-between"><span class="badge">● \${g.o} играют</span><span class="badge">\${g.t}</span></div><strong style="font-size:18px">\${g.n}</strong></div>\`).join("");selGame(S.g)}
    async function play(){const bet=Math.floor(Number(gBet.value));if(!bet||bet<1)return log("gLog","Ставка > 0","err");try{const d=await api("/api/play",{mode:S.g,bet,option:gOpt.value});applyU(d.user);log("gLog",\`\${d.win?"ПОБЕДА":"ПРОИГРЫШ"} | \${d.payout} ★ | Баланс: \${d.user.balances.stars} ★\`,d.win?"ok":"")}catch(e){log("gLog",e.message,"err")}}
    function setCat(c){S.cat=c;cGifts.className=c==="gifts"?"btn":"btn ghost";cSkins.className=c==="skins"?"btn":"btn ghost";renderCases()}
    document.querySelectorAll("#cTags .chip").forEach(b=>b.onclick=()=>{document.querySelectorAll("#cTags .chip").forEach(x=>x.classList.remove("active"));b.classList.add("active");S.tag=b.dataset.t;renderCases()});
    f
