// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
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
    {
        date: "2026-12-16",
        label: null,
        entries: [
            {
                body: "**Loop practice counts.** Choose At your own pace and turn on Loop under How\nyou play. Each pass adds your notes and playing time to Stats. Stop partway\nthrough a pass and the part you played counts too. A loop earns no grade.",
                zh: "**练习计数**　在「你的弹法」里选「按你自己的速度」，打开「循环」。每轮都会记录音符数和弹奏时长，中途停下也会计入已弹的部分。时长按分钟显示。\n\n打开[音阶练习](/play/scale-c-major?loop=1-1)，点「练习」，从中央 C 开始弹 do、re、mi，再点「练习」停止。[统计](/stats)里的「已弹奏音符」应增加 3 个。",
                twip: true,
            },
            {
                body: "**See the keys you play on the staff.** Under How you play, turn on Compare\nwith the score. Green notes show what you play, including wrong keys.\nAt your own pace, the background is green for a clean note or chord\nand amber for a mistake. An extra note disappears when you release\nthe key. The amber background stays after you correct the mistake.",
                zh: "**琴键对照与背景框**　打开[和弦练习](/play/chords-c-major)，在「你的弹法」里选「按你自己的速度」，开启「五线谱对照」，再点「练习」。屏幕琴键会收起，触屏弹奏可点「显示琴键」。\n\n**绿色音符**显示你弹的音，包括错音。**背景框**区分对错。按住中央 C 和右边的 B，两个音符都会变绿。C 带绿色背景框，B 带琥珀色框。继续按住这两个键，再弹 E、G，四个音符都会变绿。松开 B，错音就消失，谱上的和弦保留琥珀色框。重新开始，直接弹对 C、E、G 就会留下绿框。\n\n若开关变灰，请先关闭「视奏这首曲子」和「隐藏音符」。",
                twip: true,
            },
        ],
    },
];
