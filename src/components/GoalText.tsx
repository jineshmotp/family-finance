import { monthName } from '../lib/dates';
import { formatRupees } from '../lib/money';
import type { EmergencyGoal } from '../lib/plan';

/** The emergency target in a sentence. */
export const GoalText = ({ goal }: { goal: EmergencyGoal }) => (
  <p className="goal">
    {goal.target === 0
      ? 'Set the months to cover to get an emergency target.'
      : goal.remaining === 0
        ? `The emergency fund has reached its target of ${formatRupees(goal.target)}.`
        : `The emergency target is ${formatRupees(goal.target)}. ${
            goal.monthsToGo === null
              ? 'With no monthly share it has no finish date.'
              : `At this rate you reach it in ${monthName(goal.doneBy!)}, ${goal.monthsToGo} ${goal.monthsToGo === 1 ? 'month' : 'months'} from now.`
          }`}
  </p>
);
