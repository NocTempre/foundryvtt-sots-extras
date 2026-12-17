// Type-check only: the settings and flags this module reads or writes, for fvtt-types.
import "@league-of-foundry-developers/foundry-vtt-types/configuration";

declare module "@league-of-foundry-developers/foundry-vtt-types/configuration" {
  interface SettingConfig {
    "sots-extras.gumshoePresetVersion": number;
    "sots-extras.themeArt": string;
    "sots-extras.partyPool": number;
    "sots-extras.factions": Record<string, string>;
    "investigator.defaultTestDifficulty": number | null;
    "investigator.firstRun": boolean;
    "investigator.systemPreset": string;
  }
  interface FlagConfig {
    Folder: {
      "sots-extras": { otherGamesFolder: boolean; packsWereIn: Record<string, string | null> };
    };
  }
}
