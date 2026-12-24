# Graphics automation publication boundary

On 2026-11-13 the user approved progressing Claude implementation / Codex review. GitHub Pages serves main directly. Install only the automation control on main; candidate source and PRs use the pinned codex/graphics-baseline branch (PR #16). Do not merge graphics into main just to activate the worker. Reference images and per-screen Issues remain shared.

At most three repair rounds; no automatic merge, public release or paid API fallback. Repository-scoped Claude OAuth and a successful authenticated pilot are required. Codex manual review responded on PR #17; recurring bot-triggered review still needs testing. See GRAPHICS_LOOP.md.

## Base dashboard

The base opens from the sidebar and uses the existing game state for the village, next raid, five queue entries, current work, next goal and reserves. The village keeps its separate background and animated elements. In the desktop grid the enemy preview and queue sit to the right of the village and bottom cards. At 1280×720 and 1920×1080 the standard dashboard fits without scrolling. Smaller layouts retain vertical scroll.

The 2026-11-24 visual direction uses dark green surfaces and layered brass edges. Warm highlights emphasize the selected base tab, raid timer and equipment action. [777 HERO screenshots](https://store.steampowered.com/app/5457010/) informed the treatment of metal and light.

## タイトルメニューの見た目

背景の絵と動きは独立した層を維持する。大きな囲いを外して、既存の
「つづきから」「はじめから」「設定」「実績」を直接配置する。主操作だけ
木地と真鍮の形で強調し、無効・フォーカス・押下は別々に区別する。
画像には文字や操作を焼き込まず、既存の翻訳・セーブ情報と操作を維持する。

## 控えから開いたとき

保存画面を最初に開き、開いた控えの日時と「このバックアップから続ける」を一番上に置く。選ばずに閉じると、時間は止まったままで、保存の警告を出し続ける。本体も控えも読めない場合は、元のデータを自動では上書きしない。
