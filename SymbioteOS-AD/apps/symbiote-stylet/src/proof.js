// Runs in a hidden, empty page. It answers the check that YouTube's own site makes every browser answer
// ("BotGuard"): it runs YouTube's check script and trades the result for a proof tied to one video.
// The protocol is bgutils-js (MIT). Which requests to make was learned from reading FreeTube; this code is our own.
import { BotGuardClient } from "bgutils-js/botguard";
import { buildURL, getHeaders } from "bgutils-js/utils";
import { WebPoMinter } from "bgutils-js/webpo";

const PURPOSE = "O43z0dpjhgX20SCx4KAo"; // YouTube's own name for this check
const post = async (url, headers, body) => {
  const answer = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  if (!answer.ok) throw new Error(`${new URL(url).pathname} answered ${answer.status}`);
  return answer.json();
};
const address = (check) => check?.interpreterUrl?.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue;

globalThis.prove = async ({ id, context, check, config }) => {
  let ask = check.R?.bgChallenge;
  if (!address(ask)) {
    const { visitorData, clientVersion } = context.client;
    ask = (await post("https://www.youtube.com/youtubei/v1/att/get?prettyPrint=false&alt=json", { "Content-Type": "application/json", "X-Goog-Visitor-Id": visitorData, "X-Youtube-Client-Version": clientVersion, "X-Youtube-Client-Name": "1" }, { engagementType: "ENGAGEMENT_TYPE_UNBOUND", eacrToken: check.T, context })).bgChallenge;
  }
  if (!address(ask)) throw new Error("YouTube sent no check.");
  const script = await fetch(new URL(address(ask), "https://www.youtube.com"));
  if (!script.ok) throw new Error(`The check script answered ${script.status}`);
  window.yt = { config_: config }; // the script reads the page's settings
  new Function(await script.text())();
  const guard = await BotGuardClient.create({ program: ask.program, globalName: ask.globalName, globalObject: window });
  const signals = [];
  const result = await guard.snapshot({ webPoSignalOutput: signals }, 10000);
  const [integrityToken] = await post(buildURL("GenerateIT", true), getHeaders(), [PURPOSE, result]);
  if (typeof integrityToken !== "string") throw new Error("YouTube did not accept the check.");
  return (await WebPoMinter.create({ integrityToken }, signals)).mintAsWebsafeString(id);
};
