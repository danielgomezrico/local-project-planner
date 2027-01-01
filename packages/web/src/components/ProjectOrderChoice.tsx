import {
  isProjectOrder,
  PROJECT_ORDER_NAMES,
  PROJECT_ORDERS,
  type ProjectOrder
} from '@local-project-planner/shared';
import { ArrowUpDown } from '../adapters/icon-adapter.js';

export interface ProjectOrderChoiceProps {
  order: ProjectOrder;
  onChangeOrder: (order: ProjectOrder) => void;
}

export function ProjectOrderTools({ order, onChangeOrder }: ProjectOrderChoiceProps) {
  return (
    <fieldset className="tools order-tools">
      <legend>Sort by</legend>
      {PROJECT_ORDERS.map((candidate) => (
        <button
          key={candidate}
          type="button"
          className="filter"
          aria-pressed={candidate === order}
          onClick={() => onChangeOrder(candidate)}
        >
          {PROJECT_ORDER_NAMES[candidate]}
        </button>
      ))}
    </fieldset>
  );
}

export function ProjectOrderSelect({ order, onChangeOrder }: ProjectOrderChoiceProps) {
  return (
    <span className="order-select">
      <ArrowUpDown size={12} aria-hidden="true" />
      <select
        aria-label="Sort projects by"
        value={order}
        onChange={({ target }) => isProjectOrder(target.value) && onChangeOrder(target.value)}
      >
        {PROJECT_ORDERS.map((candidate) => (
          <option key={candidate} value={candidate}>
            {PROJECT_ORDER_NAMES[candidate]}
          </option>
        ))}
      </select>
    </span>
  );
}
