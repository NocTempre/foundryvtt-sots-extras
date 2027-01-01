# Changelog

## 2026.12.31.1

Works with GUMSHOE 10.135, and a new hero can have a weapon or armor of their own
that counts in play.

Every world made since 2026.12.25 keeps working, with nothing you have to import
again. Import the core book again if you want its examples of iconic gear, the
Damage Modifier for each size of a weapon, and what its items do when pressed.

**Armor that lay switched off on a Gear list counts after the update.** Take off the
list what a hero does not use.

**GUMSHOE 10.135**

- Its contest and challenge buttons, status icons and item types for other games
  no longer show, and its new rules stay off. 10.133 still works.
- On the Party sheet, a click on a hero's points opens the window to roll or spend
  them.
- If a roll or a spend is refused, nothing is paid, and nothing chosen for it is left
  for the next one.
- **2026.12.31 on GUMSHOE 10.135 can't strain Health or Morale below 0:** the roll is
  refused. This release mends it.

**Gear**

- In Making a hero, the gear step has **Signature weapon**, whose size sets its
  Damage Modifier, **Signature armor** of one of the book's kinds, and **From
  examples**, with all your books have that costs nothing. Only the GM can change a
  number that comes from the size or the kind.
- What an item does, such as Armor 2, stands in boxes under its name, with a token
  for each use it has left. A filled box is pressed: a shield's Full Cover is set
  on its own tokens, a disguise or a bait puts its effect on, and what starts or
  dampens a fire opens the GM's Hazards window. You can give any item these on its
  own window.
- Gear is no longer worn or taken off. What is on the list counts, the best Armor
  and Grit alone. Only what changes a hero's ranks or Repute, or leaves them open,
  is turned on and off in its box.
- The star that marks iconic gear stands before the name, and has its own row in
  the Style window.
- Gear made in one go can be dragged into another order at the first try.
- In the Style window, **On the page** moved to the tab **Paper and words**, so the
  colours fit a small screen.
- **Edit the sheet** has the Grit that iconic gear gives and how many pieces it
  takes, for each hero.

**Rolls**

- A General ability with no ranks is rolled only with the GM's leave, as the core
  book has it: Roll is grey until the player checks off a best thing in life or the
  GM right-clicks it. Attacks, and tests the GM asks for, are rolled as before.
- On a card, **Undo**, **Undo the points** and the GM's **Accept** and **Refuse** look
  like the module's other card buttons, not Foundry's.

**Making a hero**

- A hero may have ranks in both Corruption and the high fantasy article's Divinity:
  the Sorcery step marked them as over the rules. Only Corruption and an ability that
  takes its place, such as Thaumaturgy, rule each other out (SotS p. 222).

**Known**

- On GUMSHOE 10.133, if another module or a macro stops a roll's card, the hero's own
  points are spent all the same. On 10.135 they come back.

**For those who run the tests**

- The live tests import each book once a run and wait for what happens, not for a
  fixed time. They list a second thing of Foundry's own as known, and show it each
  time: one of its four fonts did not load as a window was detached.

## 2026.12.31

Open questions remind you of what one scene leaves open and another needs, the
clue board is now an Adventure board that shows rewards too, an Undo puts back
exactly what was there, and importing the books is faster.

Every world made since 2026.12.25 keeps working, with nothing you have to import
again. Import a book again if you want what is new from it: its open questions, the
parts that hold an adventure's endings, and the text some scene notes were missing.
What you changed and the answers you typed stay as they are.

**What you may notice first**

- **Chat cards from before this update have no Undo.** The new Undo needs to know
  what was there before, and older cards didn't keep that.
- **The Clue board is called the Adventure board**, and stands where it did.

**Open questions**

- What a scene leaves open and a later one needs is now an entry of its own: what
  the table answers before play, what the GM decides, and what the heroes did. It
  stands in every scene that needs the answer, on the Adventure board and in a
  list of its own in the Clue manager. You can write, change and reorder them by
  hand, and an import brings each book's.
- The title scene tells the GM how many of the questions an adventure needs are
  still unanswered. Players see a question of a scene not yet reached only once
  the party gets there or you show it.
- **Reset this adventure** takes back the table's answers. What you decided and
  what the heroes did have a line of their own, not ticked at first. With **The
  book's own text**, a question you changed gets the book's words back.

**The Adventure board**

- Clues, open questions and rewards each have a frame and an icon of their own,
  and orange marks what the adventure needs. You can change the icons, frames and
  two of the colours in the Style window.
