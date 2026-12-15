import PageMeta from "@/components/PageMeta";
import {
  ANIMATED_TRAILER_PITCH_DECK_DESCRIPTION,
  ANIMATED_TRAILER_PITCH_DECK_PATH,
  ANIMATED_TRAILER_PITCH_DECK_TITLE,
} from "@shared/animated-trailer-pitch-deck";

const WHO_ITS_FOR = [
  "Authors and producers pitching a story as an animated series, film or TV project",
  "Writers who want their book or manuscript seen as animation",
  "Creators with an original series idea who need a visual pitch",
  "Publishers and teams exploring an animated version of a story they represent",
];

const WHAT_YOU_GET = [
  "Character sheets for your main characters",
  "A storyboard for the trailer",
  "A 2 to 3 minute animated trailer, edited with sound design and music",
  "An optional custom pitch deck built for studio presentations",
  "Staged production, with your approval before each stage moves forward",
];

const STEPS = [
  {
    title: "1. Script",
    copy: "We start with your story. You share your book, manuscript or series idea, and we decide what the trailer should show and who the pitch is for. From that we write a short script for the trailer.",
  },
  {
    title: "2. Character sheets",
    copy: "Next I design the characters and turn them into character sheets. The sheets lock how each character looks, so they stay consistent from the first shot to the last.",
  },
  {
    title: "3. Storyboard and style reference",
    copy: "Then I design the storyboard and plan the locations and style. The storyboard maps every shot of the trailer before anything moves. Animation does not start until you approve the storyboard.",
  },
  {
    title: "4. Animated trailer",
    copy: "With the storyboard approved, I animate the stills using AI video models and choose the framing for each shot before generating it. Then comes post-production: editing, color grading, sound design and music, and the final export. Sound design is 50% of the film, so I give it real time.",
  },
  {
    title: "5. Custom pitch deck (optional)",
    copy: "If you want the full package, I design a custom pitch deck built for studio presentations. The deck uses the same characters, world and style as the trailer, so everything you show in the room matches. We finalize the pitch deck scope before we start.",
  },
];

const QUESTIONS = [
  {
    question: "What is an animated pitch trailer?",
    answer: "It's a short animated film, usually 2 to 3 minutes, made to pitch a story to studios, producers or publishers. It shows your characters and world in motion instead of only describing them.",
  },
  {
    question: "Do I need a finished script?",
    answer: "No. Your book, manuscript or series idea is enough to start. We write the trailer script together in the first stage.",
  },
  {
    question: "Why do character sheets and the storyboard come before animation?",
    answer: "Because they keep the characters and shots consistent. Once the designs and the storyboard are approved, the animation follows a plan you already signed off on.",
  },
  {
    question: "How many revisions do I get?",
    answer: "Each trailer stage gets an initial draft and two rounds of revisions, with your approval before moving forward.",
  },
  {
    question: "Can I get the pitch deck without the trailer?",
    answer: "The pitch deck is an optional add-on to the animated trailer, and it's designed to match the trailer. If you have a different need, tell me on the inquiry form and I'll let you know what fits.",
  },
  {
    question: "How long does it take?",
    answer: "It depends on the scope. I'll confirm the timeline with you before work begins.",
  },
];

