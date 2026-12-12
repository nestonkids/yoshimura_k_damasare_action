// ===== BGM =====
// 音のファイルは使わず、ブラウザの機能(Web Audio API)で1音ずつ鳴らしています。

// 音の高さ(周波数)。数字が大きいほど高い音
const NOTE = {
  G2: 98.00, A2: 110.00, Bb2: 116.54, B2: 123.47, C3: 130.81, D3: 146.83,
  E3: 164.81, F3: 174.61, G3: 196.00, A3: 220.00,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.00, Gs4: 415.30,
  A4: 440.00, Bb4: 466.16, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25,
  F5: 698.46, G5: 783.99, A5: 880.00
};

// 和音。root と fifth は低い音、stab は「チャッ」と入る合いの手の音
const CHORDS = {
  C:  { root: "C3",  fifth: "G2", stab: "E4" },
  F:  { root: "F3",  fifth: "C3", stab: "A4" },
  G:  { root: "G2",  fifth: "D3", stab: "D4" },
  Am: { root: "A2",  fifth: "E3", stab: "C4" },
  Bb: { root: "Bb2", fifth: "F3", stab: "D4" },
  Dm: { root: "D3",  fifth: "A2", stab: "F4" },
  E:  { root: "E3",  fifth: "B2", stab: "Gs4" }
};

// 曲のデータ。1つが8分音符1こ分で、0は「休み」
// melody = メロディ / chords = 和音(メロディ4こにつき1こ)
// swing = はねるリズムの強さ(0.5でまっすぐ。大きいほどはねる)
const SONGS = {
  // ステージ1: ぴょこぴょこ弾む、レトロなアクションゲーム風の曲
  1: {
    noteLength: 0.165,
    swing: 0.62,
    melody: [
      // 前半
      "G4", 0, "C5", "D5", "E5", 0, "C5", 0,
      "A5", 0, "G5", "E5", 0, "F5", "D5", 0,
      "E5", 0, "G4", "A4", "C5", 0, "A4", "C5",
      "D5", "F5", 0, "E5", "D5", 0, "C5", 0,
      // 後半
      "A4", "C5", "F5", 0, "A5", "F5", 0, "C5",
      "G4", "C5", "E5", 0, "G5", "E5", 0, "C5",
      "D5", 0, "D5", "E5", "F5", 0, "D5", "B4",
      "C5", "E5", "G5", 0, "C5", 0, 0, 0
    ],
    chords: [
      "C", "C", "F", "G", "C", "Am", "G", "C",
      "F", "F", "C", "C", "G", "G", "C", "C"
    ]
  },
  // ステージ2: ちょっと怖くて、せかせかした曲
  2: {
    noteLength: 0.15,
    swing: 0.5,
    melody: [
      "A4", 0, "A4", "C5", "E5", 0, "D5", "C5",
      "Bb4", 0, "Bb4", "D5", "F5", 0, "E5", "D5",
      "A4", 0, "A4", "C5", "E5", "F5", "E5", "C5",
      "E5", "D5", "C5", "Bb4", "A4", 0, "Gs4", 0
    ],
    chords: ["Am", "Am", "Bb", "Bb", "Am", "Dm", "E", "Am"]
  }
};

const BGM_VOLUME = 0.5;   // 全体の音の大きさ(0〜1)

let audioContext = null;  // 音を出すための道具
let masterGain = null;    // 全体の音量つまみ
let bgmOn = true;         // BGMを流すかどうか
let noteIndex = 0;        // 次に鳴らすのは何番目の音か
let nextNoteTime = 0;     // 次の音を鳴らす時刻
let playingStage = 1;     // いま流している曲

// 音を1つ鳴らす
function playNote(frequency, startTime, length, type, volume) {
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  // だんだん小さくして、音のおわりの「プツッ」という雑音をふせぐ
  gain.gain.setValueAtTime(volume, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + length);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(startTime);
  oscillator.stop(startTime + length);
}

