import { Tabs } from "@/components/ui/tabs";

export const ContentTabs = ({ current }: { current: string }) => <Tabs label="Website content" current={current} items={[{ href: "/content", label: "Pages and articles" }, { href: "/content/site", label: "Menus, banners and questions" }]} />;
