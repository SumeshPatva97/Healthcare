import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlockEditor } from "@/components/page-editor/block-editor";
import { FormArea, FormWatch, PageEditor, TabPanel } from "@/components/page-editor/editor";
import { SeoFields } from "@/components/page-editor/seo-fields";
import { TitleAndAddress } from "@/components/page-editor/title-and-address";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { jsonFrom, type FormState } from "@/lib/api/form";
import { addressFrom, EMPTY, SECTION_NAMES, type Block } from "@/lib/sections";
import { contentSecurityPolicy } from "@/proxy";

const actions = vi.hoisted(() => ({ previewDraft: vi.fn(), findImages: vi.fn(), addImage: vi.fn() }));
vi.mock("@/app/(app)/content/actions", () => actions);

const picture = (id: string) => ({ id, url: `https://img.test/${id}.webp`, alt: `Picture ${id}`, width: 10, height: 10 });
const seo = { seoTitle: null, seoDescription: null, seoImageId: null, canonical: null, noindex: false, schemaMarkup: null };
let wide = false;
beforeEach(() => {
  vi.resetAllMocks();
  wide = false;
  actions.previewDraft.mockResolvedValue({ url: "https://shop.test/preview?draft=a", incomplete: [] });
  vi.stubGlobal("matchMedia", () => ({ matches: wide, addEventListener: () => {}, removeEventListener: () => {} }));
  vi.stubGlobal("ResizeObserver", class {
    constructor(private readonly tell: (entries: object[]) => void) {}
    observe() { this.tell([{ contentRect: { width: 640, height: 500 } }]); }
    disconnect() {}
  });
});

let form: FormData;
function editor(blocks: Block[] = [], answer: FormState = { ok: true, message: "Saved" }) {
  const action = async (_state: FormState, data: FormData) => {
    form = data;
    return answer;
  };
  return render(
    <PageEditor pageId="p1" images={[picture("a"), picture("b")]} mayUpload>
      <FormArea>
        <ActionForm action={action} submitLabel="Save" keepValues sticky>
          <TabPanel name="content"><FormField label="Title" name="title" required defaultValue="Whey" /><BlockEditor blocks={blocks} products={[]} categories={[]} /></TabPanel>
          <TabPanel name="seo"><SeoFields seo={seo} path="/articles/whey" article /></TabPanel>
          <FormWatch />
        </ActionForm>
      </FormArea>
      <TabPanel name="versions">History</TabPanel>
    </PageEditor>,
  );
}
const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));
const press = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));
const titles = () => screen.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
const sent = () => jsonFrom<Block>(form, "blocks");
async function add(name: RegExp) {
  await press("Add a section");
  await userEvent.click(within(screen.getByRole("region", { name: "Choose a section" })).getByRole("button", { name }));
}

