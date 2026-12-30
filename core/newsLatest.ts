// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

// Generated from changelog.yaml by dev/changelog.mts — do not edit.
//
// The newest releases, in the page's own bundle so the /news document says what
// changed without waiting for a fetch. The rest of the list is fetched.

import type { Release } from "./changelog";

export const LATEST_RELEASES: Release[] = [
    {
        date: "2026-12-30",
        label: null,
        entries: [
            {
                body: "**Keep your hands on the keys.** Start a new passage in **Daily\npractice in sections** once. Lift the last key to return to the\nbeginning. Two steady, accurate passes in a row switch hands\nautomatically. Follow each hand’s progress and the last pass’s\nfeedback above the score. Exit whenever you like.",
                zh: "**分段练习，双手不用离开琴键**　在「每日分段练习」练新段时，点一次「练习」就能连续弹。松开最后一个键后自动回到段首，连续两遍达标就自动换手。谱面上方会显示右手、左手和双手的进度，以及上一遍的表现。中途退出会保留已完成的进度。",
                twip: true,
            },
        ],
    },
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
];
