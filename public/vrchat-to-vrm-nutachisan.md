---
title: VRChatアバターをVRMに変換する手順と、ハマりどころ全部（Nutachisanで実際にやった）
tags:
  - Unity
  - VRChat
  - VRM
  - UniVRM
  - lilToon
private: true
updated_at: 2026-11-28T11:53:31+09:00
id: 9a8aba783d4a5ee7b2d4
organization_url_name: null
slide: false
ignorePublish: true
posting_campaign_uuid: null
agreed_posting_campaign_term: false
---

<!-- このファイルは articles/vrchat-to-vrm-nutachisan.md から自動生成されています。直接編集しないでください。 -->

どうも、A-kunです。

VRChat用のアバターをVRMにする作業を、これまで何度かやってきました。そのたびに同じ所でつまずくので、**新規プロジェクトで1体ゼロからやり直して、途中経過をスクリーンショットごと全部残す**ことにしました。

以前書いた「VRM Converter for VRChatを使わずにVRMへアバターを変換」の続きにあたる内容です。前編ではModularAvatarのBakeからVRM1.0書き出しまでを書きましたが、マテリアルと揺れものが「半分気合」のまま終わっていました。今回はその気合の部分を、再現できる形にします。

## 先に結論

- **UniVRMの「Export」ボタンを押すだけでは、VRChatアバターはまず使える形になりません。** 今回のアバターでは、色が全部抜けて、揺れものも表情も0件でした。
- 使える形にするために要るのは次の4つです。
  1. 余計なものを落とす（NDMFのBake、非表示オブジェクトの除去）
  2. lilToonをMToonに変換する
  3. PhysBoneをVRMSpringBoneに変換する
  4. 表情（BlendShapeClip）を作る
- 4つとも手でやると面倒です。ただ、一度スクリプトにしておくとアバターが変わっても使い回せます。
- 段階を1つずつ上げながら、書き出した`.vrm`を読み込み直して確認しました。結果は次のとおりです。

| 段階 | やったこと | メッシュ | マテリアル | SpringBoneグループ | 表情クリップ | 見た目 |
| --- | --- | --- | --- | --- | --- | --- |
| s0 | 何もせず書き出し | 9 | 5（glTF標準シェーダー） | 0 | 0 | **灰色** |
| s1 | Bake＋不要物除去＋MToon変換 | 8 | 4（VRM/MToon） | 0 | 0 | 元にかなり近い |
| s2 | ＋PhysBone変換 | 8 | 4 | 8 | 0 | 同上 |
| s3 | ＋表情 | 8 | 4 | 8 | 13 | 同上 |

