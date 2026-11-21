import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { AnalysisResult } from "../src/analysis-rules";

async function post(text: string, locale = "en", mode = "tone"): Promise<AnalysisResult> {
  const response = await exports.default.fetch("https://tone.test/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, text, locale, audience: "friend" }),
  });
  expect(response.status).toBe(200);
  const result: AnalysisResult = await response.json();
  expect(result.original).toBe(text);
  if (result.overall?.quote) expect(text).toContain(result.overall.quote);
  return result;
}

describe("the whole-message reading in the public Tone response", () => {
  it("distinguishes a continuing wait from a plain status without changing the response language", async () => {
    const plain = await post("I am waiting for the envelope.");
    const reminder = await post("I am still waiting for the envelope.");
    expect(plain.overall).toMatchObject({ source: "rules", reading: expect.stringContaining("matter-of-fact") });
    expect(reminder.overall).toMatchObject({ source: "rules", reading: expect.stringContaining("reminder") });
    const ru = await post(reminder.original, "ru");
    expect(ru.overall?.quote).toBe(reminder.overall?.quote);
    expect(ru.overall?.reading).toMatch(/\p{Script=Cyrillic}/u);
  });

  it("keeps the condition in the excerpt and recognizes a second cue later in the message", async () => {
    const result = await post("Please return it only if the seal is intact.");
    expect(result.overall?.quote).toContain("only if the seal is intact");
    expect(result.overall?.reading).toMatch(/courteous/i);
    expect(result.overall?.reading).toMatch(/condition/i);
  });

  it("leaves changes in quantity and descriptions of the present open in both languages", async () => {
    const descriptions = [
      ["The build got faster by 20 percent.", "en"],
      ["\u041f\u0440\u0438\u0431\u044b\u043b\u044c \u0432\u044b\u0440\u043e\u0441\u043b\u0430 \u0434\u043e 20 \u043f\u0440\u043e\u0446\u0435\u043d\u0442\u043e\u0432.", "ru"],
      ["I am in a meeting right now.", "en"],
      ["\u041f\u0440\u044f\u043c\u043e \u0441\u0435\u0439\u0447\u0430\u0441 \u0443 \u043d\u0430\u0441 \u0441\u043e\u043b\u043d\u0435\u0447\u043d\u043e.", "ru"],
    ] as const;
    const inconclusive = {
      en: "The wording alone leaves the tone open.",
      ru: "\u041f\u043e \u043e\u0434\u043d\u043e\u0439 \u0444\u043e\u0440\u043c\u0443\u043b\u0438\u0440\u043e\u0432\u043a\u0435 \u0442\u0440\u0443\u0434\u043d\u043e \u043e\u043f\u0440\u0435\u0434\u0435\u043b\u0438\u0442\u044c \u0442\u043e\u043d.",
    };
    for (const [text, locale] of descriptions) {
      const { overall } = await post(text, locale);
      expect(overall).toMatchObject({ source: "rules", reading: expect.stringContaining(inconclusive[locale]) });
      expect(overall).not.toHaveProperty("quote");
    }
  });

  it("grounds a deadline in the explicit clock time of a request", async () => {
    const { overall } = await post("Please update the slides by 17:00.");
    expect(overall?.source).toBe("rules");
    expect(overall?.quote).toContain("by 17:00");
    expect(overall?.reading).toContain("cutoff");
  });

  it("does not read quoted or negated wording as the writer's urgency", async () => {
    for (const text of ['The label says "urgent".', "I never said it was urgent.", "The voltage increased by 2.",
      "They wrote: reply immediately.", "Urgent is the title of the novel.", "An urgent care center opened."]) {
      const result = await post(text);
      expect(result.overall).toMatchObject({ source: "rules", reading: expect.stringContaining("tone open") });
      expect(result.overall).not.toHaveProperty("quote");
    }
    const relaxed = await post("It is not urgent.");
    expect(relaxed.overall?.quote).toBe("not urgent");
    expect(relaxed.overall?.reading).toContain("take pressure off");
  });

  it("does not read an immediate demand into a negative subject", async () => {
    for (const text of ["Nobody needs to deliver it immediately.", "Nothing needs to ship right away."]) {
      const result = await post(text);
      expect(result.overall?.quote).toBeUndefined();
      expect(result.overall?.reading).not.toContain("pressing");
    }
  });

  it("distinguishes a question about urgency from a time-sensitive request", async () => {
    const question = await post("Is this really urgent?");
    expect(question.overall?.reading).toContain("leaves the answer open");
    const flexible = await post("Urgent? It can wait until Sunday.");
    expect(flexible.overall?.reading).toContain("allowance for delay");
    const urgent = await post("They wrote: reply tomorrow. Send the note as soon as possible.");
    expect(urgent.overall?.reading).toContain("pressing");
  });

  it("keeps a description of the present and a question about ability distinct from a demand", async () => {
    const present = await post("Perhaps the parcel is at the depot right now.");
    expect(present.overall?.reading).toMatch(/tentative/i);
    expect(present.overall?.reading).not.toMatch(/pressing/i);
    const ability = await post("Could you skate when you were five?");
    expect(ability.overall?.reading).toMatch(/question/i);
    expect(ability.overall?.reading).not.toMatch(/request/i);
  });

  it("recognizes both Russian waiting statements with the same response locale", async () => {
    const plain = await post("\u0416\u0434\u0443 \u043e\u0442\u0432\u0435\u0442.", "ru");
    const reminder = await post("\u042f \u0432\u0441\u0451 \u0435\u0449\u0451 \u0436\u0434\u0443 \u043e\u0442\u0432\u0435\u0442.", "ru");
    expect(plain.overall?.quote).toBe("\u0416\u0434\u0443 \u043e\u0442\u0432\u0435\u0442");
    expect(reminder.overall?.quote).toBe("\u0432\u0441\u0451 \u0435\u0449\u0451 \u0436\u0434\u0443 \u043e\u0442\u0432\u0435\u0442");
    expect(plain.overall?.reading).not.toEqual(reminder.overall?.reading);
    expect(reminder.overall?.reading).toContain("\u043d\u0430\u043f\u043e\u043c\u0438\u043d\u0430\u043d\u0438\u0435");
  });

  it("leaves the other writing responses on their previous contract", async () => {
    for (const mode of ["checker", "composer"]) expect(await post("The gate is open.", "en", mode)).not.toHaveProperty("overall");
  });
});
