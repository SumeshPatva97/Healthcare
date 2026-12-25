/** A short name for a browser, enough to recognise a device in a list. */
export function deviceName(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";
  const pick = (options: [RegExp, string][]) => options.find(([pattern]) => pattern.test(userAgent))?.[1];
  // Order matters: Edge and Chrome also call themselves Safari, and Android also says Linux.
  const browser = pick([[/Edg/, "Edge"], [/OPR/, "Opera"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]);
  const system = pick([[/iPhone|iPad/, "iPhone or iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS/, "Mac"], [/Linux/, "Linux"]]);
  return browser && system ? `${browser} on ${system}` : (browser ?? system ?? "Unknown device");
}
