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
    {
      "@type": "FAQPage",
      "@id": `${ANIMATED_TRAILER_PITCH_DECK_URL}#faq`,
      mainEntity: [
        {
          "@type": "Question",
          name: "What is an animated pitch trailer?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "It's a short animated film, usually 2 to 3 minutes, made to pitch a story to studios, producers or publishers. It shows your characters and world in motion instead of only describing them.",
          },
        },
        {
          "@type": "Question",
          name: "Do I need a finished script?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "No. Your book, manuscript or series idea is enough to start. We write the trailer script together in the first stage.",
          },
        },
        {
          "@type": "Question",
          name: "Why do character sheets and the storyboard come before animation?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Because they keep the characters and shots consistent. Once the designs and the storyboard are approved, the animation follows a plan you already signed off on.",
          },
        },
        {
          "@type": "Question",
          name: "How many revisions do I get?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Each trailer stage gets an initial draft and two rounds of revisions, with your approval before moving forward.",
          },
        },
        {
          "@type": "Question",
          name: "Can I get the pitch deck without the trailer?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "The pitch deck is an optional add-on to the animated trailer, and it's designed to match the trailer. If you have a different need, tell me on the inquiry form and I'll let you know what fits.",
          },
        },
        {
          "@type": "Question",
          name: "How long does it take?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "It depends on the scope. I'll confirm the timeline with you before work begins.",
          },
        },
      ],
    },
  ],
};
