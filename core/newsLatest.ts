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
                body: "**Check both ends of each note.** Turn on **Hold bars** to see when\nyou pressed on the left and when you released on the right. An orange\ntriangle points left for early, a green dot means on time and a blue\ntriangle points right for late. You can start late and still lift\non time, even with the pedal down.",
                zh: "**按下和松开分别看**　打开「持键时长条」，左端看按下，右端看松开。橙色左三角表示偏早，绿色圆点表示准时，蓝色右三角表示偏晚。即使按晚了，按谱松开仍会得到绿色圆点。踩着延音踏板时也按手指松键的时刻判断。",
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