この記事では、VRM0.x形式で書き出しています。理由は[後述](#vrm0x-で書き出す理由)します。

## 注意

- 使ったのは、配布されている『Nutachisan』のunitypackageです。配布物にはVRMファイルも同梱されていましたが、**今回は参照せず、VRChat向けのunitypackageから自分で変換しました。**
- アバターの利用規約はそれぞれ違います。VRMへの変換や、変換物の配布・アップロードを認めているかは、必ず自分で確認してください。この記事で作った`.vrm`は配布しません。
- 実機ビューア（VSeeFace、VRoid Hubなど）での確認は**していません**。確認したのはUnityの中で`.vrm`を読み込み直した結果までです。

## 環境

| 項目 | バージョン |
| --- | --- |
| Unity | 2022.3.22f1 |
| VRChat SDK（Avatars） | 3.10.4 |
| NDMF | 1.14.8 |
| Modular Avatar | 1.17.1 |
| lilToon | 2.3.4 |
| UniVRM | 0.131.4 |

![元のアバター](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/01-original.png)

## 手順1: プロジェクトを作る

VCCのAvatarテンプレートからプロジェクトを作り、次のパッケージを入れます。

- Modular Avatar（NDMFも一緒に入ります）
- lilToon

今回は自動化のために、VCCのパッケージキャッシュから同じ構成を手で組みました。**VCCでテンプレートから作った場合と、中身は同じです。** 手で組む必要はありません。

## 手順2: unitypackageを取り込む

アバターのunitypackageを取り込みます。中を見ると、`Assets/lilToon/Shader/`にシェーダーが2つ同梱されていました。

lilToonをパッケージで入れている場合、これが重複します。インポートのダイアログで、`lilToon`のチェックは外しておくのが無難です。

今回はダイアログを出さずに取り込みました。同じGUIDのシェーダーがすでにあったためか、`Assets/lilToon`は作られず、そのまま使えました。

取り込んだあと、アバターのPrefabをシーンに置いてHierarchyを開きます。頭の下に`bangs_front`、`hair_side_L`、`mimi_L`などのボーンがあり、しっぽ`tail`はHipsの下にあります。後で揺れものにするのはこれらです。

![Hierarchy](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/04-hierarchy.png)

構成は次のとおりでした。

- SkinnedMeshRendererが9個。そのうち`Frypan`（フライパン）は**最初から非アクティブ**です。
- マテリアルは5つ。シェーダーは全部`lilToon`のアウトライン付き（`Hidden/lilToonOutline`）です。
- PhysBoneは8個（`bangs_front`、`bangs_R`、`Cap.001`、`hair_side_L`、`hair_side_R`、`mimi_L`、`mimi_R`、`tail`）。コライダーはありません。
- 表情は顔メッシュ`Body`のブレンドシェイプ56個です。あいうえお、まばたき、MMD系の表情が入っています。

![PhysBoneの設定](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/05-physbone.png)

## 手順3: UniVRMを入れる

Package Managerの左上の＋から「Add package from git URL」を選び、次の2つを順に入れます。

```
https://github.com/vrm-c/UniVRM.git?path=/Packages/UniGLTF#v0.131.4
https://github.com/vrm-c/UniVRM.git?path=/Packages/VRM#v0.131.4
```

**ハマった点:** 以前の記事では`path=/Assets/VRM10`でしたが、0.131.4では`/Packages/...`に変わっています。パスを間違えると見つからないエラーになります。

2つとも同じバージョンで揃えてください。`VRM`は`UniGLTF`の同じバージョンを要求します。

![Package Manager](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/06-package-manager.png)

## VRM0.x で書き出す理由

UniVRM 0.131.4には、VRM1.0用（`VRM10`）と0.x用（`VRM`）の2種類があります。前編ではVRM1.0にしましたが、今回は**VRM0.x**で書き出しています。

- VRoid Hub、VSeeFaceなど、手元でよく使うアプリがまだ0.x前提の場面が多いためです。
- lilToon標準の「Convert to MToon」が作るのは、VRM0.x用のMToon（`VRM/MToon`）です。

1.0にしたい場合は、前編の「Migrate To Vrm 1」で後から変換できます。

## 手順4: 何もせずにExportしてみる（s0）

まずは「素のまま」書き出します。アバターのルートを選び、メニューの`VRM0 > Export VRM 0.x...`を開きます。

![Exportウィザード](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/03-export-wizard.png)

開いた時点で、次の警告が出ます。

- `cloth (UnityEngine.Material): unknown shader: H...`（lilToonのシェーダーは知らない、と言われています）
- `Require Title.` `Require Version.` `Require Author.`（Metaの必須項目が空です）

**ここで引っかかったのが、1つ目の落とし穴です。** MetaのTitle、Version、Authorを入れないとExportボタンは押せません。入れて書き出し、`.vrm`をUnityに読み込み直した結果が次の画像です。左が元、中と右が書き出した`.vrm`です。

![何もしないで書き出した結果](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/02-naive-export.png)

**色が全部抜けて灰色になりました。** 書き出した`.vrm`の中身を見ると、次の状態でした。

- メッシュが9個。非アクティブだった`Frypan`まで入っています。
- マテリアルが5つ全部`VRM_USE_GLTFSHADER`（glTF標準のシェーダー）になっています。
- SpringBoneグループが0、表情クリップが0です。

灰色になる原因までは切り分けていません。いずれにしても、lilToonのマテリアルはそのままでは持ち越せません。

## 手順5: Bakeして、余計なものを落とす（s1の前半）

VRMに要らないものを先に落とします。

1. **NDMFのManual Bake。** Modular Avatarが付いたアバターでは必須です。今回のアバターにはModular Avatarのコンポーネントが付いていませんが、同じ手順を通しておくと他のアバターでも使い回せます。GUIならアバターを右クリックして`NDM Framework > Manual bake avatar`です。
2. **VRChat用コンポーネントの除去。** `VRCAvatarDescriptor`、`PipelineManager`、`VRCPhysBone`などです。PhysBoneは次の手順で変換するので、**変換してから**消します。
3. **非アクティブなオブジェクトと、無効なレンダラーの除去。** `Frypan`がこれにあたります。glTFのノードにはActive/Inactiveの情報がないので、消さずに残すと、メッシュとしてそのまま出力に入ります。

スクリプトからManual Bakeを呼ぶには、`AvatarProcessor.ManualProcessAvatar`をリフレクションで呼びます。

```csharp
var t = Type.GetType("nadena.dev.ndmf.AvatarProcessor, nadena.dev.ndmf");
MethodInfo method = null;
foreach (var m in t.GetMethods(BindingFlags.Public | BindingFlags.Static))
{
    if (m.Name != "ManualProcessAvatar") continue;
    var ps = m.GetParameters();
    if (ps.Length >= 1 && ps[0].ParameterType == typeof(GameObject)) { method = m; break; }
}
var args = method.GetParameters().Length == 1
    ? new object[] { src } : new object[] { src, null };
var baked = (GameObject)method.Invoke(null, args);   // 複製されたBake済みアバター
```

**ハマった点:**

- Bake前に`PrefabUtility.UnpackPrefabInstance`でPrefabを展開しておきます。
- Bakeすると`Assets/ZZZ_GeneratedAssets`に一時アセットが出ます。書き出しが終わったら消します。
- 元のアバターは触りません。必ず**複製に対して**作業します。

## 手順6: lilToonをMToonに変換する（s1の後半）

lilToonのマテリアルを`VRM/MToon`にします。

lilToonには、マテリアルのInspectorに「MToon(VRM)に変換」（英語UIではConvert to MToon (VRM)）というボタンがあります。UniVRMを入れてMToonシェーダー（`VRM/MToon`）が見つかると出てきます。ソースを読むと、これは**1マテリアルずつ保存先のファイルダイアログ（`SaveFilePanel`）が出る**作りでした。5個程度ならまだしも、衣装が多いアバターでは現実的ではありません。

そこで、同じ式を使って一括変換するスクリプトを書きました。やっていることは次のとおりです。

- メインテクスチャに、Main2nd/3rdやHSVGをベイクして焼き込みます。
- 影の色とテクスチャ、リムライト、アウトラインの幅と色をMToonの項目に写します。
- ベイクしたテクスチャは、プロジェクトの作業フォルダにPNGで出します。

今回のアバターは、変換後の見た目が元にかなり近くなりました。左が元（lilToon）、右が`.vrm`を読み込み直した結果（MToon）です。

![元とVRMの比較](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/07-orig-vs-vrm.png)

違いは、**縁取りが少し白っぽく出る**ことです。MToonのアウトラインとリムの計算が、lilToonと完全には一致しないためです。

### 別のアバターで遭遇した罠

今回のアバターでは出ませんでしたが、別のアバターで実際にハマった点を残しておきます。

- **MToonは、法線マップにもメインテクスチャのタイリングを使います。** lilToonで法線とメインのタイリングが違う素材は、服が「ガラス状に透ける」ように見えます。そういう素材は法線を使わないようにしました。
- **MToonは、アウトラインの幅を頂点カラーで変えられません。** lilToonの`_OutlineVertexR2Width`を使っている素材は、頂点カラーの平均を幅に掛けて近似しないと、メガネなどの細いパーツが黒く太ります。
- **MToonは追加ライトを足し合わせます。** 比較用のプレビューは、ライトを1本にしないと元より10%くらい明るく見えます。
- **lilToonのFakeShadow（乗算で重ねる影）は、MToonでは表現できません。** 不透明な黒い板になるので、そのサブメッシュは落としました。

## 手順7: PhysBoneをSpringBoneに変換する（s2）

VRChatの揺れものはPhysBone、VRMの揺れものはVRMSpringBoneです。仕組みが違うので、**パラメーターは「そのまま」ではなく写像する**必要があります。

今回の8本を変換した結果が次のとおりです。

| PhysBone（元） | VRMSpringBone（変換後） |
| --- | --- |
| Pull 0.5 / Spring 0.2 / Stiffness 0.2（`hair_side_L`など） | stiffness 2.4 / drag 0.71 |
| Pull 1 / Spring 0 / Stiffness 0.2（`Cap.001`） | stiffness 4 / drag 0.83 |
| Pull 0.2 / Spring 0.2 / Stiffness 0.2（`mimi_R`） | stiffness 1.2 / drag 0.71 |

今回の写像は、次の式です（係数は試行錯誤で決めた経験則です）。

- `stiffness = 4 × Pull + 2 × Stiffness`（0.1〜4に収める）
- `drag = 0.8 − 0.6 × Spring + 0.15 × Stiffness`（0.2〜0.95に収める）
- `gravity`は、連鎖の段数で上限をかけます。

**ハマった点:**

- **角度制限（`Limit Type: Angle` / `Polar`）はVRM0.xに存在しません。** 変換時に落ちます。ログにも`not representable in VRM0: dropped`と出ます。
- **PhysBoneのコライダーは、VRMでは球だけです。** 今回のアバターはコライダー0件だったので影響はありませんでしたが、カプセルは球の列に、Plane型は捨てることになります。
- **`Immobile Type: World`は、SpringBoneの`center`に写します。** 今回の髪は`Immobile 0.7〜0.8`なので、`center`をアバターのルートにしました。

### 揺れは本当に動くのか

変換したら、必ず動かして確かめます。Playモードで、頭を左右に振って止める動きをさせ、髪と耳の先端が**頭の座標系でどれだけ動いたか**を測りました。

| ボーン（先端） | s1（SpringBoneなし） | s3（あり） |
| --- | --- | --- |
| `bangs_front.002` | 0.00cm | 1.47cm |
| `hair_side_L.002` | 0.00cm | 1.63cm |
| `hair_side_R.003` | 0.00cm | 3.22cm |
| `mimi_L.001` | 0.00cm | 1.58cm |
| `mimi_R.001` | 0.00cm | 2.66cm |

SpringBoneなしでは、先端は頭に固定されたまま0.00cmです。ありでは、最大3.22cm動きました。

![頭を振った瞬間](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/09-sway-headshake.png)

上の画像は、左2枚がSpringBoneなし、右2枚がありです。それぞれ、左が頭を振っている途中（0.30秒）、右が止まった直後（0.52秒）です。見た目の差は小さいので、数値のほうで確認しています。

**もう1つのハマりどころ:** 最初は「アバターを前に走らせて急に止める」動きで確認しようとしましたが、**髪はまったく揺れませんでした。** 上の`center`をアバターのルートにしているため、ルート全体の移動は打ち消されるからです。壊れているのではなく、設計どおりです。揺れを確かめたいときは、頭など**centerの内側にあるボーン**を動かします。

なお、`ahoge`と`ponytail`にはPhysBoneが付いていないので、VRMでも揺れません。

## 手順8: 表情（BlendShapeClip）を作る（s3）

VRChatの表情は、Animatorのアニメーションで作っています。VRMには、ブレンドシェイプを束ねた**BlendShapeClip**で持っていきます。

顔のメッシュ`Body`には、すでに表情用のブレンドシェイプが入っています。名前で直接対応を付けました。

| VRMのプリセット | 使ったブレンドシェイプ |
| --- | --- |
| Blink | `blink` |
| A / I / U / E / O | `あ` `い` `う` `え` `お` |
| Joy | `eye_にこやか` ＋ `eyebrows_喜び` ＋ `mouth_口角上げ` |
| Angry | `eyebrows_怒り` ＋ `eye_下瞼上げ` |
| Sorrow | `eyebrows_哀れみ` ＋ `eye_和み` |
| Fun | `eyebrows_楽しい` ＋ `mouth_口角上げ` |
| LookUp / LookDown | `Looking Up` / `Loking Down` |

（`Loking Down`はアバター側のスペルミスですが、名前で引いているのでそのまま合わせました。）

```csharp
void Add(BlendShapePreset preset, string name, params string[] shapes)
{
    var clip = ScriptableObject.CreateInstance<BlendShapeClip>();
    clip.name = name; clip.BlendShapeName = name; clip.Preset = preset;
    clip.Values = shapes
        .Select(s => new BlendShapeBinding { RelativePath = path, Index = index[s], Weight = 100f })
        .ToArray();
    avatar.Clips.Add(clip);
}
Add(BlendShapePreset.Blink, "Blink", "blink");
Add(BlendShapePreset.A, "A", "あ");
Add(BlendShapePreset.Joy, "Joy", "eye_にこやか", "eyebrows_喜び", "mouth_口角上げ");
```

書き出した`.vrm`には、上の表の13個のクリップが入りました（ニュートラルを含みます）。読み込み直すと、中身が空のLookLeft/Right、Blink_L/Rが足されて17個に見えます。クリップごとに顔を撮った結果が次の画像です。左上から、Neutral、Blink、A、Joy、Angry、Sorrow、Fun です。

![表情の確認](https://raw.githubusercontent.com/fukuda-A-HU/blog/main/images/vrchat-to-vrm/08-expressions.png)

Blink、A、Joy（目を閉じる）、Sorrow（目を閉じる）ははっきり変わりました。AngryとFunは変化が小さめです。Angryは怒り眉と下瞼上げだけなので、ここは割り当てを調整する余地があります。

**ハマった点（確認用のスクリプト側の話）:** Unityの編集モードでは、`SetBlendShapeWeight`で値を変えても**描画に反映されない**ことがありました。SkinnedMeshRendererを一度`enabled = false`にして`true`に戻すと更新されます。ブレンドシェイプのデータが壊れているわけではなく（頂点の差分は元と同じでした）、**確認の方法の問題**でした。ここで「表情が効いていない」と早合点して、書き出し側を疑う所でした。

## 手順9: Metaを入れて書き出す

最後にMetaと書き出し設定を入れます。

```csharp
var meta = ScriptableObject.CreateInstance<VRMMetaObject>();
meta.Title = "Nutachisan (VRM trial)";
meta.Version = "1.0";
meta.Author = "trial";
meta.AllowedUser = AllowedUser.OnlyAuthor;                // 本人のみ
meta.ViolentUssage = UssageLicense.Disallow;
meta.SexualUssage = UssageLicense.Disallow;
meta.CommercialUssage = UssageLicense.Disallow;
meta.LicenseType = LicenseType.Redistribution_Prohibited;

var settings = ScriptableObject.CreateInstance<VRMExportSettings>();
settings.PoseFreeze = true;                               // T-ポーズ化
settings.FreezeMeshUseCurrentBlendShapeWeight = true;     // 現在のブレンドシェイプ値を頂点に焼く
settings.UseSparseAccessor = true;                        // ブレンドシェイプの容量を減らす
var bytes = VRMEditorExporter.Export(baked, meta, settings);
```

**ハマった点:**

- **Metaの権限は、配布元の規約に合わせます。** 迷ったら、本人のみ・再配布不可にしておきます。
- 作業用のコピー（Bake済みの複製）は、書き出したら**必ず破棄**します。残すと、読み込み直した`.vrm`と同じ位置に重なって描画され、確認にならなくなります。
- `.vrm`をAssetsに入れると、UniVRMが同じ場所に**`.prefab`を自動で作ります。** 読み込み直してレンダリングするときは、`.vrm`ではなくこの`.prefab`を読みます。インポート直後は`.prefab`がまだ無いことがあるので、少し待ってからもう一度読みます。

書き出した`.vrm`のサイズは約4.9MBでした（s0は約5.2MB）。

## ハマりどころまとめ

| # | 症状 | 原因 | 対処 |
| --- | --- | --- | --- |
| 1 | 書き出すと灰色になる | lilToonをUniVRMが知らない | MToonに変換する |
| 2 | Exportボタンが押せない | Meta（Title/Version/Author）が空 | 入力する |
| 3 | 非アクティブだった物まで出力に入る | VRMにはActive/Inactiveの情報がない | 事前に削除する |
| 4 | 揺れものが0件 | PhysBoneはVRMに持ち越されない | SpringBoneに変換する |
| 5 | 表情が0件 | Animatorの表情はVRMに持ち越されない | BlendShapeClipを作る |
| 6 | Convert to MToonが面倒 | 1マテリアルごとに保存ダイアログが出る | 一括変換スクリプトにする |
| 7 | 走らせても髪が揺れない | `center`をルートにしている（正常） | 頭など内側のボーンを動かす |
| 8 | UniVRMのgit URLが見つからない | 0.131.4から`/Packages/...`に変わった | パスを直す |
| 9 | 編集モードで表情が反映されない | 描画が更新されない（データは壊れていない） | レンダラーをオフ/オンする |
| 10 | 読み込み直しが二重に写る | 作業コピーが残っている | 書き出し後に破棄する |

## まだやっていないこと

- VSeeFace、VRoid Hubなど、**実機のアプリでの確認。** Unityの中で読み込み直しただけです。
- **glTF Validatorの実行。** 別のアバターでは、VRoid Hubで次の警告が出ました（アップロード自体は通りました）。
  - UVを持たないメッシュにテクスチャが付いている（`MESH_PRIMITIVE_TOO_FEW_TEXCOORDS`）
  - Skinのskeletonが関節の祖先になっていない（`SKIN_SKELETON_INVALID`）
  
  今回の`.vrm`は、JSONを自作のスクリプトで調べた限り、UVなしのプリミティブは0件、skeletonが不正なSkinも0件でした。ただし、Validatorそのものは回していません。
- FirstPerson、LookAt、MatCapの扱い。
- SpringBoneのコライダー。今回のアバターには無いので何も作っていません。髪が肩を貫通するアバターでは、手でコライダーを足す必要があります。
- VRChat用VRM Converterとの、今回の環境での比較。前編のメッシュのズレが今も起きるかは、再確認していません。

## まとめ

- VRChatアバターを、UniVRMのExportボタンだけでVRMにするのは難しいです。**マテリアル、揺れもの、表情の3つは、自分で持っていく**必要があります。
- 1つずつ段階を上げて、そのつど`.vrm`を読み込み直して確かめると、どこで何が失われたかが分かります。
- 数値で確かめられる所（メッシュ数、クリップ数、先端の移動量）は、数値で残しておくと、後から迷いません。

## 参考文献

- [UniVRMのインストール](https://vrm.dev/univrm1/install/)
- [VRM0.x のドキュメント](https://vrm.dev/vrm/vrm_about/)
- [lilToon](https://github.com/lilxyzw/lilToon)
- [NDMF / Modular Avatar](https://modular-avatar.nadena.dev/ja)
