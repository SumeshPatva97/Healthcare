import { Button } from "@/components/ui/button";
import { CheckboxField, SelectField } from "@/components/ui/more-fields";
import { countFilters, countryName, sortLabels, type Choices, type Listing } from "@/lib/catalogue";

type FilterProps = { path: string; listing: Listing; choices: Choices; /** On a brand page, where the brand cannot be changed. */ fixedBrand?: boolean };

/** A plain form that puts the filters in the web address, so it works without JavaScript and the address can be shared. */
function FilterForm({ path, listing, choices, fixedBrand }: FilterProps) {
  const optionsFor = (all: string, rows: Choices["brands"], chosen?: string) => [
    { value: "", label: all },
    ...rows.map(({ value, name, count }) => ({ value, label: `${name} (${count})` })),
    // Keeps showing a choice that no longer matches anything, so it can be changed.
    ...(chosen && !rows.some(({ value }) => value === chosen) ? [{ value: chosen, label: "Your choice (0)" }] : []),
  ];
  const countries = choices.countries.map((row) => ({ ...row, name: countryName(row.value) })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <form action={path} className="grid gap-4 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto_auto] lg:items-end">
      {listing.q && <input type="hidden" name="q" value={listing.q} />}
      <SelectField filter label="Sort by" name="sort" defaultValue={listing.sort} options={Object.entries(sortLabels(Boolean(listing.q))).map(([value, label]) => ({ value, label }))} />
      {!fixedBrand && <SelectField filter label="Brand" name="brand" defaultValue={listing.brand ?? ""} options={optionsFor("All brands", choices.brands, listing.brand)} />}
      <SelectField filter label="Type" name="classification" defaultValue={listing.classification ?? ""} options={optionsFor("All types", choices.classifications, listing.classification)} />
      <SelectField filter label="Country of origin" name="country" defaultValue={listing.country ?? ""} options={optionsFor("All countries", countries, listing.country)} />
      <CheckboxField label={`In stock only (${choices.inStock})`} name="inStock" value="true" defaultChecked={listing.inStock === "true"} />
      <Button type="submit" className="w-full">Show products</Button>
    </form>
  );
}

/** One row above the list on wide screens, folded away on phones. Only one of the two is ever visible. */
export function Filters(props: FilterProps) {
  const active = countFilters(props.listing);
  // A new key fills the boxes again after a link changes the address.
  const key = JSON.stringify(props.listing);
  return (
    <div key={key}>
      <details className="card lg:hidden">
        <summary className="min-h-11 cursor-pointer p-4 font-semibold">Sort and filter{active > 0 && ` (${active} chosen)`}</summary>
        <div className="px-4 pb-4"><FilterForm {...props} /></div>
      </details>
      <section aria-labelledby="filters" className="hidden rounded-3xl border border-line bg-surface p-5 lg:block">
        <h2 id="filters" className="sr-only">Sort and filter</h2>
        <FilterForm {...props} />
      </section>
    </div>
  );
}
