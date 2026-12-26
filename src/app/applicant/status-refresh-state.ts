export type ApplicantStatusRefreshConditions = {
  hidden: boolean;
  online: boolean;
  pendingActions: number;
  refreshing: boolean;
};

export function canRefreshApplicantStatus({
  hidden,
  online,
  pendingActions,
  refreshing,
}: ApplicantStatusRefreshConditions) {
  return !hidden && online && pendingActions === 0 && !refreshing;
}
