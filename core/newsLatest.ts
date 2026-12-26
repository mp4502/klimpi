// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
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
];
