/** What the module's ability item holds (ability-item.mjs). */
import { BACK, DOES, LASTS } from "../rules/does-math.mjs";

/** What an ability item can be. */
export const KINDS = /** @type {const} */ (["special", "attack", "talent"]);

/** What an ability item holds. */
export class AbilityItemData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const wholeField = (min = -99) => new f.NumberField({ integer: true, min, initial: 0, nullable: false });
    return {
      kind: new f.StringField({ choices: [...KINDS], initial: "special", blank: false }),
      // the combat or General ability it rolls with, by its registry key
      ability: new f.StringField({ blank: true, initial: "" }),
      bonus: wholeField(),
      // a hit's damage: a d6 plus the modifier, or a fixed number when it is set; a special takes the fixed number alone
      damage: new f.SchemaField({ modifier: wholeField(), fixed: wholeField(0) }),
      // the tracks a hit hurts
      tracks: new f.ArrayField(new f.StringField({ choices: ["health", "morale"] })),
      dodgeable: new f.BooleanField({ initial: false }),
      // a weapon's: its size, what it costs, and the bands of range it is made for, the nearest 1
      size: new f.StringField({ blank: true, initial: "" }),
      price: new f.StringField({ blank: true, initial: "" }),
      ranges: new f.ArrayField(new f.NumberField({ integer: true, min: 1, nullable: false })),
      // how a hit's damage lands: the pools it drains first, its tags
      drain: new f.ArrayField(new f.StringField({ blank: false })),
      tags: new f.ArrayField(new f.StringField({ blank: false })),
      // what using a Talent does
      use: new f.StringField({ blank: true, initial: "" }),
      cost: wholeField(0),
      // another price it may be used at: which, is asked each time
      orCost: new f.NumberField({ integer: true, min: 0, initial: null, nullable: true }),
      // how many foes with it pay the cost, each of them, to use it as one
      together: new f.NumberField({ integer: true, min: 1, initial: 1, nullable: false }),
      // its cost depends on how it is used: asked each time
      asks: new f.BooleanField({ initial: false }),
      // what a special does, row by row (rules/does-math.mjs); null until a list was filled in, which is not an empty one
      does: new f.ArrayField(new f.SchemaField({
        stat: new f.StringField({ choices: DOES, initial: DOES[0], blank: false }),
        // none is asked for when it is used
        n: new f.NumberField({ integer: true, initial: null, nullable: true }),
        lasts: new f.StringField({ choices: LASTS, initial: "", blank: true }),
        of: new f.StringField({ blank: true, initial: "" }),
      }), { nullable: true, initial: null }),
      // how often it can be used, 0 for no limit and null while nobody has said, and when its uses come back; those gone are the flag `used`
      uses: new f.SchemaField({ most: new f.NumberField({ integer: true, min: 0, initial: null, nullable: true }), back: new f.StringField({ choices: BACK, initial: "", blank: true }) }),
      // what an older version kept of what a special does, read where it has no list
      round: new f.SchemaField({ threshold: wholeField(0), half: new f.BooleanField({ initial: false }) }),
      // on an owner's copy: the id of the owner's pool that pays; "" while none is picked
      pool: new f.StringField({ blank: true, initial: "" }),
      note: new f.StringField({ blank: true, initial: "" }),
      // the journal page that tells what it does, by its uuid
      ref: new f.StringField({ blank: true, initial: "" }),
      // the Talent it comes with, by the Talent item's uuid
      talent: new f.StringField({ blank: true, initial: "" }),
    };
  }
}
