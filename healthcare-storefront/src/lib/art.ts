// The still pictures of our own 3D objects in public/images/scenes. They decorate and never stand for a product.

export const ART_NAMES = ["jar", "capsules", "bowl", "mortar", "leaves", "stones"] as const;
export type ArtName = (typeof ART_NAMES)[number];

const WORDS: [RegExp, ArtName][] = [
  [/ayurved/, "mortar"],
  [/herb|plant|botan|tea/, "leaves"],
  [/vitamin|mineral|supplement|capsule|tablet|omega/, "capsules"],
  [/food|snack|oat|seed|nut(?!r)|grain|breakfast/, "bowl"],
  [/nutrition|protein|sport|fitness/, "jar"],
];

/** The picture that suits a category best. New categories get one, too. */
export const artFor = (slug: string): ArtName => WORDS.find(([words]) => words.test(slug))?.[1] ?? "stones";
export const artPicture = (name: ArtName) => ({ url: `/images/scenes/${name}.webp`, alt: "", width: 640, height: 640 });