// 「チッ」「タッ」というドラムの音(ザーッという雑音を短く鳴らす)
function playDrum(startTime, length, volume) {
  const size = Math.floor(audioContext.sampleRate * length);
  const buffer = audioContext.createBuffer(1, size, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) {
    // ランダムな値を、だんだん小さくしていく
    data[i] = (Math.random() * 2 - 1) * (1 - i / size);
  }
  const source = audioContext.createBufferSource();
  const gain = audioContext.createGain();
  source.buffer = buffer;
  gain.gain.value = volume;
  source.connect(gain);
  gain.connect(masterGain);
  source.start(startTime);
}

// 少し先の分まで、音を順番に予約していく
function scheduleBgm() {
  if (audioContext.state !== "running") return;

  // ステージが変わったら、その曲を最初から流す
  if (playingStage !== currentStage) {
    playingStage = currentStage;
    noteIndex = 0;
  }
  const song = SONGS[playingStage];

  // 予約が時間におくれていたら、今の時刻に合わせなおす
  if (nextNoteTime < audioContext.currentTime) {
    nextNoteTime = audioContext.currentTime + 0.05;
  }

  while (nextNoteTime < audioContext.currentTime + 0.2) {
    const melodyNote = song.melody[noteIndex];
    const chord = CHORDS[song.chords[Math.floor(noteIndex / 4)]];
    const beat = noteIndex % 4;   // 4こで1まとまりの、何番目か

    // メロディ(短く切って、はずむ感じに)
    if (melodyNote) {
      playNote(NOTE[melodyNote], nextNoteTime, song.noteLength * 0.8, "square", 0.08);
    }
    // 低い音は「ボン・ボン」、そのあいだに合いの手「チャッ」
    if (beat === 0) playNote(NOTE[chord.root], nextNoteTime, song.noteLength * 1.5, "triangle", 0.3);
    if (beat === 2) playNote(NOTE[chord.fifth], nextNoteTime, song.noteLength * 1.5, "triangle", 0.3);
    if (beat === 1 || beat === 3) {
      playNote(NOTE[chord.stab], nextNoteTime, song.noteLength * 0.5, "square", 0.035);
    }
    // ドラム
    if (beat === 2) playDrum(nextNoteTime, 0.09, 0.12);
    else playDrum(nextNoteTime, 0.025, 0.05);

    // はねるリズム: 1こ目を長く、2こ目を短くする
    const rate = noteIndex % 2 === 0 ? song.swing : 1 - song.swing;
    nextNoteTime += song.noteLength * 2 * rate;
    noteIndex = (noteIndex + 1) % song.melody.length;
  }
}

// ブラウザは、何か操作するまで音を出せないので、最初の操作で準備する
function startBgm() {
  if (!bgmOn) return;
  if (audioContext === null) {
    audioContext = new AudioContext();
    masterGain = audioContext.createGain();
    masterGain.gain.value = BGM_VOLUME;
    masterGain.connect(audioContext.destination);
    setInterval(scheduleBgm, 50);
  }
  if (audioContext.state !== "running") audioContext.resume();
}

for (const eventName of ["keydown", "pointerdown", "pointerup", "touchend", "click"]) {
  window.addEventListener(eventName, startBgm);
}

// BGMのON/OFFボタン
const bgmButton = document.getElementById("btnBgm");
bgmButton.addEventListener("click", function () {
  bgmOn = !bgmOn;
  bgmButton.textContent = bgmOn ? "♪ 音: ON" : "♪ 音: OFF";
  if (bgmOn) startBgm();
  else if (audioContext !== null) audioContext.suspend();
  // スペースキー(ジャンプ)でボタンが押されないようにする
  bgmButton.blur();
});

// ほかのタブを見ている間は音を止める
document.addEventListener("visibilitychange", function () {
  if (audioContext === null) return;
  if (document.hidden) audioContext.suspend();
  else if (bgmOn) audioContext.resume();
});
