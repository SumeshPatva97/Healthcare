import type { ReactNode } from "react";
import { Panel } from "@/components/panel";
import { countryName, type Product, type Variant } from "@/lib/catalogue";

const Text = ({ children }: { children: string }) => <p className="max-w-prose whitespace-pre-line">{children}</p>;

function Nutrition({ nutrients, servingSize }: { nutrients: Product["nutrients"]; servingSize: string | null }) {
  const columns = ([["per100", "Per 100 g or ml"], ["perServing", "Per serving"]] as const).filter(([key]) => nutrients.some((row) => row[key]));
  return (
    <Panel title="Nutrition" intro={servingSize && `Serving size: ${servingSize}`}>
      <div role="region" aria-label="Nutrition table" tabIndex={0} className="overflow-x-auto">
        <table className="w-full max-w-prose text-left">
          <caption className="sr-only">Nutrition facts</caption>
          <thead>
            <tr className="border-b border-control">
              <th scope="col" className="py-2 pr-4">Nutrient</th>
              {columns.map(([key, label]) => <th key={key} scope="col" className="py-2 pr-4 text-right">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {nutrients.map((row) => (
              <tr key={row.name} className="border-b border-line">
                <th scope="row" className="py-2 pr-4 font-normal">{row.name}</th>
                {columns.map(([key]) => <td key={key} className="py-2 pr-4 text-right">{row[key] ?? "Not given"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/** Everything the label says. Parts without content are left out. `description` is given when it is too long to stand beside the pictures. */
export function ProductDetails({ product, variant, description }: { product: Product; variant: Variant; description?: string | null }) {
  const { details, ingredients, nutrients, classification } = product;
  const company = (name: string | null, address: string | null) => [name, address].filter(Boolean).join(", ");
  const facts: [string, ReactNode][] = [
    ["Type", classification.name],
    ["Net quantity", variant.netQuantity],
    ["Best before", details.bestBefore],
    ["Country of origin", details.countryOfOrigin && countryName(details.countryOfOrigin)],
    ["Manufactured by", company(details.manufacturerName, details.manufacturerAddress)],
    ["Marketed by", company(details.marketerName, details.marketerAddress)],
    ["Licence number", details.licenceNumber],
    ["Product code", variant.sku],
  ];
  return (
    <div className="space-y-6">
      {description && <Panel title="About this product"><Text>{description}</Text></Panel>}
      {ingredients.length > 0 && (
        <Panel title="Ingredients">
          <ul className="max-w-prose list-disc space-y-1 pl-6">{ingredients.map(({ name, quantity }) => <li key={name}>{name}{quantity && `, ${quantity}`}</li>)}</ul>
        </Panel>
      )}
      {nutrients.length > 0 && <Nutrition nutrients={nutrients} servingSize={details.servingSize} />}
      {details.usage && <Panel title="How to use"><Text>{details.usage}</Text></Panel>}
      {(details.warnings || details.allergens) && (
        <Panel title="Warnings and allergens">
          <div className="space-y-3">
            {details.warnings && <Text>{details.warnings}</Text>}
            {details.allergens && <Text>{`Allergens: ${details.allergens}`}</Text>}
          </div>
        </Panel>
      )}
      {details.storage && <Panel title="Storage"><Text>{details.storage}</Text></Panel>}
      <Panel title="Product information">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
          {facts.filter(([, value]) => value).map(([name, value]) => (
            <div key={name} className="sm:contents"><dt className="text-muted">{name}</dt><dd className="break-words">{value}</dd></div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
