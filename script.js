// ===== だまされアクション =====
// 「初見殺し」のワナがいっぱいのアクションゲーム。
// 死んで覚えて、ゴールを目指そう!

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

// ----- 定数 -----
const GROUND_Y = 300;      // 地面の上の高さ
const TILE = 40;           // 地面1マスの横幅
const GRAVITY = 0.55;
const MOVE_SPEED = 3.2;
const JUMP_POWER = 11;
let worldWidth = 2200;   // いまのステージの長さ
const LAST_STAGE = 2;    // ステージの数

// ----- ゲームの状態 -----
let player;
let solids;      // 乗ったり、ぶつかったりする足場やブロック
let hazards;     // あたると死ぬもの(トゲ・敵)
let flags;       // ゴール(本物とにせもの)
let cameraX = 0;
let deathCount = 0;
let currentStage = 1;   // いま遊んでいるステージ(1 or 2)
let state = "playing";   // playing / dead / stageClear / clear
let stateTimer = 0;
let deathMessage = "";

// 死んだときのメッセージ
const messages = [
  "ざんねん!", "まだまだ!", "どんまい!", "あれれ?",
  "それはワナだ!", "うたがうことも大事!", "もういっかい!"
];

// ----- キー入力 -----
const keys = { left: false, right: false, jump: false };

window.addEventListener("keydown", function (e) {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(e.key)) {
    e.preventDefault();
  }
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = true;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = true;
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === " ") keys.jump = true;

  // やられたあと(少し待ってから)キーを押すとリトライ
  retryIfNeeded();
});

window.addEventListener("keyup", function (e) {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === " ") keys.jump = false;
});

// タッチボタンの設定
function setupTouchButton(id, keyName) {
  const button = document.getElementById(id);
  const press = function (e) {
    e.preventDefault();
    keys[keyName] = true;
    button.classList.add("pressed");
    retryIfNeeded();
  };
  const release = function (e) {
    e.preventDefault();
    keys[keyName] = false;
    button.classList.remove("pressed");
  };
  button.addEventListener("touchstart", press);
  button.addEventListener("touchend", release);
  button.addEventListener("touchcancel", release);
  // ボタンを長押ししたときの長押しメニューを出さない
  button.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  button.addEventListener("mousedown", press);
  button.addEventListener("mouseup", release);
  button.addEventListener("mouseleave", release);
}

// 丸いスティック: つまみを左右にたおすと、その方向にうごく
const stick = document.getElementById("stick");
const stickKnob = document.getElementById("stickKnob");
const STICK_MAX = 58;        // つまみが動ける半径(px)
const STICK_DEAD_ZONE = 20;  // これより小さいたおし方は「うごかない」あつかい

function moveStick(e) {
  const rect = stick.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  let dx = e.clientX - centerX;
  let dy = e.clientY - centerY;

  // つまみが外にはみ出さないよう、半径でおさえる
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (distance > STICK_MAX) {
    dx = dx / distance * STICK_MAX;
    dy = dy / distance * STICK_MAX;
  }
  stickKnob.style.transform = "translate(" + dx + "px," + dy + "px)";

  // 左右にたおした方向をキー入力として扱う
  keys.left = dx < -STICK_DEAD_ZONE;
  keys.right = dx > STICK_DEAD_ZONE;

  // やられたあとにスティックを触ったらリトライ
  retryIfNeeded();
}

function releaseStick() {
  stickKnob.style.transform = "translate(0px,0px)";
  keys.left = false;
  keys.right = false;
}

stick.addEventListener("pointerdown", function (e) {
  e.preventDefault();
  stick.setPointerCapture(e.pointerId);
  moveStick(e);
});
stick.addEventListener("pointermove", function (e) {
  if (stick.hasPointerCapture(e.pointerId)) moveStick(e);
});
stick.addEventListener("pointerup", releaseStick);
stick.addEventListener("pointercancel", releaseStick);
stick.addEventListener("contextmenu", function (e) { e.preventDefault(); });
setupTouchButton("btnJump", "jump");

// ----- ステージを作る -----

// 地面を1マスずつ作る(あとで消したり落としたりできるように)
// options: vanishAt = プレイヤーがこのxを超えると消える
//          crumble  = 乗ると少しして落ちる
function addGround(fromX, toX, options) {
  for (let x = fromX; x < toX; x += TILE) {
    solids.push({
      x: x, y: GROUND_Y, w: TILE, h: 60,
      kind: "ground",
      visible: true,
      vanishAt: options && options.vanishAt ? options.vanishAt : null,
      crumble: options && options.crumble ? true : false,
      crumbleTime: options && options.crumbleTime ? options.crumbleTime : 12,
      timer: 0,
      falling: false,
      vy: 0,
      gone: false
    });
  }
}

// 見えないブロック(ぶつかると姿をあらわす)
function addHiddenBlock(x, y, w, h) {
  solids.push({
    x: x, y: y, w: w, h: h,
    kind: "hidden", visible: false,
    vanishAt: null, crumble: false, timer: 0,
    falling: false, vy: 0, gone: false
  });
}

// 上から落ちてくるトゲ(プレイヤーが近づくと落ちる)
// speed = 落ちる速さ(大きいほどはやい)
function addFallingSpike(x, triggerDistance, speed) {
  hazards.push({
    kind: "spike", x: x, y: -50, w: 30, h: 30,
    vx: 0, vy: 0, active: false, triggerDistance: triggerDistance,
    speed: speed || 11
  });
}

// 近づくと急に走ってくる敵
// speed = 走る速さ
function addSneakyEnemy(x, triggerDistance, speed) {
  hazards.push({
    kind: "enemy", x: x, y: GROUND_Y - 30, w: 30, h: 30,
    vx: 0, vy: 0, active: false, triggerDistance: triggerDistance,
    speed: speed || 6
  });
}