describe("sections", () => {
  it("offers every kind of section once, and each opens its own form", async () => {
    expect(new Set(Object.keys(SECTION_NAMES))).toEqual(new Set(Object.keys(EMPTY)));
    const { container } = editor(Object.values(EMPTY));
    expect(container.querySelectorAll("section[data-section]")).toHaveLength(Object.keys(EMPTY).length);
    fireEvent.click(screen.getByText("Save"));
    // Boxes that must be filled in keep the browser from sending the form.
    expect(form).toBeUndefined();
  });

  it("adds, moves, copies, removes and sends sections, with an error beside its box", async () => {
    editor([{ type: "heading", text: "Hello", level: 2 }], { message: "Check this.", fields: { "blocks.0.items.1": "Check the link." } });
    await add(/^List/);
    await userEvent.type(screen.getByLabelText("One item on each line"), "One\n\nTwo\n");
    await press("Move section 2 up");
    await press("Copy section 2");
    await press("Remove section 2");
    await save();
    expect(await screen.findByText("Check the link.")).toBeInTheDocument();
    expect(sent()).toEqual([{ type: "list", items: ["One", "Two"], numbered: false }, { type: "heading", text: "Hello", level: 2 }]);
  });

  it("puts a new section where it was asked for, and moves one by dragging", async () => {
    editor([{ type: "heading", text: "First", level: 2 }, { type: "quote", text: "Last", by: null }]);
    await press("Add a section below section 1");
    await userEvent.click(screen.getByRole("button", { name: /^Table of contents/ }));
    expect(titles()).toEqual(["Section 1: Heading", "Section 2: Table of contents", "Section 3: Quote"]);
    const dataTransfer = { setData: vi.fn() };
    fireEvent.dragStart(screen.getAllByTitle("Drag to another place")[2]!, { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: "Section 1: Heading" }), { dataTransfer });
    expect(titles()).toEqual(["Section 1: Quote", "Section 2: Heading", "Section 3: Table of contents"]);
  });

  it("closes sections, but never one with an error in it", async () => {
    editor([{ type: "heading", text: "One", level: 2 }, { type: "heading", text: "Two", level: 2 }], { message: "Check this.", fields: { "blocks.1.text": "Too long." } });
    await press("Close all");
    expect(screen.queryByLabelText("Heading")).toBeNull();
    expect(screen.getByText("Two")).toBeInTheDocument();
    await save();
    expect(await screen.findByLabelText("Heading")).toHaveValue("Two");
    expect(sent()).toHaveLength(2);
  });

  it("keeps a table straight while rows and columns change", async () => {
    editor([{ type: "table", title: null, columns: ["A", "B", "C"], rows: [["1", "2", "3"]], highlight: 2, note: null }]);
    await press("Remove column 1");
    await press("Add column");
    await press("Add row");
    await userEvent.type(screen.getByLabelText("Row 2, column 3"), "x");
    await save();
    expect(sent()[0]).toMatchObject({ columns: ["B", "C", ""], rows: [["2", "3", ""], ["", "", "x"]], highlight: 1 });
  });

  it("edits cards, puts marks around chosen words, and sets the look", async () => {
    editor([{ ...EMPTY.cards, items: [{ ...EMPTY.cards.items[0]!, title: "One", text: "Very good" }] }]);
    await press("Add card");
    await userEvent.type(screen.getAllByLabelText("Card title")[1]!, "Two");
    const area = screen.getAllByLabelText(/^Card text/)[0] as HTMLTextAreaElement;
    area.setSelectionRange(5, 9);
    await userEvent.click(screen.getAllByRole("button", { name: "Bold, Card text" })[0]!);
    await userEvent.selectOptions(screen.getByLabelText("Background"), "TINT");
    await save();
    expect(sent()[0]).toMatchObject({ look: { background: "TINT", align: "LEFT", space: "NORMAL" }, items: [{ title: "One", text: "Very **good**" }, { title: "Two", text: null }] });
  });
});

describe("pictures", () => {
  it("chooses from the library, searches older ones, and adds a new one", async () => {
    actions.findImages.mockResolvedValue([picture("old")]);
    actions.addImage.mockResolvedValue({ ok: true, image: picture("new") });
    editor([{ type: "image", imageId: "a", caption: null }]);
    const section = within(screen.getByRole("region", { name: "Section 1: Image" }));
    await userEvent.click(section.getByRole("button", { name: "Change image" }));
    await userEvent.type(section.getByLabelText(/Search the library/), "old{Enter}");
    await userEvent.click(await section.findByRole("button", { name: "Picture old" }));
    await save();
    expect(sent()[0]).toMatchObject({ imageId: "old" });

    await userEvent.click(section.getByRole("button", { name: "Change image" }));
    await userEvent.upload(section.getByLabelText(/add a new image/), new File(["x"], "n.png", { type: "image/png" }));
    await userEvent.type(section.getByLabelText(/Describe the image/), "New");
    await userEvent.click(section.getByRole("button", { name: "Upload and use" }));
    expect(await section.findByRole("img", { name: "Picture new" })).toBeInTheDocument();
    await save();
    expect(sent()[0]).toMatchObject({ imageId: "new" });
  });
});

