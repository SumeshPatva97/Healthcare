import { Tabs } from "@/components/ui/tabs";

export const PricingTabs = ({ current }: { current: string }) => <Tabs label="Pricing" current={current} items={[{ href: "/pricing", label: "Price lists" }, { href: "/pricing/offers", label: "Discounts and coupons" }]} />;