// 通りすぎたあとに、うしろから追いかけてくる敵
// afterX = プレイヤーがこの場所を超えると走りだす / disappearX = ここまで来たら消える
function addChaserEnemy(x, afterX, speed, disappearX) {
  hazards.push({
    kind: "enemy", x: x, y: GROUND_Y - 30, w: 30, h: 30,
    vx: 0, vy: 0, active: false, triggerDistance: 0,
    afterX: afterX, speed: -speed, disappearX: disappearX, gone: false
  });
}

// 見た目はふつうのハテナブロック。下からたたくと、上からトゲが落ちてくる
function addTrapBlock(x, y) {
  solids.push({
    x: x, y: y, w: 40, h: 40,
    kind: "trap", visible: true, used: false,
    vanishAt: null, crumble: false, timer: 0,
    falling: false, vy: 0, gone: false
  });
}

// いまのステージを作る
function buildLevel() {
  solids = [];
  hazards = [];
  flags = [];
  if (currentStage === 1) buildStage1();
  else buildStage2();
}

// ===== ステージ1: ふつうの草原 =====
function buildStage1() {
  worldWidth = 2200;

  // ---- エリア1: 最初の道 ----
  addGround(0, 520);
  addFallingSpike(380, 70);      // トゲが上から落ちてくる

  // ---- エリア2: 穴(かくれブロックあり) ----
  addGround(600, 760);
  addHiddenBlock(545, 190, 40, 40);   // 穴の上のジャンプをじゃまする

  // ---- エリア3: くずれる床 ----
  addGround(760, 840, { crumble: true });
  addGround(840, 1000);
  addSneakyEnemy(940, 170);        // かわいい顔で突進してくる

  // ---- エリア4: 消える地面 ----
  addGround(1000, 1080);
  addGround(1080, 1200, { vanishAt: 1110 });
  addGround(1240, 1560);

  // にせものゴール(さわるとアウト)
  flags.push({ x: 1420, y: GROUND_Y - 80, w: 30, h: 80, fake: true });

  // ---- エリア5: ラストスパート ----
  addFallingSpike(1620, 80);
  addFallingSpike(1670, 80);
  addGround(1560, 1900);
  addGround(1900, 2100, { vanishAt: 1960 });

  // ほんもののゴール
  flags.push({ x: 2090, y: GROUND_Y - 80, w: 30, h: 80, fake: false });
}

// ===== ステージ2: 地獄ステージ(さっきよりひどい!) =====
function buildStage2() {
  worldWidth = 2300;

  // ---- エリア1: はやすぎるトゲ ----
  addGround(0, 360);
  addFallingSpike(250, 90, 14);        // 急いで走ると間にあわない

  // ---- エリア2: かくれブロックつきの穴 ----
  addHiddenBlock(385, 190, 40, 40);

  // ---- エリア3: 着地した瞬間に消える地面 ----
  addGround(440, 520, { vanishAt: 480 });

  // ---- エリア4: 追いかけてくる敵 ----
  addGround(520, 1260);
  addChaserEnemy(640, 700, 5.5, 760);  // 通りすぎるとうしろから来る

  // ---- エリア5: 連続トゲ ----
  addFallingSpike(820, 80, 13);
  addFallingSpike(880, 80, 13);
  addFallingSpike(940, 80, 13);

  // ---- エリア6: おいしそうなハテナブロック ----
  addTrapBlock(1060, 190);

  // にせものゴール1(さわるとアウト)
  flags.push({ x: 1190, y: GROUND_Y - 80, w: 30, h: 80, fake: true });

  // ---- エリア7: 走りつづけないと落ちる床 ----
  addGround(1340, 1640, { crumble: true, crumbleTime: 9 });

  // ---- エリア8: 前から突進してくる敵とトゲ ----
  addGround(1640, 1800);
  addFallingSpike(1690, 70, 14);
  addSneakyEnemy(1760, 240, 9);

  // ---- エリア9: 消える地面 ----
  addGround(1800, 1900, { vanishAt: 1840 });
  addGround(1900, 2200);

  // にせものゴール2
  flags.push({ x: 1990, y: GROUND_Y - 80, w: 30, h: 80, fake: true });

  // 見えない壁(ふわふわ浮かないと越えられない)
  addHiddenBlock(2080, 210, 40, 90);

  // ほんもののゴール
  flags.push({ x: 2160, y: GROUND_Y - 80, w: 30, h: 80, fake: false });
}

function resetGame() {
  player = {
    x: 60, y: GROUND_Y - 30, w: 28, h: 30,
    vx: 0, vy: 0, onGround: false,
    floatTime: 80, floating: false
  };
  cameraX = 0;
  state = "playing";
  stateTimer = 0;
  buildLevel();
}

// やられた/クリアしたあと(少し待ってから)キーを押すとリトライ
function retryIfNeeded() {
  if (stateTimer <= 40) return;
  if (state === "dead") {
    // やられたら、いまのステージの最初から
    resetGame();
  } else if (state === "clear") {
    // ワールドクリア後は、ステージ1からもういちど
    currentStage = 1;
    deathCount = 0;
    resetGame();
  }
}

// ----- 判定用の便利関数 -----

// 2つの四角が重なっているか
function isOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
         a.y < b.y + b.h && a.y + a.h > b.y;
}

// 足場として使えるか(消えた・落ちている途中のものは使えない)
function isSolid(s) {
  return !s.gone && !s.falling;
}

// やられたとき
function killPlayer(reason) {
  if (state !== "playing") return;
  state = "dead";
  stateTimer = 0;
  deathCount++;
  deathMessage = reason || messages[Math.floor(Math.random() * messages.length)];
  player.vx = 0;
  player.vy = -9;   // ぴょーんと上に飛んでから落ちる
}

// ----- 毎フレームの更新 -----

