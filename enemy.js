// ===== 敵の見た目 =====
// ふだんは「ふわもこのかわいい子」、襲ってくるときは「大魔王」に変身します。
// ここは絵だけの処理です。当たり判定(30×30)は変わりません。

// だ円をぬる
function fillOval(cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// 点を順番につないで、中をぬる
function fillShape(points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const p of points) ctx.lineTo(p[0], p[1]);
  ctx.closePath();
  ctx.fill();
}

// ----- ふだんの姿: ピンクのふわもこうさぎ -----
// cx = 中心のx / bottom = 足もとのy / lookX = 目の向き
function drawCuteEnemy(cx, bottom, lookX) {
  const t = performance.now() / 1000;
  const bounce = Math.abs(Math.sin(t * 3)) * 2;   // ぴょこぴょこ動く
  const cy = bottom - 15 - bounce;

  // ながい耳
  for (const side of [-1, 1]) {
    const earX = cx + side * 7 + Math.sin(t * 3 + side) * 1.5;
    fillOval(earX, cy - 17, 5, 11, "#ffc4dc");
    fillOval(earX, cy - 16, 2.5, 7, "#ff8fbb");
  }

  // 足
  fillOval(cx - 8, bottom - 2, 6, 3, "#ff9cc4");
  fillOval(cx + 8, bottom - 2, 6, 3, "#ff9cc4");

  // まるい体(まわりに小さな丸をならべて、もこもこにする)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    fillOval(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12, 5, 5, "#ffd6e8");
  }
  fillOval(cx, cy, 14, 14, "#ffe4f0");

  // うるうるの大きな目(白い光を2つ入れる)
  for (const side of [-1, 1]) {
    const ex = cx + side * 6 + lookX;
    fillOval(ex, cy - 2, 4, 5, "#3a1c4a");
    fillOval(ex - 1.3, cy - 4, 1.8, 1.8, "#fff");
    fillOval(ex + 1.5, cy, 0.9, 0.9, "#fff");
  }

  // ほっぺ
  fillOval(cx - 10, cy + 5, 3.5, 2.2, "rgba(255,90,140,0.55)");
  fillOval(cx + 10, cy + 5, 3.5, 2.2, "rgba(255,90,140,0.55)");

  // ねこみたいな口(ω の形)
  ctx.strokeStyle = "#8a2a5a";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx - 2.2, cy + 4, 2.2, 0, Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + 2.2, cy + 4, 2.2, 0, Math.PI);
  ctx.stroke();
  ctx.lineWidth = 1;

  // 耳のリボン
  fillShape([[cx + 9, cy - 11], [cx + 3, cy - 15], [cx + 3, cy - 7]], "#ff4f7b");
  fillShape([[cx + 9, cy - 11], [cx + 15, cy - 15], [cx + 15, cy - 7]], "#ff4f7b");
  fillOval(cx + 9, cy - 11, 2.2, 2.2, "#ffd54f");
}

// ----- 襲ってくるときの姿: 世界一邪悪な大魔王 -----
// grow = 変身の進みぐあい(0〜1)
function drawEvilEnemy(cx, bottom, grow) {
  const t = performance.now() / 1000;
  const size = 1 + grow * 0.35;   // むくむく大きくなる

  ctx.save();
  // 足もとを中心にして大きくする
  ctx.translate(cx, bottom);
  ctx.scale(size, size);
  const cy = -17;

  // うしろで燃える黒むらさきのオーラ
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const flame = 24 + Math.sin(t * 14 + i * 2) * 5;
    fillShape([
      [Math.cos(a - 0.35) * 14, cy + Math.sin(a - 0.35) * 14],
      [Math.cos(a) * flame, cy + Math.sin(a) * flame - 4],
      [Math.cos(a + 0.35) * 14, cy + Math.sin(a + 0.35) * 14]
    ], "rgba(60,0,90,0.55)");
  }

  // コウモリのつばさ(バサバサ動く)
  const flap = Math.sin(t * 18) * 6;
  for (const side of [-1, 1]) {
    fillShape([
      [side * 11, cy - 4], [side * 34, cy - 18 + flap], [side * 29, cy - 5 + flap],
      [side * 33, cy + 3 + flap], [side * 23, cy + 1], [side * 24, cy + 10], [side * 11, cy + 7]
    ], "#1c0428");
  }

  // 大きく曲がったツノ
  for (const side of [-1, 1]) {
    fillShape([
      [side * 5, cy - 11], [side * 17, cy - 17], [side * 17, cy - 30],
      [side * 12, cy - 21], [side * 12, cy - 8]
    ], "#e8d8b0");
  }

  // 黒い体
  fillBall(0, cy, 15, "#6b2a8a", "#2e0a45", "#0c0014");

  // おでこの赤い宝石
  fillShape([[0, cy - 14], [3, cy - 10], [0, cy - 6], [-3, cy - 10]], "#ff1744");

  // まっ赤に光る、つりあがった目
  ctx.shadowColor = "#ff0000";
  ctx.shadowBlur = 10;
  for (const side of [-1, 1]) {
    fillShape([
      [side * 2, cy - 1], [side * 12, cy - 8], [side * 11, cy - 1], [side * 6, cy + 2]
    ], "#ff2a2a");
    fillOval(side * 7, cy - 2, 1, 2.5, "#fff000");
  }
  ctx.shadowBlur = 0;

  // ニヤ〜ッと笑うギザギザの大きな口
  fillShape([
    [-12, cy + 3], [-6, cy + 6], [0, cy + 5], [6, cy + 6], [12, cy + 3],
    [8, cy + 11], [0, cy + 14], [-8, cy + 11]
  ], "#ff3d00");
  for (let x = -8; x <= 4; x += 4) {
    fillShape([[x, cy + 6], [x + 2, cy + 9.5], [x + 4, cy + 6]], "#fff");
    fillShape([[x, cy + 12], [x + 2, cy + 9], [x + 4, cy + 12]], "#fff");
  }

  ctx.restore();
}
