// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2026-12-29",
        label: null,
        entries: [
            {
                body: "**Two timing targets on one bar.** Turn on **Hold bars** and aim\nto press at the first tick and lift at the second. The filled span\nshows when you actually held the key. Each tick turns orange for\nearly, green for on time or blue for late.",
                zh: "**一根长条，两条刻线**　打开「持键时长条」，第一条刻线表示应按下的时刻，第二条表示应松开的时刻。填色部分是你实际按住的时间。按下和松开都晚了相同的时间，填色部分就会整体右移。两条刻线分别用橙色、绿色和蓝色表示偏早、准时和偏晚。",
                twip: true,
            },
            {
                body: "**Early notes follow the upcoming beat.** In **Keep up**, an early\neighth note after a quarter now uses the eighth note's timing window.\nAll fingers in a chord keep the same target across the beat.",
                zh: "**提前按键也按目标音判断**　跟拍时，四分音符后面紧接八分音符，提前弹出的八分音符会按自己的时值判断。同一和弦的各个音即使跨拍按下，也共用一个目标时刻。",
                twip: true,
            },
        ],
    },
    {
        date: "2026-12-26",
        label: null,
        entries: [
            {
                body: "**Build speed with two clean passes.** The tempo trainer adds 5 BPM\nafter you play the same piece or loop twice in a row without wrong or\nmissed notes. A mistake resets the count and keeps the tempo, even\nwhile finishing the last chord late. Listen stays at the speed you chose.",
                zh: "**连对两遍再提速**　打开「速度训练」，连续两遍弹对同一首曲子或循环选段，下一遍就会加快 5 BPM，最高到你设定的目标速度。错音或漏音会重新计数，速度保持不变。跟拍时，最后一拍补弹期间的错音也算。试听不会触发提速。",
                twip: true,
            },
            {
                body: "**See why a note was wrong.** Turn on **Compare with the score** to\nspot a wrong octave, a neighbouring key or a different pitch. A hint\nabove the score shows the key you played and the one to try next.\nScreen readers announce the correction once, even with the keys open.",
                zh: "**分清错音的原因**　开启「五线谱对照」，弹错时顶部控制栏会提示「八度错误」「相邻琴键」或「其他音高」。箭头从实际弹出的音指向应弹的音。显示琴键时，读屏软件也只播报一次纠正提示。关闭正确琴键提示时，只显示错音类型。",
                twip: true,
            },
            {
                body: "**Find your tricky bars on the score.** An amber mark gets darker each\ntime you miss a note in that bar and fades as you play it correctly.\nFinish a piece or a loop to update the marks on this device. You can\nhide them under **Score guides**.",
                zh: "**在谱面上看到自己的薄弱小节**　每弹完一遍全曲或选段循环，错音、漏音所在的小节会标上琥珀色。反复出错，颜色就加深，练对后逐渐淡去。记录保存在本机，可在「谱面提示」里隐藏「薄弱小节」。",
                twip: true,
            },
        ],
    },
];