function update() {
  stateTimer++;

  if (state === "dead") {
    // やられ演出: 上に飛んで落ちていく
    player.vy += GRAVITY;
    player.y += player.vy;
    return;
  }
  if (state === "clear") return;
  if (state === "stageClear") {
    // 少し待ってから次のステージへ
    if (stateTimer > 110) {
      currentStage++;
      resetGame();
    }
    return;
  }

  // --- 横の移動 ---
  player.vx = 0;
  if (keys.left) player.vx = -MOVE_SPEED;
  if (keys.right) player.vx = MOVE_SPEED;

  player.x += player.vx;
  if (player.x < 0) player.x = 0;

  // 横にぶつかったら止まる
  for (const s of solids) {
    if (!isSolid(s) || !isOverlap(player, s)) continue;
    if (player.vx > 0) player.x = s.x - player.w;
    else if (player.vx < 0) player.x = s.x + s.w;
    if (s.kind === "hidden") s.visible = true;
  }

  // --- ジャンプと落下 ---
  if (keys.jump && player.onGround) {
    player.vy = -JUMP_POWER;
    player.onGround = false;
  }
  player.vy += GRAVITY;

  // 空中でジャンプキーをおしつづけると、ふくらんでふわふわ浮かぶ(時間制限あり)
  player.floating = false;
  if (!player.onGround && keys.jump && player.vy > 0 && player.floatTime > 0) {
    player.vy = 0.8;
    player.floatTime--;
    player.floating = true;
  }
  if (player.onGround) player.floatTime = 80;

  player.y += player.vy;
  player.onGround = false;

  for (const s of solids) {
    if (!isSolid(s) || !isOverlap(player, s)) continue;
    if (player.vy > 0) {
      // 上から乗った
      player.y = s.y - player.h;
      player.vy = 0;
      player.onGround = true;
      // くずれる床は、乗るとカウント開始
      if (s.crumble && s.timer === 0) s.timer = 1;
    } else if (player.vy < 0) {
      // 下から頭をぶつけた
      player.y = s.y + s.h;
      player.vy = 0;
      if (s.kind === "hidden") s.visible = true;
      // ワナのハテナブロック: たたいたらトゲが落ちてくる
      if (s.kind === "trap" && !s.used) {
        s.used = true;
        hazards.push({
          kind: "spike", x: s.x + 5, y: s.y + s.h - 2, w: 30, h: 30,
          vx: 0, vy: 12, active: true, triggerDistance: 0, speed: 12
        });
      }
    }
  }

  // 穴に落ちた
  if (player.y > 420) killPlayer("おちた!");

  // --- 足場のしかけ ---
  for (const s of solids) {
    // 消える地面
    if (s.vanishAt !== null && player.x > s.vanishAt) s.gone = true;

    // くずれる床
    if (s.timer > 0) {
      s.timer++;
      if (s.timer > s.crumbleTime) s.falling = true;
    }
    if (s.falling) {
      s.vy += 0.8;
      s.y += s.vy;
    }
  }

  // --- トゲ・敵のしかけ ---
  for (const h of hazards) {
    if (h.gone) continue;
    const distance = h.x - player.x;

    if (h.afterX !== undefined) {
      // 通りすぎたあとに追いかけてくる敵
      if (!h.active && player.x > h.afterX) {
        h.active = true;
        h.vx = -h.speed;   // 右(プレイヤーのほう)へ走る
      }
    } else if (!h.active && distance < h.triggerDistance && distance > -40) {
      h.active = true;
      if (h.kind === "spike") h.vy = h.speed;
      if (h.kind === "enemy") h.vx = -h.speed;
    }
    h.x += h.vx;

    // 追いかけ敵は、決まった場所まで来たら消える
    if (h.disappearX !== undefined && h.x > h.disappearX) {
      h.gone = true;
      continue;
    }
    h.y += h.vy;

    // 落ちたトゲが地面に刺さったら止まる
    if (h.kind === "spike" && h.y + h.h >= GROUND_Y) {
      h.y = GROUND_Y - h.h;
      h.vy = 0;
    }

    if (isOverlap(player, h)) killPlayer();
  }

  // --- ゴール ---
  for (const f of flags) {
    if (!isOverlap(player, f)) continue;
    if (f.fake) {
      killPlayer("にせものでした!");
    } else {
      stateTimer = 0;
      // 最後のステージならワールドクリア、そうでなければ次のステージへ
      state = currentStage >= LAST_STAGE ? "clear" : "stageClear";
    }
  }

  // --- カメラ ---
  cameraX = player.x - 200;
  if (cameraX < 0) cameraX = 0;
  if (cameraX > worldWidth - canvas.width) cameraX = worldWidth - canvas.width;
}

// ----- 描画 -----

// 向いている方向(1=右, -1=左)
let playerFacing = 1;

