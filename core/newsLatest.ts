// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2026-12-24",
        label: null,
        entries: [
            {
                body: "**Keep your score guides from one piece to the next.** In Settings under\nReading, choose Compare with the score, Beat dots and Hold bars. Changes\non a piece carry over too. If you bring back the on-screen keys while\ncomparing, they stay visible the next time you practise.",
                zh: "**换曲后保留谱面提示**　在[设置](/settings)的「识谱」里找到「谱面提示」，可以分别开启「五线谱对照」「节拍点」和「持键时长条」。在乐谱的「你的弹法」里调整也会保存。用触屏练习时，在对照模式下打开「显示琴键」，下次打开乐谱就能直接弹。",
                twip: true,
            },
        ],
    },
    {
        date: "2026-12-21",
        label: null,
        entries: [
            {
                body: "**Go straight back to a tricky bar.** Finish a piece at your own pace.\nIf you missed notes or slowed down several times close together, tap\nthe suggested bars under your grade to practise them on repeat.",
                zh: "**重练容易卡住的小节**　打开[音阶练习](/play/scale-c-major)，选「按你自己的速度」。在第 2 和第 3 小节各弹错一次再改正，弹完整首曲子。点击成绩下方的「重练第 2–3 小节」，就会从第 2 小节开始，弹完第 3 小节自动回到第 2 小节。\n\n连续几个音明显变慢时也会推荐重练。偶尔错一个音，练完不会弹出建议。",
                twip: true,
            },
            {
                body: "**See when to lift each finger.** Turn on Hold bars under How you play.\nRelease a key when the bar above the note reaches the green band. Orange\nmeans you lifted early, green on time and blue late. Each note in a\nchord has its own bar. This works with MIDI and the computer or on-screen\nkeyboard. With reduced motion, the bar turns green without sliding.",
                zh: "**持键时长条**　打开[和弦练习](/play/chords-c-major)，在「你的弹法」里开启「持键时长条」。按住和弦的三个音，一个提前松开，一个等横条进入绿色区域时松开，另一个多按一会儿。三条横条按音高由上到下排列，橙色表示松早了，绿色表示合适，蓝色表示松晚了。\n\n「节拍点」「持键时长条」「五线谱对照」可以分别开关。开启系统的「减少动态效果」后，小点保持静止，该松手时横条直接变绿。使用 MIDI 琴、电脑键盘或屏幕琴键都能看到持键反馈，麦克风输入不判松键。",
                twip: true,
            },
            {
                body: "**Follow the beat.** Turn on Beat dots under How you play. The dots move\nabove the staff as you listen or play. A green dot means you played in\ntime, orange a little off and red further off. Your grade stays the same.",
                zh: "**节拍点**　打开[音阶练习](/play/scale-c-major)，在「你的弹法」里开启「节拍点」。点「试听」，跟着谱表上方的小点数拍子，最大的一颗是小节的第一拍。\n\n选「按你自己的速度」，点「练习」。从中央 C 开始均匀弹奏，下一次落键试着晚半拍。绿色表示合拍，橙色表示稍有偏差，红色表示偏差较大。提示不影响成绩。",
                twip: true,
            },
            {
                body: "**Practise at the speed you chose.** Listen, Practice and Keep up now\nagree with the tempo dial on scores with no opening tempo mark.",
                zh: "**练习速度**　没有标注起始速度的乐谱也会按设定的速度试听、练习和跟拍。打开[音阶练习](/play/scale-c-major)，设为 120 BPM，点「试听」，每个四分音符应占半秒。",
                twip: true,
            },
        ],
    },
];
