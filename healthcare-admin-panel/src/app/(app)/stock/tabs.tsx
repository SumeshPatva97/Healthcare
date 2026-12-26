import { Tabs } from "@/components/ui/tabs";

export const StockTabs = ({ current, recalls }: { current: string; recalls: boolean }) => (
  <Tabs label="Stock" current={current} items={[{ href: "/stock", label: "Products" }, { href: "/stock/batches", label: "Batches" }, ...(recalls ? [{ href: "/stock/recalls", label: "Recalls" }] : [])]} />
);
