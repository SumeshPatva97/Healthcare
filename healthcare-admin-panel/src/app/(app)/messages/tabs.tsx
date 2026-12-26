import { Tabs } from "@/components/ui/tabs";

export const OUTBOX = "/messages/outbox?status=FAILED";
export const MessageTabs = ({ current }: { current: string }) => <Tabs label="Messages" current={current} items={[{ href: "/messages", label: "Texts" }, { href: OUTBOX, label: "Sent and failed" }]} />;
