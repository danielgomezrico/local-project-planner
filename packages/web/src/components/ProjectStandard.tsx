import {
  FULL_PROJECT_FILE,
  PROGRESS_STAGE_NAMES,
  PROGRESS_STAGES,
  PROJECT_FILE,
  PROJECT_FILE_KEYS,
  PROJECT_STANDARD_NAME,
  PROJECT_STATUS_MEANINGS,
  PROJECT_STATUSES,
  type ProgressStage,
  SMALLEST_PROJECT_FILE
} from '@local-project-planner/shared';
import { createElement, Fragment, type ReactNode } from 'react';
import { CopyButton } from '../adapters/copy-button.js';

const REQUIRED_KEYS = ['name', 'status'];

const STAGE_MEANINGS: Record<ProgressStage, string> = {
  implemented: 'closed',
  'in-progress': 'somebody works on it now',
  planned: 'open, also when it waits for another ticket',
  backlog: 'deferred, or of priority 4'
};

export interface ProjectStandardProps {
  emptyFolders?: { name: string; isReadable: boolean }[];
  folderForm?: ReactNode;
}

export function ProjectStandard({ emptyFolders = [], folderForm }: ProjectStandardProps) {
  return (
    <article className="standard">
      <section aria-label="What a project is">
        <h2>{PROJECT_STANDARD_NAME}</h2>
        <p className="standard__lead">
          Every project says what it is, where it runs and how far it is. A project is a folder with
          a <code>{PROJECT_FILE}</code>, with tickets in <code>.beads</code>, or with both.
        </p>
        {emptyFolders.length > 0 && (
          <>
            <p>
              No project yet in{' '}
              {emptyFolders.map(({ name, isReadable }, position) => (
                <Fragment key={name}>
                  {position > 0 && ', '}
                  <code>{name}</code>
                  {!isReadable && ' (it cannot be read)'}
                </Fragment>
              ))}
              . Make the first one there, or add the folder where your projects are.
            </p>
            {folderForm}
          </>
        )}
      </section>

      <section aria-label="Start a project">
        <h3>Start with two lines</h3>
        <p>
          Save them as <code>{PROJECT_FILE}</code> in the root of the repository. An idea with no
          code and no tickets counts too.
        </p>
        <div className="sample">
          <pre>
            <YamlLines text={SMALLEST_PROJECT_FILE} />
          </pre>
          <CopyButton text={SMALLEST_PROJECT_FILE} label="Copy" />
        </div>
        <p>
          <code>local-project-planner project check .</code> says if the file is right. The project
          then appears here by itself, within a minute.
        </p>
      </section>

      <section aria-label="The whole file">
        <div className="standard__head">
          <h3>Add what is true</h3>
          <CopyButton text={FULL_PROJECT_FILE} label="Copy the example" />
        </div>
        <p>Leave out what you do not know. Any other key is an error, so a typing mistake shows.</p>
        <dl className="file-keys">
          {Object.entries(PROJECT_FILE_KEYS).map(([key, { write, sample }]) => (
            <div key={key} data-file-key={key}>
              <dt>
                {key}
                {REQUIRED_KEYS.includes(key) && <span>required</span>}
              </dt>
              <dd>
                <MarkedText text={write} />
              </dd>
              <dd>
                <pre>
                  <YamlLines text={sample} />
                </pre>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-label="The status">
        <h3>Pick the status</h3>
        <p>Take the first line that is true, from the top.</p>
        <ol className="meanings">
          {PROJECT_STATUSES.map((status) => (
            <li key={status} data-status={status}>
              <span className={`status-tag is-${status}`}>{status}</span>
              <span>{PROJECT_STATUS_MEANINGS[status]}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="The tickets">
        <h3>Let the tickets count the progress</h3>
        <p>
          <code>bd init</code> starts them and <code>bd create</code> adds one. Each ticket is in
          one stage, and the bar of the project is made of them.
        </p>
        <ul className="meanings stage-legend">
          {PROGRESS_STAGES.map((stage) => (
            <li key={stage}>
              <b>
                <i className={`is-${stage}`} aria-hidden="true" />
                {PROGRESS_STAGE_NAMES[stage]}
              </b>
              <span>{STAGE_MEANINGS[stage]}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Keep it true">
        <h3>Keep it true</h3>
        <ul className="standard__rules">
          <li>
            Change the file in the same commit that deploys, moves, renames or retires something.
          </li>
          <li>Write the status and the deployments nowhere else. Two copies drift.</li>
          <li>
            Never put a secret in it. Say in <code>access</code> where the key lives.
          </li>
          <li>Leave progress, tasks and dates to the tickets.</li>
        </ul>
      </section>
    </article>
  );
}

function MarkedText({ text }: { text: string }) {
  return text
    .split('`')
    .map((part, position) => (position % 2 === 1 ? <code key={part}>{part}</code> : part));
}

function YamlLines({ text }: { text: string }) {
  const lines = text
    .trimEnd()
    .split('\n')
    .map((line) => {
      const [, key = '', value = ''] = /^([\s-]*\w+:)(.*)$/.exec(line) ?? [];
      return (
        <>
          <b>{key}</b>
          {`${value}\n`}
        </>
      );
    });
  return createElement(Fragment, null, ...lines);
}
