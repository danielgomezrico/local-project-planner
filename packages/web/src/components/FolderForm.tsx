import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

export interface FolderFormProps {
  isBusy: boolean;
  takesFocus?: boolean;
  onAdd: (path: string) => Promise<string | null>;
}

export function FolderForm({ isBusy, takesFocus = false, onAdd }: FolderFormProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [path, setPath] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (takesFocus) inputRef.current?.focus();
  }, [takesFocus]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!path.trim()) return;
    const reason = await onAdd(path);
    setError(reason);
    if (!reason) setPath('');
  };

  return (
    <form className="folder-form" onSubmit={(event) => void submit(event)}>
      <label htmlFor={id}>Add a folder with projects</label>
      <span className="folder-form__path">
        <input
          id={id}
          ref={inputRef}
          value={path}
          placeholder="~/work"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error !== null}
          onChange={(event) => {
            setPath(event.target.value);
            setError(null);
          }}
        />
        <button type="submit" className="primary-button" disabled={isBusy}>
          {isBusy ? 'Reading' : 'Add'}
        </button>
      </span>
      {error && (
        <p className="folder-form__error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
