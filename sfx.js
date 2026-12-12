// ===== 効果音 =====
// BGMと同じように、ブラウザの機能で音を作っています(bgm.js の道具を使います)。

let jumpCombo = 0;   // やられずに続けてジャンプした回数(多いほど音が高くなる)

// 音を出せる状態かどうか
function canPlaySound() {
  return bgmOn && audioContext !== null && audioContext.state === "running";
}

// 高さが「fromからto」へ、ぎゅーんと変わる音を鳴らす
// delay = 何秒後に鳴らすか
function playSweep(from, to, delay, length, type, volume) {
  const start = audioContext.currentTime + delay;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(start);
  oscillator.stop(start + length);
}

// ジャンプ: 「ポヨーン!キラッ」
function playJumpSound() {
  if (!canPlaySound()) return;
  // 連続ジャンプするほど、だんだん高くなる(8回で1周)
  const pitch = Math.pow(2, (jumpCombo % 8) / 12);
  jumpCombo++;
  playSweep(220 * pitch, 880 * pitch, 0, 0.16, "square", 0.18);
  playSweep(1320 * pitch, 1320 * pitch, 0.08, 0.06, "triangle", 0.2);
  playSweep(1760 * pitch, 1760 * pitch, 0.13, 0.1, "triangle", 0.2);
}

// やられた: 「ドカーン!ヒュルルル〜、ポコッ」
function playDeathSound() {
  jumpCombo = 0;
  if (!canPlaySound()) return;
  // 爆発
  playDrum(audioContext.currentTime, 0.35, 0.5);
  playSweep(200, 40, 0, 0.35, "sawtooth", 0.35);
  // まぬけに落ちていく音
  for (let i = 0; i < 4; i++) {
    const high = 900 - i * 160;
    playSweep(high, high * 0.6, 0.15 + i * 0.11, 0.11, "square", 0.18);
  }
  playSweep(150, 600, 0.65, 0.1, "triangle", 0.4);
}

// ゴール: 「テレレレッ、テッテレー!」と紙ふぶきのようなキラキラ
function playClearSound() {
  jumpCombo = 0;
  if (!canPlaySound()) return;
  const fanfare = [523, 659, 784, 1047, 1319, 1568];
  for (let i = 0; i < fanfare.length; i++) {
    playSweep(fanfare[i], fanfare[i], i * 0.07, 0.15, "square", 0.18);
  }
  // さいごの「ジャーン」(3つの音を同時に)
  for (const frequency of [1047, 1319, 1568]) {
    playSweep(frequency, frequency, 0.48, 0.7, "square", 0.1);
  }
  // キラキラ
  for (let i = 0; i < 12; i++) {
    const sparkle = 1800 + Math.random() * 1800;
    playSweep(sparkle, sparkle * 1.2, 0.55 + i * 0.05, 0.08, "triangle", 0.15);
  }
}

// ----- グライダー音(かさでふわふわ浮かんでいる間だけ鳴る) -----
let glideSound = null;   // いま鳴っているグライダー音(鳴っていなければ null)

// 「サーッ」という、やわらかい風の音を鳴らしはじめる
function startGlideSound() {
  const now = audioContext.currentTime;

  // 全体の音量(だんだん大きくする)
  const gain = audioContext.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(1, now + 0.1);
  gain.connect(masterGain);

  // 風の音: ザーッという雑音を、くり返し鳴らす
  const buffer = audioContext.createBuffer(1, audioContext.sampleRate, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const wind = audioContext.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  // 高い音をけずって、やわらかい風にする
  const filter = audioContext.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 700;
  filter.Q.value = 0.5;
  const windGain = audioContext.createGain();
  windGain.gain.value = 0.15;
  wind.connect(filter);
  filter.connect(windGain);
  windGain.connect(gain);

  wind.start();
  glideSound = { gain: gain, sources: [wind] };
}

// グライダー音を、すっと小さくして止める
function stopGlideSound() {
  const now = audioContext.currentTime;
  glideSound.gain.gain.cancelScheduledValues(now);
  glideSound.gain.gain.setValueAtTime(glideSound.gain.gain.value, now);
  glideSound.gain.gain.linearRampToValueAtTime(0, now + 0.1);
  for (const source of glideSound.sources) source.stop(now + 0.12);
  glideSound = null;
}

// 浮かんでいるかを何度も調べて、音を鳴らしたり止めたりする
setInterval(function () {
  const gliding = state === "playing" && player.floating;
  if (gliding && glideSound === null && canPlaySound()) startGlideSound();
  if (!gliding && glideSound !== null) stopGlideSound();
}, 30);
