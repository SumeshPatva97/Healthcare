const CODES =
  "IN AE AF AL AM AR AT AU AZ BD BE BG BH BO BR BT BY CA CH CL CN CO CR CY CZ DE DK DO DZ EC EE EG ES ET FI FR GB GE GH GR GT HK HR HU ID IE IL IQ IR IS IT JO JP KE KH KR KW KZ LA LB LK LT LU LV MA MD MG MK MM MN MT MU MV MX MY MZ NG NL NO NP NZ OM PA PE PH PK PL PT PY QA RO RS RU RW SA SE SG SI SK SN TH TN TR TW TZ UA UG US UY UZ VE VN YE ZA ZM ZW".split(" ");
const names = new Intl.DisplayNames(["en"], { type: "region" });

/** India first, then by name. */
export const COUNTRIES = CODES.map((value) => ({ value, label: names.of(value) ?? value })).sort((a, b) => (a.value === "IN" ? -1 : b.value === "IN" ? 1 : a.label.localeCompare(b.label)));
