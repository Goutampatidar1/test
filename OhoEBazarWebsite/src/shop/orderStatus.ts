export function orderTone(status: string) {
  const label = status.replace(/_/g, " ");
  if (/cancel|fail|return|refund/i.test(label)) return "stop";
  if (/deliver(ed)?$/i.test(label) && !/out for/i.test(label)) return "done";
  if (/ship|out for|dispatch/i.test(label)) return "move";
  return "wait";
}
