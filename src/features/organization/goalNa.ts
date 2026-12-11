import { callGoalError } from './callList'
import { parseGoal, type GoalFlags } from './logic'

export const NOT_APPLICABLE = 'No corresponde'

export function naOptions(flags: GoalFlags & { calls?: boolean }) {
  return { goal: flags.goal && !flags.calls, share: flags.share }
}

export function readGoals(
  flags: GoalFlags & { calls?: boolean },
  g: { call_list: string; goal: string; share_goal: string },
  na: { goal: boolean; share: boolean },
  of = '',
  field = '',
):
  | {
      call_list: number | null
      goal: number | null
      share_goal: number | null
      goal_na: boolean
      share_goal_na: boolean
    }
  | { message: string; field: string } {
  const options = naOptions(flags)
  const goal_na = options.goal && na.goal
  const share_goal_na = options.share && na.share
  const list = flags.calls && g.call_list.trim() !== '' ? Number(g.call_list) : null
  if (flags.calls) {
    const message = callGoalError(list, g.goal.trim() === '' ? null : Number(g.goal))
    if (message)
      return {
        message,
        field: `${list === null || !Number.isInteger(list) || list < 1 || list > 9999 ? 'call_list' : 'goal'}${field}`,
      }
  }
  const goal = flags.calls
    ? Number(g.goal)
    : flags.goal && !goal_na
      ? parseGoal(g.goal, `meta de captación${of}`)
      : null
  if (typeof goal === 'string') return { message: goal, field: `goal${field}` }
  const share = flags.share && !share_goal_na ? parseGoal(g.share_goal, `meta de compartidas${of}`) : null
  if (typeof share === 'string') return { message: share, field: `share_goal${field}` }
  return { call_list: list, goal, share_goal: share, goal_na, share_goal_na }
}
export function goalCell(goal: number | null, na: boolean | undefined): number | string | null {
  return na ? NOT_APPLICABLE : goal
}
