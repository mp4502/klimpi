// SPDX-FileCopyrightText: The Klimpi Authors
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { ExerciseSource } from "../stores/exerciseSource";
import type { ResolvedScore } from "../stores/manifest";
import type { SongSource } from "../stores/songSource";

// Once the local catalogue has been checked, play and the practice picker must
// resolve a shared id in the same order. A failed source cannot rule out a match.
export async function resolveRemoteScore(
    id: string,
    exercises: ExerciseSource,
    songs: SongSource,
): Promise<ResolvedScore> {
    const exercise = await exercises.resolve(id);
    if (exercise !== null && exercise !== "unavailable") {
        return exercise;
    }
    const song = await songs.resolve(id);
    if (song !== null && song !== "unavailable") {
        return song;
    }
    return exercise === "unavailable" || song === "unavailable" ? "unavailable" : null;
}
