---
title: VCCから入れるツールでVRChatアバターをVRMに変換する（初心者向け・画面つき）
tags:
  - Unity
  - VRChat
  - VRM
  - VCC
  - 初心者
private: true
updated_at: '2026-11-28T11:53:31+09:00'
id: 9a8aba783d4a5ee7b2d4
organization_url_name: null
slide: false
ignorePublish: false
posting_campaign_uuid: null
agreed_posting_campaign_term: false
---

<!-- このファイルは articles/vrchat-to-vrm-nutachisan.md から自動生成されています。直接編集しないでください。 -->

どうも、A-kunです。

VRChat用のアバターを、VRMというファイル形式に変換する手順を書きます。使うのは VRChat Creator Companion（以下VCC）と、VCCから追加できる無料ツール「VRM Converter for VRChat」だけです。

Unityを使ったことがなくても進められるように、プロジェクトの作成からファイルの確認まで、すべての画面を載せました。新しいプロジェクトを作り、inotuさんのアバター「Nutachisan」を実際に変換して、動くところまで確かめた記録です。この記事だけで最後まで進められます。

## 変換するとこうなります

左が変換前のVRChat用アバター、右が変換後のVRMです。

![変換前と変換後の正面比較](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/14-compare-front.png)

輪郭や服の形は同じです。表情の切り替えと髪・耳の揺れも、VRMになってから動きました。色は同じには移りませんでした。影になる面が赤みを帯び、髪も元より明るい灰色に見えます。怒りの表情だけは、元のアバターに対応するアニメーションがないので設定していません。確かめた内容は「7. 書き出したVRMを確かめる」に表でまとめています。

## 先に確認しておくこと

:::note warn
アバターを変換してよいかは、配布元の利用規約で決まります。変換や改変を認めていないアバターもあります。この記事のNutachisanは、同梱のVRMが「再配布禁止」の設定でした。この記事では自分の環境で試しただけで、変換後のVRMは公開していません。皆さんが試すときも、規約を確認してから、変換後のファイルの扱いを決めてください。
:::

用語は次のとおりです。わからなくなったら、この表に戻ってください。

| 用語 | 意味 |
| --- | --- |
| VRM | 人型3Dアバター用のファイル形式です。VRoid HubやVSeeFaceなど、さまざまなアプリで読み込めます。このツールが書き出すのはVRM 0.x系です |
| VCC | VRChat Creator Companion。VRChat用のUnityプロジェクトを作り、必要な部品を追加するアプリです |
| Unity | 3Dデータを編集するソフトです。VRChatのアバターはUnityで作ります |
| プロジェクト | Unityの作業フォルダです。アバターや部品はここに入ります |
| パッケージ | プロジェクトに追加できる部品です。VCCから追加します |
| プレハブ | 配置できるように部品化したデータです。アバターはプレハブとして入っています |
| Hierarchy / Project / Inspector / Console | Unityの画面の名前です。Hierarchyはシーンに置いたものの一覧、Projectはフォルダの中身、Inspectorは選んだものの設定、Consoleはログの表示欄です |

## 1. 用意するもの