- The rewards an adventure keeps stand in its last scene, to give or to show
  ahead. One already given is not ticked to be given again.
- Two GMs who end the same adventure at once give what the rules add, such as
  Advancement points, only once. The second is told why nothing more was given.

**Importing**

- An import of all the books is about a quarter to a third faster, and it no
  longer stands still while another browser tab is in front.
- A scene's notes keep the book's text after a sidebar or a stat block, and
  endings printed in a sidebar or under Conclusion are parts of their scenes. The
  import names a sidebar that takes text it should not.
- An import cut short no longer doubles the fight it was making, and one ended
  partway still offers every picture it had brought in.
- An adventure's title you type over in the importer's **Inspect** tab reaches its
  journal, its folders and its open questions.

**Undo**

- An Undo puts back exactly what was there before that one action, whatever
  changed since. Undoing a hit on a foe with numbers of its own for the fight no
  longer changes the foe's sheet.

**Heroes and helping**

- Picking another Lifestyle always brings its Repute: on the edited sheet, in
  Making a hero and from an official character sheet. Making a hero also counts
  the Repute typed on the sheet.
- A hero who answers a call for help pays as the answer is noted, so a second
  answer, or one after the roll, never takes points.

**Typing and windows**

- A number typed quickly after another in a rules table is no longer lost or put
  in the row below, and a sheet no longer writes an older value over a newer one.
- What you type in a drawer or on a page of a sheet is no longer lost when the
  window redraws at that moment.
- A window with changes not saved that you had detached comes back into the game
  when its browser window is closed, and asks about them there. The Rules values
  and Style windows used to lose the changes, and the window of an Ancestry or
  Profession could not be opened again until a reload.
- A changed style reaches every open window at once.

**Known in Foundry itself:** close a detached window within about a second of
detaching it, and that sheet may not open again until you reload, and what was not
saved in it is lost. Foundry's own journals get stuck the same way. Let the new
window finish loading first.

## 2026.12.30

An adventure can be reset and an import paused, a clue can stay with the heroes
who found it, and the buttons at the left are sorted. Many faults are fixed.

Your world stays as it is, with nothing you have to import again. One thing you may
want to: the pins of the city and world maps that come from PDFs of their own now
stand clear of the names and numbers printed there. Pins already in your world move
only when you import that map again; a pin you moved yourself stays.

**What you may notice first**

- **The buttons at the left have moved.** **Stage Manager** holds the views and
  drawers, the GM's new **Run the scene** what they set off, and **Quick
  references** five topics whose windows have a tab for each table. Which button
  a table stands under, and in what order, is the GM's to change in Rules values.
- **New imports put a book's ready-made heroes in a compendium** of their own, for
  you to drag in those who are played. The importer's report opens it. Heroes
  already in your world stay there.

**Books and adventures**

- An adventure can be reset to before it was played: everything, or only the
  parts you tick. The button is beside the adventure picker over the stage, and
  its window says what goes back, what stays and what can be undone.
- An import can be paused and resumed. Stopped or cut off by a reload, it goes on
  from about where it was, not from the book's first page. If its PDF is missing
  or one of its compendiums is locked, it keeps its place and says which.
- The importer knows Pelgrane's city and world maps with labels, too, and brings
  each in as a scene with the core book's pins, as it does the two without.
- Taking a book out removes everything it brought, changed or not, with the clues
  heroes hold from it, what the table found and its clue board. Heroes, clues and
  scenes you made by hand, and rules values you changed, stay. The window lists
  both before you press.
- A clue, scene, table or map that was deleted by hand comes back in the same
  place when its book is imported again: links to it work, and heroes who had
  found the clue still have it.
- The importer, and the windows that read and fill in official character sheets,
  load when they are first opened, so the game starts with about a seventh less
  to load.

**Clues and scenes**

- A clue can stay with the heroes who found it until one of them, or the GM,
  shows it to everyone. There is a switch on the clue board and a choice for each
  clue in the clue manager, and one clue can have several finders. A clue its
  finder keeps says that the GM sees it too.
- A clue you take back is as one never found, wherever you take it back: a free
  lead comes again only when the party next comes to its scene.

**Rolling and fighting**

- What is Best in Life? now counts when you tick its circle on the sheet after a
  failed test or missed attack it would mend, a Morale test included. A player can
  use one on a test the GM rolled for them, and points added after the die no
  longer wipe out its +1.
- A test or attack missed by more than What is Best in Life? gives still offers it
  while the others can help: each may put Investigative points on the roll from
  its card.
