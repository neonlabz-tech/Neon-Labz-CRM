import mongoose, { type InferSchemaType, type Model } from "mongoose";

/** One record per person per day: when they pressed "Start my day". Whether it was late is worked out from this and the leave records. */
// In development the model can outlive a change to its fields; drop the old one so the new fields are saved.
if (mongoose.models.Attendance && !mongoose.models.Attendance.schema.path("endedAt")) mongoose.deleteModel("Attendance");

const schema = new mongoose.Schema(
  {
    username: { type: String, required: true },
    date: { type: String, required: true },
    checkedInAt: { type: Date, required: true },
    /** Minutes after the work start when they pressed it. */
    lateMinutes: { type: Number, default: 0 },
    /** The leave type if they had leave that day when they pressed it, otherwise empty. */
    excused: { type: String, default: "" },
    /** When they pressed "End my day", and how many minutes before the work end that was. */
    endedAt: { type: Date, default: null },
    earlyMinutes: { type: Number, default: 0 },
  },
  { timestamps: true }
);
schema.index({ username: 1, date: 1 }, { unique: true });
schema.index({ date: 1 });

export type AttendanceDoc = InferSchemaType<typeof schema>;
export const Attendance: Model<AttendanceDoc> = (mongoose.models.Attendance as Model<AttendanceDoc>) || mongoose.model<AttendanceDoc>("Attendance", schema);
