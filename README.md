# 避難安全検証 アクソメ・アニメーション

階避難安全検証法アプリ(kai_hinan_b1)の保存JSONを読み込み、ポンチ絵の配置と各室の天井高さ(Hroom)から立体(アクソメ)を作り、
煙の降下・伝播と避難の経過をアニメーションで表示します。判定値は kai_hinan_b1 の計算エンジンをそのまま使用します。

- `index.html` … 単体で動くページ(three.js は CDN から読み込み)
- `template.html` … 編集用の元ファイル
- 計算エンジンを最新に同期して作り直す:
  ```
  node extract_engine.mjs ../kai_hinan_b1_repo/index.html && node build.mjs
  ```
- URLの#で状態を指定可: `index.html#mode=room&fire=r2&t=0.8&az=45`
