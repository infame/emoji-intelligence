interface RelatedEmoji {
  id: string;
  name: string;
  symbol: string;
}

interface UsageNote {
  reading: string;
  example: string;
  related: RelatedEmoji[];
}

export const usageNotes: Partial<Record<string, UsageNote>> = {
  "1f6d9": {
    reading:
      "A lighthouse can stand for guidance or a point of reference, especially when someone has helped you find your way.",
    example: "That map got us home in the fog. Thanks for being our lighthouse 🛙",
    related: [
      { id: "1f9ed", name: "compass", symbol: "🧭" },
      { id: "26f5", name: "sailboat", symbol: "⛵" },
    ],
  },
  "1f643": {
    reading:
      "An upside-down smile can make a small mishap sound playful or resigned. The surrounding words help show which reading fits.",
    example: "I remembered the umbrellas just as we got home 🙃",
    related: [
      { id: "1f642", name: "slightly smiling face", symbol: "🙂" },
      { id: "1f605", name: "grinning face with sweat", symbol: "😅" },
    ],
  },
};
