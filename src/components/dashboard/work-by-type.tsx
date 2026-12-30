import { Settings2 } from "lucide-react";
import type mongoose from "mongoose";
import { TaskTypeChart } from "@/components/projects/task-type-chart";
import { DialogButton } from "@/components/ui/dialog-button";
import { todayISO } from "@/lib/dates";
import { historyProjectIds } from "@/lib/project-access";
import { isTeamUpdate } from "@/lib/productivity";
import { typeOfTask } from "@/lib/task-type";
import { trackerTopics } from "@/lib/tracker-topics";
import { workTypeSettings } from "@/lib/work-type-settings";
import { marketingKey, marketingTypeOf, OTHER_WORK, workTypeOf } from "@/lib/work-types";
import { Milestone } from "@/models/milestone";
import { Task } from "@/models/task";
import { User } from "@/models/user";
import { PersonTabs } from "./person-tabs";
import { MarketingTypeForm, WorkTypeForm } from "./work-type-form";

const FINISHED = ["completed", "waiting", "done"];
const DAY = 86_400_000;

type Bar = { id: string; label: string; titles: string[] };
type Row = { title: string; taskType?: string; status: string; dueDate: string; createdAt?: Date; completedAt?: Date | null; doneAt?: Date | null };

function Fact({ label, value, tone }: { label: string; value: string | number; tone: string }) {
  return <div className={`rounded-xl px-4 py-3 ${tone}`}><p className="text-xs font-semibold">{label}</p><p className="text-xl font-extrabold text-ink">{value}</p></div>;
}

/** One person's work in the period: how much was given, finished and late, how long a task takes, and the tasks by type. */
function PersonWork({ name, note, rows, bars, foot }: { name: string; note: string; rows: Row[]; bars: Bar[]; foot?: string }) {
  const today = todayISO();
  const endOf = (r: Row) => (FINISHED.includes(r.status) ? r.completedAt ?? r.doneAt ?? null : null);
  const finished = rows.filter((r) => FINISHED.includes(r.status));
  const late = rows.filter((r) => { if (!r.dueDate) return false; const end = endOf(r); return FINISHED.includes(r.status) ? Boolean(end && todayISO(end) > r.dueDate) : r.dueDate < today; });
  const times = finished.flatMap((r) => { const end = endOf(r); return end && r.createdAt ? [Math.max(0, (end.getTime() - r.createdAt.getTime()) / DAY)] : []; });
  const average = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Fact label="Tasks" value={rows.length} tone="bg-[#e4eefc] text-[#1857b8]" />
        <Fact label="Finished" value={finished.length} tone="bg-[#e5f7ef] text-[#0b7a55]" />
        <Fact label="Late" value={late.length} tone="bg-[#fde8e6] text-[#b3261e]" />
        <Fact label="Average time to finish" value={average === null ? "—" : average < 1 ? "Under 1 day" : `${average.toFixed(1)} days`} tone="bg-[#fdf3cf] text-[#8a5f06]" />
      </div>
      <TaskTypeChart title={`${name} · ${note}`} data={bars.map((b) => ({ id: b.id, label: b.label, value: b.titles.length, names: b.titles.slice(0, 4) }))} empty="No tasks in this period." />
      {foot && <p className="mt-3 text-xs text-muted">{foot}</p>}
    </>
  );
}

/** The first and last moment of "2026-12" or "2026"; nothing for all time. */
function spanOf(prefix: string) {
  if (!prefix) return null;
  const year = Number(prefix.slice(0, 4)), month = Number(prefix.slice(5, 7));
  const at = (y: number, m: number) => new Date(`${y}-${String(m).padStart(2, "0")}-01T00:00:00+05:30`);
  return { from: at(year, month || 1), to: month && month < 12 ? at(year, month + 1) : at(year + 1, 1) };
}

const FIELDS = "title taskType status dueDate createdAt completedAt doneAt";

