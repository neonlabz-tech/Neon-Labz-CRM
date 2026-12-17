import { Badge } from "@/components/ui/badge";
import { PmSelect } from "@/components/projects/pm-select";
import { peopleAccounts } from "@/lib/project-access";

/** Super Admin's strip above the project tabs: who is being viewed and whether it can be changed. */
export async function AccessBar({ own, pm, path, accounts, name = "pm", noun = "project", editable = own }: { own: boolean; editable?: boolean; pm: string; path: string; accounts: { username: string; label: string }[]; name?: string; noun?: string }) {
  // Inside the PM or MD area only that team's accounts are offered.
  const team = pm === "OTHER" || pm.startsWith("OTHER_") ? "OTHER" : pm === "HR" || pm.startsWith("HR_") ? "HR" : pm === "PM" || pm.startsWith("PM_") ? "PM" : pm === "MD" || pm.startsWith("MD_") ? "MD" : "";
  // The freelancer and HR views pick one person; the others pick one account of the team.
  const shown = team === "OTHER" || team === "HR" ? await peopleAccounts(team) : team ? accounts.filter((a) => a.username.startsWith(`${team}_`)) : accounts;
  const allLabel = team === "OTHER" ? "All freelancers" : team === "HR" ? "All HR logins" : team ? `All ${team} accounts` : "All accounts";
  return (
    <div className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {own ? <span /> : <PmSelect value={pm} options={shown} path={path} name={name} allValue={team} allLabel={allLabel} />}
        <Badge tone={editable ? "success" : "warning"}>{editable ? "Full access" : "Overview only"}</Badge>
      </div>
      {!editable && <p className="rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm">{noun[0]!.toUpperCase() + noun.slice(1)} records are view only from this account.</p>}
    </div>
  );
}
