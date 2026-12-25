// Type-check only: the settings and flags this module reads or writes, for fvtt-types.
import "@league-of-foundry-developers/foundry-vtt-types/configuration";

declare module "@league-of-foundry-developers/foundry-vtt-types/configuration" {
  interface SettingConfig {
    "sots-extras.gumshoePresetVersion": number;
    "sots-extras.themeArt": string;
    "sots-extras.partyPools": import("./sheet/lists.mjs").Pool[];
    "sots-extras.art": Record<string, string>;
    "sots-extras.rules": Record<string, number>;
    "sots-extras.rulesBooks": Record<string, import("./rules/sources.mjs").Said>;
    "sots-extras.importUnderWay": { page?: string, at?: number };
    "sots-extras.importReport": Partial<import("./importer/report.mjs").Report>;
    "sots-extras.readings": import("./importer/readings.mjs").Reading[];
    "sots-extras.dashboard": Record<string, { scene?: number; visited?: number[]; found: Record<string, { by?: string }> }>;
    "sots-extras.stage": Record<string, unknown>;
    "sots-extras.board": { run?: string; boards?: Record<string, import("./dashboard/board-math.mjs").Board> };
    "sots-extras.folded": string[];
    "sots-extras.sheetLayout": string;
    "sots-extras.sheetMini": Record<string, boolean>;
    "sots-extras.books": Record<string, { at: number; art: number; foes: number; heroes: number }>;
    "sots-extras.officialSheets": import("./importer/sheet-keep.mjs").Listed;
    "sots-extras.library": { path: string; book: string; label: string; use: string }[];
    "investigator.defaultTestDifficulty": number | null;
    "investigator.firstRun": boolean;
    "investigator.offeredTrailOfCthulhuRules": boolean;
    "investigator.systemPreset": string;
  }
  interface FlagConfig {
    Folder: {
      "sots-extras": { otherGamesFolder: boolean; packsWereIn: Record<string, string | null> };
    };
  }
}
