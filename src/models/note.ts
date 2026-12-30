import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** A person's own reminder on "My notes". Private: every read and change is limited to the owner, and it never counts in scores or reports. */
const schema = new mongoose.Schema(
  {
    owner: { type: String, required: true },
    text: { type: String, required: true, trim: true, maxlength: 300 },
    /** YYYY-MM-DD, or blank for a note with no date. */
    date: { type: String, default: "" },
    /** HH:MM, or blank for the whole day. */
    time: { type: String, default: "" },
    done: { type: Boolean, default: false },
    doneAt: { type: Date, default: null },
  },
  { timestamps: true }
);
schema.index({ owner: 1, done: 1, date: 1 });

export type NoteDoc = InferSchemaType<typeof schema>;
export const Note: Model<NoteDoc> = (mongoose.models.Note as Model<NoteDoc>) || mongoose.model<NoteDoc>("Note", schema);
