# StreamTimeBar

StreamTimeBar は、配信の残り時間を OBS のブラウザソースに表示するための Electron アプリです。パネルから設定した内容がローカル WebSocket を通じてオーバーレイに即時反映されます。

## 主な機能

- 開始/終了時刻または残り時間指定によるタイマー管理
- 延長ボタンで終了時刻を簡単に加算
- タイトル・残り時間・終了時間・目盛りの表示切り替え
- OBS ブラウザソース向けオーバーレイ (`http://localhost:3210/overlay`)
- マーカー画像のドラッグ＆ドロップアップロード（`uploads/` に保存）
- Electron Store を利用した設定の自動保存
- Windows 向け NSIS インストーラ生成（electron-builder）

## 開発

```bash
cd app
npm install
npm run dev
```

`npm run dev` はビルド後に Electron アプリを起動します。

## ビルド

```bash
cd app
npm run build
```

## インストーラ作成

```bash
cd app
npm run dist
```

生成されたインストーラは `app/release` 配下に出力されます。
