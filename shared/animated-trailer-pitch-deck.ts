export const ANIMATED_TRAILER_PITCH_DECK_PATH = "/animation/animated-trailer-pitch-deck";
export const ANIMATED_TRAILER_PITCH_DECK_URL = "https://www.aifilmacademy.com/animation/animated-trailer-pitch-deck";
export const ANIMATED_TRAILER_PITCH_DECK_TITLE = "Animated Trailer and Pitch Deck for Studios | AIFA";
export const ANIMATED_TRAILER_PITCH_DECK_DESCRIPTION =
  "A 2 to 3 minute animated trailer, character sheets, a storyboard and a custom pitch deck, built in stages for studio presentations.";

export const ANIMATED_TRAILER_PITCH_DECK_JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Service",
      "@id": `${ANIMATED_TRAILER_PITCH_DECK_URL}#service`,
      name: "Animated Trailer and Pitch Deck for Studio Presentations",
      serviceType: "Animated trailer production",
      description:
        "A 2 to 3 minute animated trailer, character sheets, a storyboard and an optional custom pitch deck, built in stages for studio presentations.",
      url: ANIMATED_TRAILER_PITCH_DECK_URL,
      provider: {
        "@type": "Organization",
        name: "AI Film Academy",
        url: "https://www.aifilmacademy.com/",
      },
      areaServed: "Worldwide",
      audience: {
        "@type": "Audience",
        audienceType: "Authors, producers and storytellers pitching a story for animation",
      },
      hasOfferCatalog: {
        "@type": "OfferCatalog",
        name: "Animated trailer and pitch deck packages",
        itemListElement: [
          {
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: "Animated trailer with character sheets and storyboard" },
          },
          {
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: "Animated trailer with custom pitch deck" },
          },
        ],
      },
    },
  ],
};
