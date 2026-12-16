// =====================================================================
// モック用の「にせサーバー」
//
// 本物のアプリでは、Node.js のサーバーが LNbits と Polar の LND に話しかけます。
// このモックでは、ブラウザの fetch を横取りして、/api/* の返事をここで作ります。
// 画面（index.html）は本物とほぼ同じコードのまま動きます。
//
// 本物との違い：
// - 抽選はブラウザの中でしています（本物はサーバー側。ブラウザだと金額を改ざんできるため）
// - LNbits も bob もいません。残高やログの値は、それらしく作ったものです
// - 状態はこのブラウザの localStorage に残ります
// =====================================================================
(() => {
  'use strict';

  const KEY = 'otoshidama-mock-state-v1';
  const PRIZES = [
    { sats: 100, weight: 55, tier: 'normal', label: 'ふつう' },
    { sats: 500, weight: 25, tier: 'good', label: '少し派手' },
    { sats: 1000, weight: 13, tier: 'rare', label: 'レア' },
    { sats: 3000, weight: 6, tier: 'super', label: '激レア' },
    { sats: 10000, weight: 1, tier: 'jackpot', label: '大当たり' },
  ];
  const BECH32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
  const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

  const fresh = () => ({
    envelopes: Array.from({ length: 9 }, () => ({ status: 'sealed' })),
    bobBalance: 25000,
    walletBalance: 200000,
  });
  let state;
  try {
    state = JSON.parse(localStorage.getItem(KEY)) || fresh();
  } catch {
    state = fresh();
  }
  const save = () => localStorage.setItem(KEY, JSON.stringify(state));

  const randInt = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const randStr = (chars, len) => Array.from({ length: len }, () => chars[randInt(chars.length)]).join('');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function draw() {
    let r = randInt(100);
    for (const p of PRIZES) {
      if (r < p.weight) return p;
      r -= p.weight;
    }
    return PRIZES[0];
  }

  function publicEnvelope(e, i) {
    const out = { index: i, status: e.status };
    if (e.status !== 'sealed') Object.assign(out, { sats: e.sats, tier: e.tier, label: e.label });
    if (e.status === 'opened') Object.assign(out, { lnurl: e.lnurl, qrSvg: window.DEMO_QR[i] });
    return out;
  }

  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  function parseIndex(body) {
    const i = Number(body && body.index);
    return Number.isInteger(i) && i >= 0 && i < 9 ? i : null;
  }

  // 受け取りの手順を、本物のサーバーと同じ形（1 行 1 JSON）で少しずつ流す
  function claimStream(i) {
    const enc = new TextEncoder();
    return new ReadableStream({
      async start(ctrl) {
        const send = (o) => ctrl.enqueue(enc.encode(JSON.stringify(o) + '\n'));
        const log = (step, text, extra = {}) => send({ type: 'log', step, text, ...extra });
        try {
          const e = state.envelopes[i];
          if (e.status === 'sealed') throw new Error('まだ開けていないポチ袋です');
          if (e.status === 'claimed') throw new Error('このポチ袋はもう受け取り済みです');
          const bobBefore = state.bobBalance;
          const walletBefore = state.walletBalance;
          const hash = e.hash;
          const k1 = randStr(ALNUM, 22);

          log(0, `bob のチャネル残高: ${bobBefore.toLocaleString()} sats ／ お年玉ウォレット: ${walletBefore.toLocaleString()} sats`);
          await sleep(300);
          log(1, `LNURL を bech32 から戻す → http://localhost:5001/withdraw/api/v1/lnurl/${hash}`);
          await sleep(500);
          log(1, `GET すると tag=withdrawRequest、maxWithdrawable=${e.sats * 1000} msat、k1=${k1.slice(0, 12)}…`, { ok: true });
          await sleep(600);
          log(2, `bob の LND に ${e.sats.toLocaleString()} sats の請求書を作らせる → lnbcrt${randStr(BECH32, 34)}…`, { ok: true });
          await sleep(600);
          log(3, `callback に k1 と請求書を送る → http://localhost:5001/withdraw/api/v1/lnurl/cb/${hash}?k1=…&pr=…`);
          await sleep(700);
          log(3, 'LNbits の返事: {"status":"OK"}', { ok: true });
          await sleep(400);
          log(4, 'LNbits が alice の LND から支払う…');
          await sleep(900);
          log(4, 'bob の請求書が SETTLED（支払い済み）になりました', { ok: true });

          state.bobBalance += e.sats;
          state.walletBalance -= e.sats;
          e.status = 'claimed';
          save();
          await sleep(200);
          log(5, `bob: ${bobBefore.toLocaleString()} → ${state.bobBalance.toLocaleString()} sats（+${e.sats.toLocaleString()}）`, { ok: true });
          log(5, `お年玉ウォレット: ${walletBefore.toLocaleString()} → ${state.walletBalance.toLocaleString()} sats（-${e.sats.toLocaleString()}）`, { ok: true });
          send({ type: 'done', sats: e.sats, bobBefore, bobAfter: state.bobBalance, walletBefore, walletAfter: state.walletBalance });
        } catch (err) {
          send({ type: 'error', text: err.message });
        }
        ctrl.close();
      },
    });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (url.origin !== location.origin || !/\/api\/[a-z]+$/.test(url.pathname)) return realFetch(input, init);
    const route = url.pathname.split('/').pop();
    const body = init.body ? JSON.parse(init.body) : null;
    await sleep(120); // 通信しているふり

    if (route === 'state') {
      return json({ envelopes: state.envelopes.map(publicEnvelope), bobBalance: state.bobBalance });
    }
    if (route === 'open') {
      const i = parseIndex(body);
      if (i == null) return json({ error: 'ポチ袋の番号が正しくありません' }, 400);
      const e = state.envelopes[i];
      if (e.status === 'sealed') {
        const p = draw();
        Object.assign(e, {
          status: 'opened', sats: p.sats, tier: p.tier, label: p.label,
          hash: randStr(ALNUM, 22),
          lnurl: ('lnurl1dp68gup69uhkcmmrv9kxsmmnwsar2vpsxyhhw6t5dpj8ycth9ashq6f0wccj7mrww4exct' + randStr(BECH32, 44)).toUpperCase(),
        });
        save();
      }
      return json(publicEnvelope(e, i));
    }
    if (route === 'claim') {
      const i = parseIndex(body);
      if (i == null) return json({ error: 'ポチ袋の番号が正しくありません' }, 400);
      return new Response(claimStream(i), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8' } });
    }
    if (route === 'reset') {
      // ウォレットが減りすぎたら、管理者が付与し直したことにする
      const keep = { bobBalance: state.bobBalance, walletBalance: state.walletBalance < 20000 ? 200000 : state.walletBalance };
      state = { ...fresh(), ...keep };
      save();
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  };
})();
