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
| Losing Health while bleeding, until stabilised | LF p. 9 | GM | By hand on the track | Hero track |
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
