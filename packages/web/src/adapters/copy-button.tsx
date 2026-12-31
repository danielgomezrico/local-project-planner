import { useEffect, useState } from 'react';
import { copyText } from './clipboard.js';
import { Check, Copy } from './icon-adapter.js';

const ANSWER_MS = 1_800;

type Answer = 'copied' | 'failed';

const ANSWER_NAMES: Record<Answer, string> = { copied: 'Copied', failed: 'Select it by hand' };

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [answer, setAnswer] = useState<Answer | null>(null);

  useEffect(() => {
    if (!answer) return;
    const timer = window.setTimeout(() => setAnswer(null), ANSWER_MS);
    return () => window.clearTimeout(timer);
  }, [answer]);

  const copy = async () => setAnswer((await copyText(text)) ? 'copied' : 'failed');

  return (
    <button
      type="button"
      className={`copy-button${answer ? ` is-${answer}` : ''}`}
      onClick={() => void copy()}
    >
      {answer === 'copied' ? (
        <Check size={13} aria-hidden="true" />
      ) : (
        <Copy size={13} aria-hidden="true" />
      )}
      <span role="status">{answer ? ANSWER_NAMES[answer] : label}</span>
    </button>
  );
}