- The chat card of a plain spend says who spent how many points of which ability,
  on cards already in the chat too, and what the points do. Where nobody has said,
  the player has a line on the card to type it.
- What a spell or a curse does is said on its own chat card alone, not again on
  the card of the Corruption spent.
- The Chase board asks whether there is one side or two: a race has one, and shows
  no quarry. With someone on both sides a chase starts without another way to win;
  with one it says to add a win condition, and any will do.

**Heroes**

- The Investigative page of the hero sheet now holds Allegiances and languages,
  and languages have their own heading when you make a hero.
- In Making a hero every choice says what it is on hover, a player is told to ask
  the GM where nothing has been imported, and a page typed or imported meanwhile
  shows at once.
- *Edit the sheet* now sets how many best things in life a hero has, as it sets
  the most ranks of an Investigative ability.

**Fixed**

- Undoing a hit puts Health or Morale back to where it stood before the hit,
  whatever came since: healed meanwhile, a hero no longer ends above their rating.
  Undo several hits newest first.
- Undoing a foe's numbers in a fight also ends the cover and other effects it got
  since. Before, ending the fight then left an error in the console, and cover the
  foe's sheet had for that fight stayed on it.
- A foe's points spent or given in two places at once no longer overwrite each
  other: a spend takes only what is left, and its Undo gives back just that.
- When the one who has the turn is taken out of the fight, the GM can still pass
  the turn on from the last turn card in the chat.
- A right click on Roll for a foe with a single pool, in a chase or a contest, no
  longer leaves an error in the console.
- What a player asks of the GM's side is heard only where they own the hero or foe
  it is for. Three requests didn't look before: taking someone's air, giving it
  back, and ending a foe's hold.
- A sheet's menu shows a player Foundry's token settings only when their role may
  change them; before, the line was there and did nothing but warn.
- A clue moved to another scene or beat goes there in one step, and two quick
  changes to one scene both stay, wherever they are made.
- Two different pieces of gear that a book gives the same name no longer swap
  their text when the book is imported again.
- What an import had just made when it was cut short is no longer taken for
  something you changed yourself.
- Closing the importer while *Import it first* was still reading an article no
  longer leaves an error in the console.
- Every dropdown and every heading can be read, in Foundry's dark and light
  interface.
- Tab and Shift+Tab move through a window's tabs, buttons and fields while a scene
  is on view, once the keys are in the window; Foundry took them to step through
  the tokens.
- A field in a scene's settings that has the cursor keeps it when the scene is
  changed meanwhile.
- The small crosses that take away a foe's form, an ability's page link and one
  Difficulty of an asked test show when the pointer is on their line.
- A window that was minimized opens again as tall as it was.
- With the pen on, the names of a scene's parts stay on one line where they fit, so
  the map keeps its room.
- In the clue manager, **Once found** stands on one line under **Skill** and
  **Core**.

## 2026.12.25

Every published book for the game can be imported now, and so can the articles
online, all with one button. The scene screen, the Party sheet, the windows and
the quick references are new, and the GM can restyle the whole module.

This is the version to stay on: what follows only fixes faults, and keeps your
world as it is, with nothing to import again.

**Before you update**