/** Dashboard, Overview: the tasks of the Marketing head and the picked people by type, for the chosen month or year. */
export async function WorkByType({ prefix, note }: { prefix: string; note: string }) {
  const { people, types, marketing } = await workTypeSettings();
  const [accounts, history] = await Promise.all([User.find({ role: { $in: ["employee", "marketing"] }, active: true }).select("username fullName role").sort({ username: 1 }).limit(300).lean(), historyProjectIds()]);
  const staff = accounts.filter((a) => a.role === "employee").map((s) => ({ username: s.username, name: s.fullName || s.username }));
  const heads = accounts.filter((a) => a.role === "marketing").map((s) => ({ username: s.username, name: s.fullName || s.username }));
  const shown = staff.filter((s) => people.includes(s.username));
  // A task is in the period when it was given, is due, or was finished in it.
  const span = spanOf(prefix);
  const inside = span && { $gte: span.from, $lt: span.to };
  const period: mongoose.QueryFilter<object> = inside ? { $or: [{ createdAt: inside }, { completedAt: inside }, { dueDate: { $regex: `^${prefix}` } }] } : {};
  const live = { projectId: { $nin: history } };
  // The same tasks as on the person's own chart: given to them, or with no person when they added it or the milestone is theirs.
  const ownTasks = async (username: string) => {
    const milestones = await Milestone.distinct("_id", { assignees: username });
    return (await Task.find({ $and: [live, { $or: [{ assigneeCode: username }, { assigneeCode: "", $or: [{ createdBy: username }, { milestoneId: { $in: milestones } }] }] }, period] }).select(FIELDS).limit(5000).lean()) as Row[];
  };
  const edit = (title: string, form: React.ReactNode) => <DialogButton large variant="primary" label="Add or edit types" title={title} subtitle="Fill an empty row to add a type" headerIcon={<Settings2 className="h-5 w-5" />} text="+ Add or edit types">{form}</DialogButton>;
  const editDesign = edit("Design & video types", <WorkTypeForm types={types} people={people} staff={staff} />);

  const designTabs = await Promise.all(shown.map(async (p) => {
    const rows = await ownTasks(p.username);
    const bars = [...types.map((t) => t.name), OTHER_WORK].map((name): Bar => ({ id: name, label: name, titles: rows.filter((r) => workTypeOf(r, types) === name).map((r) => r.title) }));
    return { id: p.username, label: p.name, action: editDesign, content: <PersonWork name={p.name} note={note} rows={rows} bars={bars} /> };
  }));
  const headTabs = await Promise.all(heads.map(async (p) => {
    const [rows, others, topics] = await Promise.all([
      ownTasks(p.username),
      // Cards he made for other people and moves along (see MyTaskTypes): in his chart, never in his numbers.
      Task.find({ $and: [live, { createdBy: p.username, assigneeCode: { $nin: [p.username, ""] } }, period] }).select("title taskType").limit(5000).lean(),
      trackerTopics(p.username, (post, scheduled, added) => !span || post.startsWith(prefix) || scheduled.startsWith(prefix) || (added >= span.from.getTime() && added < span.to.getTime())),
    ]);
    const charted = [...rows, ...others.filter((t) => ["team", "social"].includes(typeOfTask(t)))];
    const titles = (key: string) => charted.filter((t) => marketingTypeOf(t, marketing) === key).map((t) => t.title);
    const bars: Bar[] = [...marketing.map((t) => ({ id: marketingKey(t), label: t.name, titles: titles(marketingKey(t)) })), { id: "tracker", label: "Content Tracker updates", titles: topics }, { id: "other", label: OTHER_WORK, titles: titles("other") }];
    return { id: p.username, label: p.name, action: edit("Marketing types", <MarketingTypeForm types={marketing} />), content: <PersonWork name={p.name} note={note} rows={rows.filter((r) => !isTeamUpdate(p.username, r))} bars={bars} foot="The four numbers count only the person's own tasks. Cards made for other people and Content Tracker updates are only in the chart." /> };
  }));
  // Nobody picked yet: the design types can still be opened from here.
  if (!designTabs.length) designTabs.push({ id: "design", label: "Design & video", action: editDesign, content: <p className="py-6 text-center text-sm text-muted">Choose a person in Add or edit types.</p> });

  return (
    <section aria-label="Work by type" className="mb-5 rounded-2xl border border-line bg-white p-5">
      <h2 className="mb-3 font-semibold">Work by type</h2>
      <PersonTabs tabs={[...designTabs, ...headTabs]} />
    </section>
  );
}
