export const RECOMMENDED_SEQUENCE_REASON_TEMPLATES = {
  MOVE: "{section} sits at step {from}. By then the visitor has not been given {missing_phrase}. They think: ‘{they_think_now}’. Placed after {anchor}, they arrive having been given {state_phrase}, so they can think: ‘{they_need_to_think}’.”",
  INSERT_EXTRACT: "Nothing before {first_requiring_section} gives the visitor {missing_phrase}. This block supplies it. They think ‘{they_think_now}’ now and can think ‘{they_need_to_think}’.”",
  ATTACH_DEFER_DEMOTE: "{element} at step {from} reaches a visitor who has not been given {missing_phrase}. Placed {position_phrase} {anchor}, it meets a visitor who has been given {state_phrase}, so they can think: ‘{they_need_to_think}’.”",
} as const;