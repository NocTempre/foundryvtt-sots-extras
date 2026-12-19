# Quick-start coverage

How the module covers each rule in the Losing Face primer, a row per rule
item, in our own words with the printed page. Values a row needs live where
the last column says (the owner's rule: every value has a GM-editable home).
`Done` is automated and specced; `Sheet` is a control the table uses by hand;
`GM` is judgment the table narrates, with nothing to automate; `Gap` is
missing.

## Rules items

| Rule item | Page | Status | How it is covered | GM edits it in |
| --- | --- | --- | --- | --- |
| Investigative abilities give information with no roll | LF p. 3 | GM | Dashboard shows who at the table can find each clue | Clue list on the dashboard |
| Spending an Investigative point | LF p. 3, 4 | Sheet | Spend dialog on the sheet; the system posts the spend | Ability item pool |
| Allegiance favours from Ally points | LF p. 3, 6 | Sheet | Allegiance rows with pools; dashboard counts them as finders | Hero sheet Allegiance rows |
| General test: spend plus a die against a Difficulty | LF p. 3, 7 | Done | Test dialog; the system rolls and judges | Ability item; system default Difficulty setting |
| Initiative passed from actor to actor | LF p. 3 | Done | The system's turn-passing tracker (the preset turns it on); each turn's card lets the one acting pass to anyone left, a foe too; the round's last picks the next round's opener, themself included | Combat tracker |
| Attack: combat ability against the target's Threshold | LF p. 3 | Done | Target's Threshold becomes the Difficulty; card marks hits | Foe sheet Thresholds; hero stats |
| Investigative point on an attack | LF p. 3 | Done | Attack dialog offers a point for the bonus | Rules values: attack |
| Best things in life on a roll | LF p. 3 | Done | Attack dialog offers an unchecked best thing; it is checked | Rules values: attack; hero sheet list |
| Extra targets on a high attack (the combat Talents) | LF p. 3, 7 | Done | Card says how many more nearby foes the attack reaches | Rules values: attack |
| Teamwork attack giving an ally your damage | LF p. 3 | GM | The ally rolls the damage; Apply goes to the named target | None needed |
| Damage: a die plus the weapon's modifier | LF p. 3 | Done | Roll damage, prefilled from the hit | A hero's weapon or a foe's attack item: its damage modifier |
| Spent points set the damage die's floor | LF p. 3 | Done | Damage formula floors the first die | None needed (the spend) |
| Critical hit adds a die | LF p. 3 | Done | Card badges it; damage adds the die | Rules values: attack |
| Investigative points buy damage dice | LF p. 3, 4 | Done | Damage dialog offers Investigative points | Rules values: attack |
| Armor and Grit reduce damage | LF p. 3 | Done | Apply subtracts them | Foe sheet; hero stats |
| Investigative point: bonus on a related General test | LF p. 4 | Done | Test dialog offers a point for the bonus | Rules values: abilities |
| Investigative point: Armor or Grit for a round | LF p. 4 | Done | Spend dialog, in combat; ends when the round turns | Rules values: abilities |
| Investigative point: Threshold raised for a round | LF p. 4 | Done | Spend dialog, in combat; ends when the round turns | Rules values: abilities |
| Investigative point: favourable impression, stretched ability, listed or unique effects | LF p. 4 | GM | The spend posts; the GM rules the effect | None needed |
| Talent at a General rank | LF p. 7 | Done | Sheet marks the Talent circle; the rules' rank gates Talents | Rules values: abilities; ability item |
| Refresh tokens from defeated foes into a party pool | LF p. 7 | Done | Defeat in the tracker or foe sheet; Claim on the hero sheet | Foe sheet Refresh; party pools; rules values: refresh rate |
| Mooks give one token each | LF p. 7 | Sheet | A foe's Refresh field holds it | Foe sheet Refresh |
| Bind Wounds heals others, and yourself less | LF p. 7 | Done | The Bind Wounds test dialog's Restore Health button: whom and how many points; through the GM for another's hero; a heal that restores nothing spends nothing | Rules values: abilities |
| Sway restores Morale, others more than yourself | LF p. 7 | Done | The Sway test dialog's Restore Morale button, as Bind Wounds | Rules values: abilities |
| Maneuver: hit, then accept the effect or take damage | LF p. 7 | Done | Maneuver field; defender's Accept or Take | Rules values: maneuver |
| Difficulty quick reference | LF p. 8 | Done | Test dialog names the level | Rules values: difficulty |
| Sorcery: attack on Health or Morale, standard effects through Spheres | LF p. 8 | Done | Sorcery attacks either track; Spheres on the sheet | Hero sheet Spheres |
| Corruption on damage: a die and a bonus each | LF p. 8 | Done | Damage dialog's Corruption field | Rules values: Corruption |
| Corruption for area, unique spells or new maneuvers | LF p. 8 | GM | The spend posts and must be addressed | None needed |
| Address Corruption inward: Health test | LF p. 8 | Done | Address card's Inward button | Rules values: Corruption |
| Address Corruption outward: allies' Morale tests and loss | LF p. 8 | Done | Allies' card; a failure costs the loss | Rules values: Corruption |
| Health and Morale bands and their tests | LF p. 9 | Done | Band cards with the test; badge on the sheet | Rules values: Health, Morale |
| Band Difficulty rises, and the rise that lasts the adventure | LF p. 9 | Done | Test dialog adds them; GM clears the lasting rise | Rules values; hero sheet |
| Out of the scene at the last band | LF p. 9 | Done | Card says so | Rules values |
| Healing and bolstering at half effect in the second band | LF p. 9 | Done | Healing divided in the patient's second band (rounded down: our reading) | Rules values: abilities |
| Losing Health while bleeding, until stabilised | LF p. 9 | Done | A failed Health test in the second band marks the hero bleeding; its card's buttons take the loss and roll the test that stops it. The two figures are printed only in the core book: typed by hand without it | Rules values: injury and defeat |
| Spends limited at the last band; broken heroes' choices | LF p. 9 | GM | The GM rules it | None needed |

## Talents

| Talent | Page | Status | How it is covered |
| --- | --- | --- | --- |
| Dodge (Athletics) | LF p. 7 | Done | Dodge button on a Warfare hit; Athletics test above the attack |
| Plenty of Leeches (Bind Wounds) | LF p. 7 | Done | At the Talent rank, healing yourself counts as healing another |
| Fast Hands (Burglary) | LF p. 7 | GM | A free action, ruled at the table |
| Flashback (Preparedness) | LF p. 7 | GM | Narrated |
| Where'd She Go? (Stealth) | LF p. 7 | GM | Narrated |
| Blast (Sorcery), Play to the Crowd (Sway), Cleave (Warfare) | LF p. 7 | Done | Extra targets on the attack card |

## Ability descriptions on hover

| Item | Page | Status | How it is covered |
| --- | --- | --- | --- |
| Investigative abilities: what each does and its sample spend | LF p. 5, 6 | Done | Imported into the Abilities journal (players read it, the GM edits it; a re-import rewrites the book's pages); shown on hovering the name |
| General abilities: what each does and its Talent | LF p. 7 | Done | As above, with the Talent's line |

## The core book

Each shows only once its values are in. Rules values and tables are edited in
the Rules values form; what a hero or a fight keeps, on its sheet or screen.

| Rule item | Page | Status | How it is covered |
| --- | --- | --- | --- |
| Making a hero: steps, build points, younger and older heroes | SotS p. 11, 19, 225 | Done | Quick references; the sheet's building tally |
| Templates for a new hero | SotS p. 45 | Done | Picked in the building tally; the changes wait for a yes |
| Alertness and Stealth modifiers | SotS p. 57 | Done | The test dialog: a foe on the lookout or in hiding, and the hero's own Vigilance |
| Retrying a failed test | SotS p. 58 | Done | The failed test's card: at least a point more than the last try; not for attacks, nor for tests a card asked for |
| A flat cost in points, with no roll | SotS p. 57 | Sheet | Points are typed on the sheet |
| Enemies, Grudges, low Repute | SotS p. 54, 210 | Done | The GM's panel spends them; what a point buys is the GM's |
| Contests, chases and races; others in on a test | SotS p. 58, 59 | Done | A window on every seat; a question to the others on the test dialog |
| Ranges, cover and surprise | SotS p. 63 to 77 | Done | Fight screen; the attack's Difficulty |
| What a weapon's modifiers do | SotS p. 133 | Done | Attack items' tags; a worn weapon's Armor, Grit and lower Threshold |
| Bigger criticals, striking extra foes, teamwork | SotS p. 68 to 70 | Done | Attack and damage cards |
| A maneuver softened | SotS p. 72 | Done | The defender's card |
| Protective wards | SotS p. 76 | Done | Woven on the fight screen, drawn on from the damage card |
| Injury, defeat, broken Morale, Mook waves | SotS p. 78 to 83 | Done | Cards and tracker marks; a wave from the fight screen |
| Falls, fire, heat and cold, no air | SotS p. 88 | Done | The GM's Hazards tool |
| Blindness | SotS p. 84 | Done | Foundry's blind status, from the token or the Hazards tool; each test and attack then asks how much sight matters |
| Poisons and diseases | SotS p. 85, 138 | Done | Items; the test to resist moves a disease a stage, or settles a poison's effect; when to test is the GM's |
| Traps | SotS p. 96 | Done | Foes with no tracks |
| Rest, between adventures, advancement | SotS p. 79, 98 | Done | The GM's rest tool, whole party, with Undo; spends on the sheet |
| Corruption over an area; a scene's scars | SotS p. 114, 119 | Done | The damage dialog; the scene's own stage |
| Curses, true names, glyphs | SotS p. 121 to 124 | Done | Sheet lists and the cast's cards; a curse's effect is the GM's |
| Learning sorcery, unique spells, rituals, death curses | SotS p. 102 to 124 | GM | Read in the Sorcery and Corruption journal |
| Wealth, Lifestyle, treasure | SotS p. 125 to 130 | Done | Sheet pick; the rest tool works out treasure |
| What can be carried, what things cost | SotS p. 131 | GM | Read in the Wealth and Lifestyle journal |
| Gear, protective and sorcerous | SotS p. 134 to 146 | Done | Items that count while worn: Armor, Grit, Threshold, swimming, dodges, lent Corruption, maneuvers |
| A stave's or grimoire's Spheres; uses of runes and tokens | SotS p. 141 to 146 | Done | Items open their Spheres while worn, count their uses and work from their tags; swapped ranks and the like are read on the item |
| Danger levels, special abilities, bestiary | SotS p. 155 to 200 | Done | Foe sheet picks; a special's note shows when used, and one with more than one cost asks; a Threshold, Armor or Grit it has only at times |
| Optional rules | SotS ch. 8 | Done | Three switches in the module settings; the rest is advice in the GM journal |
| City, world, plot hooks | SotS ch. 9, 10 | Done | Journals; hooks are clues to drag into a scene |
| The adventure | SotS ch. 11 | Done | Scenes, clues, beats and foes on the dashboard; a house's rooms in any order; travel as a montage round the table |
