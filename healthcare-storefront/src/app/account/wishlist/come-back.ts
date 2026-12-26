/** Where a visitor returns to after they log in: the ID of a product they wanted to save, or one of the pages below. */
export const COME_BACK = "healtheasy_wanted_product";
export const COME_BACK_SECONDS = 15 * 60;

/** The only pages login may lead back to. Anything else is ignored, so a link cannot send people to another website. */
export const RETURN_PAGE = /^\/(?:checkout|account\/(?:orders|quotes|complaints)(?:\/[0-9a-f-]{36})?)$/;
