import { connectDb } from "@/lib/db";
import { historyProjectIds } from "@/lib/project-access";
import { TASK_TYPES, taskTypeOf } from "@/lib/task-type";
import { Task } from "@/models/task";
import { TaskTypeChart } from "./task-type-chart";

/** Every task given to this login (History projects left out), counted by the kind of work its title says. */
export async function MyTaskTypes({ username }: { username: string }) {
  await connectDb();
  const mine = await Task.find({ assigneeCode: username, projectId: { $nin: await historyProjectIds() } }).select("title").limit(5000).lean();
  const names = new Map<string, string[]>(TASK_TYPES.map(([id]): [string, string[]] => [id, []]));
  for (const t of mine) names.get(taskTypeOf(t.title))?.push(t.title);
  const data = TASK_TYPES.map(([id, label]) => ({ id, label, value: names.get(id)?.length ?? 0, names: (names.get(id) ?? []).slice(0, 4) }));
  // A slightly darker panel behind the white chart card.
  return <div className="mt-2 rounded-3xl bg-[#dfe3ee] p-4 sm:p-6"><TaskTypeChart title="My tasks by type" data={data} /></div>;
}
