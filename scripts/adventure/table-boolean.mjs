/** Yes, no, or null for what the table's setting says: a form's blank choice, which Foundry would read as no, is null. */
export class TableBooleanField extends foundry.data.fields.BooleanField {
  constructor() {
    super(/** @type {any} */ ({ nullable: true, initial: null }));
  }

  /** @override */
  _cast(/** @type {any} */ value) {
    return value === "" ? /** @type {any} */ (null) : super._cast(value);
  }
}
