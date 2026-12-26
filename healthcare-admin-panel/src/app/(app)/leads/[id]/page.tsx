import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, Reveal, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, formatDateTime, leadSource, leadStatus, timeText } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addNote, assignLead, changeStatus, convertLead, deleteLead, editLead, finishReminder, setReminder } from "../actions";
import { ContactFields } from "../fields";
import { fromPerson, happened, particulars, reminder } from "../labels";

export const metadata: Metadata = { title: "Lead" };

const OPEN = ["NEW", "CONTACTED", "INTERESTED", "FOLLOW_UP", "QUALIFIED"] as const;

type Account = { id: string; name: string };

/** Accounts to choose from. One that is already linked stays linked unless another one is chosen. */
function accounts(matches: Account[], linked: Account | null, none: string | false) {
  const empty = linked ? !matches.some(({ id }) => id === linked.id) && `${linked.name}, already linked` : none;
  return [...(empty ? [{ value: "", label: empty }] : []), ...matches.map(({ id, name }) => ({ value: id, label: name }))];
}

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const [session, { id }] = [await requireSession(), await params];
  const lead = await load(api.GET("/v1/admin/leads/{id}", { params: { path: { id } } }));
  if (!lead) return <NoAccess />;
  const can = (permission: string) => session.permissions.includes(permission);
  const team = can("leads:assign") && can("employees:read") ? await load(api.GET("/v1/admin/employees", { params: { query: { status: "ACTIVE", module: "leads", pageSize: 100 } } })) : null;
  const { status, product, customer, organisation, matches } = lead;
  const open = status !== "CONVERTED" && status !== "LOST";
  const edit = can("leads:update");
  const next = reminder(lead.followUpAt);
  const hiddenId = <input type="hidden" name="id" value={lead.id} />;
  const reminderForm = (label: string) => (
    <ActionForm action={setReminder} submitLabel={label} variant="secondary">
      {hiddenId}
      <FormField label="Date and time, Indian time" name="at" type="datetime-local" required defaultValue={timeText(lead.followUpAt)} />
      <FormField label="What to do" name="note" maxLength={500} defaultValue={lead.followUpNote ?? ""} />
    </ActionForm>
  );

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={leadStatus[status].tone}>{leadStatus[status].label}</Badge>}><span className="break-words">{lead.name}</span></PageTitle>
      {lead.waitingSince && (
        <p role="note" className="rounded-2xl border border-warning bg-surface p-5">
          <strong className="text-warning">Waiting for an answer since {formatDateTime(lead.waitingSince)}.</strong> Answer by email or phone, then save a note or change the status.
        </p>
      )}
      <Panel title="Contact">
        <Details
          items={[
            ["Email", lead.email && <a key="email" href={`mailto:${lead.email}`} className={textLink}>{lead.email}</a>],
            ["Phone", lead.phone && <a key="phone" href={`tel:${lead.phone}`} className={textLink}>{lead.phone}</a>],
            ["Company", lead.company],
            ["Asks about", product && (can("products:read") ? <Link key="product" href={`/products/${product.id}`} className={textLink}>{product.name}</Link> : product.name)],
            ["Came through", leadSource[lead.source]],
            ["Received", formatDateTime(lead.createdAt)],
            ["Assigned to", lead.assignee?.name ?? "Nobody"],
            ...(lead.convertedAt ? [["Converted", formatDateTime(lead.convertedAt)] as [string, string]] : []),
            ...(customer ? [["Customer", can("customers:read") ? <Link key="customer" href={`/customers/${customer.id}`} className={textLink}>{customer.name}</Link> : customer.name] as [string, React.ReactNode]] : []),
            ...(organisation ? [["Business", can("organisations:read") ? <Link key="business" href={`/organisations/${organisation.id}`} className={textLink}>{organisation.name}</Link> : organisation.name] as [string, React.ReactNode]] : []),
            ...(lead.lostReason ? [["Why it was lost", lead.lostReason] as [string, string]] : []),
          ]}
        />
        {edit && (
          <Reveal title="Edit details">
            <ActionForm action={editLead} submitLabel="Save details" variant="secondary">
              {hiddenId}
              <input type="hidden" name="updatedAt" value={lead.updatedAt} />
              <ContactFields lead={lead} mayReadProducts={can("products:read")} />
            </ActionForm>
          </Reveal>
        )}
      </Panel>

      {open && (next || edit) && (
        <Panel title="Reminder">
          {next && (
            <div>
              <p className={next.overdue ? "font-semibold text-danger" : "font-semibold"}>{next.text}</p>
              {lead.followUpNote && <p className="break-words">{lead.followUpNote}</p>}
            </div>
          )}
          {edit && next && (
            <>
              <ActionForm action={finishReminder} submitLabel="Mark as done">
                {hiddenId}
                <FormTextArea label="What came of it" name="note" maxLength={3000} />
              </ActionForm>
              <Reveal title="Move the reminder">{reminderForm("Move reminder")}</Reveal>
            </>
          )}
          {edit && !next && reminderForm("Set reminder")}
        </Panel>
      )}

      <Panel title="History">
        <ol className="space-y-4">
          {lead.activities.map((activity) => {
            const theirs = fromPerson(activity);
            return (
              <li key={activity.id} className={theirs ? "rounded-xl border-2 border-accent p-4" : "border-l-2 border-line pl-4"}>
                <p className="flex flex-wrap items-center gap-2 font-semibold wrap-anywhere">
                  {happened(activity)}
                  {theirs && <Badge tone="herbal">From the person</Badge>}
                </p>
                <p className="text-sm text-muted">{formatDateTime(activity.createdAt)}</p>
                {activity.body && <p className="mt-2 break-words whitespace-pre-line">{activity.body}</p>}
                {particulars(activity, lead).map((line) => <p key={line} className="mt-1 text-sm break-words text-muted">{line}</p>)}
              </li>
            );
          })}
        </ol>
        {edit && (
          <ActionForm action={addNote} submitLabel="Save note">
            {hiddenId}
            <FormTextArea label="Note, for staff only" name="body" required maxLength={3000} />
          </ActionForm>
        )}
      </Panel>

      {edit && status !== "CONVERTED" && (
        <Panel title="Status">
          <ActionForm action={changeStatus} submitLabel={open ? "Save status" : "Open again"} variant="secondary">
            {hiddenId}
            <FormSelect label={open ? "New status" : "Open again as"} name="status" required options={[{ value: "", label: "Choose" }, ...OPEN.filter((value) => value !== status).map((value) => ({ value, label: leadStatus[value].label }))]} />
          </ActionForm>
          {open && (
            <Reveal title="Mark as lost">
              {next && <p className="text-muted">This also removes the reminder.</p>}
              <ActionForm action={changeStatus} submitLabel="Mark as lost" variant="danger">
                {hiddenId}
                <input type="hidden" name="status" value="LOST" />
                <FormTextArea label="Reason" name="reason" required maxLength={500} />
              </ActionForm>
            </Reveal>
          )}
        </Panel>
      )}

      {edit && status !== "CONVERTED" && (
        <Panel title="Convert">
          <Reveal title="This lead became a customer">
            <ActionForm action={convertLead} submitLabel="Convert lead">
              {hiddenId}
              {matches.customers.length + matches.organisations.length === 0 && <p>{customer || organisation ? "The accounts shown above stay linked." : "No account has this email or phone. The lead is converted without a link to an account."}</p>}
              {matches.customers.length > 0 && (
                <FormSelect
                  label="Customer account"
                  name="customerId"
                  required={!customer}
                  hint="Accounts with the same confirmed email or phone."
                  defaultValue={customer?.id}
                  // The API links the only match by itself, so leaving it out is not offered.
                  options={accounts(matches.customers.map((row) => ({ id: row.id, name: `${row.name}, ${row.email}` })), customer, matches.customers.length > 1 && "Choose an account")}
                />
              )}
              {matches.organisations.length > 0 && <FormSelect label="Business account" name="organisationId" defaultValue={organisation?.id} options={accounts(matches.organisations, organisation, "Do not link")} />}
              <p className="text-muted">A converted lead cannot be opened again. A new message from this person starts a new lead.</p>
            </ActionForm>
          </Reveal>
        </Panel>
      )}

      {team && (
        <Panel title="Assign">
          <ActionForm action={assignLead} submitLabel="Save assignment" variant="secondary">
            {hiddenId}
            <FormSelect label="Employee" name="employeeId" defaultValue={lead.assignee?.id ?? ""} options={[{ value: "", label: "Nobody" }, ...team.data.map(({ id: value, name }) => ({ value, label: name }))]} />
          </ActionForm>
        </Panel>
      )}

      {lead.others.length > 0 && (
        <Panel title="Other leads with the same email or phone">
          <DataTable
            caption="Other leads with the same email or phone"
            rows={lead.others}
            rowKey={(row) => row.id}
            empty=""
            columns={[
              { header: "Lead", cell: (row) => <Link href={`/leads/${row.id}`} className={`${textLink} break-words`}>{row.name}</Link> },
              { header: "Came through", cell: (row) => leadSource[row.source] },
              { header: "Status", cell: (row) => <Badge tone={leadStatus[row.status].tone}>{leadStatus[row.status].label}</Badge> },
              { header: "Received", cell: (row) => formatDate(row.createdAt) },
            ]}
          />
        </Panel>
      )}

      {can("leads:delete") && (
        <Panel title="Delete">
          <Reveal title="Delete this lead">
            <p><strong className="text-danger">This cannot be undone.</strong> The contact details, messages, notes and history are gone for good. Use it for spam, or when someone without an account asks us to delete their data. If the person is just not interested, mark the lead as lost instead.</p>
            <ActionForm action={deleteLead} submitLabel="Delete lead for good" variant="danger">{hiddenId}</ActionForm>
          </Reveal>
        </Panel>
      )}
    </div>
  );
}
