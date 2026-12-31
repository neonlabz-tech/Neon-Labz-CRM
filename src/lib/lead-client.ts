import "server-only";
import { notifyRole } from "./notify";
import { workTypeOf } from "./work-type";
import { Client } from "@/models/client";
import { Lead } from "@/models/lead";
import { ManualSale } from "@/models/manual-sale";
import { Payment } from "@/models/payment";
import { Project } from "@/models/project";
import { Quotation } from "@/models/quotation";

type LeadLike = { leadId: string; clientCode: string; business: string; email?: string | null; phone?: string | null; address?: string | null; service?: string | null; contactName?: string | null; contactTitle?: string | null; owner: string };

/**
 * Puts a converted lead in Clients as an expected client (not paid yet). The first approved payment confirms them.
 * The client is held: only the Super Admin sees them, until they send them to the PM, Marketing or both.
 * A client who is already there is never changed. Returns true when the client was added.
 */
export async function addLeadClient(lead: LeadLike, notify = false): Promise<boolean> {
  if (!lead.clientCode) return false;
  const [quote, paid] = await Promise.all([Quotation.findOne({ leadId: lead.leadId }).select("items.service").lean(), Payment.exists({ leadId: lead.leadId, status: "confirmed" })]);
  const services = [...new Set((quote?.items ?? []).map((i) => i.service).filter((v): v is string => !!v))];
  const workType = workTypeOf(...(services.length ? services : [lead.service]));
  const result = await Client.updateOne({ code: lead.clientCode }, {
    $setOnInsert: {
      name: lead.business, contactName: lead.contactName ?? "", contactTitle: lead.contactTitle ?? "", email: lead.email ?? "", phone: lead.phone ?? "", address: lead.address ?? "", service: services.join(", ") || lead.service || "",
      workType, leadId: lead.leadId, salesOwner: lead.owner, stage: paid ? "confirmed" : "expected", early: !paid, held: true,
    },
  }, { upsert: true, setDefaultsOnInsert: true });
  if (!result.upsertedCount) return false;
  if (notify) await notifyRole("superadmin", `${lead.business} was converted by Sales. Open Clients to choose who does the work.`, "/clients");
  return true;
}

/** Leads converted before clients were added automatically. A client the Super Admin removed (clientRemoved) is not brought back. */
export async function addMissingLeadClients(): Promise<void> {
  // Unpaid clients added before "held" existed went to the teams by themselves. Those with no project wait for the Super Admin too.
  const old = await Client.distinct("code", { leadId: /^LEAD-/, stage: "expected", held: { $exists: false } });
  if (old.length) {
    const started = await Project.distinct("clientCode", { clientCode: { $in: old } });
    await Client.updateMany({ code: { $in: old } }, [{ $set: { held: { $not: [{ $in: ["$code", started] }] } } }], { updatePipeline: true });
  }
  const leads = await Lead.find({ status: "Converted", clientCode: { $gt: "" }, clientRemoved: { $ne: true } }).select("leadId clientCode business contactName contactTitle email phone address service owner").lean();
  if (!leads.length) return;
  const known = new Set(await Client.distinct("code", { code: { $in: leads.map((l) => l.clientCode) } }));
  for (const lead of leads) if (!known.has(lead.clientCode)) await addLeadClient(lead);
}

/** The reason a lead's client must stay (paid, or work started), or "" when nothing holds it. */
export async function leadClientInUse(leadId: string): Promise<string> {
  const client = await Client.findOne({ leadId }).select("code stage").lean();
  if (!client) return "";
  if ((client.stage ?? "confirmed") === "confirmed") return "a client who has paid";
  if (await ManualSale.exists({ clientCode: client.code, status: { $ne: "rejected" } })) return "a client with a price in Finance";
  return (await Project.exists({ clientCode: client.code })) ? "a client with a project" : "";
}

/** Takes out the unpaid client of a lead that was deleted or is no longer converted. Check leadClientInUse first. */
export async function dropLeadClient(leadId: string): Promise<void> {
  await Client.deleteOne({ leadId, stage: { $in: ["expected", "cancelled"] } });
  // A cancelled price with no money in it would stay in Finance with no client.
  await ManualSale.deleteMany({ leadId, status: "rejected", collected: 0 });
}
