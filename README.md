# ⚡ Lightning お年玉の部屋（デモ版）

LNbits の LNURL-withdraw で sats を配る「お年玉アプリ」の、見た目と動きを確かめるためのモックです。
HTML・CSS・JavaScript だけで動き、サーバーはいりません。

![ポチ袋の一覧](docs/01-pochibukuro.png)

## 遊び方

1. ポチ袋を 1 つ選ぶ
2. 5 回クリックすると開いて、金額が決まる
3. 「Polar の bob で受け取る」を押すと、受け取りの手順がログに流れる

| 金額 | 確率 | 演出 |
|---|---|---|
| 100 sats | 55% | ふつう |
| 500 sats | 25% | 少し派手 |
| 1,000 sats | 13% | レア |
| 3,000 sats | 6% | 激レア |
| 10,000 sats | 1% | 大当たり |

![大当たり](docs/06-ooatari.png)

## 本物のアプリとの違い

本物のアプリは、Node.js のサーバーが LNbits（資金の出どころは Polar の alice）と bob の LND に話しかけて、実際に LNURL-withdraw で支払います。
このモックでは [mock-server.js](mock-server.js) がブラウザの `fetch` を横取りして、`/api/*` の返事を作ります。画面の [index.html](index.html) は本物とほぼ同じです。

- **抽選はブラウザの中でしています。** 本物ではサーバー側でします（ブラウザだと金額を改ざんできるため）。
- **LNbits も bob もいません。** ログの URL・請求書・残高は、それらしく作った値です。
- **QR はデモ用です。** 読むと「デモです」という文が出るだけで、送金はできません。
- **状態はこのブラウザの localStorage に残ります。** 消すと最初からになります。

![受け取りのログ](docs/05-uketori.png)

## 手元で開く

`fetch` を使うので、ファイルを直接開くのではなく、簡単なサーバー越しに開いてください。

```bash
python3 -m http.server 8000
```

http://localhost:8000 を開きます。

## 使っているもの

- フォント：[DotGothic16](https://github.com/fontworks-fonts/DotGothic16)（SIL Open Font License 1.1。[fonts/dotgothic16/LICENSE](fonts/dotgothic16/LICENSE)）
- 画像と効果音は、すべてコードで作っています（CSS・canvas・Web Audio API の矩形波）。
