import "server-only";
import { connectDb } from "./db";
import { AccessSetting } from "@/models/access-setting";

/** Whether the staff sign-in hours are on. It is on unless the Super Admin switched it off, and stays on if the setting cannot be read. */
export async function staffHoursOn(): Promise<boolean> {
  try {
    await connectDb();
    const row = await AccessSetting.findOne({ key: "access" }).select("staffHours").lean();
    return row?.staffHours !== false;
  } catch {
    return true;
  }
}