// 丸い体をグラデーションでぬる
function fillBall(cx, cy, r, lightColor, baseColor, darkColor) {
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, lightColor);
  g.addColorStop(0.6, baseColor);
  g.addColorStop(1, darkColor);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawPlayer() {
  if (player.vx > 0) playerFacing = 1;
  if (player.vx < 0) playerFacing = -1;
  const dir = playerFacing;
  const t = performance.now() / 1000;

  const walking = player.onGround && player.vx !== 0 && state === "playing";
  const swing = walking ? Math.sin(t * 16) : 0;        // 歩くときのゆれ(-1〜1)
  const bob = walking ? Math.abs(Math.sin(t * 16)) * 1.5 : 0;   // 歩くときの上下

  const cx = player.x - cameraX + player.w / 2;
  const top = player.y - bob;          // からだの上のはしの高さ
  const headY = top + 11;              // 頭の中心
  const skin = "#ffd9b8";

  // 地面に落ちるかげ
  if (player.onGround) {
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y + 2, 12, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // ふわふわ中は小さなかさをさす
  if (player.floating) {
    const umbrellaY = top - 14;
    ctx.fillStyle = "#6a4a2a";
    ctx.fillRect(cx - 1, umbrellaY, 2, 22);
    const cloth = ctx.createLinearGradient(0, umbrellaY - 14, 0, umbrellaY + 4);
    cloth.addColorStop(0, "#ff7a7a");
    cloth.addColorStop(1, "#d93b4b");
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.ellipse(cx, umbrellaY, 24, 14, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // かさの白い模様
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(cx, umbrellaY - 4, 6, 10, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }

  // あし(はだ色)と くつ
  const legSwing = player.onGround ? swing * 4 : 0;
  const legLift = player.onGround ? 0 : -2;
  for (const side of [-1, 1]) {
    const lx = cx + side * 5 + (side === 1 ? legSwing : -legSwing);
    ctx.fillStyle = skin;
    ctx.fillRect(lx - 2, top + 24, 4, 4 + legLift);
    // くつ(赤と白)
    ctx.fillStyle = "#e8394a";
    ctx.beginPath();
    ctx.ellipse(lx + dir * 1.5, top + 29 + legLift, 5.5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillRect(lx - 4, top + 30 + legLift, 9, 1.5);
  }

  // 半ズボン(青)
  ctx.fillStyle = "#3b6fd8";
  ctx.beginPath();
  ctx.roundRect(cx - 8.5, top + 21, 17, 6, 2);
  ctx.fill();

  // うで(うしろ側)
  const armSwing = player.floating ? -6 : (player.onGround ? swing * 4 : -4);
  ctx.strokeStyle = skin;
  ctx.lineCap = "round";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - dir * 7, top + 21);
  ctx.lineTo(cx - dir * 9, top + 27 + armSwing * -0.5);
  ctx.stroke();

  // Tシャツ(黄色のグラデーション)
  const shirt = ctx.createLinearGradient(0, top + 17, 0, top + 25);
  shirt.addColorStop(0, "#ffe24a");
  shirt.addColorStop(1, "#f2b91a");
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.roundRect(cx - 9, top + 18, 18, 8, 3);
  ctx.fill();
  // シャツのマーク(赤い星)
  ctx.fillStyle = "#e8394a";
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 3 : 1.3;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(cx + Math.cos(a) * r, top + 22.5 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();

  // うで(手前側)
  ctx.strokeStyle = skin;
  ctx.beginPath();
  ctx.moveTo(cx + dir * 7, top + 21);
  ctx.lineTo(cx + dir * 9, top + 27 + armSwing * 0.5);
  ctx.stroke();
  ctx.lineCap = "butt";
  ctx.lineWidth = 1;

  // 頭(はだ色のグラデーション)
  const head = ctx.createRadialGradient(cx - 4, headY - 4, 2, cx, headY, 13);
  head.addColorStop(0, "#fff0e0");
  head.addColorStop(1, skin);
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(cx, headY, 12, 0, Math.PI * 2);
  ctx.fill();

  // 耳
  ctx.fillStyle = "#ffcaa0";
  ctx.beginPath();
  ctx.arc(cx - 12, headY + 1, 2.5, 0, Math.PI * 2);
  ctx.arc(cx + 12, headY + 1, 2.5, 0, Math.PI * 2);
  ctx.fill();

  // かみの毛(茶色。ふわふわ中は上になびく)
  const hair = ctx.createLinearGradient(0, headY - 14, 0, headY);
  hair.addColorStop(0, "#7a4a22");
  hair.addColorStop(1, "#4e2c10");
  ctx.fillStyle = hair;
  ctx.beginPath();
  ctx.arc(cx, headY, 12.5, Math.PI * 1.02, Math.PI * 1.98);
  // まえがみ(ギザギザ)
  ctx.lineTo(cx + 12, headY - 3);
  ctx.lineTo(cx + 8, headY - 7);
  ctx.lineTo(cx + 5, headY - 3);
  ctx.lineTo(cx + 1, headY - 8);
  ctx.lineTo(cx - 3, headY - 3);
  ctx.lineTo(cx - 7, headY - 7);
  ctx.lineTo(cx - 10, headY - 3);
  ctx.lineTo(cx - 12, headY - 3);
  ctx.closePath();
  ctx.fill();
  // あほ毛
  ctx.strokeStyle = "#4e2c10";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx + dir * 2, headY - 12);
  ctx.quadraticCurveTo(cx + dir * 5, headY - 20 + Math.sin(t * 6) * 1.5, cx + dir * 10, headY - 16);
  ctx.stroke();
  ctx.lineWidth = 1;
  // かみのつや
  ctx.fillStyle = "rgba(255,220,170,0.35)";
  ctx.beginPath();
  ctx.ellipse(cx - 4, headY - 9, 4, 1.6, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // 顔は進む方向に少しよせる
  const faceX = cx + dir * 2;

  // ほっぺ
  ctx.fillStyle = "rgba(255,120,120,0.45)";
  ctx.beginPath();
  ctx.ellipse(faceX - 7, headY + 5, 3, 2, 0, 0, Math.PI * 2);
  ctx.ellipse(faceX + 7, headY + 5, 3, 2, 0, 0, Math.PI * 2);
  ctx.fill();

  if (state === "dead") {
    // やられ顔(ぐるぐる目)
    ctx.strokeStyle = "#333";
    ctx.lineWidth = 1.5;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      for (let a = 0; a < 12; a += 0.4) {
        const r = a * 0.4;
        const px = faceX + side * 5 + Math.cos(a) * r;
        const py = headY - 1 + Math.sin(a) * r;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(faceX, headY + 7, 2.5, 3, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    drawDeathStars(cx, headY);
    return;
  }

  // 目(大きくてキラキラ。ときどきまばたき)
  const blink = (t % 3.5) < 0.12;
  for (const side of [-1, 1]) {
    const ex = faceX + side * 5;
    const ey = headY;
    if (blink) {
      ctx.strokeStyle = "#2a1a10";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ex - 2.5, ey);
      ctx.lineTo(ex + 2.5, ey);
      ctx.stroke();
      ctx.lineWidth = 1;
    } else {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.ellipse(ex, ey, 3.6, 4.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#3a2312";
      ctx.beginPath();
      ctx.ellipse(ex + dir * 0.8, ey + 0.5, 2.7, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(ex + dir * 0.8 - 0.8, ey - 1.5, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // まゆ毛
  ctx.strokeStyle = "#4e2c10";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(faceX - 8, headY - 6); ctx.lineTo(faceX - 3, headY - 6.5);
  ctx.moveTo(faceX + 3, headY - 6.5); ctx.lineTo(faceX + 8, headY - 6);
  ctx.stroke();
  ctx.lineWidth = 1;

  // くち(ジャンプ中・ふわふわ中は「わー!」と開く)
  if (!player.onGround) {
    ctx.fillStyle = "#c2354a";
    ctx.beginPath();
    ctx.ellipse(faceX, headY + 7, 2.6, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = "#a02a3c";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(faceX, headY + 5, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.lineWidth = 1;
  }
}

// やられたときの演出: 星がパーッと広がる(おとぎばなし風でやさしい表現)
function drawDeathStars(cx, cy) {
  const count = 8;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + stateTimer * 0.03;
    const distance = Math.min(stateTimer, 40) * 1.2 + 10;
    const sx = cx + Math.cos(angle) * distance;
    const sy = cy + Math.sin(angle) * distance * 0.7;
    const alpha = Math.max(0, 1 - stateTimer / 70);
    ctx.fillStyle = (i % 2 === 0 ? "rgba(255,225,70," : "rgba(255,255,255,") + alpha + ")";
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const r = k % 2 === 0 ? 5 : 2;
      const a = -Math.PI / 2 + (k * Math.PI) / 5 + stateTimer * 0.1;
      ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
  }
}

// 場所ごとに同じ「ランダムっぽい数」を返す(石や草の位置を固定するため)
function pseudoRandom(seed) {
  const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// 地面1マスを描く
function drawGroundTile(x, y, w, h, seed) {
  // 土(上が明るく、下ほど暗いグラデーション)
  const dirt = ctx.createLinearGradient(0, y, 0, y + h);
  dirt.addColorStop(0, "#a8713f");
  dirt.addColorStop(1, "#5a361a");
  ctx.fillStyle = dirt;
  ctx.fillRect(x, y, w, h);

  // 土のつぶつぶ(小さな石)
  for (let i = 0; i < 5; i++) {
    const px = x + 4 + pseudoRandom(seed + i) * (w - 8);
    const py = y + 18 + pseudoRandom(seed + i + 50) * (h - 24);
    const size = 2 + pseudoRandom(seed + i + 100) * 3;
    ctx.fillStyle = "rgba(60,32,12,0.45)";
    ctx.beginPath();
    ctx.ellipse(px, py, size + 1, size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(220,170,120,0.35)";
    ctx.beginPath();
    ctx.ellipse(px - 0.7, py - 0.7, size * 0.5, size * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 草(上の緑の部分)
  const grass = ctx.createLinearGradient(0, y, 0, y + 14);
  grass.addColorStop(0, "#7ee05a");
  grass.addColorStop(1, "#3c9a2e");
  ctx.fillStyle = grass;
  ctx.fillRect(x, y, w, 11);

  // 草のしずく形のふち(つなぎ目なくならぶ)
  ctx.fillStyle = "#3c9a2e";
  for (let i = 0; i < 4; i++) {
    const gx = x + i * (w / 4);
    const drop = 4 + pseudoRandom(seed * 3 + i) * 5;
    ctx.beginPath();
    ctx.moveTo(gx, y + 10);
    ctx.quadraticCurveTo(gx + w / 8, y + 11 + drop, gx + w / 4, y + 10);
    ctx.fill();
  }

  // 草の上のハイライト
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(x, y, w, 2);

  // 草のまっすぐな葉っぱ
  ctx.strokeStyle = "#a6f07a";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    const bx = x + 6 + pseudoRandom(seed + i * 7) * (w - 12);
    ctx.moveTo(bx, y + 4);
    ctx.lineTo(bx + 1, y - 3);
  }
  ctx.stroke();
  ctx.lineWidth = 1;
}

// ハテナブロックを描く
function drawQuestionBlock(x, y, w, h) {
  // ふわっと光るかげ
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.fillRect(x + 2, y + 3, w, h);

  // 本体(金色グラデーション)
  const body = ctx.createLinearGradient(0, y, 0, y + h);
  body.addColorStop(0, "#ffe27a");
  body.addColorStop(0.5, "#f4b72c");
  body.addColorStop(1, "#c97f12");
  ctx.fillStyle = body;
  ctx.fillRect(x, y, w, h);

  // ふちのハイライトとかげ(立体感)
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillRect(x, y, w, 3);
  ctx.fillRect(x, y, 3, h);
  ctx.fillStyle = "rgba(90,45,0,0.45)";
  ctx.fillRect(x, y + h - 3, w, 3);
  ctx.fillRect(x + w - 3, y, 3, h);

  // 外わく
  ctx.strokeStyle = "#6b3d06";
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.lineWidth = 1;

  // 四すみのリベット(ビス)
  ctx.fillStyle = "#7a4a0a";
  const rivets = [[6, 6], [w - 6, 6], [6, h - 6], [w - 6, h - 6]];
  for (const r of rivets) {
    ctx.beginPath();
    ctx.arc(x + r[0], y + r[1], 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 「?」(かげ付きの大きな文字)
  ctx.textAlign = "center";
  ctx.font = "bold " + Math.floor(h * 0.6) + "px sans-serif";
  ctx.fillStyle = "#7a4a0a";
  ctx.fillText("?", x + w / 2 + 1.5, y + h * 0.72 + 1.5);
  ctx.fillStyle = "#fff6d0";
  ctx.fillText("?", x + w / 2, y + h * 0.72);
  ctx.textAlign = "left";
}

function drawSolids() {
  for (const s of solids) {
    if (s.gone) continue;
    if (!s.visible) continue;
    const x = s.x - cameraX;
    if (s.kind === "ground") {
      if (currentStage === 2) drawHellTile(x, s.y, s.w, s.h, Math.floor(s.x / TILE) + 1);
      else drawGroundTile(x, s.y, s.w, s.h, Math.floor(s.x / TILE) + 1);
    } else {
      // あらわれたブロック
      drawQuestionBlock(x, s.y, s.w, s.h);
    }
  }
}

function drawHazards() {
  for (const h of hazards) {
    if (h.gone) continue;
    const x = h.x - cameraX;
    if (h.kind === "spike") {
      drawSpike(x, h.y, h.w, h.h, h.vy > 0 || !h.active);
    } else {
      // 敵(ふだんはニコニコ、近づくとおこって突進)
      const ecx = x + 15;
      const ecy = h.y + 15;
      const et = performance.now() / 1000;
      const angry = h.active;

      // かげ
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.beginPath();
      ctx.ellipse(ecx, GROUND_Y + 2, 14, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // あし(走ると交互に動く)
      const legSwing = angry ? Math.sin(et * 30) * 4 : 0;
      ctx.fillStyle = "#4b1d8a";
      ctx.beginPath();
      ctx.ellipse(ecx - 8 + legSwing, h.y + 29, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.ellipse(ecx + 8 - legSwing, h.y + 29, 6, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // 頭のトゲ(おこるとトゲが出る)
      if (angry) {
        ctx.fillStyle = "#ffd54f";
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(ecx + i * 6 - 3, h.y + 3);
          ctx.lineTo(ecx + i * 6, h.y - 6 + Math.abs(i));
          ctx.lineTo(ecx + i * 6 + 3, h.y + 3);
          ctx.fill();
        }
      } else {
        // ふだんは小さなアホ毛
        ctx.strokeStyle = "#7b3fd0";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ecx, h.y + 1);
        ctx.quadraticCurveTo(ecx + 4, h.y - 7, ecx + 8, h.y - 3);
        ctx.stroke();
      }

      // からだ
      fillBall(ecx, ecy, 15, angry ? "#e0a0ff" : "#e8c8ff", angry ? "#9a3fe0" : "#b784f5", angry ? "#5a1a9e" : "#7e4cc7");

      // 目(ふだんはプレイヤーのほうを見る)
      const lookX = Math.max(-1.5, Math.min(1.5, (player.x - h.x) / 60));
      for (const side of [-1, 1]) {
        const ex = ecx + side * 6;
        const ey = ecy - 3;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.ellipse(ex, ey, 4.2, angry ? 4 : 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = angry ? "#d00000" : "#111";
        ctx.beginPath();
        ctx.arc(ex + lookX, ey + 0.5, angry ? 2.2 : 2.6, 0, Math.PI * 2);
        ctx.fill();
        if (!angry) {
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(ex + lookX - 0.8, ey - 0.8, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (angry) {
        // おこったまゆ毛
        ctx.strokeStyle = "#1a0033";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ecx - 11, ecy - 11); ctx.lineTo(ecx - 2, ecy - 6);
        ctx.moveTo(ecx + 11, ecy - 11); ctx.lineTo(ecx + 2, ecy - 6);
        ctx.stroke();
        // 大きな口とキバ
        ctx.fillStyle = "#3a0010";
        ctx.beginPath();
        ctx.ellipse(ecx, ecy + 8, 7, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.moveTo(ecx - 5, ecy + 5); ctx.lineTo(ecx - 3, ecy + 10); ctx.lineTo(ecx - 1, ecy + 5);
        ctx.moveTo(ecx + 1, ecy + 5); ctx.lineTo(ecx + 3, ecy + 10); ctx.lineTo(ecx + 5, ecy + 5);
        ctx.fill();
      } else {
        // ニコニコ口とほっぺ
        ctx.strokeStyle = "#2a0a4a";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(ecx, ecy + 4, 5, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,120,170,0.5)";
        ctx.beginPath();
        ctx.ellipse(ecx - 11, ecy + 4, 3, 2, 0, 0, Math.PI * 2);
        ctx.ellipse(ecx + 11, ecy + 4, 3, 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

// トゲを描く(落ちている間は下向き、刺さったあとは上向き)
function drawSpike(x, y, w, h, pointsDown) {
  const tipY = pointsDown ? y + h : y;
  const baseY = pointsDown ? y : y + h;

  // 金属のグラデーション
  const metal = ctx.createLinearGradient(x, 0, x + w, 0);
  metal.addColorStop(0, "#6f7a88");
  metal.addColorStop(0.45, "#f2f6fa");
  metal.addColorStop(1, "#8b95a3");
  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x + w, baseY);
  ctx.lineTo(x + w / 2, tipY);
  ctx.closePath();
  ctx.fill();

  // ふちの線
  ctx.strokeStyle = "#3b4350";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.lineWidth = 1;

  // きらっと光るライン
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.38, baseY + (pointsDown ? 4 : -4));
  ctx.lineTo(x + w * 0.48, tipY + (pointsDown ? -5 : 5));
  ctx.stroke();
}

// ゴールの旗(本物もにせものも同じ見た目)
function drawFlag(x, y, h) {
  const t = performance.now() / 1000;

  // 土台の石
  ctx.fillStyle = "#7d7d86";
  ctx.beginPath();
  ctx.ellipse(x + 2, y + h, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#a9a9b3";
  ctx.beginPath();
  ctx.ellipse(x + 1, y + h - 1, 9, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // ポール(銀色)
  const pole = ctx.createLinearGradient(x, 0, x + 4, 0);
  pole.addColorStop(0, "#d0d4da");
  pole.addColorStop(0.5, "#ffffff");
  pole.addColorStop(1, "#8e949c");
  ctx.fillStyle = pole;
  ctx.fillRect(x, y, 4, h);

  // てっぺんの金のたま
  const ball = ctx.createRadialGradient(x + 1, y - 4, 1, x + 2, y - 2, 6);
  ball.addColorStop(0, "#fff7b0");
  ball.addColorStop(1, "#d99a00");
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(x + 2, y - 2, 5, 0, Math.PI * 2);
  ctx.fill();

  // 旗(風でゆれる)
  const wave1 = Math.sin(t * 5) * 2.5;
  const wave2 = Math.sin(t * 5 + 1.5) * 2.5;
  const flagGradient = ctx.createLinearGradient(x + 4, 0, x + 38, 0);
  flagGradient.addColorStop(0, "#ff5a5a");
  flagGradient.addColorStop(1, "#c4202a");
  ctx.fillStyle = flagGradient;
  ctx.beginPath();
  ctx.moveTo(x + 4, y + 2);
  ctx.quadraticCurveTo(x + 20, y + 2 + wave1, x + 36, y + 14 + wave2);
  ctx.quadraticCurveTo(x + 20, y + 24 + wave1, x + 4, y + 26);
  ctx.closePath();
  ctx.fill();

  // 旗のマーク(白い星)
  ctx.fillStyle = "#fff";
  const sx = x + 14;
  const sy = y + 14 + wave1 * 0.5;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 5 : 2.2;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    ctx.lineTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
}

function drawFlags() {
  for (const f of flags) {
    drawFlag(f.x - cameraX, f.y, f.h);
  }
  // ゴールの文字(さいしょに見える旗にだけ書いてある)
  ctx.textAlign = "center";
  ctx.font = "bold 14px sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillText("GOAL", flags[0].x - cameraX + 2, flags[0].y - 14);
  ctx.textAlign = "left";
}

// ふちのやわらかい雲
function drawCloud(cx, cy, scale) {
  const cloud = ctx.createLinearGradient(0, cy - 20 * scale, 0, cy + 20 * scale);
  cloud.addColorStop(0, "#ffffff");
  cloud.addColorStop(1, "#dcefff");
  ctx.fillStyle = cloud;
  ctx.beginPath();
  ctx.arc(cx, cy, 20 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 24 * scale, cy + 6 * scale, 15 * scale, 0, Math.PI * 2);
  ctx.arc(cx - 24 * scale, cy + 6 * scale, 15 * scale, 0, Math.PI * 2);
  ctx.arc(cx + 8 * scale, cy - 8 * scale, 14 * scale, 0, Math.PI * 2);
  ctx.fill();
}

// とおくの山(スクロールにあわせてゆっくり動く)
function drawMountains(speed, baseY, height, color, snowColor) {
  const period = 360;
  const offset = -((cameraX * speed) % period);
  for (let px = offset - period; px < canvas.width + period; px += period) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(px, baseY);
    ctx.lineTo(px + period * 0.3, baseY - height);
    ctx.lineTo(px + period * 0.55, baseY - height * 0.45);
    ctx.lineTo(px + period * 0.75, baseY - height * 0.8);
    ctx.lineTo(px + period, baseY);
    ctx.closePath();
    ctx.fill();
    if (snowColor) {
      // 山のてっぺんの雪
      ctx.fillStyle = snowColor;
      ctx.beginPath();
      ctx.moveTo(px + period * 0.3, baseY - height);
      ctx.lineTo(px + period * 0.3 - 22, baseY - height + 34);
      ctx.lineTo(px + period * 0.3 - 8, baseY - height + 28);
      ctx.lineTo(px + period * 0.3 + 4, baseY - height + 38);
      ctx.lineTo(px + period * 0.3 + 22, baseY - height + 30);
      ctx.closePath();
      ctx.fill();
    }
  }
}

// やわらかい丘
function drawHills(speed, baseY, color) {
  const period = 280;
  const offset = -((cameraX * speed) % period);
  ctx.fillStyle = color;
  for (let px = offset - period; px < canvas.width + period; px += period) {
    ctx.beginPath();
    ctx.ellipse(px + period / 2, baseY + 20, period * 0.6, 70, 0, Math.PI, Math.PI * 2);
    ctx.fill();
  }
}

// 地獄ステージの地面(黒っぽい岩とマグマのひび)
function drawHellTile(x, y, w, h, seed) {
  const rock = ctx.createLinearGradient(0, y, 0, y + h);
  rock.addColorStop(0, "#5b4452");
  rock.addColorStop(1, "#1d121b");
  ctx.fillStyle = rock;
  ctx.fillRect(x, y, w, h);

  // 岩のつぶつぶ
  for (let i = 0; i < 4; i++) {
    const px = x + 4 + pseudoRandom(seed + i) * (w - 8);
    const py = y + 20 + pseudoRandom(seed + i + 50) * (h - 26);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(px, py, 4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // マグマのひび割れ(ゆらゆら光る)
  const glow = 0.6 + Math.sin(performance.now() / 300 + seed) * 0.25;
  ctx.strokeStyle = "rgba(255,120,30," + glow + ")";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const crackX = x + 8 + pseudoRandom(seed * 5) * (w - 16);
  ctx.moveTo(crackX, y + 12);
  ctx.lineTo(crackX + 5, y + 24);
  ctx.lineTo(crackX - 3, y + 34);
  ctx.lineTo(crackX + 4, y + 48);
  ctx.stroke();
  ctx.lineWidth = 1;

  // 上のふち(熱でオレンジに光る)
  ctx.fillStyle = "#7a6070";
  ctx.fillRect(x, y, w, 8);
  ctx.fillStyle = "rgba(255,140,40,0.9)";
  ctx.fillRect(x, y + 8, w, 2);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(x, y, w, 2);
}

// マグマの海(穴の下に見える)
function drawLava() {
  const top = GROUND_Y + 30;
  const t = performance.now() / 1000;
  const lava = ctx.createLinearGradient(0, top, 0, canvas.height);
  lava.addColorStop(0, "#ffcf40");
  lava.addColorStop(0.3, "#ff6a1a");
  lava.addColorStop(1, "#b81c0c");
  ctx.fillStyle = lava;
  ctx.beginPath();
  ctx.moveTo(0, canvas.height);
  for (let px = 0; px <= canvas.width; px += 10) {
    ctx.lineTo(px, top + Math.sin(px / 18 + t * 3 + cameraX / 30) * 3);
  }
  ctx.lineTo(canvas.width, canvas.height);
  ctx.closePath();
  ctx.fill();
}

// 地獄の背景(赤黒い空・ギザギザの山・火の粉)
function drawHellBackground() {
  const t = performance.now() / 1000;
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#1a0612");
  sky.addColorStop(0.55, "#6b1420");
  sky.addColorStop(1, "#ff6a2a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 赤い月
  const moon = ctx.createRadialGradient(520, 70, 8, 520, 70, 70);
  moon.addColorStop(0, "rgba(255,200,170,1)");
  moon.addColorStop(0.35, "rgba(255,90,70,0.85)");
  moon.addColorStop(1, "rgba(255,60,40,0)");
  ctx.fillStyle = moon;
  ctx.fillRect(440, 0, 160, 150);

  // 黒っぽい山(とおいほどゆっくり)
  drawMountains(0.1, GROUND_Y, 160, "#3a1226", null);
  drawMountains(0.25, GROUND_Y, 100, "#260b1a", null);
  drawHills(0.5, GROUND_Y + 10, "#190812");

  // マグマ
  drawLava();

  // 火の粉(下から上へ)
  for (let i = 0; i < 24; i++) {
    const baseX = (i * 97 + 31) % canvas.width;
    const speed = 20 + (i % 5) * 8;
    const py = canvas.height - ((t * speed + i * 40) % (canvas.height + 20));
    const px = baseX + Math.sin(t * 2 + i) * 8;
    ctx.fillStyle = "rgba(255," + (150 + (i % 4) * 25) + ",50,0.8)";
    ctx.beginPath();
    ctx.arc(px, py, 1.5 + (i % 3) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackground() {
  if (currentStage === 2) {
    drawHellBackground();
    return;
  }
  // 空(上が濃い青、下がうすい水色)
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#4aa8ff");
  sky.addColorStop(0.7, "#b8e4ff");
  sky.addColorStop(1, "#e8f6ff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 太陽(光のわっか付き)
  const sun = ctx.createRadialGradient(540, 55, 6, 540, 55, 60);
  sun.addColorStop(0, "rgba(255,250,200,1)");
  sun.addColorStop(0.35, "rgba(255,235,140,0.8)");
  sun.addColorStop(1, "rgba(255,235,140,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(470, 0, 140, 120);

  // 雲(ゆっくり流れる)
  const drift = performance.now() / 1000 * 6;
  for (let i = 0; i < 6; i++) {
    const span = canvas.width + 200;
    const cx = (((i * 260 - cameraX * 0.25 + drift) % span) + span) % span - 100;
    drawCloud(cx, 55 + (i % 3) * 32, 0.8 + (i % 2) * 0.3);
  }

  // 山と丘(とおいほど動きがおそい)
  drawMountains(0.1, GROUND_Y, 150, "#8fb4d9", "#ffffff");
  drawMountains(0.2, GROUND_Y, 100, "#6f9bc4", null);
  drawHills(0.4, GROUND_Y, "#7fcf6a");
  drawHills(0.55, GROUND_Y + 10, "#5cb84f");
}

function drawOverlay() {
  ctx.textAlign = "center";
  if (state === "dead" && stateTimer > 20) {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 110, canvas.width, 120);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText(deathMessage, canvas.width / 2, 160);
    ctx.font = "18px sans-serif";
    ctx.fillText("やられた回数: " + deathCount, canvas.width / 2, 190);
    if (stateTimer > 40) {
      ctx.fillText("なにかキーをおしてリトライ", canvas.width / 2, 215);
    }
  }
  // ステージ1クリア → ステージ2へ
  if (state === "stageClear") {
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, 100, canvas.width, 140);
    ctx.fillStyle = "#ffeb3b";
    ctx.font = "bold 38px sans-serif";
    ctx.fillText("ステージ" + currentStage + " クリア!", canvas.width / 2, 155);
    ctx.fillStyle = "#ff8a5c";
    ctx.font = "bold 24px sans-serif";
    ctx.fillText("つぎは…地獄ステージ!", canvas.width / 2, 195);
    ctx.fillStyle = "#fff";
    ctx.font = "16px sans-serif";
    ctx.fillText("さっきよりもっとひどいワナがあるよ…", canvas.width / 2, 222);
  }
  // 地獄ステージのはじまり
  if (state === "playing" && currentStage === 2 && stateTimer < 90) {
    ctx.fillStyle = "rgba(0,0,0," + Math.min(0.55, (90 - stateTimer) / 60) + ")";
    ctx.fillRect(0, 120, canvas.width, 80);
    ctx.fillStyle = "rgba(255,120,60," + Math.min(1, (90 - stateTimer) / 30) + ")";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("ステージ2  地獄", canvas.width / 2, 175);
  }
  if (state === "clear") {
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 100, canvas.width, 140);
    ctx.fillStyle = "#ffeb3b";
    ctx.font = "bold 40px sans-serif";
    ctx.fillText("ワールドクリア!", canvas.width / 2, 160);
    ctx.fillStyle = "#fff";
    ctx.font = "18px sans-serif";
    ctx.fillText("やられた回数: " + deathCount + " 回", canvas.width / 2, 195);
    if (stateTimer > 40) {
      ctx.fillText("なにかキーをおすと、さいしょから", canvas.width / 2, 225);
    }
  }
  ctx.textAlign = "left";
}

function draw() {
  ctx.lineWidth = 1;   // 前のフレームで変えた線の太さをもどす
  ctx.font = "bold 16px sans-serif";
  drawBackground();
  drawSolids();
  drawFlags();
  drawHazards();
  drawPlayer();

  // 画面左上にステージと死んだ回数(地獄ステージは白い文字)
  ctx.fillStyle = currentStage === 2 ? "#fff" : "#000";
  ctx.font = "14px sans-serif";
  ctx.fillText("ステージ" + currentStage + "   やられた回数: " + deathCount, 10, 20);

  drawOverlay();
}

// ----- メインループ -----
// 画面の更新回数(60Hz/144Hzなど)に関係なく、同じ速さで動くようにする
let lastTime = performance.now();
let leftoverTime = 0;
const FRAME_TIME = 1000 / 60;

function gameLoop(now) {
  // 前回からの経過時間を、1/60秒ごとの「ゲーム1コマ」に分けて進める
  leftoverTime += Math.min(now - lastTime, 100);
  lastTime = now;
  while (leftoverTime >= FRAME_TIME) {
    update();
    leftoverTime -= FRAME_TIME;
  }
  draw();
  requestAnimationFrame(gameLoop);
}

resetGame();
requestAnimationFrame(gameLoop);