- The module now needs [game-icons-net](https://foundryvtt.com/packages/game-icons-net),
  which Foundry offers to install with it.
- **Import your books and articles again** in a world you have already. The
  ready-made effects and the quick references have moved, and both are empty
  until you do. What you changed yourself stays, and the importer's report lists
  it with the book's value beside it.
- **Colours and icons you had changed among the rules values are not kept.**
  Note them before you update, and set them again in the new Style window. Your
  wordmark, paper and pictures stay.
- **The party's pools are not carried over.** Note how many Refresh tokens and
  other points the party has, and type them in on the Party sheet's Pools tab.
- **If you use the optional rule for Mooks, mark the villain** on its sheet: the
  rule halves hits on the villain alone now, as the book has it.

If you imported the core book before, take it out first: press **Take this book
out** in the import window, then import it again. Otherwise its old plot hooks
and some pages on the city and the world stay beside the new ones. In the
middle of its adventure, delete only the compendium *Plot hooks* and the
journals *The city* and *The world* instead, and your scenes stay as they are.

**Books and articles**

- **Import all** brings in every book you have the PDF of and every article at
  once, with a progress bar you can stop. Its report lists what you had changed
  by hand, and one button takes the book's word for all of it, or puts yours
  back.
- *Brought to Light*: its four adventures, each on its own, with their scenes,
  clues, people, foes, handouts and 24 ready-made heroes.
- *Pillars Built on Sand*: its campaign notes and five adventures, each on its
  own, with rewards, roll tables and maps with rooms. A foe only the core book
  prints waits blank until that book is imported.
- The core book's setting: a journal page for each place, two maps whose pins
  open the pages, plot hooks as clues, and the people it names.
- Articles by Pelgrane Press and the authors, read from their own sites: heroes,
  foes, playtest Ancestries, four adventures and optional rules, with the text
  of those that have heroes or foes as journals. They can be taken out again, as
  a book can.
- A large book imports several times faster, with the scene screen open too.
- The importer finds things by their place on the page and names whatever it
  could not find. Its Inspect tab lets you check entry by entry.
- **The books' pictures** have a place each: gear, weapons, Spheres and
  Professions wear theirs, more foes and people have a portrait, each Allegiance
  and chapter shows its own, each adventure's journal has its plot map and title
  banner, and the rest is in a *Rules pictures* journal. The Factions tab, the
  danger levels and the spirit world have theirs too.
- Players pick their hero's portrait from every one you imported, the
  Professions' figures among them, or upload their own, without the right to
  write files: it goes in the world's folder while a GM is connected. A media
  optimizer may change the type or size of the world's pictures, and the module
  finds them again as the GM opens the world.
- The six district maps are scenes with the city's pins on them, and Pelgrane's
  two maps without labels can be imported from their own PDFs.
- An adventure brings its own rewards for GM grants, the tests a beat asks for,
  and its foes in a fight for each moment they come. What a book tells the GM
  inside a clue stays with the GM, in every book.
- A book taken out and imported again answers the links made to it, in your own
  journals too.
- A quick reference, Tools on the web, links to sites made for the game. A hero
  from the hero generator or the character keeper can be read onto a sheet, a
  stat block from the foe builder becomes a foe, and copied names or plot hooks
  become a rollable table.

**Running a scene**

- A scene starts with nobody in it: only the heroes you picked for the party, or
  those who have a player, are there. The plus on the row helps you pick them.
- Everyone in a scene stands in one row of cards. Drag to move, press × to take
  someone out of that scene, the eye to hide them, and + to add anyone.
- The buttons on a card stand under the portrait, and nothing covers a face.
- Anyone can be a spirit, in the spirit world, or both. The GM can keep a spirit
  secret until a hero looks into the spirit world or walks into it.
- A scene's beat can ask the heroes for a test or for points, on a card they
  answer in chat, and can have another ending for the GM to pick.
- What a beat asks can put an effect on the heroes, one a failed test leaves or
  one they buy with points: a ward to blunder into, a fear, a vision.
- A scene is one list of parts: its beats and the rooms on its map are the same
  thing now, in one row over the stage, or in even columns from six on. Paths
  between them can stay closed until a clue is found. Any scene can hold
  questions for the table.
- A clue can be meant for some of the heroes alone, and can cost Health or
  Morale to find. A clue's sheet has three pages, and the clue drawer two.
- Deleting a clue takes its links with it, and first names what nobody could
  reach any more.
- Someone hidden speaks as "Hidden"; the GM can give their name for one line.
- When a scene ends with Refresh tokens left, a small question above the count
  asks the GM what to do with them.
- A scene no lead goes to can say what starts it.
- A travel montage comes in the kinds the books print, and the GM can change
  their parts, or give one scene parts of its own.

**Rolling and fighting**

- A quick reference is a Foundry rollable table, edited in its own window. Click
  a row of the Difficulty reference to ask some or all of the heroes for a test.
  A second reference opens beside the first where there is room.
- One test can be held to several Difficulties, each with what it gives.
- A foe can have more than one form, turn back what its Armor or Grit takes off
  a hit, lend an ally Armor or Grit, and be ended by something besides its
  Health and Morale. Its second Threshold, Armor or Grit can change its attacks.
- One **Chase board** runs every kind of chase the books print, a race among
  them. You drag who is in it to the pursuers or the quarry, and the rules it is
  run by to one side or to everyone, so any mix of ways to win works, and every
  number can be changed. A foe can be marked as a vehicle others go aboard.
- A contest of two sides runs on the same board, with everyone's points and Malus
  beside the name.
- A scene's beat can hold a chase, which opens the board filled in and is set up
  on that same board. Three of the books' own chases come with their import.
- The module suggests no number a book leaves open: a race asks the GM for its
  rounds before it starts, how far heroes stand from each other in a fight is
  set on its range maps, and a winning lead, a Refresh award and an effect of
  your own open empty.
- Bleeding is an effect that says how much Health is lost and how often. The GM
  can change both for one hero.
- A bar at the top right reminds the table how often bleeding, diseases, poisons
  and curses come round. The GM presses it as the story's time passes.
- A fight can be a friendly bout, where nobody ends up defeated, and a battle may
  take a person beaten as well as an empty pool.
- As a fight begins, numbers a book gives per Hero are offered as a sum to use or
  change.
- A protective ward lasts until its uses run out or the scene ends, and can be
  woven outside a fight. Corruption damage keeps growing past the table's last
  row, and a hero healed in the same round keeps the rise in Difficulty for the
  adventure, all as the book has it.
- A curse can worsen stage by stage, and a disease's test can do no more than
  hold it. Players read a curse's stages once the GM shows them.
- A foe that a book names but does not print shows "?" for each number nobody
  has filled in.
- A foe's attacks, specials and pools can be dragged into another order, and its
  sheet says when its Health or Morale is per Hero.
- Enter or Space on a coin or portrait does what a click does.
- Wondrous items that swap ranks or points do it by themselves while worn.

**Heroes and the party**

- Making a hero begins at a starting point: an Ancestry, then a new hero, a
  ready-made one or a template. Professions and Ancestries have a designer, with
  the pieces of every imported example to borrow. An Ancestry can also change in
  play.
- The hero sheet has a page for who the hero is and one for General abilities,
  Allegiances and tokens. Health and Morale stay in sight on every page.
- Official character sheets: save a hero on your own copy of the blank sheet, or
  read a filled-in one, a scan or a photo included, and tick what to change. Only
  the circles are read off a scan, no handwriting.
- The Party sheet shows every ability as pips. Its Factions tab has every hero's
  Allies, Enemies, Favors, Grudges and Repute side by side. Its Pools tab keeps
  the Refresh tokens and the party's other pools, in place of the Refresh window.
  Opened before you picked a party, it takes in only the heroes who have a player.
- An ability for one adventure can stand in any group, go to each hero, and say
  what its points are good for.
- Making a hero says what each step still lacks, and *Done* works with points
  left for play.
- Moving points between abilities is free by the number of adventures a hero has
  finished, which the Advancement window counts.
- A hero who knows a friend's true name can call on it from their own sheet.
- The GM's small view of a hero shows Thresholds, Armor, Grit and effects.
- Every list you reorder by dragging also has two buttons for it, and answers the
  arrow keys. The rows in Rules values can be moved too.

**Look**

- A window with a frame is a thing in the game: a hero, a foe, the party, an
  item, a journal, a chase. Everything else, from a quick reference to the Style
  window, is a plain sheet of paper you drag by any free spot.
- A pen in a window switches between using it and changing it: on the Stage
  Manager, the Chase board and the windows of abilities, clues and origins.
  With the pen off nothing changes by accident.
- Windows open at a size that fits a small screen and have pages in place of a
  long scroll. What you are typing is kept when something else in the window
  changes.
- Every page of a window stands whole: only a list with no natural end scrolls.
- A window has one header: a sheet's picture and name stand in its title bar, to
  be changed there. The Party sheet's bar can show a scene, picked from its menu.
- Every colour with a meaning has an icon of its own, and no two such colours
  look alike, for colour-blind readers too.
- Foundry's journal wears the module's look, unless you turn that off.
- The GM sets colours, icons, paper, pictures, shapes, corners, spacing and starting
  fonts in one Style window, with a preview, and picks from every game-icons.net
  icon there. GUMSHOE's own sheets follow it. A look is a style you can copy, name
  and take to another world; *Foundry default*, plain
  and dark as Foundry's own windows with colour on points and coins alone, comes
  beside ours. Buttons, fields, cards and windows are as slightly rounded as
  Foundry's own, and the window sets by how much.
- What can't be changed right now stays in its place, greyed, and says why. The GM
  can right-click it to change it anyway.

**Optional rules, off to start with**

- They stand in one window, a switch each, under the book or article that brings
  them.
- From the online articles: more dice, points on the lowest die, a best thing in
  life that rolls again, no test at a new band, healing yourself as well as
  others, more Refresh tokens, play without Sorcery, and sanctums the party can
  claim and share.
- Nine more, among them firearms, heroes who are not human, Professions of your
  own, more kinds of magic, and Wealth on the road.

**Fixed**

- Reading an official sheet keeps an ability's rank when it is for Health or
  Morale too.
- Space presses the button that has the keyboard, instead of pausing the game.
- A number half typed is no longer saved unfinished, or an emptied box as 0.
- The buttons on a fight's last turn card are switched off when it ends.
- The core book's Sorcery and Preparedness texts no longer run into each other.
- A bonded animal's effect shows its name on every sheet.
- What you type in a scene's settings is kept when something else changes the
  scene before you save.
- Long choices and buttons in GM grants are no longer cut short.
- A pirate's portrait in Pillars Built on Sand and a letter in Brought to Light
  import as printed; one was a dark panel, the other bare paper.
- Someone deleted while a chase is being set up leaves its board.
- Pressing Cancel on the list of what goes with a book takes nothing out.
- Taking a book out tells what you have worked on from what a new version of the
  module added, so what nobody touched goes with its book.

Several people pressing at once:

- A hit, a turn passed, a spend, a chase's roll, a foe's special, the last
  temporary rank and a Faction's point each count once, however many press or
  double-click.
- An Undo leaves alone what was changed again since and says so, takes back what
  is left of a gift, and gives back what a foe's special cost.

Following the book:

- A hero who was seriously wounded or panicked heals at half rate until Health
  or Morale is back at 0, and days of rest add up over several rests.
- Corruption let out is tested by the allies alone, a spend of it goes one way,
  and a true name can end possession of your own mind.
- A foe that turns to another form and back keeps what it has lost.
- A poison that makes other harm worse adds to a fire and to other poisons.
- A chase starts with whoever bolts, else with the lowest rank, a foe's included.
- Being Exposed by a surprise ends with the first round, Sorcery can't attack
  without a rank of Corruption, and a ward guards Health or Morale, picked as it
  is used.
- Players no longer click Enemy and Grudge points or give themselves Favors, and
  five pieces of iconic gear give Grit 1 at any time.
- A finished test's Difficulty can't be changed, and a roll takes no more points
  than are left, and a test that was asked for is rolled once.
- The numbers of all four books were compared with the printed page, and those
  that differed were put right, the rewards of two adventures among them.

At the table:

- Every look with an ability gets an answer the player reads.
- The clue drawer tells a way out still to be found from one nobody at the table
  can find.
- Cards no longer show players a scene's printed name.
- Someone who has fallen is no longer offered the turn.
- The keyboard stays on the button you pressed when a window redraws, and a
  roll's window moves up as it grows, so its buttons stay on a small screen.
- The hero sheet and the official sheet show Health, Morale and ranks past the
  printed circles.
- The key under a scene's map has the map's own colours.

No book text or art is included: what the importer reads comes from your own
copy and stays in your world.

## 2026.12.23

The core book's rules are in: every rule that can be counted runs from the
sheets, the chat cards and the scene tools, each with its numbers open to
change first. There is a
[user guide](https://noctempre.github.io/foundryvtt-sots-extras/), with pictures.

**In a world you have already**, import *Losing Face* and the core book again:
many of the new rules wait for values the earlier import did not read. What you
changed yourself stays, and the importer lists it with the book's value beside it.

**Rolling and spending**

- A click rolls at once. A right click, the menu key or a long press opens a
  board where every number can be changed first: the Difficulty as a sum, cover,
  range, surprise, the points, the damage. A Difficulty can be sent to the GM.
- Points are a stack of tokens in their pool's colour. What a card says opens
  to a row for each value that went into it.
- Right click an Investigative ability to pick what its point buys, from the
  book's own examples or your own words: Armor, Grit, a Threshold, healing, a
  ward, a second turn, a way in and many more.
- What a point or a special gives for a while is a Foundry effect: on the token,
  on the sheet and beside the portrait, ending by itself when its time is up.
- Every roll, spend and payment has an Undo on its card. It is the GM's alone.
- What is Best in Life? is offered on the card once the die is seen. The GM can
  offer success at a cost on a failed test.
- Players see a foe's Threshold in words, and its Health and Morale. The GM can
  show them more or less.

**Heroes**

- Making a hero is walked a step at a time, with a check on each step and lists
  from your books. A ready-made hero can be copied whole.
- The sheet opens for playing; its menu has Edit the character and Edit the
  sheet. It has a Lifestyle tab, Languages, and pips for Advancement points.
- One Advancement window for every ability, which can also move points between
  abilities. The GM can list abilities for one adventure alone.
- GUMSHOE's Party has a sheet in the book's style: every ability, a hero to a
  column, and the rows nobody covers.
- Actors who are one person can be linked. A dead hero can play on as a ghost,
  or hand its Advancement points to a new one.
- Bonded animals, allies who fight beside the heroes, and grants that take the
  heroes to another land.

**Fights**

- A range map for each hero: who is near and who is far, moved by dragging a
  coin. A fight opens in steps: ranges, who goes first, who was surprised.
- An imported fight waits as a Foundry encounter on its scene; Start Combat
  brings in the heroes and the right number of foes.
- One card for a foe, on its sheet and in the fight. Its specials do what the
  book says: tests for the heroes, more damage, healing, a second attack, a roll
  for each hero, and more, each to change or type by hand.
- Mooks act together, foes flee or give up, an extra foe can be struck, a blow
  meant for someone else can be taken, and a Maneuver can leave its target held,
  blinded or disarmed.
- Refresh tokens are one stack on everyone's screen.

**Sorcery and harm**

- A Sorcery attack asks for its Sphere and hurts what that Sphere can.
- Spending Corruption says what it asks for, inward and outward, and can cast a
  spell of the hero's own. The spirit world turns the scene grey.
- Corrupted places take their toll and can be cleansed.
- Hazards, held breath, fire that keeps burning, heat and cold, diseases that
  move between scenes, and poisons that go on hurting.

**For the GM**

- The scene screen is the Stage Manager. Foundry's own scene bar moves the
  table, and players read "Scene 1" there, so no name gives the story away.
- A clue manager: a scene's clues as rows, what each lacks, whether the heroes
  can find a way on, and the chains between clues.
- A clue board for the players, to tie together what they have found.
- Chases and races have windows of their own, and a chase can end in a fight.
- GM grants takes the place of the rest window: rests, the end of an adventure,
  Favors and Grudges, Allies and Enemies, all to change first.
- Two more optional rules: heroes without bloodshed, and without Corruption.

**Books**

- The import's review shows each value it read, to correct before it is written.
  Importing again never loses a change of yours.
- A book can be taken out with everything it brought. What you changed is left
  unticked.
- The core book brings its maps, handouts and foes' portraits.
- Every page the module names opens your own PDF at that page.

**Look**

- Colours follow the core book, one for each meaning, and every one is a row of
  the GM's table. Each user picks the game's lettering or Foundry's own.

**Fixed**

- Moving to another adventure's scene is no longer undone, an attack does not
  raise a Threshold for the whole round, a fall no longer loses Armor, and a
  hero who falls past a band makes one test.

No book text or art is included: what the importer reads comes from your own
copy and stays in your world.

## 2026.12.19.3

Each adventure opens on a title scene, and the scene screen's panels share one
look. Import a book again to give a world you have already its title scene and
linked people; the book's own clue text is written again with it.

- Each adventure opens on a title scene, scene 0, with the book's cover behind
  it, the heroes' portraits along its foot and the book's Starting the Game
  questions. The GM answers them on the screen and every player reads the
  answers; an answer stays when the book is imported again. An adventure begun
  from the scene screen opens on one too, for the GM to add questions to.
- The core book's adventure has its printed name in its journal, scenes and
  clues. An imported adventure's clues get a folder of their own, apart from the
  foe specials.
- The named people of an imported adventure place linked tokens (Link Actor
  Data), so what happens to a token shows on its sheet; other foes keep a Health
  of their own for each token.
- A cast portrait says whether players see its token, and a click hides or
  reveals it.
- Contests, the time between scenes and hazards are tools on the scene screen's
  rail; the quick references have a group to themselves.
- The quick references, the importer and the module's other panels share one
  window frame, with a scroll bar when a page runs long and a corner to drag.
  The scene screen's drawers have a corner to drag too.
- The beat note and the clues share the drawer, at a bar you drag or step with
  the arrow keys.
- The links in the beat note have their colour.

## 2026.12.19.2

More of the core book's rules run themselves. As ever, each waits for its
values, by import or by hand, and stays out of sight without them. Import the
core book again to fill in the new ones; what you changed yourself stays.

- A failed General test can be tried again from its card, for more points than
  the last try.
- Blinded heroes and foes, marked by their token or the Hazards tool, are asked
  on each test and attack how much sight matters, and the Difficulty follows.
- The test to resist a disease moves it a stage better or worse, and a poison
  settles into its minor or severe effect. The sheet takes either back.
- A foe can have another Threshold, Armor or Grit for some of the time, such as
  behind a shield or against Sorcery. The GM ticks it on, or the attack it names
  does.
- The Health and Morale bands hold what each one does in words, shown on the
  band's card and in the quick reference.
- Each clue of the core book's own adventure can be found on its own; none waits
  for the one above it. Import the core book again to free them in a world that
  has it already.
- The beats over the scene are its navigation buttons, each with its clues found
  so far. Clues add up: what a played beat still holds stays in the clue drawer
  until the table leaves the scene.
- The beat note keeps the height it is dragged to, and the people it names link
  to their sheets; its pen button opens it to edit.

## 2026.12.19.1

The core book joins *Losing Face*: import either one, or both, from your own
PDFs. A value you changed yourself always stays yours, and a tool whose values
are not filled in stays out of sight.

**From the core book, by import or by hand**

- Rules values and tables, the bestiary with its special abilities and traps,
  the gear, weapons, Spheres, poisons and diseases, the abilities' and factions'
  text, the GM, city and world chapters as journals with their maps and plot
  hooks, and the book's own adventure with its scenes and clues.
- The importer can take one book's rules values back out again.
- Many more quick references, from making a hero to what coins are worth, opened
  from the left-hand controls.

**Heroes**

- Start from a template, see the points left to place while building, and spend
  Advancement points from the sheet.
- The Journal tab has a description and what inward Corruption did to the hero:
  the first two pages of the hero's own Foundry journal. It also keeps true names.
- The Inventory tab shows diseases, poisons and curses when there are any.
- Gear counts while it is worn or held: Armor, Grit, dodges, lent Corruption.
  What runs out counts its uses.
- Staves and grimoires open their Spheres, and a grimoire may try to possess its
  reader. Runes, tokens, charms and one-of-a-kind weapons do what their fields
  and tags say, and the GM can edit them all.
- A Favor or Grudge is a dashed bubble on its Allegiance row.

**Fights**

- Range, cover and surprise for each combatant, taken into the Difficulty.
- Critical hits that grow, strong hits on more than one foe, teamwork, armor
  piercing, reloading, wards, and Corruption that hurts everyone near.
- Curses and glyphs laid with Corruption. A failed Health test knocks a hero out
  and may leave them bleeding; foes whose track runs out leave the fight.
- Waves of Mooks, and foes that spend their pools on an attack.
- A special that can cost more than one thing asks for its cost.
- Three optional rules, off until switched on in the module's settings.

**For the GM**

- Build a foe by its danger level, give it a track per Hero, or none at all.
- Contests, chases and races; falls, fire, cold and no air; helping on a test.
- One step for the whole party at a rest, at the end of an adventure and at the
  start of the next, with one Undo.
- A panel of every Enemy, Grudge and low Repute, to spend against the heroes.
- A scene can go round a building, its rooms opened in any order, and a montage
  goes round the table.

**Changed**

- Health and Morale show as bubbles on the small sheets, darker the further they
  are below 0. Only the worse of low Health and low Morale makes tests harder.
- Foes are out of the fight at 0. Foes already in a world keep their tracks.

No book text or art is included: what the importer reads comes from your own
copy and stays in your world.

## 2026.12.19

The first release: everything needed to play *Losing Face* from your own PDF.
Needs Foundry VTT 14 and the GUMSHOE system 10.133 or later. How to install it
is in the [README](https://github.com/NocTempre/foundryvtt-sots-extras#install).

- **Hero sheet** after the blank character sheet: circles to mark, tests,
  spends and attacks from an ability's row, Talents, Allegiances, Corruption,
  Wealth, advancement points, clues and a journal, each group in its own
  colour. A small sheet shows above the hotbar while a hero's token is
  selected.
- **Foe sheet** with its attacks, specials, pools and Refresh tokens.
- **Scene screen**: the running scene is the play view. The GM steps through
  its beats, reveals clues through the hero who can find them, presents
  handouts and lines, and has the cast speak; players see the stage, their
  leads and a map of where they have been.
- **Scenes, clues and beats** are Foundry documents, made and edited by hand
  or by import.
- **Fights** as a row of portraits over the stage: turn passing, attacks from
  the card of whoever is up, damage applied from chat, dodges, healing,
  Health and Morale bands, and Refresh tokens to claim.
- **Quick references** for Difficulty, Health, Morale and Corruption, opened
  from the left-hand controls as windows.
- **Importer** for *Losing Face*: rules values, heroes, foes, Allegiances,
  scenes, clues and art, read from your own PDF into your world. Its shelf
  lists the game's other books too, with where to buy each.
- **GUMSHOE preset and theme** for the game, applied on first load.
- **Rules values** in one form: every number the automations use can be edited,
  and a blank one turns its automation off.

No book text or art is included: what the importer reads comes from your own
copy and stays in your world. The module is free to install and play with; its
source is public to read, not open source.
