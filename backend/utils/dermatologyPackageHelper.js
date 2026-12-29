/**
 * Pure domain helpers for dermatology treatment package financials, sitting deductions,
 * and automatic status transitions.
 */

export const computePackageMetrics = ({
  totalSessions = 1,
  usedSessions = 0,
  packagePrice = 0,
  paidAmount = 0,
  expiryDate = null,
  status = 'Active',
} = {}) => {
  const safeTotal = Math.max(1, Math.floor(Number(totalSessions) || 1));
  const safeUsed = Math.min(safeTotal, Math.max(0, Math.floor(Number(usedSessions) || 0)));
  const remainingSessions = Math.max(0, safeTotal - safeUsed);

  const safePrice = Math.max(0, Number(packagePrice) || 0);
  const safePaid = Math.min(safePrice, Math.max(0, Number(paidAmount) || 0));
  const balanceDue = Math.max(0, Math.round((safePrice - safePaid) * 100) / 100);

  let resolvedStatus = status || 'Active';
  if (resolvedStatus !== 'Cancelled') {
    if (remainingSessions === 0) {
      resolvedStatus = 'Completed';
    } else if (expiryDate && !isNaN(new Date(expiryDate).getTime()) && new Date(expiryDate) < new Date()) {
      resolvedStatus = 'Expired';
    } else {
      resolvedStatus = 'Active';
    }
  }

  return {
    totalSessions: safeTotal,
    usedSessions: safeUsed,
    remainingSessions,
    packagePrice: safePrice,
    paidAmount: safePaid,
    balanceDue,
    status: resolvedStatus,
  };
};

/**
 * Consumes 1 sitting from a package snapshot and returns updated counts + the new sitting entry.
 */
export const applyConsumeSitting = (pkg, sittingInput = {}) => {
  const current = computePackageMetrics(pkg);
  if (current.status === 'Cancelled') {
    throw new Error('Cannot log a sitting on a cancelled package.');
  }
  if (current.remainingSessions <= 0) {
    throw new Error('No remaining sessions left in this package.');
  }

  const nextUsed = current.usedSessions + 1;
  const additionalPayment = Math.max(0, Number(sittingInput.additionalPayment) || 0);
  const nextPaid = Math.min(current.packagePrice, current.paidAmount + additionalPayment);

  const updatedMetrics = computePackageMetrics({
    totalSessions: current.totalSessions,
    usedSessions: nextUsed,
    packagePrice: current.packagePrice,
    paidAmount: nextPaid,
    expiryDate: pkg.expiryDate,
    status: 'Active',
  });

  const newSessionEntry = {
    sessionNumber: nextUsed,
    date: sittingInput.date ? new Date(sittingInput.date) : new Date(),
    doctorName: String(sittingInput.doctorName || '').trim(),
    treatmentArea: String(sittingInput.treatmentArea || pkg.treatmentArea || '').trim(),
    parametersSummary: String(sittingInput.parametersSummary || '').trim(),
    notes: String(sittingInput.notes || '').trim(),
    additionalPayment,
  };

  return { updatedMetrics, newSessionEntry };
};
