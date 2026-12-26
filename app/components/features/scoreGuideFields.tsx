// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { UsePrefsResult } from "../../hooks/usePrefs";
import { m } from "../../paraglide/messages.js";
import { SwitchField } from "../ui/fields";
import { SettingsSection } from "../ui/settingsSection";

// Settings edits the saved choices. A score can temporarily suspend the guides.
export function ScoreGuideFields({
    prefs,
    update,
    available = true,
}: UsePrefsResult & { available?: boolean }) {
    const comparing = available && prefs.scoreComparison !== "off";
    return (
        <SettingsSection level={3} title={m.score_guides_title()} hint={m.score_guides_hint()}>
            <SwitchField
                label={m.score_compare_toggle()}
                checked={comparing}
                onChange={(on) => update({ scoreComparison: on ? "staff" : "off" })}
                help={m.score_compare_hint()}
                disabled={!available}
            />
            {comparing && (
                <div className="ps-4">
                    <SwitchField
                        label={m.action_show_keyboard()}
                        checked={prefs.scoreComparison === "keys"}
                        onChange={(show) => update({ scoreComparison: show ? "keys" : "staff" })}
                    />
                </div>
            )}
            <SwitchField
                label={m.practice_heat_toggle()}
                checked={available && prefs.practiceHeat}
                onChange={(practiceHeat) => update({ practiceHeat })}
                help={m.practice_heat_hint()}
                disabled={!available}
            />
            <SwitchField
                label={m.beat_dots_toggle()}
                checked={available && prefs.beatDots}
                onChange={(beatDots) => update({ beatDots })}
                help={m.beat_dots_hint()}
                disabled={!available}
            />
            <SwitchField
                label={m.hold_bars_toggle()}
                checked={available && prefs.holdBars}
                onChange={(holdBars) => update({ holdBars })}
                help={m.hold_bars_hint()}
                disabled={!available}
            />
        </SettingsSection>
    );
}