describe("search engine settings", () => {
  it("previews the result and counts the characters while someone types", async () => {
    editor();
    await userEvent.click(screen.getByRole("tab", { name: /Search engines/ }));
    const result = screen.getByRole("region", { name: "Preview of the search result" });
    await waitFor(() => expect(result).toHaveTextContent("Whey | Healtheasy"));
    await userEvent.type(screen.getByLabelText(/^Title for search engines/), "x".repeat(65));
    expect(screen.getByText(/65 characters.*cut off/)).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(/Hide from search engines/));
    expect(await within(result).findByText(/Hidden from search engines/)).toBeInTheDocument();
    await save();
    expect([form.get("noindex"), form.get("seoTitle")]).toEqual(["yes", "x".repeat(65)]);
  });

  it("opens the tab with the error and moves to the box", async () => {
    editor([], { message: "Check this.", fields: { schemaMarkup: "This is not valid JSON." } });
    await save();
    const box = await screen.findByLabelText(/^Structured data/);
    await waitFor(() => expect(box).toHaveFocus());
    expect(screen.getByRole("tab", { name: "Search engines (SEO) (check)" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens the tab of an empty required box, which the browser could not show there", async () => {
    editor();
    await userEvent.clear(screen.getByLabelText("Title"));
    await userEvent.click(screen.getByRole("tab", { name: /Search engines/ }));
    await save();
    expect(screen.getByRole("tab", { name: "Content" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("unsaved work", () => {
  it("is announced, and a link asks before it is lost", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const { container } = editor();
    const link = document.createElement("a");
    link.href = "/orders";
    container.append(link);
    expect(screen.queryByText("Not saved yet")).toBeNull();
    await userEvent.type(screen.getByLabelText("Title"), "!");
    expect(await screen.findByText("Not saved yet")).toBeInTheDocument();
    expect(fireEvent.click(link)).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    await userEvent.type(screen.getByLabelText("Title"), "{Backspace}");
    await waitFor(() => expect(screen.queryByText("Not saved yet")).toBeNull());
  });
});

describe("live preview", () => {
  const frame = () => screen.findByTitle<HTMLIFrameElement>("How the page will look");

  it("opens beside the form on a wide screen and follows what is typed", async () => {
    wide = true;
    actions.previewDraft.mockResolvedValue({ url: "https://shop.test/preview?draft=a", incomplete: [0] });
    editor([{ type: "heading", text: "", level: 2 }]);
    const inside = (await frame()).contentWindow!;
    const post = vi.spyOn(inside, "postMessage").mockImplementation(() => {});
    expect(screen.getByText(/not shown: section 1/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Title"), "!");
    await waitFor(() => expect(post).toHaveBeenCalledWith("healtheasy:refresh", "https://shop.test"));
    expect((actions.previewDraft.mock.lastCall![1] as FormData).get("title")).toBe("Whey!");
    post.mockClear();
    act(() => void window.dispatchEvent(new MessageEvent("message", { data: "healtheasy:ready", source: inside })));
    expect(post).toHaveBeenCalledOnce();
  });

  it("asks for nothing while it is hidden, and says when it cannot load", async () => {
    actions.previewDraft.mockRejectedValue(new Error("offline"));
    editor();
    await userEvent.type(screen.getByLabelText("Title"), "!");
    expect(actions.previewDraft).not.toHaveBeenCalled();
    await press("Show live preview");
    expect(await screen.findByText(/could not be loaded/)).toBeInTheDocument();
  });

  it("may show only the store in a frame", () => {
    expect(contentSecurityPolicy("n", false, "", "https://shop.test")).toContain("frame-src https://shop.test;");
    expect(contentSecurityPolicy("n", false)).toContain("frame-src 'none';");
  });
});

describe("a new page", () => {
  it.each([["Whey & Oats: 10 facts!", "whey-and-oats-10-facts"], ["  Crème brûlée's  ", "creme-brulees"], ["आँवला", ""], ["a".repeat(170), "a".repeat(160)]])("turns %s into an address", (title, address) => {
    expect(addressFrom(title)).toBe(address);
  });

  it("lets the address follow the title until someone writes their own", async () => {
    render(<TitleAndAddress />);
    const [title, address] = [screen.getByLabelText("Title"), screen.getByLabelText("Web address")];
    await userEvent.type(title, "Good Fats");
    expect(address).toHaveValue("good-fats");
    await userEvent.clear(address);
    await userEvent.type(address, "fats");
    await userEvent.type(title, " today");
    expect(address).toHaveValue("fats");
  });
});
