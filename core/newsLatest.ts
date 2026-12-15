// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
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
    {
        date: "2026-11-17",
        label: null,
        entries: [
            {
                body: "**A rhythm round always has something to clap.** At the levels where rests sit beside\nthe beats, a round could come up as nothing but rests — a line to read with no tap in\nit, where any tap you gave counted as a spare one. Every round now asks for at least\none.",
                twip: true,
            },
        ],
    },
];
