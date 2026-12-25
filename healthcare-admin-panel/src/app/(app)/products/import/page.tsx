import type { Metadata } from "next";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { requireSession } from "@/lib/session";
import { applyImport, cancelImport, checkImport } from "../actions";

export const metadata: Metadata = { title: "Import products" };
const STATUS = { READY: "Checked, nothing added yet", APPLIED: "Added as drafts", CANCELLED: "Closed" } as const;

export default async function ImportPage({ searchParams }: PageProps<"/products/import">) {
  const session = await requireSession();
  if (!session.permissions.includes("products:create")) return <NoAccess />;
  const { job: jobId } = await searchParams;
  const job = typeof jobId === "string" ? await load(api.GET("/v1/admin/product-imports/{id}", { params: { path: { id: jobId } } })) : null;
  const hiddenId = job && <input type="hidden" name="id" value={job.id} />;
  return (
    <div className="space-y-6">
      <PageTitle>Import products</PageTitle>
      <Panel title="1. Choose a file">
        <p>
          Use Excel (.xlsx) or CSV, with one row for each variant and up to 500 rows. Start from the <a href="/products/import/template" download className={textLink}>template</a>. Categories are separated by semicolons.
        </p>
        <ActionForm action={checkImport} submitLabel="Check the file">
          <FormField label="File" name="file" type="file" accept=".xlsx,.csv" required />
        </ActionForm>
      </Panel>
      {job && (
        <Panel title="2. Check the result">
          <Details items={[["File", job.fileName], ["Status", STATUS[job.status]], ["Rows that will be added", String(job.importCount)], ["Rows with mistakes", String(job.errorCount)]]} />
          <DataTable
            caption="Rows in the file"
            rows={job.rows}
            rowKey={(row) => String(row.line)}
            empty="No rows."
            columns={[
              { header: "Line", align: "right", cell: (row) => row.line },
              { header: "Product", cell: (row) => row.product || <span className="text-muted">Missing</span> },
              { header: "Variant", cell: (row) => row.variant },
              { header: "SKU", cell: (row) => <span className="font-mono">{row.sku}</span> },
              {
                header: "Result",
                cell: (row) =>
                  row.errors.length ? (
                    <ul className="space-y-1 text-danger">{row.errors.map(({ column, message }) => <li key={column + message}><strong>{column}:</strong> {message}</li>)}</ul>
                  ) : row.willImport ? <Badge tone="success">Ready</Badge> : <Badge tone="warning">Skipped with its product</Badge>,
              },
            ]}
          />
          {job.status === "READY" && (
            <div className="flex flex-wrap gap-4">
              {job.importCount > 0 && (
                <ActionForm action={applyImport} submitLabel={job.errorCount ? "Skip products with mistakes and add the rest" : "Add these products"}>
                  {hiddenId}
                  {job.errorCount > 0 && <input type="hidden" name="skipErrors" value="yes" />}
                </ActionForm>
              )}
              <ActionForm action={cancelImport} submitLabel="Close without adding" variant="secondary">{hiddenId}</ActionForm>
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
