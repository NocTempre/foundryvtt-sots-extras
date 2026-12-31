/** What an open question's item holds (question.mjs); its name is the question. */
import { TableBooleanField } from "./table-boolean.mjs";
import { WHO } from "./question-math.mjs";

/** What an open question's item holds. */
export class QuestionData extends foundry.abstract.TypeDataModel {
  /** @override */
  static defineSchema() {
    const f = foundry.data.fields;
    const text = () => new f.StringField({ blank: true, initial: "" });
    return {
      key: text(),
      // the adventure it is asked in, and the Scene there by uuid; none is before play
      book: text(),
      asked: text(),
      who: new f.StringField({ blank: false, initial: "gm", choices: [...WHO] }),
      // a later scene does not work without its answer
      critical: new f.BooleanField({ initial: false }),
      // whether the players see it; null goes by who answers
      seen: new TableBooleanField(),
      answer: text(),
      // the person, place or item the answer is, by uuid
      about: text(),
      options: new f.ArrayField(new f.SchemaField({ name: text(), uuid: text() })),
      // the scenes and clues its answer returns in, by uuid, and the part of a scene by id
      returns: new f.ArrayField(new f.SchemaField({ uuid: text(), beat: text() })),
      // the printed page it comes from
      ref: text(),
    };
  }
}