export default function AnimatedTrailerPitchDeck() {
  return (
    <main className="trailer-page">
      <PageMeta
        title={ANIMATED_TRAILER_PITCH_DECK_TITLE}
        description={ANIMATED_TRAILER_PITCH_DECK_DESCRIPTION}
        path={ANIMATED_TRAILER_PITCH_DECK_PATH}
      />
      <style>{`
        .trailer-page { min-height: 100vh; overflow-x: hidden; background: #080808; color: #F5F5F0; font-family: 'DM Sans', sans-serif; }
        .trailer-page * { min-width: 0; box-sizing: border-box; }
        .trailer-display { font-family: 'Bebas Neue', sans-serif; font-weight: 400; letter-spacing: .018em; line-height: .9; text-transform: uppercase; }
        .trailer-hero { padding: clamp(7rem, 13vw, 11rem) 1.5rem clamp(5rem, 9vw, 7rem); background: radial-gradient(ellipse at 85% 6%, color-mix(in srgb, var(--afa-red) 34%, transparent), transparent 41%), linear-gradient(145deg, #090909, #090909 65%, #180606); border-bottom: 1px solid rgba(255,255,255,.1); }
        .trailer-shell { width: min(1120px, 100%); margin: 0 auto; }
        .trailer-title { margin: 0 auto; max-width: 18ch; font-size: clamp(3.4rem, 7vw, 6.4rem); line-height: .88; text-align: center; }
        .trailer-hero-copy { max-width: 740px; margin: 1.7rem auto 0; color: rgba(255,255,255,.94); font-size: clamp(1.2rem, 2vw, 1.45rem); line-height: 1.55; font-weight: 650; text-align: center; }
        .trailer-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 1rem; margin-top: 2rem; }
        .trailer-section { padding: clamp(4.75rem, 9vw, 7.5rem) 1.5rem; }
        .trailer-section--alt { background: #0B0B0B; border-bottom: 1px solid rgba(255,255,255,.1); }
        .trailer-section--close { background: radial-gradient(ellipse at 22% 14%, color-mix(in srgb, var(--afa-red) 22%, transparent), transparent 42%), #080808; }
        .trailer-heading { margin: 0; text-align: center; font-size: clamp(3rem, 6vw, 5.4rem); }
        .trailer-copy { max-width: 760px; margin: 1.25rem auto 0; color: rgba(255,255,255,.92); font-size: clamp(1.12rem, 1.7vw, 1.28rem); line-height: 1.6; font-weight: 650; }
        .trailer-copy a, .trailer-list a { color: #fff; text-decoration: underline; text-underline-offset: .18em; }
        .trailer-copy a:hover, .trailer-list a:hover { color: var(--afa-red); }
        .trailer-list { max-width: 760px; margin: 1.6rem auto 0; display: grid; gap: .85rem; padding: 0; list-style: none; }
        .trailer-list li { padding: 1rem 1.15rem 1rem 1.2rem; border: 1px solid rgba(255,255,255,.18); border-left: 3px solid var(--afa-red); border-radius: 10px; background: rgba(255,255,255,.04); color: rgba(255,255,255,.92); font-size: 1.08rem; line-height: 1.5; font-weight: 650; }
        .trailer-steps { display: grid; gap: 1rem; margin-top: 2rem; }
        .trailer-step, .trailer-faq { border: 1px solid rgba(255,255,255,.18); border-radius: 14px; background: linear-gradient(110deg, color-mix(in srgb, var(--afa-red) 12%, transparent), rgba(255,255,255,.025)); padding: clamp(1.4rem, 3vw, 2rem); }
        .trailer-step h3, .trailer-faq h3 { margin: 0 0 .7rem; font-family: 'Bebas Neue', sans-serif; font-size: clamp(2rem, 4vw, 2.8rem); letter-spacing: .03em; line-height: .95; text-transform: uppercase; }
        .trailer-step p, .trailer-faq p { margin: 0; color: rgba(255,255,255,.9); font-size: clamp(1.05rem, 1.5vw, 1.18rem); line-height: 1.6; font-weight: 650; }
        .trailer-faqs { display: grid; gap: 1rem; margin-top: 2rem; }
        @media (max-width: 540px) {
          .trailer-hero { padding-top: 6rem; }
          .trailer-actions .btn-primary { width: 100%; }
        }
      `}</style>

      <section className="trailer-hero">
        <div className="trailer-shell">
          <h1 className="trailer-display trailer-title">Animated Trailer and Pitch Deck for Studio Presentations</h1>
          <p className="trailer-hero-copy">
            Hi, I'm Brandon. If you have a book, a series or an original story and you want to walk into a studio meeting with something people can watch, this page is for you. I make animated trailers and pitch decks built for studio presentations, and I walk you through every stage myself.
          </p>
          <div className="trailer-actions">
            <a className="btn-primary min-h-[60px] px-6 text-[1.08rem] font-extrabold" href="/productions">See animation packages</a>
          </div>
        </div>
      </section>

      <section className="trailer-section trailer-section--alt">
        <div className="trailer-shell">
          <h2 className="trailer-display trailer-heading">What an animated trailer and pitch deck is</h2>
          <p className="trailer-copy">An animated trailer is a short film, usually 2 to 3 minutes, that shows your story in motion. Instead of describing your characters and world on the page, the room sees them move, hears the sound, and feels the pacing.</p>
          <p className="trailer-copy">A pitch deck is the companion piece. It lays out the story, the characters, the world and the plan on slides, so the people you're pitching can follow along and take something with them after the meeting.</p>
          <p className="trailer-copy">Together they do one job: they let a studio, producer or publisher see what your story looks like as an animated project before anyone commits to making it.</p>
        </div>
      </section>

      <section className="trailer-section">
        <div className="trailer-shell">
          <h2 className="trailer-display trailer-heading">Who it's for</h2>
          <ul className="trailer-list">
            {WHO_ITS_FOR.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className="trailer-copy">If you want to learn to make your own AI films, the free AI Film Academy community is a good place to start. If you'd rather have it made for you, keep reading.</p>
        </div>
      </section>

      <section className="trailer-section trailer-section--alt">
        <div className="trailer-shell">
          <h2 className="trailer-display trailer-heading">How I make it, from script to pitch deck</h2>
          <p className="trailer-copy">I follow the same professional 3-step workflow every time: pre-production, production and post-production. The work is staged, and each stage gets an initial draft and two rounds of revisions. We only move forward once you approve the stage.</p>
          <div className="trailer-steps">
            {STEPS.map((step) => (
              <article className="trailer-step" key={step.title}>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="trailer-section">
        <div className="trailer-shell">
          <h2 className="trailer-display trailer-heading">What you get</h2>
          <ul className="trailer-list">
            {WHAT_YOU_GET.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <p className="trailer-copy">Scope and delivery schedule are tailored to each project. You can see the animation packages on the <a href="/productions">animation page</a>.</p>
        </div>
      </section>

      <section className="trailer-section trailer-section--alt">
        <div className="trailer-shell">
          <h2 className="trailer-display trailer-heading">Questions</h2>
          <div className="trailer-faqs">
            {QUESTIONS.map((item) => (
              <article className="trailer-faq" key={item.question}>
                <h3>{item.question}</h3>
                <p>{item.answer}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="trailer-section trailer-section--close">
        <div className="trailer-shell">
          <h2 className="trailer-display trailer-heading">Ready to pitch your story?</h2>
          <p className="trailer-copy">Tell me about your story and who you're pitching to, and I'll come back with the right next step.</p>
          <div className="trailer-actions">
            <a className="btn-primary min-h-[60px] px-6 text-[1.08rem] font-extrabold" href="/productions#production-inquiry">Request an animation project</a>
          </div>
          <p className="trailer-copy">Looking for consulting, workshops or curriculum help instead? Visit <a href="/work-with-brandon">Work Directly with Brandon</a>.</p>
          <p className="trailer-copy">Want to learn AI filmmaking yourself? Join the <a href="https://www.skool.com/aifilmacademy/about">free AI Film Academy community</a>.</p>
        </div>
      </section>
    </main>
  );
}
