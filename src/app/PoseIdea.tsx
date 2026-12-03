import { useState } from 'react';
import { shuffle } from './poses';

// One deck per page load, keyed by the idea list, so the upload and Thank-you screens share it instead of restarting
let deck = { key: '', cards: [] as string[], i: 0 };
export function PoseIdea({ ideas }: { ideas: string[] }) {
  const key = JSON.stringify(ideas), [, redraw] = useState(0);
  if (deck.key !== key) deck = { key, cards: shuffle(ideas, null), i: 0 };
  const next = () => {
    deck.i++;
    if (deck.i >= deck.cards.length) deck = { key, cards: shuffle(ideas, deck.cards[deck.cards.length - 1]), i: 0 };
    redraw(n => n + 1);
  };
  return (
    <div className="pose">
      <span className="eyebrow">Pose idea</span>
      <p aria-live="polite">{deck.cards[deck.i]}</p>
      {new Set(ideas).size > 1 && <div><button type="button" className="btn ghost small" onClick={next}>Another idea</button></div>}
    </div>
  );
}
