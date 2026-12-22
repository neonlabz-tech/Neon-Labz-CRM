"use server";

import { revalidatePath } from "next/cache";
import { PAGE_KEYS } from "@/lib/access-pages";
import { writeAudit } from "@/lib/audit";
import { requireAction } from "@/lib/auth";
import { connectDb } from "@/lib/db";
import { done, fail } from "@/lib/form";
import { AccessRole } from "@/models/access-role";
import { User } from "@/models/user";
import type { ActionState } from "@/types";

const isId = (id: string) => /^[a-f\d]{24}$/i.test(id);

/** Super Admin: make a custom role, or change one (an `id` field in the form). The pages ticked are the pages the role can open. */
export async function saveAccessRoleAction(_: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAction("users.manage");
  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const pages = [...new Set(formData.getAll("pages").map(String))].filter((p) => PAGE_KEYS.includes(p));
  if (name.length < 2 || name.length > 40) return { ok: false, message: "Give the role a name of 2 to 40 letters.", errors: { name: "Give the role a name of 2 to 40 letters." } };
  if (pages.length === 0) return fail("Tick at least one page.");
  await connectDb();
  const clash = await AccessRole.findOne({ name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" }, ...(isId(id) ? { _id: { $ne: id } } : {}) }).select("_id").lean();
  if (clash) return { ok: false, message: "A role with this name already exists.", errors: { name: "A role with this name already exists." } };
  if (id) {
    if (!isId(id)) return fail("That role was not found.");
    const result = await AccessRole.updateOne({ _id: id }, { $set: { name, pages } });
    if (!result.matchedCount) return fail("That role was not found.");
  } else {
    await AccessRole.create({ name, pages });
  }
  await writeAudit(admin.username, id ? "role.updated" : "role.created", { name, pages });
  revalidatePath("/", "layout");
  return done(id ? `${name} saved.` : `${name} created. Give it to someone in the list below.`);
}

/** Super Admin: delete a custom role. People who had it go back to a normal employee. */
export async function deleteAccessRoleAction(id: string): Promise<ActionState> {
  const admin = await requireAction("users.manage");
  if (!isId(id)) return fail("That role was not found.");
  await connectDb();
  const role = await AccessRole.findByIdAndDelete(id).select("name").lean();
  if (!role) return fail("That role was not found.");
  await User.updateMany({ accessRole: id }, { $set: { accessRole: "" } }, { strict: false });
  await writeAudit(admin.username, "role.deleted", { name: role.name });
  revalidatePath("/", "layout");
  return done(`${role.name} was deleted.`);
}

/** Super Admin: give an employee a custom role, or take it away (empty id). */
export async function setAccessRoleAction(username: string, roleId: string): Promise<ActionState> {
  const admin = await requireAction("users.manage");
  await connectDb();
  if (roleId && (!isId(roleId) || !(await AccessRole.exists({ _id: roleId })))) return fail("That role was not found.");
  const result = await User.updateOne({ username, role: "employee" }, { $set: { accessRole: roleId } }, { strict: false });
  if (!result.matchedCount) return fail("Only employee logins can get a role.");
  await writeAudit(admin.username, roleId ? "user.role.set" : "user.role.cleared", { username, roleId });
  revalidatePath("/", "layout");
  return done(roleId ? `${username} has the new role. It applies the next time the page loads.` : `${username} is a normal employee again.`);
}
