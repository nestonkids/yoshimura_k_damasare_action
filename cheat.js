// ===== ひみつのコード =====
// コードを入力して「OK」をおすと、ワープできます。

const SECRET_CODE = "Qqw54321";   // 大文字と小文字は区別します
const WARP_X = 2030;              // ワープ先(ステージ2の、ほんもののゴールのすぐ手前)

const codeForm = document.getElementById("codeForm");
const codeInput = document.getElementById("codeInput");
const codeMessage = document.getElementById("codeMessage");

codeForm.addEventListener("submit", function (e) {
  e.preventDefault();   // ページが読みこみなおされないようにする

  // 全角で打っても半角になおし、よけいな空白もとる
  const typed = codeInput.value.normalize("NFKC").replace(/\s/g, "");

  if (typed === SECRET_CODE) {
    // ステージ2を作りなおして、ゴール直前に移動する
    currentStage = 2;
    resetGame();
    player.x = WARP_X;
    codeMessage.textContent = "ワープ成功!";
  } else {
    codeMessage.textContent = "コードがちがうよ";
  }

  codeInput.value = "";
  codeInput.blur();   // すぐにキーでキャラを動かせるようにする
});
