// How-to guide shown from the ? button. Items may start with a colour (a joint-dot swatch).
export const HELP = {
  ja: {
    title: '使い方',
    close: '閉じる',
    sections: [
      { h: 'このアプリについて', items: [
        '絵を描くときの参考にする3Dのポーズ人形です。',
        '作ったポーズや保存したキャラは、この端末（iPhone・Macそれぞれ）に自動で保存されます。',
      ] },
      { h: '画面の動かし方', items: [
        '何もないところを1本指でドラッグ：人形のまわりを回ります。',
        '2本指でピンチ：拡大・縮小（Macではトラックパッドのピンチ、またはスクロール）。',
        '2本指でドラッグ：画面を上下左右に移動（Macでは右クリックしながらドラッグ、またはShift＋ドラッグ）。',
        '「表示」タブの「正面・横・後ろ・上」で、すぐにその向きから見られます。',
      ] },
      { h: 'ポーズを作る', items: [
        '体の上の丸（関節の点）をドラッグすると、その部分が動きます。',
        '丸をタップすると選ばれて、「ポーズ」タブに細かく調整できるスライダーが出ます。',
        [0xffd60a, '黄色：回る関節（肩・首・背中・股関節など）'],
        [0xff9f0a, 'オレンジ：一方向に曲がる関節（ひじ・ひざ・つま先・指）'],
        [0x32d2ff, '水色：手首と足首。引っぱると腕や脚が自然についてきます。'],
        [0x4cd964, '緑：腰。体全体を床の上で動かします。'],
        [0xff375f, 'ピンク：いま選んでいる関節'],
        '「プリセットポーズ」を押すと、すぐにそのポーズになります。',
        '「左右反転」でポーズを鏡写しに、「接地」で足を床につけ、「向き」で体全体を回します。',
        '間違えたら上の ↶（元に戻す）、↷（やり直す）。',
      ] },
      { h: '手と指', items: [
        '「左手・右手・両手」を選んでから「手のポーズ」（開く・こぶし・指さし など）を押します。',
        '「指を編集」を押すと指の点が出て、1本ずつ曲げられます。終わったら「指の編集を終了」。',
      ] },
      { h: '体型を変える', items: [
        '「体型」タブで男性・中性・女性、年齢（子どもからお年寄りまで）、身長、バスト、お尻、筋肉、脂肪などを変えられます。',
        'スライダーを動かしている間は少し粗く表示され、指を離すときれいになります。',
        '「髪」タブで髪型・髪の色・人形の色を選べます。',
      ] },
      { h: 'キャラを保存する（マイキャラ）', items: [
        '体型と髪を整えたら、「体型」タブの「＋ 今の体型と髪をキャラとして保存」を押して名前をつけます。',
        '保存したキャラの名前を押すと、選んでいる人形がそのキャラになります（ポーズはそのまま）。',
        '「編集」を押すと、名前の変更・今の状態で上書き・削除ができます。',
      ] },
      { h: 'ポーズを保存する（マイポーズ）', items: [
        '「ポーズ」タブの「＋ 今のポーズを保存」で、指も含めたポーズ全体に名前をつけて保存します。',
        'キャラを使っているときに保存したポーズは、そのキャラのポーズとして先に表示されます。どのポーズもほかのキャラに使えます。',
        '「編集」から、名前の変更・上書き・削除ができます。',
      ] },
      { h: '人形を増やす', items: [
        '上の ＋ で追加、⧉ で選んでいる人形を複製、− で削除（最大5体）。',
        '上の番号か、人形の体をタップすると、その人形を選べます。',
      ] },
      { h: '画像を保存する', items: [
        '「表示」タブの「画像を保存」を押します。関節の点とグリッドは写りません。',
        'iPhoneでは共有メニューが出るので「画像を保存」を選ぶと写真に入ります。',
        '背景を「透明」にすると、背景なしの画像になります。',
        '画面の関節の点を消したいときは、「表示」タブの「関節の点」をオフにします。',
      ] },
      { h: 'ヒント', items: [
        'iPhoneのSafariで共有ボタン →「ホーム画面に追加」を押すと、アプリのように開けます。',
        '新しいバージョンが出たときは、ページを1〜2回再読み込みしてください。',
        'Safariの履歴やWebサイトのデータを消すと、保存したキャラとポーズも消えます。',
        '上の「English」で英語表示に切り替えられます。',
      ] },
    ],
  },
  en: {
    title: 'How to use',
    close: 'Close',
    sections: [
      { h: 'About', items: [
        'A 3D posing mannequin to use as a drawing reference.',
        'Your scene, characters and poses are saved automatically on this device (iPhone and Mac each keep their own).',
      ] },
      { h: 'Moving the view', items: [
        'Drag with one finger on empty space: orbit around the figure.',
        'Pinch with two fingers: zoom (on a Mac, pinch on the trackpad or scroll).',
        'Drag with two fingers: move the view (on a Mac, right-drag or Shift + drag).',
        'Front, Side, Back and Top in the View tab jump straight to that angle.',
      ] },
      { h: 'Posing', items: [
        'Drag a dot on the body to move that part.',
        'Tap a dot to select it; fine sliders for it appear in the Pose tab.',
        [0xffd60a, 'Yellow: joints that rotate (shoulders, neck, back, hips)'],
        [0xff9f0a, 'Orange: joints that bend one way (elbows, knees, toes, fingers)'],
        [0x32d2ff, 'Blue: wrists and ankles. Pull them and the arm or leg follows.'],
        [0x4cd964, 'Green: pelvis. Moves the whole figure across the floor.'],
        [0xff375f, 'Pink: the selected joint'],
        'Tap a preset pose to apply it at once.',
        'Mirror flips the pose, Ground puts the feet on the floor, Turn rotates the whole body.',
        'Use ↶ (undo) and ↷ (redo) at the top.',
      ] },
      { h: 'Hands and fingers', items: [
        'Choose Left, Right or Both, then tap a hand pose (open, fist, point and so on).',
        'Edit fingers shows dots on the fingers so you can bend each one. Tap Done with fingers when finished.',
      ] },
      { h: 'Body shape', items: [
        'In the Body tab, change male, neutral or female, age (small child to elderly), height, bust, butt, muscle, fat and more.',
        'While you drag a slider the figure shows at lower quality; it sharpens when you let go.',
        'The Hair tab sets the hairstyle, hair colour and model colour.',
      ] },
      { h: 'Saving characters (My characters)', items: [
        'Once the body and hair look right, tap "+ Save body and hair as a character" in the Body tab and give it a name.',
        'Tap a saved character to apply it to the selected figure (the pose stays).',
        'Edit lets you rename, update with the current shape, or delete.',
      ] },
      { h: 'Saving poses (My poses)', items: [
        '"+ Save current pose" in the Pose tab saves the whole pose, fingers included, under a name.',
        'Poses saved while using a character are listed first for that character. Any pose works on any figure.',
        'Edit lets you rename, update or delete.',
      ] },
      { h: 'More figures', items: [
        '+ adds a figure, ⧉ duplicates the selected one, − deletes it (up to 5).',
        'Tap a number at the top, or tap a figure\'s body, to select it.',
      ] },
      { h: 'Saving an image', items: [
        'Tap Save image in the View tab. Joint dots and the grid are left out.',
        'On iPhone a share menu opens; choose Save Image to put it in Photos.',
        'Set the background to Transparent for an image with no background.',
        'To hide the dots on screen too, turn off Joint dots in the View tab.',
      ] },
      { h: 'Tips', items: [
        'In Safari on iPhone, tap Share and then Add to Home Screen to open it like an app.',
        'When there is a new version, reload the page once or twice.',
        'Clearing Safari history or website data also deletes saved characters and poses.',
        'The 日本語 button at the top switches to Japanese.',
      ] },
    ],
  },
};
