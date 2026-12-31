/** What a clue item holds (clue.mjs). */
import { TableBooleanField } from "./table-boolean.mjs";

/** What a clue item holds. */
export class ClueData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const names = () => new f.ArrayField(new f.StringField({ blank: false }));
    return {
      key: new f.StringField({ blank: true, initial: "" }),
      book: new f.StringField({ blank: true, initial: "" }),
      scene: new f.NumberField({ integer: true, nullable: true, initial: null }),
      text: new f.StringField({ blank: true, initial: "" }),
      gm: new f.StringField({ blank: true, initial: "" }),
      note: new f.StringField({ blank: true, initial: "" }),
      abilities: names(),
      // the Allegiances that find it, by their journal entries' uuids
      allegiances: names(),
      // names an older world gave that no imported Allegiance has: shown until the GM links them
      unlinked: names(),
      general: new f.BooleanField({ initial: false }),
      core: new f.BooleanField({ initial: false }),
      together: new f.BooleanField({ initial: false }),
      after: new f.StringField({ blank: true, initial: "" }),
      // what the table is told freely, before anyone asks
      lead: new f.StringField({ blank: true, initial: "" }),
      // other clues, of any scene, that open it as well as `after`
      also: names(),
      // which of those are mandatory, and how many of the others it needs; one while null
      must: names(),
      need: new f.NumberField({ integer: true, min: 0, nullable: true, initial: null }),
      // nothing leads here since the clue that did was deleted, so it never shows until one does
      adrift: new f.BooleanField({ initial: false }),
      rank: new f.NumberField({ integer: true, min: 1, nullable: true, initial: null }),
      // the heroes it is for, by actor id; anyone's while empty
      meant: names(),
      // what finding it does to the finder, as dice or a number
      costs: new f.SchemaField({ health: new f.StringField({ blank: true, initial: "" }), morale: new f.StringField({ blank: true, initial: "" }) }),
      // clues with the same words here teach the same thing
      fact: new f.StringField({ blank: true, initial: "" }),
      // where it leads: scenes by number, and beats of its own scene by id
      scenes: new f.ArrayField(new f.NumberField({ integer: true, nullable: false })),
      beats: names(),
      // the place it is about: a journal page, or an entry, by uuid
      place: new f.StringField({ blank: true, initial: "" }),
      // whether players see what finds it and that it is core; null goes by the table's setting
      showSkills: new TableBooleanField(),
      showCore: new TableBooleanField(),
      // whether they see the clue as soon as one of them finds it, or its finder shows it; null goes by the Adventure board's switch
      showFound: new TableBooleanField(),
    };
  }
}