- Windows PC。この記事はWindows 11で試しました
- VCC。[VRChatの公式サイト](https://vrchat.com/home/download)からダウンロードします
- Unity Hub と Unity 2022.3.22f1。VRChatのアバターは2022年版のUnityで作るためです
- 変換したいアバターの .unitypackage ファイル。ZIPで配布されている場合は解凍して取り出します

私が使ったバージョンは次のとおりです。2026年12月3日に確認しました。

| 項目 | バージョン |
| --- | --- |
| VCC | 2.4.5 |
| Unity | 2022.3.22f1 |
| VRChat SDK | 3.10.6 |
| VRM Converter for VRChat | 41.5.2 |
| VRM（UniVRM） | 0.128.1 |
| lilToon | 2.4.1 |

## 2. VCCに配布元を追加する

VCCに部品を追加するには、部品の配布元（リポジトリ）のURLを登録します。登録は一度だけです。

1. VCCの左下にある「Settings」を開き、「Packages」タブを選びます
2. 右上の「Add Repository」を押します
3. URL欄に次のURLを貼り付けて、「Add」を押します

```
https://esperecyan.github.io/VRMConverterForVRChat/registry.json
```

![Settingsの「Packages」タブ](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/01-vcc-settings-packages.png)

![URLを貼り付けたところ](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/02-vcc-add-repository-url.png)

確認画面が出ます。名前は「VRM Converter for VRChat Packages」です。含まれるパッケージとして、「VRM Converter for VRChat」「VRM」「UniVRMExtensions」などが並びます。下には、第三者のパッケージは自己責任で使うようにという趣旨の英語の注意書きがあります。内容を読んで納得したら、「I Understand, Add Repository」を押します。

![追加の確認画面](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/03-vcc-add-repository-confirm.png)

もう一つ、lilToon（アバターの見た目を作るシェーダー）の配布元も同じ手順で登録します。Nutachisanのマテリアルがこのシェーダーで作られているためで、入れておかないと元のアバターの見た目を再現できません。すでに登録してあれば飛ばして構いません。

```
https://lilxyzw.github.io/vpm-repos/vpm.json
```

## 3. 新しいプロジェクトを作る

1. VCCの「Projects」を開き、新規プロジェクトの作成画面に進みます
2. テンプレートは「Unity 2022 Avatar Project」を選びます
3. 「Project Name」に好きな名前を付けます。私は `nutachisan-vrm` にしました
4. 保存先を確認して、「Create Project」を押します

![テンプレートとプロジェクト名の入力](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/04-vcc-new-project.png)

作成の途中で、VCCが「到達できないリポジトリがある」という趣旨のメッセージを出すことがあります。私の環境ではVCCに登録済みの別のリポジトリが原因でしたが、プロジェクトの作成は最後まで進みました。

## 4. プロジェクトに部品を追加する

作ったプロジェクトを選んで「Manage Project」を開き、「Manage Packages」の画面を出します。

1. 検索欄に `VRM` と入力します
2. 「VRM Converter for VRChat」の右端にある「＋」を押します
3. 追加が終わると、VRM Converter for VRChat 41.5.2、VRM 0.128.1、UniGLTF 0.128.1、UniVRMExtensions 10.4.0の4つが入った状態になります。このうち3つは、変換ツールが必要とする部品で、一緒に入りました

![VRM関連の4つが入った状態](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/05-vcc-manage-packages-vrm.png)

続けて、検索欄に `lilToon` と入力し、同じように「＋」で追加します。

![lilToonを追加したところ](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/06-vcc-liltoon.png)

## 5. Unityでアバターを配置する

### Unityを開く

VCCの「Open Project」を押すと、Unityが起動します。初回はプロジェクトの読み込みに数分かかりました。止まったように見えても、そのまま待ちます。

ウィンドウの呼び方は、冒頭の用語表を参照してください。右下のConsoleには、UniVRMに関する黄色い警告が出ましたが、以降の作業に影響はありませんでした。

![Unityが開いた直後](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/07-unity-first-open.png)

### アバターを取り込む

1. メニューの「Assets」→「Import Package」→「Custom Package...」を選び、アバターの .unitypackage を指定します
2. 取り込み内容の一覧が出るので、「All」を押してすべて選んでから「Import」を押します

![取り込み内容の一覧](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/08-import-package.png)

### アバターをシーンに置く

1. Projectウィンドウで、取り込んだアバターのプレハブを探します。Nutachisanでは `Assets/Nutachisan/Prefab/Nutachisan.prefab` です
2. そのプレハブをHierarchyにドラッグ＆ドロップします
3. Hierarchyに置いたアバターを選び、Inspectorに「Animator」と「VRC Avatar Descriptor」の2つがあることを確かめます

この2つは、次の変換ツールが必要とするものです。VRChatアバターとして作られていれば、最初から付いています。

![Hierarchy、Inspector、Sceneの表示](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/09-avatar-in-scene.png)

## 6. VRMとして書き出す

1. Hierarchyでアバターを選んだまま、メニューの「VRM0」→「Export VRM file from VRChat avatar」を選びます
2. 「VRM Settings | VRM Converter for VRChat 41.5.2」というウィンドウが開きます。初期状態は小さく、赤い「必須項目」の警告が出ています。ウィンドウの端をドラッグして広げます

![開いた直後の変換ウィンドウ](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/10-wizard-initial.png)

3. 項目を埋めます。Nutachisanで入れた値は次のとおりです

| 項目 | 入れた値 | 補足 |
| --- | --- | --- |
| Happy | ntc_笑顔 | 表情のアニメーションをプルダウンから選びます |
| Angry | 空欄のまま | 元のアバターに怒りのアニメーションがありませんでした |
| Sad | ntc_悲しみ | |
| Relaxed | ntc_和み | |
| Surprised | ntc_驚き | |
| Blink | blink | まばたきです。最初から自動で入っていました |
| Title | Nutachisan | 必須です |
| Version | v1.0 | 必須です |
| Author | inotu | 必須です |
| 許諾範囲 | 初期値のまま | 最も厳しい設定が初期値です。「再配布禁止」などになっています |

表情の欄は、日本語の名前が付いたアニメーションを自動では選んでくれませんでした。最初はすべて「-」だったので、手でプルダウンから選びます。

許諾範囲は、本来は配布元の規約に合わせて自分で決める項目です。今回は変換後のVRMを公開しないので、初期値のままにしました。

![入力が終わった状態](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/11-wizard-filled.png)

4. 右下の「Export VRM file」を押します。保存先を聞かれるので、プロジェクトの「Assets」の中にフォルダを作って保存します。今回は `Assets/VrmOut` にしました。Assetsの中に保存すると、UniVRMが自動で取り込み、Unityの中で使えるプレハブも作ってくれます

:::note warn
私の検証では、最後の保存ダイアログだけは自動操作できませんでした。そこで、上の表と同じ値を入力した状態から、ツール内部の変換処理を直接呼んで書き出しています。「Export VRM file」を押したときと同じ処理を呼びましたが、保存ダイアログからの操作そのものは試していません。
:::

## 7. 書き出したVRMを確かめる

Projectウィンドウの `Assets/VrmOut` に、次のものができました。`Nutachisan`（青い立方体のアイコン）がプレハブ、白いアイコンのほうがVRMファイルです。`Nutachisan.Meshes` や `Nutachisan.Materials` などのフォルダには、VRMから取り出されたメッシュやマテリアルが入っています。ファイルの場所は、Projectウィンドウで右クリックして「Show in Explorer」を選ぶとエクスプローラーで開けます。

![VrmOutの中身](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/12-project-vrmout.png)

プレハブをHierarchyに置いて選ぶと、Inspectorの「VRM Meta」に、変換ウィンドウで入力したTitle、Version、Authorが入っています。

![VRM Metaの表示](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/13-vrm-meta-inspector.png)

ファイルの中身は、次のように確かめました。

| 項目 | 結果 |
| --- | --- |
| ファイル | 4.29 MB。形式はVRM 0.x、書き出しに使われたのはUniVRM 0.128.1 |
| 骨格 | ヒューマノイドの骨が49本 |
| マテリアル | 4つともVRM/MToonに変換 |
| 表情 | 喜（Joy）、哀（Sorrow）、楽（Fun）、驚き（Surprised）、まばたき（Blink）、口の「あ」の形が、見た目に出ることを確認。口の形はあ・い・う・え・おの5つが設定済み。怒り（Angry）は空 |
| 揺れもの | 揺れの設定が5グループ、当たり判定が2グループ。頭を左右に振ったとき、前髪と耳の先が頭に対して3.2〜3.8 cm動いた |
| 形式の検査 | glTF Validatorでエラー0件 |

後ろ姿も変換前と並べました。変換後は、赤みを帯びた部分と元の色に近い部分の境目がはっきり出ています。

![後ろ姿の比較](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/15-compare-back.png)

表情は、Unityの再生モードで1つずつ入れて撮影しました。怒り（Angry）が通常の顔のままなのは、変換ウィンドウで空欄にしたためです。

![表情の確認](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/16-expressions.png)

VRM 0.xの標準の表情には「驚き」の枠がないため、Surprisedは独自の表情として入ります。標準の表情しか使えないアプリでは、この表情が出ないかもしれません。

揺れものは、再生モードで頭を左右に振って確かめました。左端のコマでは頭が横を向いています。残りの3コマは頭を正面に戻したあとで、耳の先の位置が少しずつ変わっています。

![頭を振ったときの髪と耳の動き](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm-vcc/17-sway.png)

## 8. つまずきやすいところ

| 症状 | 原因と対処 |
| --- | --- |
| 変換ウィンドウに赤い「必須項目」の警告が出る | Title、Version、Authorが空です。3つとも入力すると消えます |
| 変換ウィンドウが小さくて項目が見えない | 初期サイズが小さいだけです。ウィンドウの端をドラッグして広げます |
| 表情の欄がすべて「-」になっている | 日本語名のアニメーションは自動で選ばれません。プルダウンから選びます。似た名前や同じ名前が並ぶことがあるので、選んだあとに枠の表示が目的の名前になっているか見ます |
| 保存したVRMがUnityに出てこない | 保存先がAssetsの外です。Assetsの中に保存すると、UniVRMが自動で取り込みます |
| メニューに「VRM0」が出ない | Manage Packagesに4つの部品（VRM Converter for VRChat、VRM、UniGLTF、UniVRMExtensions）が入っているか、Consoleに赤いエラーが出ていないかを確認します |
| Consoleに黄色い警告や、`[lilToon]Run migration`、「4 vertices no weight」といったログが出る | 今回は、どれも変換の結果に影響しませんでした |
| 最初のUnity起動がとても長い | 初回は数分かかります。フリーズではないので待ちます |
| 変換後の色が元と違う | 次の「確認できていないこと」で書きます |

## 9. 確認できていないこと

- VRMを読み込めるアプリ（VRoid Hub、VSeeFaceなど）では確認していません。確認はUnityの再生モードだけです。公開や配信に使う前に、使うアプリで読み込んで確かめてください
- 色が変わる原因は調べていません。影になる面が赤みを帯びる傾向が見えただけです。lilToonとMToonは別のシェーダーなので、変換で近い見た目に置き換えていると考えています。色を合わせたいときは、VRM側のマテリアルを調整することになりそうですが、今回は調整していません
- 揺れものの動きは、変換前のアバターと比べていません。確かめたのは、動くということまでです
- 「6. VRMとして書き出す」の保存ダイアログは、前述のとおり通っていません
- このツールが書き出すのはVRM 0.x系です。VRM 1.0は試していません
- 変換したのはNutachisan 1体だけです。ほかのアバターでは、表情の名前や揺れものの数が変わります

## おわりに

VCCに配布元を2つ登録して、プロジェクトに部品を追加し、メニューから1回書き出すだけで、VRChat用アバターがVRMになりました。色の違いと、使うアプリでの動作確認は残っています。まずは手元のアバターで試し、読み込めるアプリで見た目を確かめてください。

## 参考リンク

- [VRM Converter for VRChat（GitHub）](https://github.com/esperecyan/VRMConverterForVRChat)
- [VRM Converter for VRChat（BOOTH）](https://booth.pm/ja/items/1025226)
- [UniVRM（GitHub）](https://github.com/vrm-c/UniVRM)
- [lilToon（GitHub）](https://github.com/lilxyzw/lilToon)
- [VRM公式サイト](https://vrm.dev/)
- [glTF Validator（GitHub）](https://github.com/KhronosGroup/glTF-Validator)
- [VRChat Creator Companion のダウンロード](https://vrchat.com/home/download)
